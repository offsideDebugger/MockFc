import type { Attempt, MockDefinition } from "./types";
import { formatDate, formatDuration, optionLabel, safeFileStem } from "./utils";

let cachedFontBase64: string | null = null;
let fontUnavailable = false;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

async function getFontBase64(): Promise<string | null> {
  if (cachedFontBase64) return cachedFontBase64;
  if (fontUnavailable) return null;
  try {
    const response = await fetch("/fonts/NotoSans-Regular.ttf");
    if (!response.ok) throw new Error("Font missing");
    cachedFontBase64 = arrayBufferToBase64(await response.arrayBuffer());
    return cachedFontBase64;
  } catch {
    fontUnavailable = true;
    return null;
  }
}

function sanitizeForStandardFont(text: string): string {
  return text
    .replace(/[−–—]/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/×/g, "x")
    .replace(/÷/g, "/")
    .replace(/√/g, "sqrt")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/≠/g, "!=")
    .replace(/π/g, "pi")
    .replace(/°/g, " deg")
    .replace(/₹/g, "Rs. ")
    .replace(/→/g, "->")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/[^\x00-\xFF]/g, "?");
}

export async function exportResponseSheet(
  mock: MockDefinition,
  attempt: Attempt,
  options: { includeKey?: boolean } = {},
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const fontBase64 = await getFontBase64();
  if (fontBase64) {
    doc.addFileToVFS("NotoSans-Regular.ttf", fontBase64);
    doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
    doc.setFont("NotoSans", "normal");
  }

  const font = fontBase64 ? "NotoSans" : "helvetica";
  const text = (value: string) => (fontBase64 ? value : sanitizeForStandardFont(value));
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;
  let y = 44;

  const setFont = (size: number) => {
    doc.setFont(font, "normal");
    doc.setFontSize(size);
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 46) {
      doc.addPage();
      y = 48;
    }
  };

  const line = (value: string, size = 9.5, color = 60, leading = 1.45) => {
    setFont(size);
    doc.setTextColor(color);
    const wrapped = doc.splitTextToSize(text(value), contentWidth);
    ensureSpace(wrapped.length * size * leading + 4);
    doc.text(wrapped, margin, y);
    y += wrapped.length * size * leading;
  };

  // Header
  setFont(8);
  doc.setTextColor(120);
  doc.text("CMAT MOCK LAB  ·  RESPONSE SHEET", margin, y);
  y += 20;
  setFont(18);
  doc.setTextColor(20);
  const titleLines = doc.splitTextToSize(text(mock.name), contentWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 22 + 4;

  setFont(9);
  doc.setTextColor(110);
  const attemptedOn = attempt.submittedAt ? formatDate(attempt.submittedAt) : formatDate(attempt.createdAt);
  doc.text(
    text(
      `${attemptedOn}   ·   Time taken: ${formatDuration(attempt.timeTakenSeconds)}   ·   ${
        mock.hasAnswerKey ? "Solved paper" : "Unsolved paper"
      }`,
    ),
    margin,
    y,
  );
  y += 14;

  doc.setDrawColor(225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 18;

  const answered = mock.questions.filter((question) => attempt.answers[question.id] != null).length;
  const unanswered = mock.questions.length - answered;

  setFont(10);
  doc.setTextColor(35);
  doc.text(text(`Questions: ${mock.questions.length}`), margin, y);
  doc.text(text(`Attempted: ${answered}`), margin + 150, y);
  doc.text(text(`Unanswered: ${unanswered}`), margin + 290, y);
  y += 16;

  setFont(9);
  doc.setTextColor(100);
  if (mock.hasAnswerKey) {
    doc.text(text("Answer key available. Correct answers are included for reference."), margin, y);
  } else {
    doc.text(text("No answer key was provided. This sheet is intended for manual evaluation."), margin, y);
  }
  y += 22;

  for (let index = 0; index < mock.questions.length; index += 1) {
    const question = mock.questions[index];
    const selected = attempt.answers[question.id];
    ensureSpace(70);

    setFont(9.5);
    doc.setTextColor(120);
    doc.text(`Q${index + 1}`, margin, y);
    y += 14;

    setFont(10);
    doc.setTextColor(30);
    const questionLines = doc.splitTextToSize(text(question.text), contentWidth);
    ensureSpace(questionLines.length * 14 + 40);
    doc.text(questionLines, margin, y);
    y += questionLines.length * 14 + 6;

    setFont(9.5);
    if (selected == null) {
      doc.setTextColor(170, 40, 40);
      doc.text("UNANSWERED", margin + 12, y);
      y += 14;
    } else {
      doc.setTextColor(35);
      const answerText = `${optionLabel(selected)}. ${question.options[selected] ?? ""}`;
      const answerLines = doc.splitTextToSize(text(answerText), contentWidth - 96);
      ensureSpace(answerLines.length * 13 + 6);
      doc.setTextColor(110);
      doc.text("Your answer:", margin + 12, y);
      doc.setTextColor(35);
      doc.text(answerLines, margin + 82, y);
      y += Math.max(14, answerLines.length * 13);
    }

    if (options.includeKey && question.correctAnswer != null) {
      setFont(9);
      doc.setTextColor(20, 110, 70);
      doc.text(
        text(`Correct answer: ${optionLabel(question.correctAnswer)}. ${question.options[question.correctAnswer] ?? ""}`),
        margin + 12,
        y,
      );
      y += 13;
    }
    if (options.includeKey && question.explanation) {
      setFont(8.5);
      doc.setTextColor(100);
      const explanationLines = doc.splitTextToSize(text(question.explanation), contentWidth - 96);
      ensureSpace(explanationLines.length * 11 + 4);
      doc.text(explanationLines, margin + 12, y);
      y += explanationLines.length * 11;
    }

    y += 8;
    doc.setDrawColor(238);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  }

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    setFont(8);
    doc.setTextColor(150);
    doc.text(
      text(`CMAT Mock Lab  ·  ${formatDate(attempt.submittedAt ?? attempt.createdAt)}`),
      margin,
      pageHeight - 24,
    );
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 24, { align: "right" });
  }

  doc.save(`${safeFileStem(mock.name)}-response-sheet.pdf`);
}
