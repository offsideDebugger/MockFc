"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Download,
  FileQuestion,
  FileText,
  Loader2,
  Plus,
  ScanText,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { QuestionEditor } from "@/components/question-editor";
import { Alert, Badge, Button, Card, Field, Input, ProgressBar, Spinner } from "@/components/ui";
import { parsePaper, type ParseResult } from "@/lib/pdf/parser";
import {
  extractPdf,
  mergeOcrLines,
  ocrPdfPages,
  type ExtractionProgress,
  type PdfExtraction,
} from "@/lib/pdf/extract";
import type { ExtractionSummary, MockDefinition, Question } from "@/lib/types";
import { createAttempt, saveAttempt, saveMock, StorageError } from "@/lib/storage";
import { cn, createId, pluralize } from "@/lib/utils";

type Stage = "setup" | "processing" | "review";
type Mode = "solved" | "unsolved";

interface ReviewMeta {
  fileName: string;
  pageCount: number;
  scannedPageCount: number;
  usedOcr: boolean;
  answeredQuestions: number;
  answerKeyDetected: boolean;
  answerKeyConfidence: ExtractionSummary["answerKeyConfidence"];
  removedHeaderLines: number;
  warnings: string[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function listQuestionNumbers(numbers: number[], limit = 8): string {
  const shown = numbers.slice(0, limit).map((number) => `Q${number}`);
  if (numbers.length > limit) shown.push(`+${numbers.length - limit} more`);
  return shown.join(", ");
}

function nameFromFile(fileName: string): string {
  return (
    fileName
      .replace(/\.pdf$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "CMAT Mock"
  );
}

function toMeta(parsed: ParseResult, extraction: PdfExtraction, usedOcr: boolean): ReviewMeta {
  return {
    fileName: "",
    pageCount: extraction.pageCount,
    scannedPageCount: extraction.scannedPages.length,
    usedOcr,
    answeredQuestions: parsed.questions.filter((question) => question.correctAnswer !== null).length,
    answerKeyDetected: parsed.answerKeyDetected,
    answerKeyConfidence: parsed.answerKeyConfidence,
    removedHeaderLines: parsed.removedHeaderLines,
    warnings: [...extraction.warnings, ...parsed.warnings],
  };
}

export default function CreateMockPage() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<Stage>("setup");
  const [mode, setMode] = useState<Mode>("solved");
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [durationInput, setDurationInput] = useState("180");
  const [dragActive, setDragActive] = useState(false);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [meta, setMeta] = useState<ReviewMeta | null>(null);
  const [extraction, setExtraction] = useState<PdfExtraction | null>(null);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [progress, setProgress] = useState<ExtractionProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [highlightedQuestion, setHighlightedQuestion] = useState<string | null>(null);

  const duration = Number.parseInt(durationInput, 10);

  const invalidQuestions = useMemo(
    () =>
      questions.filter(
        (question) =>
          !question.text.trim() || question.options.filter((option) => option.trim()).length !== 4,
      ),
    [questions],
  );
  const missingAnswers = useMemo(
    () => questions.filter((question) => question.correctAnswer === null).length,
    [questions],
  );
  const invalidNumbers = useMemo(() => {
    const invalidIds = new Set(invalidQuestions.map((question) => question.id));
    return questions.flatMap((question, index) => (invalidIds.has(question.id) ? [index + 1] : []));
  }, [invalidQuestions, questions]);
  const missingAnswerNumbers = useMemo(
    () => questions.flatMap((question, index) => (question.correctAnswer === null ? [index + 1] : [])),
    [questions],
  );
  const questionIssues = useMemo(
    () =>
      questions.flatMap((question, index) => {
        const warnings = new Set(
          question.warnings.filter(
            (warning) =>
              warning !== "Question text is empty." &&
              !/options? (?:were|are) (?:extracted|found)/i.test(warning),
          ),
        );
        if (!question.text.trim()) warnings.add("Question text is empty.");
        const filledOptions = question.options.filter((option) => option.trim()).length;
        if (filledOptions !== 4) warnings.add(`Only ${filledOptions} of 4 options are filled.`);
        if (mode === "solved" && question.correctAnswer === null) {
          warnings.add("No correct answer set — this question will not be scored.");
        }
        return warnings.size > 0
          ? [{ id: question.id, number: index + 1, warnings: [...warnings] }]
          : [];
      }),
    [questions, mode],
  );
  const issuesById = useMemo(
    () => new Map(questionIssues.map((issue) => [issue.id, issue.warnings])),
    [questionIssues],
  );
  const answeredCount = questions.length - missingAnswers;

  function chooseFile(nextFile: File | null) {
    setError(null);
    setValidationMessage(null);
    if (!nextFile) {
      setFile(null);
      return;
    }
    if (!/\.pdf$/i.test(nextFile.name) && nextFile.type !== "application/pdf") {
      setError("Please choose a PDF file.");
      return;
    }
    if (nextFile.size > 120 * 1024 * 1024) {
      setError("That PDF is larger than 120 MB. Please use a smaller file.");
      return;
    }
    setFile(nextFile);
    if (!nameTouched) setName(nameFromFile(nextFile.name));
  }

  function resetToSetup() {
    if (questions.length > 0 && stage === "review") {
      const confirmed = window.confirm(
        "Return to setup and discard the extracted questions? Your PDF can be processed again.",
      );
      if (!confirmed) return;
    }
    setStage("setup");
    setQuestions([]);
    setMeta(null);
    setExtraction(null);
    setParseWarnings([]);
    setError(null);
    setOcrNotice(null);
    setValidationMessage(null);
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleExtract(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setValidationMessage(null);
    if (!file) {
      setError("Upload a PDF question paper first.");
      return;
    }
    if (!name.trim()) {
      setError("Give this mock a name.");
      return;
    }
    if (!Number.isFinite(duration) || duration < 1 || duration > 600) {
      setError("Duration must be between 1 and 600 minutes.");
      return;
    }

    setStage("processing");
    setProgress({ stage: "reading", current: 0, total: 1, message: "Preparing PDF…" });
    try {
      const extracted = await extractPdf(file, setProgress);
      setExtraction(extracted);
      setProgress({ stage: "reading", current: 1, total: 1, message: "Parsing questions…" });
      const parsed = parsePaper(extracted.lines, { hasAnswerKey: mode === "solved" });
      setQuestions(parsed.questions);
      setParseWarnings(parsed.warnings);
      setMeta({ ...toMeta(parsed, extracted, false), fileName: file.name });
      setStage("review");
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The PDF could not be processed.");
      setStage("setup");
    }
  }

  async function runOcr() {
    if (!file || !extraction || extraction.scannedPages.length === 0) return;
    setOcrBusy(true);
    setError(null);
    setOcrNotice(null);
    const pages = [...extraction.scannedPages];
    try {
      const { lines: ocrLines, warnings } = await ocrPdfPages(file, pages, setProgress);
      const merged = mergeOcrLines(extraction.lines, ocrLines, pages);
      const nextExtraction: PdfExtraction = {
        ...extraction,
        lines: merged,
        scannedPages: [],
        warnings: [...extraction.warnings, ...warnings],
      };
      const parsed = parsePaper(merged, { hasAnswerKey: mode === "solved" });
      setExtraction(nextExtraction);
      setQuestions(parsed.questions);
      setParseWarnings(parsed.warnings);
      setMeta((previous) => ({
        ...toMeta(parsed, nextExtraction, true),
        fileName: previous?.fileName ?? file.name,
      }));
      setOcrNotice(
        `OCR finished on ${pluralize(pages.length, "page")}. Review the text carefully — OCR can misread symbols and mathematical notation.`,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "OCR failed.");
    } finally {
      setOcrBusy(false);
    }
  }

  function updateQuestion(nextQuestion: Question) {
    setQuestions((previous) =>
      previous.map((question) => (question.id === nextQuestion.id ? nextQuestion : question)),
    );
  }

  function deleteQuestion(id: string) {
    const target = questions.find((question) => question.id === id);
    const confirmed = window.confirm(
      `Delete question ${questions.findIndex((question) => question.id === id) + 1}${
        target?.text ? ` (“${target.text.slice(0, 50)}…”)?` : "?"
      }`,
    );
    if (!confirmed) return;
    setQuestions((previous) => previous.filter((question) => question.id !== id));
  }

  function moveQuestion(index: number, direction: -1 | 1) {
    setQuestions((previous) => {
      const next = [...previous];
      const target = index + direction;
      if (target < 0 || target >= next.length) return previous;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function addQuestion() {
    const maxNumber = questions.reduce((max, question) => Math.max(max, question.number), 0);
    const question: Question = {
      id: createId("q"),
      number: maxNumber + 1,
      text: "",
      options: ["", "", "", ""],
      correctAnswer: null,
      explanation: null,
      warnings: [],
      page: null,
      source: "manual",
    };
    setQuestions((previous) => [...previous, question]);
    setTimeout(() => {
      document
        .getElementById(`question-${question.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 40);
  }

  function focusQuestion(id: string) {
    const element = document.getElementById(`question-${id}`);
    if (element) element.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlightedQuestion(id);
    window.setTimeout(() => {
      setHighlightedQuestion((current) => (current === id ? null : current));
    }, 2200);
  }

  async function proceedToExam() {
    setValidationMessage(null);
    setError(null);
    if (!name.trim()) {
      setValidationMessage("Give the mock a name before continuing.");
      return;
    }
    if (!Number.isFinite(duration) || duration < 1 || duration > 600) {
      setValidationMessage("Set a duration between 1 and 600 minutes.");
      return;
    }
    if (questions.length === 0) {
      setValidationMessage("Add at least one question before continuing.");
      return;
    }
    if (invalidQuestions.length > 0) {
      setValidationMessage(
        `${pluralize(invalidQuestions.length, "question")} still ${
          invalidQuestions.length === 1 ? "has" : "have"
        } empty text or fewer than four options: ${listQuestionNumbers(invalidNumbers)}. Complete them before starting.`,
      );
      return;
    }
    if (mode === "solved" && missingAnswers > 0) {
      const confirmed = window.confirm(
        `${pluralize(missingAnswers, "question")} ${
          missingAnswers === 1 ? "has" : "have"
        } no correct answer and will be excluded from scoring (${listQuestionNumbers(
          missingAnswerNumbers,
        )}). Continue?`,
      );
      if (!confirmed) return;
    }

    setSaving(true);
    try {
      const survey: ExtractionSummary = {
        pageCount: meta?.pageCount ?? 0,
        usedOcr: meta?.usedOcr ?? false,
        scannedPageCount: meta?.scannedPageCount ?? 0,
        answerKeyDetected: meta?.answerKeyDetected ?? false,
        answerKeyConfidence: meta?.answerKeyConfidence ?? "none",
        mappedAnswers: questions.filter((question) => question.correctAnswer !== null).length,
        removedHeaderLines: meta?.removedHeaderLines ?? 0,
        warnings: Array.from(new Set([...(meta?.warnings ?? []), ...parseWarnings])),
      };
      const mock: MockDefinition = {
        id: createId("mock"),
        name: name.trim(),
        durationMinutes: duration,
        hasAnswerKey: mode === "solved",
        createdAt: new Date().toISOString(),
        questions: questions.map((question) => ({
          ...question,
          text: question.text.trim(),
          options: question.options.map((option) => option.trim()),
          explanation: question.explanation?.trim() || null,
        })),
        sourceFileName: file?.name ?? null,
        extraction: survey,
      };
      saveMock(mock);
      const attempt = createAttempt(mock);
      saveAttempt(attempt);
      router.push(`/exam/${attempt.id}`);
    } catch (caught) {
      if (caught instanceof StorageError) setError(caught.message);
      else setError(caught instanceof Error ? caught.message : "Could not save the mock.");
      setSaving(false);
    }
  }

  if (stage === "processing") {
    return (
      <div className="flex min-h-screen flex-col">
        <div className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex h-16 w-full max-w-3xl items-center px-4 sm:px-6">
            <Brand />
          </div>
        </div>
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-12">
          <Card className="p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50">
                <Loader2 className="h-5 w-5 animate-spin text-zinc-700" aria-hidden />
              </span>
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-zinc-900">Reading your paper</h1>
                <p className="text-sm text-zinc-500">Everything is processed locally in this browser.</p>
              </div>
            </div>
            <div className="mt-6 space-y-2">
              <ProgressBar
                value={
                  progress && progress.total > 0
                    ? (Math.max(1, progress.current) / progress.total) * 100
                    : 5
                }
              />
              <div className="flex items-center justify-between gap-3 text-xs text-zinc-500">
                <span>{progress?.message ?? "Working…"}</span>
                {progress && progress.total > 1 ? (
                  <span className="tabular-nums">
                    {progress.current}/{progress.total}
                  </span>
                ) : null}
              </div>
            </div>
            <ul className="mt-6 space-y-2.5 text-[13px] text-zinc-600">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> Extract selectable text
                page by page
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> Detect questions,
                options and answer keys
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> Flag anything
                uncertain for your review
              </li>
            </ul>
          </Card>
        </main>
      </div>
    );
  }

  if (stage === "review" && meta) {
    return (
      <div className="min-h-screen pb-24">
        <header className="sticky top-0 z-20 border-b border-zinc-200 bg-paper/95 backdrop-blur">
          <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
            <Brand />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetToSetup}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden /> Change paper
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-500">
                <span>Step 2 of 3</span>
                <ChevronRight className="h-3 w-3" aria-hidden />
                <span>Review questions</span>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900">Review the extracted paper</h1>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600">
                Check every question against the PDF. Fix extraction mistakes, set missing answers,
                reorder or delete questions. Nothing is scored until you continue.
              </p>
            </div>
            <Badge tone={mode === "solved" ? "green" : "blue"}>
              {mode === "solved" ? "Solved paper" : "Unsolved paper"}
            </Badge>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCell label="Questions" value={questions.length.toString()} />
            <SummaryCell label="Options found" value={`${questions.filter((q) => q.options.filter(Boolean).length === 4).length}/${questions.length}`} />
            <SummaryCell
              label={mode === "solved" ? "Answers mapped" : "Answer key"}
              value={
                mode === "solved"
                  ? `${answeredCount}/${questions.length}${
                      meta.answerKeyConfidence !== "none" ? ` · ${meta.answerKeyConfidence}` : ""
                    }`
                  : "Not used"
              }
            />
            <SummaryCell
              label="Source"
              value={
                meta.usedOcr
                  ? "PDF + OCR"
                  : `${pluralize(meta.pageCount, "page")}${meta.scannedPageCount ? ` · ${meta.scannedPageCount} scanned` : ""}`
              }
            />
          </div>

          {questionIssues.length > 0 ? (
            <section
              className="mt-5 rounded-xl border border-amber-200 bg-amber-50/50 p-4"
              aria-labelledby="attention-heading"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-300 bg-white text-amber-700">
                  <AlertTriangle className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id="attention-heading" className="text-sm font-semibold text-amber-950">
                      Questions needing attention
                    </h2>
                    <Badge tone="amber">{pluralize(questionIssues.length, "question")}</Badge>
                  </div>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-amber-800">
                    These question numbers have warnings. Select a number to jump to the card.
                  </p>
                </div>
              </div>
              <ul className="scroll-thin mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {questionIssues.map((issue) => (
                  <li key={issue.id} className="flex items-start gap-2 text-[12.5px] leading-relaxed">
                    <button
                      type="button"
                      onClick={() => focusQuestion(issue.id)}
                      className="mt-px inline-flex h-5 min-w-7 shrink-0 items-center justify-center rounded border border-amber-300 bg-white px-1 text-[11px] font-semibold text-amber-800 hover:border-amber-400 hover:bg-amber-100"
                      aria-label={`Jump to question ${issue.number}`}
                    >
                      Q{issue.number}
                    </button>
                    <span className="text-amber-900">{issue.warnings.join(" ")}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="mt-5 space-y-3">
            {error ? <Alert tone="error" title="Something went wrong">{error}</Alert> : null}
            {ocrNotice ? <Alert tone="success" title="OCR completed">{ocrNotice}</Alert> : null}

            {extraction && extraction.scannedPages.length > 0 ? (
              <Alert tone="warning" title="Scanned pages detected">
                <p>
                  {pluralize(extraction.scannedPages.length, "page")} did not contain selectable
                  text. You can run local OCR to recover them, or add those questions manually.
                </p>
                <div className="mt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={runOcr}
                    loading={ocrBusy}
                    disabled={!file}
                  >
                    <ScanText className="h-3.5 w-3.5" aria-hidden />
                    {ocrBusy ? "Running OCR…" : `Run OCR on ${pluralize(extraction.scannedPages.length, "page")}`}
                  </Button>
                </div>
                {ocrBusy && progress ? (
                  <p className="mt-2 flex items-center gap-1.5 text-xs">
                    <Spinner className="h-3.5 w-3.5" /> {progress.message}
                  </p>
                ) : null}
              </Alert>
            ) : null}

            {meta.warnings.length > 0 ? (
              <Alert tone="warning" title="Extraction notes">
                <ul className="list-disc space-y-1 pl-4">
                  {meta.warnings.map((warning, index) => (
                    <li key={`${warning}-${index}`}>{warning}</li>
                  ))}
                </ul>
              </Alert>
            ) : null}

            {mode === "solved" && answeredCount === 0 ? (
              <Alert tone="warning" title="No answer key found">
                The paper was processed as solved, but no reliable answer key was detected. No
                answers were guessed. You can set them below, or continue — unscored questions will
                not contribute to your score.
              </Alert>
            ) : null}

            {validationMessage ? (
              <Alert tone="error">{validationMessage}</Alert>
            ) : null}
          </div>

          <Card className="mt-5 p-4 sm:p-5">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_170px]">
              <Field label="Mock name">
                <Input
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setNameTouched(true);
                  }}
                  placeholder="e.g. CMAT 2025 · Full Mock 3"
                />
              </Field>
              <Field label="Duration (minutes)" hint="Timer starts only when you click Start Test.">
                <Input
                  type="number"
                  min={1}
                  max={600}
                  value={durationInput}
                  onChange={(event) => setDurationInput(event.target.value)}
                />
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-zinc-500">Quick duration:</span>
              {[60, 90, 120, 180].map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => setDurationInput(String(minutes))}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-[11px] font-medium",
                    duration === minutes
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50",
                  )}
                >
                  {minutes} min
                </button>
              ))}
              <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-zinc-500">
                <FileText className="h-3.5 w-3.5" aria-hidden />
                {meta.fileName || file?.name || "PDF"}
              </span>
            </div>
          </Card>

          <div className="mt-7 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-900">
              Questions <span className="font-normal text-zinc-500">({questions.length})</span>
            </h2>
            <Button type="button" size="sm" variant="secondary" onClick={addQuestion}>
              <Plus className="h-3.5 w-3.5" aria-hidden /> Add question
            </Button>
          </div>

          {questions.length === 0 ? (
            <Card className="mt-3">
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 text-zinc-500">
                  <FileQuestion className="h-5 w-5" aria-hidden />
                </span>
                <p className="text-sm font-medium text-zinc-900">No questions were extracted</p>
                <p className="mt-1 max-w-md text-sm leading-relaxed text-zinc-500">
                  The PDF may use a numbering style the parser does not recognise, or it may be
                  scanned. Run OCR if available above, try a text-based PDF, or add questions
                  manually.
                </p>
                <Button type="button" variant="primary" size="sm" className="mt-4" onClick={addQuestion}>
                  <Plus className="h-3.5 w-3.5" aria-hidden /> Add question manually
                </Button>
              </div>
            </Card>
          ) : (
            <div className="mt-3 space-y-3">
              {questions.map((question, index) => (
                <div key={question.id} id={`question-${question.id}`} className="scroll-mt-4">
                  <QuestionEditor
                    question={question}
                    index={index}
                    total={questions.length}
                    hasAnswerKey={mode === "solved"}
                    issues={issuesById.get(question.id)}
                    highlighted={highlightedQuestion === question.id}
                    onChange={updateQuestion}
                    onDelete={() => deleteQuestion(question.id)}
                    onMove={(direction) => moveQuestion(index, direction)}
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={addQuestion}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-zinc-300 bg-white/60 py-3 text-[13px] font-medium text-zinc-600 hover:border-zinc-400 hover:bg-white"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden /> Add another question
              </button>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white p-4">
            <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden />
            <p className="text-[12px] text-zinc-600">
              The extracted paper is saved only when you continue. The timer will not start yet.
            </p>
          </div>
        </main>

        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="text-[12px] text-zinc-600">
              {invalidQuestions.length > 0 ? (
                <span className="text-amber-700">
                  {pluralize(invalidQuestions.length, "question")}{" "}
                  {invalidQuestions.length === 1 ? "needs" : "need"} attention before starting
                  {invalidNumbers.length > 0 ? `: ${listQuestionNumbers(invalidNumbers)}` : ""}.
                </span>
              ) : mode === "solved" && missingAnswers > 0 ? (
                <span className="text-amber-700">
                  {pluralize(missingAnswers, "question")} without an answer will be unscored
                  {missingAnswerNumbers.length > 0
                    ? `: ${listQuestionNumbers(missingAnswerNumbers)}`
                    : ""}
                  .
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                  {pluralize(questions.length, "question")} ready
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={resetToSetup}>
                Back
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={proceedToExam}
                loading={saving}
                disabled={questions.length === 0}
              >
                Continue to exam <ArrowRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <Brand />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Dashboard
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-500">
          <span>Step 1 of 3</span>
          <ChevronRight className="h-3 w-3" aria-hidden />
          <span>Upload &amp; setup</span>
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">Create a mock</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600">
          Upload a CMAT question paper. The PDF is read in your browser and converted into an
          editable exam — no account or upload required.
        </p>

        {error ? (
          <Alert tone="error" className="mt-5" title="Could not process that paper">
            {error}
          </Alert>
        ) : null}

        <form onSubmit={handleExtract} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-6">
            <Card className="p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-zinc-900">1. Question paper PDF</h2>
              <p className="mt-0.5 text-[13px] text-zinc-500">
                Use a text-based PDF for the most accurate extraction.
              </p>

              <div
                className={cn(
                  "mt-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
                  dragActive ? "border-zinc-500 bg-zinc-50" : "border-zinc-300 bg-zinc-50/50",
                )}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragActive(false);
                  chooseFile(event.dataTransfer.files?.[0] ?? null);
                }}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
                />
                {file ? (
                  <div className="flex flex-col items-center gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700">
                      <FileText className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="max-w-full truncate text-sm font-medium text-zinc-900">{file.name}</p>
                      <p className="text-xs text-zinc-500">
                        {formatBytes(file.size)} · ready to process
                      </p>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <Button type="button" size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
                        Replace file
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setFile(null);
                          if (inputRef.current) inputRef.current.value = "";
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600">
                      <Upload className="h-5 w-5" aria-hidden />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-zinc-900">Drop a PDF here, or choose a file</p>
                      <p className="mt-0.5 text-xs text-zinc-500">PDF up to 120 MB · processed locally</p>
                    </div>
                    <Button type="button" size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
                      Choose PDF
                    </Button>
                  </div>
                )}
              </div>
            </Card>

            <Card className="p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-zinc-900">2. Paper details</h2>
              <div className="mt-3 grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
                <Field label="Mock name">
                  <Input
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setNameTouched(true);
                    }}
                    placeholder="e.g. CMAT 2025 · Full Mock 3"
                    required
                  />
                </Field>
                <Field label="Duration (minutes)" hint="Default: 180">
                  <Input
                    type="number"
                    min={1}
                    max={600}
                    value={durationInput}
                    onChange={(event) => setDurationInput(event.target.value)}
                    required
                  />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[60, 90, 120, 180].map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => setDurationInput(String(minutes))}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-[11px] font-medium",
                      duration === minutes
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50",
                    )}
                  >
                    {minutes} min
                  </button>
                ))}
              </div>
            </Card>

            <Card className="p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-zinc-900">3. Does the paper include an answer key?</h2>
              <p className="mt-0.5 text-[13px] text-zinc-500">
                This controls whether the mock is scored. You can review the extracted answers next.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <ModeCard
                  selected={mode === "solved"}
                  onClick={() => setMode("solved")}
                  title="Solved paper"
                  description="Includes answers, usually as an answer key at the end. Questions and answers are extracted and scored."
                  icon={<CheckCircle2 className="h-4 w-4" aria-hidden />}
                />
                <ModeCard
                  selected={mode === "unsolved"}
                  onClick={() => setMode("unsolved")}
                  title="Unsolved paper"
                  description="No answer key. Questions and options only; answers are never guessed. Export a response sheet for manual evaluation."
                  icon={<FileQuestion className="h-4 w-4" aria-hidden />}
                />
              </div>
            </Card>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-zinc-500">
                By continuing, the PDF is parsed on this device. Nothing is uploaded.
              </p>
              <Button type="submit" variant="primary" size="lg" disabled={!file}>
                <Sparkles className="h-4 w-4" aria-hidden /> Extract questions
              </Button>
            </div>
          </div>

          <aside className="space-y-4">
            <Card className="p-4">
              <h2 className="text-[13px] font-semibold text-zinc-900">What gets extracted</h2>
              <ul className="mt-2.5 space-y-2 text-[12px] leading-relaxed text-zinc-600">
                <li className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                  Numbered questions, including multi-line and cross-page text
                </li>
                <li className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                  Options A–D in stacked or inline layouts
                </li>
                <li className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                  Answer keys and explanations at the end of the paper
                </li>
                <li className="flex gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden />
                  Uncertain parses are flagged, never silently guessed
                </li>
              </ul>
            </Card>

            <Card className="p-4">
              <h2 className="text-[13px] font-semibold text-zinc-900">Try a sample paper</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-zinc-600">
                Download a sample PDF and upload it to see the full flow.
              </p>
              <div className="mt-3 space-y-2">
                <a
                  href="/samples/cmat-solved-sample.pdf"
                  download
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" aria-hidden /> Solved sample
                  </span>
                  <Download className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                </a>
                <a
                  href="/samples/cmat-unsolved-sample.pdf"
                  download
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" aria-hidden /> Unsolved sample
                  </span>
                  <Download className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                </a>
                <a
                  href="/samples/cmat-scanned-sample.pdf"
                  download
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ScanText className="h-3.5 w-3.5" aria-hidden /> Scanned OCR sample
                  </span>
                  <Download className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                </a>
              </div>
            </Card>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-zinc-700">
                <ScanText className="h-3.5 w-3.5" aria-hidden /> Scanned paper?
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
                Image-only PDFs need OCR. The app will detect them and offer a local OCR fallback;
                text-based PDFs always give better results.
              </p>
            </div>
          </aside>
        </form>
      </main>
    </div>
  );
}

function SummaryCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-0.5 text-sm font-semibold text-zinc-900">{value}</p>
    </div>
  );
}

function ModeCard({
  selected,
  onClick,
  title,
  description,
  icon,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  description: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "rounded-xl border p-3 text-left transition-colors",
        selected
          ? "border-zinc-900 bg-zinc-900 text-white"
          : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
          {icon}
          {title}
        </span>
        <span
          className={cn(
            "flex h-4 w-4 items-center justify-center rounded-full border",
            selected ? "border-white bg-white" : "border-zinc-300",
          )}
        >
          {selected ? <span className="h-2 w-2 rounded-full bg-zinc-900" /> : null}
        </span>
      </div>
      <p className={cn("mt-1.5 text-[12px] leading-relaxed", selected ? "text-zinc-300" : "text-zinc-500")}>
        {description}
      </p>
    </button>
  );
}
