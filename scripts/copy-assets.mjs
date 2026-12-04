// Copies browser-side assets that cannot be bundled reliably into /public.
// Runs automatically after `npm install`.
import { cp, mkdir, readdir, access } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function exists(p) {
  try {
    await access(p, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function copyIfExists(from, to) {
  if (!(await exists(from))) return false;
  await mkdir(path.dirname(to), { recursive: true });
  await cp(from, to, { recursive: true });
  return true;
}

const publicDir = path.join(root, "public");
await mkdir(publicDir, { recursive: true });

const worker = path.join(root, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs");
if (await copyIfExists(worker, path.join(publicDir, "pdf.worker.min.mjs"))) {
  console.log("✓ PDF.js worker copied");
} else {
  console.warn("! PDF.js worker not found (run npm install first)");
}

const standardFonts = path.join(root, "node_modules/pdfjs-dist/standard_fonts");
if (await copyIfExists(standardFonts, path.join(publicDir, "pdfjs/standard_fonts"))) {
  console.log("✓ PDF.js standard fonts copied");
}

// Tesseract OCR assets are optional; the app degrades gracefully without them.
const tesseractDir = path.join(publicDir, "tesseract");
const tessWorker = path.join(root, "node_modules/tesseract.js/dist/worker.min.js");
if (await copyIfExists(tessWorker, path.join(tesseractDir, "worker.min.js"))) {
  console.log("✓ Tesseract worker copied");
}

const coreDir = path.join(root, "node_modules/tesseract.js-core");
if (await exists(coreDir)) {
  await mkdir(path.join(tesseractDir, "core"), { recursive: true });
  for (const entry of await readdir(coreDir)) {
    if (!entry.endsWith(".js") && !entry.endsWith(".wasm")) continue;
    await cp(path.join(coreDir, entry), path.join(tesseractDir, "core", entry));
  }
  console.log("✓ Tesseract core copied");
}

const langCandidates = [
  path.join(root, "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"),
  path.join(root, "node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz"),
  path.join(root, "node_modules/@tesseract.js-data/eng/eng.traineddata.gz"),
];
for (const candidate of langCandidates) {
  if (await copyIfExists(candidate, path.join(publicDir, "tessdata/eng.traineddata.gz"))) {
    console.log("✓ English OCR language data copied");
    break;
  }
}

// Grab a Unicode font for PDF export if it is available on this machine.
const fontCandidates = [
  "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
  "/usr/share/fonts/noto/NotoSans-Regular.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
];
for (const candidate of fontCandidates) {
  if (await copyIfExists(candidate, path.join(publicDir, "fonts/NotoSans-Regular.ttf"))) {
    console.log("✓ Export font copied");
    break;
  }
}
