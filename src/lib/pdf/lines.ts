import type { PdfLine } from "./types";

export interface PositionedItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function normalizeText(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[\u2010-\u2015]/g, "–")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Reconstructs visual text lines from positioned PDF.js text items. Lines are
 * grouped by baseline, then items are joined left-to-right with spacing inferred
 * from the gap between glyph runs.
 */
export function groupItemsIntoLines(
  items: PositionedItem[],
  page: number,
  pageHeight: number,
): PdfLine[] {
  if (items.length === 0) return [];
  const heights = items.map((item) => item.height).filter((height) => height > 0);
  const sortedHeights = [...heights].sort((a, b) => a - b);
  const medianHeight = sortedHeights.length
    ? sortedHeights[Math.floor(sortedHeights.length / 2)]
    : 10;
  const tolerance = Math.max(2, medianHeight * 0.45);

  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PositionedItem[][] = [];

  for (const item of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].y - item.y) <= tolerance) {
      last.push(item);
    } else {
      rows.push([item]);
    }
  }

  const lines: PdfLine[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    let previousEnd: number | null = null;
    let maxHeight = 0;
    for (const item of row) {
      const value = item.str;
      if (!value) continue;
      maxHeight = Math.max(maxHeight, item.height);
      if (text) {
        const gap = previousEnd === null ? 0 : item.x - previousEnd;
        const needsSpace =
          gap > Math.max(0.8, medianHeight * 0.18) &&
          !/\s$/.test(text) &&
          !/^\s/.test(value);
        if (needsSpace) text += " ";
      }
      text += value;
      previousEnd = item.x + item.width;
    }
    const clean = normalizeText(text);
    if (clean) {
      lines.push({
        text: clean,
        page,
        y: row[0].y,
        pageHeight,
        height: maxHeight || medianHeight,
      });
    }
  }
  return lines;
}
