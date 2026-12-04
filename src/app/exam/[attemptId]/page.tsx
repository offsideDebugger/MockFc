"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flag,
  LayoutGrid,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { Alert, Badge, Button, Card } from "@/components/ui";
import {
  finalizeAttempt,
  getAttempt,
  getMock,
  isAttemptExpired,
  markAttemptStarted,
  remainingSeconds,
  saveAttempt,
  StorageError,
} from "@/lib/storage";
import type { Attempt, MockDefinition, Question } from "@/lib/types";
import { OPTION_LABELS, cn, formatClock, pluralize } from "@/lib/utils";

type SubmissionReason = "manual" | "timeout";

export default function ExamPage() {
  const params = useParams<{ attemptId: string | string[] }>();
  const attemptId = Array.isArray(params.attemptId) ? params.attemptId[0] : params.attemptId;
  const router = useRouter();

  const [mock, setMock] = useState<MockDefinition | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [showSubmit, setShowSubmit] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [starting, setStarting] = useState(false);

  const attemptRef = useRef<Attempt | null>(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (!attemptId) return;
    const foundAttempt = getAttempt(attemptId);
    if (!foundAttempt) {
      setError("This attempt could not be found in this browser.");
      setLoading(false);
      return;
    }
    const foundMock = getMock(foundAttempt.mockId);
    if (!foundMock) {
      setError("The mock paper for this attempt is missing from local storage.");
      setLoading(false);
      return;
    }
    if (foundMock.questions.length === 0) {
      setError("This mock has no questions and cannot be started.");
      setLoading(false);
      return;
    }

    attemptRef.current = foundAttempt;
    setMock(foundMock);
    setAttempt(foundAttempt);

    if (foundAttempt.status === "submitted") {
      router.replace(`/results/${foundAttempt.id}`);
      return;
    }

    if (foundAttempt.status === "in_progress" && isAttemptExpired(foundAttempt)) {
      const finalized = finalizeAttempt(foundAttempt, "timeout");
      try {
        saveAttempt(finalized);
        submittedRef.current = true;
        router.replace(`/results/${finalized.id}`);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Could not submit the expired test.");
      }
      setLoading(false);
      return;
    }

    setRemaining(remainingSeconds(foundAttempt));
    setLoading(false);
  }, [attemptId, router]);

  const finishAttempt = useCallback(
    (reason: SubmissionReason) => {
      if (submittedRef.current) return;
      const current = attemptRef.current;
      if (!current || current.status !== "in_progress") return;
      submittedRef.current = true;
      const finalized = finalizeAttempt(current, reason);
      try {
        saveAttempt(finalized);
        setAttempt(finalized);
        attemptRef.current = finalized;
        router.replace(`/results/${finalized.id}`);
      } catch (caught) {
        submittedRef.current = false;
        setError(
          caught instanceof StorageError
            ? caught.message
            : "The test could not be submitted. Please try again.",
        );
        setShowSubmit(false);
      }
    },
    [router],
  );

  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress") return;
    const tick = () => {
      const seconds = remainingSeconds(attempt);
      setRemaining(seconds);
      if (seconds <= 0) finishAttempt("timeout");
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [attempt?.id, attempt?.status, attempt?.endsAt, finishAttempt]);

  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress") return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [attempt?.status]);

  useEffect(() => {
    if (!showSubmit) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowSubmit(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [showSubmit]);

  const questions = mock?.questions ?? [];
  const currentIndex = attempt ? Math.min(Math.max(0, attempt.currentIndex), Math.max(0, questions.length - 1)) : 0;
  const currentQuestion: Question | null = questions[currentIndex] ?? null;

  const counts = useMemo(() => {
    if (!attempt) {
      return { answered: 0, notAnswered: 0, marked: 0, notVisited: 0, visited: 0 };
    }
    const visited = new Set(attempt.visited);
    let answered = 0;
    let marked = 0;
    for (const question of questions) {
      if (attempt.answers[question.id] != null) answered += 1;
      if (attempt.marked[question.id]) marked += 1;
    }
    const visitedCount = questions.filter((question) => visited.has(question.id)).length;
    return {
      answered,
      notAnswered: Math.max(0, visitedCount - answered),
      marked,
      notVisited: Math.max(0, questions.length - visitedCount),
      visited: visitedCount,
    };
  }, [attempt, questions]);

  function persist(next: Attempt) {
    attemptRef.current = next;
    setAttempt(next);
    try {
      saveAttempt(next);
      setStorageWarning(null);
    } catch (caught) {
      setStorageWarning(
        caught instanceof StorageError
          ? caught.message
          : "Progress could not be saved. Keep this tab open.",
      );
    }
  }

  function goTo(index: number) {
    const current = attemptRef.current;
    if (!current || !questions[index]) return;
    const question = questions[index];
    const visited = current.visited.includes(question.id)
      ? current.visited
      : [...current.visited, question.id];
    persist({ ...current, currentIndex: index, visited });
    setPaletteOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function selectOption(optionIndex: number) {
    const current = attemptRef.current;
    if (!current || !currentQuestion) return;
    const visited = current.visited.includes(currentQuestion.id)
      ? current.visited
      : [...current.visited, currentQuestion.id];
    persist({
      ...current,
      answers: { ...current.answers, [currentQuestion.id]: optionIndex },
      visited,
    });
  }

  function clearResponse() {
    const current = attemptRef.current;
    if (!current || !currentQuestion) return;
    const answers = { ...current.answers };
    delete answers[currentQuestion.id];
    persist({ ...current, answers });
  }

  function toggleMark() {
    const current = attemptRef.current;
    if (!current || !currentQuestion) return;
    persist({
      ...current,
      marked: { ...current.marked, [currentQuestion.id]: !current.marked[currentQuestion.id] },
    });
  }

  function startTest() {
    const current = attemptRef.current;
    if (!current || !mock) return;
    setStarting(true);
    setError(null);
    try {
      const started = markAttemptStarted(current);
      const firstQuestion = mock.questions[started.currentIndex] ?? mock.questions[0];
      const withVisit =
        firstQuestion && !started.visited.includes(firstQuestion.id)
          ? { ...started, visited: [...started.visited, firstQuestion.id] }
          : started;
      saveAttempt(withVisit);
      persist(withVisit);
      setRemaining(remainingSeconds(withVisit));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start the test.");
    } finally {
      setStarting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-800" />
          <p className="text-sm text-zinc-500">Loading your mock…</p>
        </div>
      </div>
    );
  }

  if (error && (!attempt || !mock || attempt.status === "submitted")) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <Card className="w-full max-w-md p-6 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-600">
            <AlertTriangle className="h-5 w-5" aria-hidden />
          </span>
          <h1 className="mt-3 text-lg font-semibold text-zinc-900">Unable to open this mock</h1>
          <p className="mt-1 text-sm leading-relaxed text-zinc-600">{error}</p>
          <Link href="/" className="mt-4 inline-block">
            <Button variant="primary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to dashboard
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  if (!attempt || !mock) return null;

  if (attempt.status === "not_started") {
    const solved = mock.hasAnswerKey && mock.questions.some((question) => question.correctAnswer !== null);
    return (
      <div className="min-h-screen">
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex h-16 w-full max-w-4xl items-center justify-between px-4 sm:px-6">
            <Brand />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-zinc-600 hover:text-zinc-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Dashboard
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Badge tone="neutral">Exam setup</Badge>
            <Badge tone={solved ? "green" : "blue"}>{solved ? "Solved paper" : "Unsolved paper"}</Badge>
            {mock.extraction.usedOcr ? <Badge tone="violet">OCR used</Badge> : null}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">{mock.name}</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Review the instructions carefully. The countdown starts only when you click Start Test.
          </p>

          {error ? (
            <Alert tone="error" className="mt-5" title="Could not start the test">
              {error}
            </Alert>
          ) : null}

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <InfoCell label="Questions" value={String(mock.questions.length)} />
            <InfoCell label="Duration" value={`${mock.durationMinutes} minutes`} />
            <InfoCell label="Marking" value={solved ? "+4 / −1 / 0" : "Not scored"} />
            <InfoCell label="Source" value={mock.sourceFileName ? "Uploaded PDF" : "Manual"} />
          </div>

          <Card className="mt-5 p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-zinc-900">Instructions</h2>
            <ul className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-zinc-600">
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                The timer begins when you click <span className="font-medium text-zinc-900">Start Test</span> and
                submits automatically at zero.
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                You can move between questions, change answers, mark questions for review, and clear
                responses at any time.
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                Every answer and navigation action is saved locally. Refreshing this page will resume
                the test with the correct time remaining.
              </li>
              <li className="flex gap-2.5">
                {solved ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                )}
                {solved
                  ? "Each correct answer earns +4; each incorrect answer loses 1 mark. Unattempted questions score 0."
                  : "This paper has no answer key, so no score will be calculated. A response sheet can be exported for manual evaluation."}
              </li>
            </ul>

            <div className="mt-6 flex flex-col gap-2 border-t border-zinc-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="inline-flex items-center gap-1.5 text-[12px] text-zinc-500">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Stored in this browser only
              </p>
              <div className="flex items-center gap-2">
                <Link href="/">
                  <Button variant="secondary" size="md">
                    Back
                  </Button>
                </Link>
                <Button variant="primary" size="lg" onClick={startTest} loading={starting}>
                  Start Test <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          </Card>
        </main>
      </div>
    );
  }

  const selected = currentQuestion ? attempt.answers[currentQuestion.id] : undefined;
  const isMarked = currentQuestion ? Boolean(attempt.marked[currentQuestion.id]) : false;
  const isLowTime = remaining <= 300;
  const isMediumTime = remaining <= 600 && !isLowTime;

  return (
    <div className="min-h-screen bg-[#f4f4f2]">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-3 sm:px-5">
          <Link href="/" className="hidden shrink-0 items-center gap-2 sm:flex" aria-label="Dashboard">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden />
            </span>
          </Link>
          <div className="hidden h-6 w-px bg-zinc-200 sm:block" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-zinc-900 sm:text-sm">{mock.name}</p>
            <p className="hidden text-[11px] text-zinc-500 sm:block">
              {mock.questions.length} questions · Marking {mock.hasAnswerKey ? "+4 / −1" : "not scored"}
            </p>
          </div>

          <div
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[13px] font-semibold tabular-nums sm:px-3",
              isLowTime
                ? "border-red-200 bg-red-50 text-red-700"
                : isMediumTime
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-zinc-200 bg-zinc-50 text-zinc-800",
            )}
            role="timer"
            aria-label="Time remaining"
            data-testid="exam-timer"
          >
            <Clock3 className="h-3.5 w-3.5" aria-hidden />
            {formatClock(remaining)}
          </div>

          <Button
            variant="primary"
            size="sm"
            className="shrink-0 sm:h-9"
            onClick={() => setShowSubmit(true)}
            disabled={remaining <= 0}
          >
            Submit Test
          </Button>
        </div>
      </header>

      {storageWarning ? (
        <div className="mx-auto max-w-7xl px-4 pt-3">
          <Alert tone="error">{storageWarning}</Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mx-auto max-w-7xl px-4 pt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-7xl px-3 pb-24 pt-4 sm:px-5 sm:pt-6">
        <div className="mb-3 flex items-center justify-between gap-3 lg:hidden">
          <p className="text-[12px] text-zinc-500">
            Question {currentIndex + 1} of {questions.length}
          </p>
          <Button size="sm" variant="secondary" onClick={() => setPaletteOpen(true)}>
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden /> Palette
            <span className="ml-1 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600">
              {counts.answered}
            </span>
          </Button>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_292px]">
          <section aria-label="Question" className="min-w-0">
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-5 py-3 sm:px-6">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-semibold uppercase tracking-wide text-zinc-500">
                    Question {currentIndex + 1}
                    <span className="font-normal text-zinc-400"> / {questions.length}</span>
                  </span>
                  {isMarked ? (
                    <Badge tone="violet">
                      <Flag className="h-3 w-3" aria-hidden /> Marked
                    </Badge>
                  ) : null}
                </div>
                <span className="text-[11px] text-zinc-400">
                  {selected != null ? `Answer saved: ${OPTION_LABELS[selected]}` : "Not answered"}
                </span>
              </div>

              <div className="px-5 py-5 sm:px-7 sm:py-6">
                {currentQuestion ? (
                  <>
                    <div className="question-text text-[15px] leading-[1.75] text-zinc-900 sm:text-base">
                      {currentQuestion.text}
                    </div>
                    <div className="mt-6 space-y-2.5" role="radiogroup" aria-label="Answer options">
                      {currentQuestion.options.map((option, optionIndex) => {
                        const isSelected = selected === optionIndex;
                        return (
                          <button
                            key={optionIndex}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => selectOption(optionIndex)}
                            className={cn(
                              "flex w-full items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors",
                              isSelected
                                ? "border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900"
                                : "border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/70",
                            )}
                          >
                            <span
                              className={cn(
                                "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold",
                                isSelected
                                  ? "border-zinc-900 bg-zinc-900 text-white"
                                  : "border-zinc-300 bg-white text-zinc-600",
                              )}
                            >
                              {OPTION_LABELS[optionIndex]}
                            </span>
                            <span className="min-w-0 flex-1 text-[14px] leading-relaxed text-zinc-800">
                              {option || <span className="text-zinc-400">Option text missing</span>}
                            </span>
                            {isSelected ? <Check className="mt-1 h-4 w-4 shrink-0 text-zinc-900" aria-hidden /> : null}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-zinc-500">This question is unavailable.</p>
                )}
              </div>

              <div className="flex flex-col gap-2 border-t border-zinc-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={isMarked ? "secondary" : "ghost"}
                    onClick={toggleMark}
                    className={isMarked ? "border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100" : ""}
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden />
                    {isMarked ? "Marked for review" : "Mark for review"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={clearResponse}
                    disabled={selected == null}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Clear response
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => goTo(currentIndex - 1)}
                    disabled={currentIndex === 0}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden /> Previous
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => goTo(currentIndex + 1)}
                    disabled={currentIndex >= questions.length - 1}
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </div>
              </div>
            </Card>

            <div className="mt-3 hidden items-center justify-between rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-[11px] text-zinc-500 sm:flex">
              <span>Answers save automatically when selected.</span>
              <span>
                Answered <strong className="text-zinc-800">{counts.answered}</strong> · Marked{" "}
                <strong className="text-zinc-800">{counts.marked}</strong>
              </span>
            </div>
          </section>

          <aside className="hidden lg:block">
            <div className="sticky top-[84px]">
              <QuestionPalette
                attempt={attempt}
                questions={questions}
                currentIndex={currentIndex}
                counts={counts}
                onGoTo={goTo}
                onSubmit={() => setShowSubmit(true)}
              />
            </div>
          </aside>
        </div>
      </main>

      {paletteOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-zinc-900/40"
            aria-label="Close question palette"
            onClick={() => setPaletteOpen(false)}
          />
          <div className="absolute inset-y-0 right-0 w-full max-w-sm overflow-y-auto bg-white p-4 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-zinc-900">Question palette</p>
              <button
                type="button"
                className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                onClick={() => setPaletteOpen(false)}
                aria-label="Close palette"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <QuestionPalette
              attempt={attempt}
              questions={questions}
              currentIndex={currentIndex}
              counts={counts}
              onGoTo={goTo}
              onSubmit={() => {
                setPaletteOpen(false);
                setShowSubmit(true);
              }}
              bare
            />
          </div>
        </div>
      ) : null}

      {showSubmit ? (
        <SubmitDialog
          questions={questions}
          attempt={attempt}
          counts={counts}
          remaining={remaining}
          onCancel={() => setShowSubmit(false)}
          onSubmit={() => finishAttempt("manual")}
        />
      ) : null}
    </div>
  );
}

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-0.5 text-[13px] font-semibold text-zinc-900">{value}</p>
    </div>
  );
}

function QuestionPalette({
  attempt,
  questions,
  currentIndex,
  counts,
  onGoTo,
  onSubmit,
  bare = false,
}: {
  attempt: Attempt;
  questions: Question[];
  currentIndex: number;
  counts: { answered: number; notAnswered: number; marked: number; notVisited: number; visited: number };
  onGoTo: (index: number) => void;
  onSubmit: () => void;
  bare?: boolean;
}) {
  const visited = new Set(attempt.visited);
  return (
    <div className={cn(!bare && "rounded-xl border border-zinc-200 bg-white paper-shadow")}>
      <div className={cn("px-4 pt-4", bare && "px-0 pt-0")}>
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-zinc-900">Question palette</h2>
          <span className="text-[11px] text-zinc-500">
            {counts.answered}/{questions.length}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-zinc-600">
          <LegendItem className="border-emerald-600 bg-emerald-600" label={`Answered ${counts.answered}`} />
          <LegendItem className="border-red-200 bg-red-50" label={`Not answered ${counts.notAnswered}`} />
          <LegendItem className="border-violet-300 bg-violet-100" label={`Marked ${counts.marked}`} />
          <LegendItem className="border-zinc-300 bg-white" label={`Not visited ${counts.notVisited}`} />
        </div>
      </div>

      <div className={cn("mt-3 max-h-[420px] overflow-y-auto px-3 pb-3 scroll-thin sm:max-h-none", bare && "px-0")}>
        <div className="grid grid-cols-5 gap-1.5">
          {questions.map((question, index) => {
            const answered = attempt.answers[question.id] != null;
            const marked = Boolean(attempt.marked[question.id]);
            const seen = visited.has(question.id);
            const current = index === currentIndex;
            return (
              <button
                key={question.id}
                type="button"
                onClick={() => onGoTo(index)}
                aria-label={`Question ${index + 1}${answered ? ", answered" : seen ? ", not answered" : ", not visited"}${
                  marked ? ", marked for review" : ""
                }`}
                aria-current={current ? "true" : undefined}
                className={cn(
                  "relative flex h-9 items-center justify-center rounded-md border text-[11px] font-medium tabular-nums transition-colors",
                  answered && marked
                    ? "border-violet-500 bg-violet-600 text-white"
                    : marked
                      ? "border-violet-300 bg-violet-100 text-violet-800"
                      : answered
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : seen
                          ? "border-red-200 bg-red-50 text-red-700"
                          : "border-zinc-300 bg-white text-zinc-600 hover:border-zinc-400",
                  current && "ring-2 ring-zinc-900 ring-offset-1",
                )}
              >
                {index + 1}
                {answered && marked ? (
                  <span className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-emerald-300" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className={cn("border-t border-zinc-100 p-3", bare && "px-0 pb-0")}>
        <Button type="button" variant="secondary" size="sm" className="w-full" onClick={onSubmit}>
          Submit Test
        </Button>
      </div>
    </div>
  );
}

function LegendItem({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-3 w-3 shrink-0 rounded-[3px] border", className)} />
      {label}
    </span>
  );
}

function SubmitDialog({
  questions,
  attempt,
  counts,
  remaining,
  onCancel,
  onSubmit,
}: {
  questions: Question[];
  attempt: Attempt;
  counts: { answered: number; notAnswered: number; marked: number; notVisited: number; visited: number };
  remaining: number;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const unanswered = questions.length - counts.answered;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <button
        type="button"
        className="absolute inset-0 bg-zinc-900/45"
        aria-label="Cancel submission"
        onClick={onCancel}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="submit-title"
        className="relative w-full max-w-md rounded-xl border border-zinc-200 bg-white p-5 shadow-lg sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700">
            <AlertTriangle className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h2 id="submit-title" className="text-base font-semibold text-zinc-900">
              Submit this test?
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-zinc-600">
              You still have <strong className="font-medium text-zinc-900">{formatClock(remaining)}</strong>{" "}
              remaining. Once submitted, answers cannot be changed.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-2 text-center">
            <p className="text-lg font-semibold text-emerald-700">{counts.answered}</p>
            <p className="text-[10px] uppercase tracking-wide text-zinc-500">Answered</p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-2 text-center">
            <p className="text-lg font-semibold text-red-700">{unanswered}</p>
            <p className="text-[10px] uppercase tracking-wide text-zinc-500">Unanswered</p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-2 text-center">
            <p className="text-lg font-semibold text-violet-700">{counts.marked}</p>
            <p className="text-[10px] uppercase tracking-wide text-zinc-500">Marked</p>
          </div>
        </div>

        {attempt.marked && counts.marked > 0 ? (
          <p className="mt-3 text-[12px] leading-relaxed text-amber-700">
            {pluralize(counts.marked, "question is", "questions are")} still marked for review.
          </p>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
            Keep working
          </Button>
          <Button type="button" variant="primary" size="sm" onClick={onSubmit}>
            Submit Test
          </Button>
        </div>
      </div>
    </div>
  );
}
