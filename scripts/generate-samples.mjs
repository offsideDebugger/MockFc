import { jsPDF } from "jspdf";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const questions = [
  {
    n: 1,
    text: "If 25% of a number is 75, what is 40% of the same number?",
    options: ["100", "120", "150", "180"],
    answer: "B",
    explanation: "Let the number be x. Then 0.25x = 75, so x = 300. 40% of 300 = 120.",
    inline: true,
  },
  {
    n: 2,
    text: "A shopkeeper marks an article 40% above its cost price and then allows a discount of 15% on the marked price. What is his profit percentage?",
    options: ["19%", "20%", "21%", "25%"],
    answer: "A",
    explanation: "Cost = 100. Marked price = 140. Selling price = 140 × 0.85 = 119. Profit = 19%.",
  },
  {
    n: 3,
    text: "The roots of the equation x^2 - 5x + 6 = 0 are:",
    options: ["1 and 6", "2 and 3", "-2 and -3", "3 and 5"],
    answer: "B",
    explanation: "x^2 - 5x + 6 = (x - 2)(x - 3), so the roots are 2 and 3.",
  },
  {
    n: 4,
    text: "Directions: Read the following passage and answer the question.\n\n\"The committee recommended that the new policy be implemented in phases, with a review after every quarter. It argued that a sudden overhaul would disrupt services and erode public trust.\"\n\nThe committee's recommendation is best described as:",
    options: [
      "An immediate and complete replacement of the policy",
      "A gradual implementation with periodic assessment",
      "A rejection of the proposed policy",
      "A temporary suspension of all public services",
    ],
    answer: "B",
    explanation: "The passage explicitly mentions implementation in phases and quarterly reviews.",
  },
  {
    n: 5,
    text: "Five friends P, Q, R, S and T sit in a row facing north. Q is to the immediate right of P. T is at one of the ends. R is between Q and S. Who is sitting in the middle?",
    options: ["P", "Q", "R", "S"],
    answer: "C",
    explanation: "The arrangement is P, Q, R, S, T; R occupies the middle position.",
  },
  {
    n: 6,
    text: "The average of 10 numbers is 24. If one number is removed, the average of the remaining 9 numbers becomes 25. The removed number is:",
    options: ["14", "15", "16", "18"],
    answer: "B",
    explanation: "Sum of 10 numbers = 240. Sum of remaining 9 = 225. Removed number = 15.",
  },
  {
    n: 7,
    text: "Choose the word that is most nearly opposite in meaning to the word \"FRUGAL\".",
    options: ["Thrifty", "Extravagant", "Prudent", "Economical"],
    answer: "B",
    explanation: "Frugal means economical; its opposite is extravagant.",
  },
  {
    n: 8,
    text: "A train 150 metres long crosses a pole in 9 seconds. What is its speed in km/h?",
    options: ["50", "54", "60", "66"],
    answer: "C",
    explanation: "Speed = 150/9 m/s = 16.67 m/s = 60 km/h.",
  },
  {
    n: 9,
    text: "If A : B = 2 : 3 and B : C = 4 : 5, then A : C is:",
    options: ["8 : 15", "2 : 5", "3 : 5", "8 : 12"],
    answer: "A",
    explanation: "A : B : C = 8 : 12 : 15, hence A : C = 8 : 15.",
  },
  {
    n: 10,
    text: "Which of the following is a prime number?",
    options: ["91", "87", "89", "93"],
    answer: "C",
    explanation: "89 is prime; 91 = 7 × 13, 87 = 3 × 29 and 93 = 3 × 31.",
  },
  {
    n: 11,
    text: "The Reserve Bank of India's primary objective while conducting monetary policy is to:",
    options: [
      "Maximise government tax revenue",
      "Maintain price stability while keeping in mind the objective of growth",
      "Ensure full employment in the agricultural sector",
      "Fix the exchange rate of the rupee permanently",
    ],
    answer: "B",
    explanation: "The RBI Act was amended in 2016 to mandate an inflation target while supporting growth.",
  },
  {
    n: 12,
    text: "Statement: All engineers are graduates. Some graduates are managers.\n\nConclusion I: Some engineers are managers.\nConclusion II: Some managers are graduates.\n\nWhich conclusion follows?",
    options: [
      "Only I follows",
      "Only II follows",
      "Both I and II follow",
      "Neither I nor II follows",
    ],
    answer: "B",
    explanation: "Some graduates are managers implies some managers are graduates. I is not guaranteed.",
  },
  {
    n: 13,
    text: "A sum of Rs. 8,000 is invested at 10% per annum compounded annually. What is the amount after 2 years?",
    options: ["Rs. 9,600", "Rs. 9,680", "Rs. 9,800", "Rs. 10,000"],
    answer: "B",
    explanation: "8000 × 1.1^2 = 8000 × 1.21 = Rs. 9,680.",
  },
  {
    n: 14,
    text: "In a certain code, CAT is written as DBU. How is DOG written in the same code?",
    options: ["EPH", "EPI", "FPH", "EOH"],
    answer: "A",
    explanation: "Each letter is shifted one place forward: D to E, O to P, G to H.",
  },
  {
    n: 15,
    text: "The area of a circle is 154 square centimetres. Taking pi = 22/7, its circumference is:",
    options: ["22 cm", "44 cm", "49 cm", "154 cm"],
    answer: "B",
    explanation: "pi r^2 = 154 gives r = 7. Circumference = 2 × 22/7 × 7 = 44 cm.",
  },
];

function createPdf({ solved }) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 56;
  const contentWidth = pageWidth - margin * 2;
  let y = 78;

  const ensurePage = (needed) => {
    if (y + needed > pageHeight - 62) {
      doc.addPage();
      y = 78;
    }
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("CMAT Mock Lab — Sample Mock Paper", margin, 64);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text("90 minutes · 15 questions · Marking: +4 correct, −1 incorrect", margin, 80);
  doc.setTextColor(0);
  y = 104;

  doc.setFontSize(10);
  const intro =
    "Instructions: This is a sample CMAT-style paper used to test PDF extraction. Each question has four options. Choose the best option. Do not use a calculator.";
  doc.text(doc.splitTextToSize(intro, contentWidth), margin, y);
  y += doc.splitTextToSize(intro, contentWidth).length * 13 + 14;

  for (const q of questions) {
    const questionLines = doc.splitTextToSize(`${q.n}. ${q.text}`, contentWidth);
    ensurePage(questionLines.length * 14 + 80);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(questionLines, margin, y);
    y += questionLines.length * 13.5 + 6;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    if (q.inline) {
      const line = `(A) ${q.options[0]}   (B) ${q.options[1]}   (C) ${q.options[2]}   (D) ${q.options[3]}`;
      const wrapped = doc.splitTextToSize(line, contentWidth);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 13 + 10;
    } else {
      q.options.forEach((option, index) => {
        const label = String.fromCharCode(65 + index);
        const lines = doc.splitTextToSize(`${label}. ${option}`, contentWidth - 8);
        ensurePage(lines.length * 13 + 10);
        doc.text(lines, margin + 6, y);
        y += lines.length * 13 + 2;
      });
      y += 8;
    }
    if (q.n === 4) {
      // Push later questions onto the next page to test multi-page flow.
      ensurePage(pageHeight);
    }
  }

  if (solved) {
    doc.addPage();
    y = 80;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("ANSWER KEY", margin, y);
    y += 26;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    for (const q of questions) {
      ensurePage(24);
      doc.text(`${q.n}. (${q.answer})`, margin, y);
      y += 18;
    }

    y += 16;
    ensurePage(30);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("EXPLANATIONS", margin, y);
    y += 26;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    for (const q of questions) {
      const lines = doc.splitTextToSize(`${q.n}. (${q.answer}) ${q.explanation}`, contentWidth);
      ensurePage(lines.length * 13 + 12);
      doc.text(lines, margin, y);
      y += lines.length * 13 + 7;
    }
  }

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text("CMAT MOCK LAB — SAMPLE PAPER", margin, 28);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 24, { align: "right" });
    doc.setTextColor(0);
  }

  return Buffer.from(doc.output("arraybuffer"));
}

const outDir = path.join(process.cwd(), "public/samples");
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "cmat-solved-sample.pdf"), createPdf({ solved: true }));
await writeFile(path.join(outDir, "cmat-unsolved-sample.pdf"), createPdf({ solved: false }));
console.log("Sample PDFs written to public/samples");
