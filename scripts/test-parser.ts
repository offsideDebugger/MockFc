import { readFile } from "node:fs/promises";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { groupItemsIntoLines } from "../src/lib/pdf/lines.ts";
import { parsePaper, removeHeadersAndFooters } from "../src/lib/pdf/parser.ts";
import type { PdfLine } from "../src/lib/pdf/types.ts";

async function extractLines(filePath: string): Promise<{ lines: PdfLine[]; pages: number }> {
  const data = new Uint8Array(await readFile(filePath));
  const doc = await getDocument({
    data,
    isEvalSupported: false,
    standardFontDataUrl: `${path.resolve("public/pdfjs/standard_fonts")}/`,
  }).promise;
  const lines: PdfLine[] = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = [];
    for (const raw of content.items) {
      if (!("str" in raw)) continue;
      const item = raw as { str: string; transform: number[]; width: number; height: number };
      if (!item.str || !item.transform) continue;
      items.push({
        str: item.str,
        x: item.transform[4],
        y: item.transform[5],
        width: item.width ?? 0,
        height: Math.abs(item.height) || Math.abs(item.transform[3]) || 10,
      });
    }
    lines.push(...groupItemsIntoLines(items, pageNumber, viewport.height));
  }
  return { lines, pages: doc.numPages };
}

let failures = 0;

function check(condition: boolean, message: string): void {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    failures += 1;
  }
}

function line(text: string, page = 1, y = 800): PdfLine {
  return { text, page, y, pageHeight: 1000, height: 10 };
}

// ---------------------------------------------------------------------------
// Real sample PDFs
// ---------------------------------------------------------------------------
const samples = [
  ["solved", "public/samples/cmat-solved-sample.pdf", true],
  ["unsolved", "public/samples/cmat-unsolved-sample.pdf", false],
] as const;

for (const [label, file, hasAnswerKey] of samples) {
  const { lines, pages } = await extractLines(path.resolve(file));
  const cleaned = removeHeadersAndFooters(lines);
  const result = parsePaper(lines, { hasAnswerKey });
  console.log(`\n=== ${label} (${pages} pages, ${lines.length} lines) ===`);
  console.log(
    `questions=${result.questions.length} mapped=${result.mappedAnswers} key=${result.answerKeyDetected}/${result.answerKeyConfidence} headersRemoved=${cleaned.removed}`,
  );
  console.log("warnings:", result.warnings);

  check(result.questions.length === 15, `${label}: expected 15 questions, got ${result.questions.length}`);
  check(
    result.questions.every((question) => question.options.filter(Boolean).length === 4),
    `${label}: all questions should have four options`,
  );

  if (hasAnswerKey) {
    check(result.mappedAnswers === 15, `${label}: expected 15 mapped answers, got ${result.mappedAnswers}`);
    check(
      result.questions.every((question) => question.correctAnswer !== null),
      `${label}: all answers should be mapped`,
    );
    check(result.questions.find((question) => question.number === 3)?.correctAnswer === 1, `${label}: Q3 should be B`);
    check(
      Boolean(result.questions.find((question) => question.number === 12)?.explanation?.includes("managers are graduates")),
      `${label}: explanation for Q12 should be extracted`,
    );
  } else {
    check(
      result.questions.every((question) => question.correctAnswer === null),
      `${label}: unsolved paper must not contain answers`,
    );
  }
}

// ---------------------------------------------------------------------------
// Synthetic edge cases
// ---------------------------------------------------------------------------
console.log("\n=== synthetic parser cases ===");

{
  const lines = [
    line("1. What is 1 + 1?"),
    line("(A) 1   (B) 2   (C) 3   (D) 4"),
    line("2. What is 2 + 2?"),
    line("A. 2"),
    line("B. 3"),
    line("C. 4"),
    line("D. 5"),
    line("ANSWER KEY"),
    line("1. B"),
    line("2. C"),
  ];
  const result = parsePaper(lines, { hasAnswerKey: true });
  check(result.questions.length === 2, "inline: expected 2 questions");
  check(result.questions[0]?.correctAnswer === 1, "inline: Q1 answer B");
  check(result.questions[1]?.correctAnswer === 2, "inline: Q2 answer C");
  check(result.questions[0]?.options[1] === "2", "inline: options parsed on one line");
  check(result.answerKeyConfidence === "high", "inline: key confidence high");
}

{
  const lines = [
    line("1. First question?"),
    line("A. one"),
    line("B. two"),
    line("C. three"),
    line("D. four"),
    line("2. Second question?"),
    line("A. one"),
    line("B. two"),
    line("C. three"),
    line("D. four"),
    line("3. Third question?"),
    line("A. one"),
    line("B. two"),
    line("C. three"),
    line("D. four"),
    line("ANSWER KEY"),
    line("1 2 3"),
    line("B C A"),
  ];
  const result = parsePaper(lines, { hasAnswerKey: true });
  check(result.questions.length === 3, "table: expected 3 questions");
  check(result.questions.map((q) => q.correctAnswer).join(",") === "1,2,0", "table: answers B,C,A");
  check(result.mappedAnswers === 3, "table: all answers mapped");
}

{
  const lines = [
    line("1. First question?"),
    line("A. one"),
    line("B. two"),
    line("C. three"),
    line("D. four"),
    line("2. Second question?"),
    line("A. one"),
    line("B. two"),
    line("C. three"),
    line("D. four"),
    line("ANSWER KEY"),
    line("1. B"),
    line("1. C"),
    line("2. A"),
  ];
  const result = parsePaper(lines, { hasAnswerKey: true });
  check(result.questions[0]?.correctAnswer === null, "conflict: ambiguous answer must stay null");
  check(
    result.questions[0]?.warnings.some((warning) => warning.toLowerCase().includes("conflicting")),
    "conflict: warning should be shown",
  );
  check(result.questions[1]?.correctAnswer === 0, "conflict: unaffected answer should map");
  check(result.warnings.some((warning) => warning.includes("Conflicting")), "conflict: global warning");
}

{
  const raw = [
    line("CMAT MOCK LAB — SAMPLE PAPER", 1, 960),
    line("CMAT MOCK LAB — SAMPLE PAPER", 2, 960),
    line("CMAT MOCK LAB — SAMPLE PAPER", 3, 960),
    line("Page 1 of 3", 1, 20),
    line("Page 2 of 3", 2, 20),
    line("Page 3 of 3", 3, 20),
    line("1. A real question?", 1, 700),
    line("A. one", 1, 680),
    line("B. two", 1, 660),
    line("C. three", 1, 640),
    line("D. four", 1, 620),
    line("2. Another question?", 2, 700),
    line("A. one", 2, 680),
    line("B. two", 2, 660),
    line("C. three", 2, 640),
    line("D. four", 2, 620),
    line("3. Third question?", 3, 700),
    line("A. one", 3, 680),
    line("B. two", 3, 660),
    line("C. three", 3, 640),
    line("D. four", 3, 620),
  ];
  const cleaned = removeHeadersAndFooters(raw);
  const result = parsePaper(raw, { hasAnswerKey: false });
  check(cleaned.removed >= 6, `headers: expected repeated headers removed, removed ${cleaned.removed}`);
  check(result.questions.length === 3, `headers: expected 3 questions, got ${result.questions.length}`);
}

{
  const lines = [
    line("1. Which value is shown below?"),
    line("2.5 kg is equal to 2500 g."),
    line("A. 2.5 kg"),
    line("B. 25 kg"),
    line("C. 250 kg"),
    line("D. 2500 kg"),
    line("2. What is the next value?"),
    line("A. 1"),
    line("B. 2"),
    line("C. 3"),
    line("D. 4"),
  ];
  const result = parsePaper(lines, { hasAnswerKey: false });
  check(result.questions.length === 2, `decimal: expected 2 questions, got ${result.questions.length}`);
  check(result.questions[0]?.text.includes("2.5 kg is equal"), "decimal: decimal line belongs to Q1");
}

{
  const lines = [
    line("1. This question starts on page one and continues.", 1, 100),
    line("A. first option", 2, 800),
    line("B. second option", 2, 780),
    line("C. third option", 2, 760),
    line("D. fourth option", 2, 740),
    line("2. Second question?", 2, 700),
    line("A. one", 2, 680),
    line("B. two", 2, 660),
    line("C. three", 2, 640),
    line("D. four", 2, 620),
  ];
  const result = parsePaper(lines, { hasAnswerKey: false });
  check(result.questions.length === 2, "cross-page: expected 2 questions");
  check(result.questions[0]?.page === 1, "cross-page: question page recorded");
  check(result.questions[0]?.options.filter(Boolean).length === 4, "cross-page: options from next page");
  check(result.questions[0]?.text.includes("page one"), "cross-page: question text preserved");
}

{
  const lines = [
    line("Q1. What is the capital of India?"),
    line("(A) Mumbai"),
    line("(B) New Delhi"),
    line("(C) Chennai"),
    line("(D) Kolkata"),
    line("Ans: (B)"),
    line("Q2. What is 10 divided by 2?"),
    line("(A) 2"),
    line("(B) 4"),
    line("(C) 5"),
    line("(D) 10"),
  ];
  const solved = parsePaper(lines, { hasAnswerKey: true });
  check(solved.questions.length === 2, "Q prefix: expected 2 questions");
  check(solved.questions[0]?.correctAnswer === 1, "Q prefix: inline answer detected");
  const unsolved = parsePaper(lines, { hasAnswerKey: false });
  check(unsolved.questions.every((question) => question.correctAnswer === null), "unsolved: inline answer must be ignored");
}

{
  const lines = [
    line("1. Entrepreneurs are called as 'agents of change', because-"),
    line("A They introduce innovation and modernization."),
    line("B They avoid risk."),
    line("C They follow global trends."),
    line("D They follow government policies."),
    line("2. Which of the following is a source of long-term finance?"),
    line("A Commercial paper"),
    line("B Equity shares"),
    line("C Trade credit"),
    line("D Factoring"),
  ];
  const result = parsePaper(lines, { hasAnswerKey: false });
  check(result.questions.length === 2, "bare labels: expected 2 questions");
  check(
    result.questions[0]?.options.join("|") ===
      "They introduce innovation and modernization.|They avoid risk.|They follow global trends.|They follow government policies.",
    "bare labels: options without punctuation parsed",
  );
  check(result.questions[0]?.text.includes("agents of change"), "bare labels: question text preserved");
  check(
    result.questions[0]?.options.every((option) => !option.startsWith("A ")),
    "bare labels: label letters are not left in the option text",
  );
  check(result.questions[1]?.options[1] === "Equity shares", "bare labels: second question parsed");
}

{
  const lines = [
    line("1. Choose the correct alternative."),
    line("A Alpha B Beta C Gamma D Delta"),
    line("2. Choose another alternative."),
    line("A One B Two C Three D Four"),
  ];
  const result = parsePaper(lines, { hasAnswerKey: false });
  check(result.questions.length === 2, "inline bare labels: expected 2 questions");
  check(
    result.questions[0]?.options.join("|") === "Alpha|Beta|Gamma|Delta",
    "inline bare labels: options on one line parsed",
  );
  check(
    result.questions[1]?.options.join("|") === "One|Two|Three|Four",
    "inline bare labels: second question parsed",
  );
}

{
  const lines = [
    line("1. A person walks 5 km north. How far is the person from the start?"),
    line("The path is a straight line."),
    line("2. What is the capital of India?"),
    line("A. Mumbai"),
    line("B. New Delhi"),
    line("C. Chennai"),
    line("D. Kolkata"),
  ];
  const result = parsePaper(lines, { hasAnswerKey: false });
  check(result.questions.length === 2, "prose A: expected 2 questions");
  check(
    result.questions[0]?.text.includes("A person walks") &&
      result.questions[0]?.options.every((option) => option === ""),
    "prose A: a lone prose line is not treated as an option set",
  );
  check(result.questions[1]?.options[1] === "New Delhi", "prose A: following question still parses");
}

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nAll parser tests passed.");
