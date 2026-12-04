import { jsPDF } from "jspdf";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const tempDir = await mkdtemp(path.join(os.tmpdir(), "cmat-scanned-"));
const sourcePdf = path.join(tempDir, "source.pdf");
const prefix = path.join(tempDir, "page");

const source = new jsPDF({ unit: "pt", format: "a4" });
source.setFont("helvetica", "bold");
source.setFontSize(16);
source.text("CMAT Mock Lab - Scanned Sample", 56, 70);
source.setFont("helvetica", "normal");
source.setFontSize(12);
source.text("This page is intentionally an image, to test OCR.", 56, 94);
source.setFontSize(13);
source.text("1. What is 15% of 200?", 56, 150);
source.setFontSize(12);
source.text("(A) 20   (B) 25   (C) 30   (D) 35", 72, 176);
source.text("2. If x + 7 = 12, what is the value of x?", 56, 230);
source.text("(A) 3   (B) 4   (C) 5   (D) 6", 72, 256);
await writeFile(sourcePdf, Buffer.from(source.output("arraybuffer")));

execFileSync("pdftoppm", ["-png", "-r", "200", "-singlefile", sourcePdf, prefix]);
const png = await readFile(`${prefix}.png`);
const dataUrl = `data:image/png;base64,${png.toString("base64")}`;

const scanned = new jsPDF({ unit: "pt", format: "a4" });
scanned.addImage(dataUrl, "PNG", 0, 0, 595.28, 841.89);
await mkdir(path.join(process.cwd(), "public/samples"), { recursive: true });
await writeFile(
  path.join(process.cwd(), "public/samples/cmat-scanned-sample.pdf"),
  Buffer.from(scanned.output("arraybuffer")),
);
await rm(tempDir, { recursive: true, force: true });
console.log("Scanned OCR sample written to public/samples/cmat-scanned-sample.pdf");
