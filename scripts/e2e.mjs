import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";
const OUT = path.resolve("test-results");
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true, channel: "chromium" });
const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 950 } });
const page = await context.newPage();
page.setDefaultTimeout(45_000);
const consoleErrors = [];
const failedResponses = [];
page.on("response", (response) => {
  if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
});
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(`${message.text()} @ ${message.location()?.url ?? ""}`);
});
if (process.env.DEBUG) page.on("pageerror", (error) => console.log("PAGE ERROR:", error.message));
page.on("dialog", async (dialog) => {
  if (process.env.DEBUG) console.log("DIALOG:", dialog.type(), dialog.message());
  await dialog.accept();
});

function log(step) {
  console.log(`\n▶ ${step}`);
}

async function assertVisible(locator, label) {
  await locator.waitFor({ state: "visible" });
  console.log(`  ✓ ${label}`);
}

async function assertText(locator, expected, label) {
  const text = (await locator.first().innerText()).replace(/\s+/g, " ");
  if (!text.toLowerCase().includes(expected.toLowerCase())) throw new Error(`${label}: expected "${expected}", got "${text}"`);
  console.log(`  ✓ ${label}`);
}

try {
  log("Dashboard loads");
  await page.goto(BASE, { waitUntil: "networkidle" });
  await assertText(page.getByRole("heading", { name: "CMAT Mock Lab" }), "CMAT Mock Lab", "app title");
  await assertVisible(page.getByRole("link", { name: /Create Mock/ }).first(), "create mock action");
  await page.screenshot({ path: path.join(OUT, "01-dashboard-empty.png"), fullPage: true });

  log("Solved PDF: upload and setup");
  await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles(path.resolve("public/samples/cmat-solved-sample.pdf"));
  await page.getByLabel("Mock name").fill("E2E Solved Mock");
  await page.getByLabel("Duration (minutes)").fill("3");
  await page.getByRole("button", { name: /Solved paper/ }).click();
  await page.getByRole("button", { name: /Extract questions/ }).click();

  log("Solved PDF: review extraction");
  await assertVisible(page.getByRole("heading", { name: "Review the extracted paper" }), "review screen");
  const questionTextareas = page.getByLabel("Question text");
  await questionTextareas.first().waitFor();
  const count = await questionTextareas.count();
  console.log(`  extracted questions: ${count}`);
  if (count !== 15) throw new Error(`Expected 15 extracted questions, got ${count}`);
  await assertText(page.getByText("Answers mapped"), "Answers mapped", "answer mapping summary");
  await assertText(page.locator("body"), "15/15", "all answers mapped");
  await page.screenshot({ path: path.join(OUT, "02-review-solved.png"), fullPage: false });

  log("Solved PDF: edit, reorder, add and delete questions");
  const optionA = page.getByLabel("Option A text").first();
  const originalOptionA = await optionA.inputValue();
  await optionA.fill(`${originalOptionA} (edited)`);
  const answerB = page.getByRole("button", { name: "Mark option B correct" }).first();
  if ((await answerB.getAttribute("aria-pressed")) !== "true") throw new Error("Q1 answer B not detected");
  await page.getByRole("button", { name: "Mark option A correct" }).first().click();
  if ((await page.getByRole("button", { name: "Mark option A correct" }).first().getAttribute("aria-pressed")) !== "true")
    throw new Error("Correct-answer editing did not apply");
  await page.getByRole("button", { name: "Mark option B correct" }).first().click();
  const firstText = await page.getByLabel("Question text").nth(0).inputValue();
  const secondText = await page.getByLabel("Question text").nth(1).inputValue();
  await page.getByRole("button", { name: "Move question 2 up" }).click();
  if ((await page.getByLabel("Question text").nth(0).inputValue()) !== secondText)
    throw new Error("Move up did not reorder questions");
  await page.getByRole("button", { name: "Move question 1 down" }).click();
  if ((await page.getByLabel("Question text").nth(0).inputValue()) !== firstText)
    throw new Error("Move down did not restore the order");
  await page.getByRole("button", { name: "Add question", exact: true }).click();
  if ((await page.getByLabel("Question text").count()) !== 16) throw new Error("Add question did not add a row");
  await page.getByRole("button", { name: "Delete question 16" }).click();
  if ((await page.getByLabel("Question text").count()) !== 15) throw new Error("Delete question did not remove the row");
  console.log("  ✓ option, answer, reorder, add and delete controls work");
  await optionA.fill(originalOptionA);

  log("Solved PDF: edit question and continue");
  await questionTextareas.first().fill("E2E edited: If 25% of a number is 75, what is 40% of that number?");
  await page.getByRole("button", { name: /Continue to exam/ }).click();
  await assertVisible(page.getByRole("button", { name: /Start Test/ }), "exam intro");
  await page.screenshot({ path: path.join(OUT, "03-exam-intro.png"), fullPage: false });

  log("Exam: start timer and answer questions");
  await page.getByRole("button", { name: /Start Test/ }).click();
  await assertVisible(page.getByTestId("exam-timer"), "timer starts");
  const timerBefore = await page.getByTestId("exam-timer").innerText();
  await page.getByRole("radio").nth(1).click();
  await page.getByRole("button", { name: /^Next$/ }).click();
  await page.getByRole("radio").nth(0).click();
  await page.getByRole("button", { name: /^Next$/ }).click();
  await page.getByRole("button", { name: /Mark for review/ }).click();
  await page.screenshot({ path: path.join(OUT, "04-exam-question.png"), fullPage: false });

  log("Exam: persistence across refresh");
  await page.waitForTimeout(1200);
  await page.reload({ waitUntil: "networkidle" });
  await assertVisible(page.getByTestId("exam-timer"), "timer restored after refresh");
  const timerAfter = await page.getByTestId("exam-timer").innerText();
  if (timerAfter === timerBefore) throw new Error("Timer did not continue after refresh");
  await page.getByRole("button", { name: /Question 1, answered/ }).click();
  const restored = await page.getByRole("radio").nth(1).getAttribute("aria-checked");
  if (restored !== "true") throw new Error("Selected answer was not restored after refresh");
  console.log("  ✓ selected answer restored after refresh");
  await assertVisible(
    page.getByRole("button", { name: /Question 3, not answered, marked for review/ }),
    "marked state restored",
  );
  await page.screenshot({ path: path.join(OUT, "05-exam-after-refresh.png"), fullPage: false });

  log("Exam: manual submission");
  await page.locator("header").getByRole("button", { name: "Submit Test" }).click();
  const dialog = page.getByRole("dialog");
  await assertVisible(dialog, "submit confirmation dialog");
  await assertText(dialog, "Unanswered", "dialog shows unanswered count");
  await page.screenshot({ path: path.join(OUT, "06-submit-dialog.png"), fullPage: false });
  await dialog.getByRole("button", { name: "Submit Test" }).click();

  log("Solved results: score and review");
  await page.waitForURL(/\/results\//, { timeout: 30_000 });
  await assertVisible(page.getByRole("heading", { name: "Question-wise review" }), "question review");
  const scoreText = await page.getByTestId("total-score").innerText();
  console.log(`  score displayed: ${scoreText}`);
  if (scoreText.trim() !== "+8") throw new Error(`Expected score +8 for 2 correct answers, got ${scoreText}`);
  await assertText(page.locator("body"), "100%", "100% accuracy");
  await assertText(page.locator("body"), "Explanation", "explanations shown");
  await page.getByRole("button", { name: /^Correct / }).click();
  await assertText(page.locator("body"), "Question-wise review", "filter stays on results");
  await page.screenshot({ path: path.join(OUT, "07-results-solved.png"), fullPage: false });

  log("Solved results: export PDF");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Response sheet PDF/ }).click(),
  ]);
  const downloadPath = path.join(OUT, "solved-response-sheet.pdf");
  await download.saveAs(downloadPath);
  const pdfBytes = await readFile(downloadPath);
  if (pdfBytes.subarray(0, 5).toString() !== "%PDF-") throw new Error("Exported file is not a PDF");
  const { statSync } = await import("node:fs");
  const pdfSize = statSync(downloadPath).size;
  console.log(`  ✓ exported solved response sheet (${pdfSize} bytes)`);

  log("Dashboard: results and statistics");
  await page.goto(BASE, { waitUntil: "networkidle" });
  await assertText(page.locator("body"), "E2E Solved Mock", "attempt listed in history");
  await assertText(page.locator("body"), "Mocks completed", "stats visible");
  await page.screenshot({ path: path.join(OUT, "08-dashboard-with-result.png"), fullPage: true });

  log("Unsolved PDF: full flow");
  await page.goto(`${BASE}/create`, { waitUntil: "networkidle" });
  await page.locator('input[type="file"]').setInputFiles(path.resolve("public/samples/cmat-unsolved-sample.pdf"));
  await page.getByLabel("Mock name").fill("E2E Unsolved Mock");
  await page.getByLabel("Duration (minutes)").fill("3");
  await page.getByRole("button", { name: /Unsolved paper/ }).click();
  await page.getByRole("button", { name: /Extract questions/ }).click();
  await assertVisible(page.getByRole("heading", { name: "Review the extracted paper" }), "unsolved review screen");
  await assertText(page.locator("body"), "Unsolved paper — answers are not scored or guessed.", "unsolved warning");
  const unsolvedCount = await page.getByLabel("Question text").count();
  if (unsolvedCount !== 15) throw new Error(`Expected 15 unsolved questions, got ${unsolvedCount}`);
  await page.getByRole("button", { name: /Continue to exam/ }).click();
  await page.getByRole("button", { name: /Start Test/ }).click();
  await page.getByRole("radio").nth(0).click();
  await page.getByRole("button", { name: /^Next$/ }).click();
  await page.getByRole("radio").nth(2).click();
  await page.locator("header").getByRole("button", { name: "Submit Test" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Submit Test" }).click();
  await page.waitForURL(/\/results\//, { timeout: 30_000 });
  await assertText(page.locator("body"), "No score calculated", "no fabricated score");
  await assertText(page.locator("body"), "Attempted", "attempted count shown");
  await assertText(page.locator("body"), "Your responses", "response review shown");
  if (await page.getByTestId("total-score").count()) throw new Error("Unsolved result showed a score");
  console.log("  ✓ no score is fabricated for unsolved paper");
  await page.screenshot({ path: path.join(OUT, "09-results-unsolved.png"), fullPage: false });

  log("Unsolved results: export response sheet");
  const [unsolvedDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Response sheet PDF|Download PDF/ }).first().click(),
  ]);
  const unsolvedPath = path.join(OUT, "unsolved-response-sheet.pdf");
  await unsolvedDownload.saveAs(unsolvedPath);
  const unsolvedBytes = await readFile(unsolvedPath);
  if (unsolvedBytes.subarray(0, 5).toString() !== "%PDF-") throw new Error("Unsolved export is not a PDF");
  console.log("  ✓ exported unsolved response sheet");

  log("History page");
  await page.goto(`${BASE}/history`, { waitUntil: "networkidle" });
  await assertText(page.locator("body"), "Mock history", "history heading");
  await assertText(page.locator("body"), "E2E Solved Mock", "solved attempt in history");
  await assertText(page.locator("body"), "E2E Unsolved Mock", "unsolved attempt in history");
  await page.screenshot({ path: path.join(OUT, "10-history.png"), fullPage: true });

  log("Auto-submit when time expires");
  const attemptId = await page.evaluate(() => {
    const attempts = JSON.parse(localStorage.getItem("cmat.mocklab.attempts.v1") || "[]");
    const target = attempts.find((item) => item.status === "submitted");
    return target?.id ?? null;
  });
  if (!attemptId) throw new Error("No attempt found for expiry test");
  const expiredPath = await page.evaluate(() => {
    const attempts = JSON.parse(localStorage.getItem("cmat.mocklab.attempts.v1") || "[]");
    const mock = JSON.parse(localStorage.getItem("cmat.mocklab.mocks.v1") || "[]")[0];
    const attempt = {
      id: "att_expiry_test",
      mockId: mock.id,
      status: "in_progress",
      createdAt: new Date().toISOString(),
      startedAt: new Date(Date.now() - 120000).toISOString(),
      endsAt: new Date(Date.now() - 1000).toISOString(),
      submittedAt: null,
      answers: {},
      marked: {},
      visited: [],
      currentIndex: 0,
      durationSeconds: 180,
      timeTakenSeconds: null,
      submitReason: null,
      version: 1,
    };
    attempts.push(attempt);
    localStorage.setItem("cmat.mocklab.attempts.v1", JSON.stringify(attempts));
    return `/exam/${attempt.id}`;
  });
  await page.goto(`${BASE}${expiredPath}`, { waitUntil: "networkidle" });
  await page.waitForURL(/\/results\//, { timeout: 30_000 });
  await assertText(page.locator("body"), "Auto-submitted", "expired test auto-submitted");
  console.log("  ✓ timer expiry auto-submission works");

  log("Console error check");
  const meaningfulErrors = consoleErrors.filter(
    (message) =>
      !message.includes("favicon") &&
      !message.includes("Download the React DevTools") &&
      !message.includes("Warning: "),
  );
  if (meaningfulErrors.length) {
    console.log(meaningfulErrors.join("\n"));
    console.log("Failed responses:", failedResponses.join(" | "));
    throw new Error(`Browser console contained ${meaningfulErrors.length} error(s)`);
  }
  console.log("  ✓ no browser console errors");

  console.log("\nALL E2E CHECKS PASSED");
} catch (error) {
  await page.screenshot({ path: path.join(OUT, "failure.png"), fullPage: true }).catch(() => {});
  console.error("\nE2E FAILED:", error);
  console.error("URL:", page.url());
  await writeFile(path.join(OUT, "failure-url.txt"), page.url());
  process.exitCode = 1;
} finally {
  await context.close();
  await browser.close();
}
