import type { PdfLine } from "./types";
import { groupItemsIntoLines, type PositionedItem } from "./lines";

export interface PdfExtraction {
  lines: PdfLine[];
  pageCount: number;
  scannedPages: number[];
  pageTextLengths: number[];
  warnings: string[];
}

export interface ExtractionProgress {
  stage: "reading" | "ocr" | "done";
  current: number;
  total: number;
  message: string;
}

const LOW_TEXT_THRESHOLD = 30;

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

function describePdfError(error: unknown): string {
  const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
  const message = error instanceof Error ? error.message : String(error);
  if (name === "PasswordException") {
    return "This PDF is password-protected. Please upload an unlocked copy.";
  }
  if (name === "InvalidPDFException" || /invalid pdf/i.test(message)) {
    return "This file does not appear to be a valid PDF. Try re-saving or re-downloading it.";
  }
  if (/missing pdf/i.test(message)) {
    return "The PDF could not be opened. It may be damaged or incomplete.";
  }
  return `Could not read the PDF: ${message || "unknown error"}`;
}

export async function extractPdf(
  file: File,
  onProgress?: (progress: ExtractionProgress) => void,
): Promise<PdfExtraction> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  onProgress?.({ stage: "reading", current: 0, total: 1, message: "Opening PDF…" });

  let document;
  try {
    document = await pdfjs.getDocument({
      data,
      isEvalSupported: false,
      standardFontDataUrl: "/pdfjs/standard_fonts/",
    }).promise;
  } catch (error) {
    throw new Error(describePdfError(error));
  }

  const lines: PdfLine[] = [];
  const scannedPages: number[] = [];
  const pageTextLengths: number[] = [];
  const warnings: string[] = [];
  const pageCount = document.numPages;

  try {
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      onProgress?.({
        stage: "reading",
        current: pageNumber,
        total: document.numPages,
        message: `Reading page ${pageNumber} of ${pageCount}…`,
      });
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: PositionedItem[] = [];

      for (const raw of content.items) {
        if (!("str" in raw)) continue;
        const item = raw as {
          str: string;
          transform: number[];
          width: number;
          height: number;
        };
        if (!item.str || !item.transform) continue;
        items.push({
          str: item.str,
          x: item.transform[4],
          y: item.transform[5],
          width: item.width ?? 0,
          height: Math.abs(item.height) || Math.abs(item.transform[3]) || 10,
        });
      }

      const pageLines = groupItemsIntoLines(items, pageNumber, viewport.height);
      const pageLength = pageLines.reduce((sum, line) => sum + line.text.length, 0);
      pageTextLengths.push(pageLength);
      if (pageLength < LOW_TEXT_THRESHOLD) scannedPages.push(pageNumber);
      lines.push(...pageLines);
      page.cleanup();
    }
  } catch (error) {
    throw new Error(describePdfError(error));
  } finally {
    await document.destroy().catch(() => undefined);
  }

  if (scannedPages.length === lines.length || (scannedPages.length > 0 && lines.length === 0)) {
    warnings.push(
      "This PDF appears to contain scanned pages. Use the OCR option below to read it, or upload a text-based PDF.",
    );
  } else if (scannedPages.length > 0) {
    warnings.push(
      `${scannedPages.length} page${scannedPages.length === 1 ? " appears" : "s appear"} to be scanned or image-only. Run OCR for those pages to avoid missing questions.`,
    );
  }

  onProgress?.({ stage: "done", current: pageCount, total: pageCount, message: "Text extracted." });
  return { lines, pageCount, scannedPages, pageTextLengths, warnings };
}

/**
 * Renders selected pages and runs Tesseract locally (worker, core and language
 * data are served from /public). This is intentionally lazy-loaded.
 */
export async function ocrPdfPages(
  file: File,
  pages: number[],
  onProgress?: (progress: ExtractionProgress) => void,
): Promise<{ lines: PdfLine[]; warnings: string[] }> {
  if (pages.length === 0) return { lines: [], warnings: [] };

  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  let document;
  try {
    document = await pdfjs.getDocument({
      data,
      isEvalSupported: false,
      standardFontDataUrl: "/pdfjs/standard_fonts/",
    }).promise;
  } catch (error) {
    throw new Error(describePdfError(error));
  }

  const { createWorker } = await import("tesseract.js");
  const warnings: string[] = [];
  const result: PdfLine[] = [];

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    onProgress?.({
      stage: "ocr",
      current: 0,
      total: pages.length,
      message: "Loading local OCR engine…",
    });
    worker = await createWorker("eng", 1, {
      workerPath: "/tesseract/worker.min.js",
      corePath: "/tesseract/core",
      langPath: "/tessdata",
      gzip: true,
      logger: (message) => {
        if (message.status === "recognizing text") {
          onProgress?.({
            stage: "ocr",
            current: 0,
            total: pages.length,
            message: "Recognising text with OCR…",
          });
        }
      },
    });
    await worker.setParameters({ preserve_interword_spaces: "1" });

    for (let index = 0; index < pages.length; index += 1) {
      const pageNumber = pages[index];
      onProgress?.({
        stage: "ocr",
        current: index,
        total: pages.length,
        message: `Running OCR on page ${pageNumber} (${index + 1} of ${pages.length})…`,
      });
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 3 });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas is not available in this browser.");
      await page.render({ canvasContext: context, viewport }).promise;
      const { data: recognized } = await worker.recognize(canvas);
      const text = recognized.text.replace(/\r/g, "");
      const textLines = text
        .split("\n")
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      textLines.forEach((line, lineIndex) => {
        result.push({
          text: line,
          page: pageNumber,
          // OCR lines are placed in the middle zone so header/footer cleanup
          // cannot delete genuine content.
          y: viewport.height / 2,
          pageHeight: viewport.height,
          height: 12,
        });
      });
      if (textLines.length === 0) {
        warnings.push(`OCR could not find any text on page ${pageNumber}.`);
      }
      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
    }
    onProgress?.({
      stage: "done",
      current: pages.length,
      total: pages.length,
      message: "OCR complete.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `OCR failed: ${message}. The OCR assets may be unavailable. You can still review and add questions manually.`,
    );
  } finally {
    await worker?.terminate().catch(() => undefined);
    await document.destroy().catch(() => undefined);
  }

  return { lines: result, warnings };
}

export function mergeOcrLines(
  textLines: PdfLine[],
  ocrLines: PdfLine[],
  ocrPages: number[],
): PdfLine[] {
  const pageSet = new Set(ocrPages);
  return [...textLines.filter((line) => !pageSet.has(line.page)), ...ocrLines].sort(
    (a, b) => a.page - b.page || b.y - a.y,
  );
}
