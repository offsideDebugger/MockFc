"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Eraser,
  FileDown,
  Flag,
  RotateCcw,
  SkipForward,
  Target,
  Timer,
  Trophy,
  XCircle,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { Alert, Badge, Button, Card, StatCard } from "@/components/ui";
import { computeScore, computeUnsolvedSummary, MARK_CORRECT, MARK_INCORRECT } from "@/lib/scoring";
import { isScoredMock } from "@/lib/analytics";
import { createAttempt, getAttempt, getMock, saveAttempt } from "@/lib/storage";
import { exportResponseSheet } from "@/lib/export-response-sheet";
import type { Attempt, MockDefinition, Question, ScoreSummary } from "@/lib/types";
import { OPTION_LABELS, cn, formatDate, formatDuration, pluralize } from "@/lib/utils";

type Filter = "all" | "correct" | "incorrect" | "unattempted";

export default function ResultsPage() {
  const params = useParams<{ attemptId: string | string[] }>();
  const attemptId = Array.isArray(params.attemptId) ? params.attemptId[0] : params.attemptId;
  const router = useRouter();

  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [mock, setMock] = useState<MockDefinition | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [exporting, setExporting] = useState(false);
  const [retaking, setRetaking] = useState(false);

  useEffect(() => {
    if (!attemptId) return;
    const foundAttempt = getAttempt(attemptId);
    if (!foundAttempt) {
      setError("This result could not be found in this browser.");
      setLoading(false);
      return;
    }
    const foundMock = getMock(foundAttempt.mockId);
    if (!foundMock) {
      setError("The mock paper for this result is missing from local storage.");
      setLoading(false);
      return;
    }
    if (foundAttempt.status !== "submitted") {
      router.replace(`/exam/${foundAttempt.id}`);
      return;
    }
    setAttempt(foundAttempt);
    setMock(foundMock);
    setLoading(false);
  }, [attemptId, router]);

  const scored = mock ? isScoredMock(mock) : false;
  const score = useMemo<ScoreSummary | null>(
    () => (mock && attempt && scored ? computeScore(mock, attempt) : null),
    [mock, attempt, scored],
  );
  const unsolved = useMemo(
    () => (mock && attempt && !scored ? computeUnsolvedSummary(mock, attempt) : null),
    [mock, attempt, scored],
  );

  async function handleExport() {
    if (!mock || !attempt) return;
    setExporting(true);
    try {
      await exportResponseSheet(mock, attempt, { includeKey: scored });
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "Could not create the PDF.");
    } finally {
      setExporting(false);
    }
  }

  function retake() {
    if (!mock) return;
    const confirmed = window.confirm(
      "Start a fresh attempt of this mock? This result will remain in your history.",
    );
    if (!confirmed) return;
    setRetaking(true);
    try {
      const next = createAttempt(mock);
      saveAttempt(next);
      router.push(`/exam/${next.id}`);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "Could not start a new attempt.");
      setRetaking(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-800" />
          <p className="text-sm text-zinc-500">Loading result…</p>
        </div>
      </div>
    );
  }

  if (error || !attempt || !mock) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <Card className="w-full max-w-md p-6 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-600">
            <AlertTriangle className="h-5 w-5" aria-hidden />
          </span>
          <h1 className="mt-3 text-lg font-semibold text-zinc-900">Result unavailable</h1>
          <p className="mt-1 text-sm leading-relaxed text-zinc-600">
            {error ?? "The result could not be loaded."}
          </p>
          <Link href="/" className="mt-4 inline-block">
            <Button variant="primary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to dashboard
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  const reviewedQuestions = mock.questions.filter((question) => {
    if (filter === "all") return true;
    if (question.correctAnswer === null) return false;
    const selected = attempt.answers[question.id];
    if (filter === "unattempted") return selected == null;
    if (selected == null) return false;
    return filter === "correct"
      ? selected === question.correctAnswer
      : selected !== question.correctAnswer;
  });

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Brand />
          <div className="flex items-center gap-2">
            <Link href="/history">
              <Button variant="ghost" size="sm">
                History
              </Button>
            </Link>
            <Link href="/">
              <Button variant="secondary" size="sm">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {error ? (
          <Alert tone="error" className="mb-5">
            {error}
          </Alert>
        ) : null}
        {actionError ? (
          <Alert tone="error" className="mb-5">
            {actionError}
          </Alert>
        ) : null}

        <div className="flex flex-col gap-4 border-b border-zinc-200 pb-7 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">Result</Badge>
              <Badge tone={scored ? "green" : "blue"}>{scored ? "Solved paper" : "Unsolved paper"}</Badge>
              {attempt.submitReason === "timeout" ? <Badge tone="amber">Auto-submitted</Badge> : null}
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">{mock.name}</h1>
            <p className="mt-1 text-sm text-zinc-600">
              Submitted {formatDate(attempt.submittedAt)} · Time taken {formatDuration(attempt.timeTakenSeconds)} ·{" "}
              {pluralize(mock.questions.length, "question")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={retake} loading={retaking}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Retake
            </Button>
            <Button variant="primary" size="sm" onClick={handleExport} loading={exporting}>
              <FileDown className="h-3.5 w-3.5" aria-hidden /> Response sheet PDF
            </Button>
          </div>
        </div>

        {scored && score ? (
          <SolvedSummary score={score} attempt={attempt} />
        ) : unsolved ? (
          <UnsolvedSummaryView
            total={unsolved.totalQuestions}
            attempted={unsolved.attempted}
            unattempted={unsolved.unattempted}
            timeTaken={attempt.timeTakenSeconds}
            hadKeyButNoAnswers={mock.hasAnswerKey}
            onExport={handleExport}
            exporting={exporting}
          />
        ) : null}

        {scored && score ? (
          <section className="mt-8" aria-labelledby="review-heading">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 id="review-heading" className="text-base font-semibold tracking-tight text-zinc-900">
                  Question-wise review
                </h2>
                <p className="mt-0.5 text-sm text-zinc-500">
                  Compare your responses with the extracted answer key and learn from each mistake.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <FilterButton active={filter === "all"} onClick={() => setFilter("all")} label="All" count={score.totalQuestions} />
                <FilterButton
                  active={filter === "correct"}
                  onClick={() => setFilter("correct")}
                  label="Correct"
                  count={score.correct}
                  tone="green"
                />
                <FilterButton
                  active={filter === "incorrect"}
                  onClick={() => setFilter("incorrect")}
                  label="Incorrect"
                  count={score.incorrect}
                  tone="red"
                />
                <FilterButton
                  active={filter === "unattempted"}
                  onClick={() => setFilter("unattempted")}
                  label="Unattempted"
                  count={score.unattempted}
                />
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {reviewedQuestions.length === 0 ? (
                <Card className="px-5 py-8 text-center text-sm text-zinc-500">
                  No questions match this filter.
                </Card>
              ) : (
                reviewedQuestions.map((question) => {
                  const originalIndex = mock.questions.findIndex((item) => item.id === question.id);
                  return (
                    <SolvedQuestionReview
                      key={question.id}
                      question={question}
                      number={originalIndex + 1}
                      selected={attempt.answers[question.id]}
                    />
                  );
                })
              )}
            </div>
          </section>
        ) : (
          <section className="mt-8" aria-labelledby="responses-heading">
            <div>
              <h2 id="responses-heading" className="text-base font-semibold tracking-tight text-zinc-900">
                Your responses
              </h2>
              <p className="mt-0.5 text-sm text-zinc-500">
                These are the responses that will appear on the exported sheet. No answer key is
                assumed.
              </p>
            </div>
            <div className="mt-4 space-y-3">
              {mock.questions.map((question, index) => (
                <UnsolvedQuestionReview
                  key={question.id}
                  question={question}
                  number={index + 1}
                  selected={attempt.answers[question.id]}
                />
              ))}
            </div>
          </section>
        )}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4">
          <p className="text-[12px] text-zinc-500">
            {scored
              ? `Marking: +${MARK_CORRECT} correct · ${MARK_INCORRECT} incorrect · 0 unattempted`
              : "This attempt is stored locally and can be reopened from History."}
          </p>
          <div className="flex items-center gap-2">
            <Link href="/history">
              <Button variant="secondary" size="sm">
                View history
              </Button>
            </Link>
            <Link href="/create">
              <Button variant="primary" size="sm">
                Create another mock <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

function SolvedSummary({ score, attempt }: { score: ScoreSummary; attempt: Attempt }) {
  return (
    <>
      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Score summary">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 paper-shadow sm:p-5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Total score</p>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span
              className={cn(
                "text-3xl font-semibold tracking-tight sm:text-4xl",
                score.totalScore < 0 ? "text-red-700" : "text-emerald-700",
              )}
              data-testid="total-score"
            >
              {score.totalScore > 0 ? "+" : ""}
              {score.totalScore}
            </span>
            <span className="text-sm text-zinc-400">/ {score.maxScore}</span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {score.scoredQuestions} scored question{score.scoredQuestions === 1 ? "" : "s"}
          </p>
        </div>
        <StatCard
          label="Accuracy"
          value={`${score.accuracy}%`}
          hint={`${score.correct} correct of ${score.attempted} attempted`}
          icon={<Target className="h-4 w-4" aria-hidden />}
        />
        <StatCard
          label="Percentage score"
          value={`${score.percentageScore}%`}
          hint="Score ÷ maximum possible"
          icon={<Trophy className="h-4 w-4" aria-hidden />}
          tone={score.percentageScore < 0 ? "red" : score.percentageScore >= 50 ? "green" : "default"}
        />
        <StatCard
          label="Time taken"
          value={formatDuration(attempt.timeTakenSeconds)}
          hint={attempt.submitReason === "timeout" ? "Submitted at time limit" : "Manual submission"}
          icon={<Timer className="h-4 w-4" aria-hidden />}
        />
      </section>

      <section className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Answer breakdown">
        <BreakdownCell label="Total questions" value={score.totalQuestions} />
        <BreakdownCell label="Correct" value={score.correct} tone="green" icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden />} />
        <BreakdownCell label="Incorrect" value={score.incorrect} tone="red" icon={<XCircle className="h-3.5 w-3.5" aria-hidden />} />
        <BreakdownCell label="Unattempted" value={score.unattempted} icon={<SkipForward className="h-3.5 w-3.5" aria-hidden />} />
        <BreakdownCell label="Attempted" value={score.attempted} />
        <BreakdownCell label="Maximum score" value={score.maxScore} />
      </section>

      {score.unscoredQuestions > 0 ? (
        <Alert tone="warning" className="mt-3" title="Some questions were not scored">
          {score.unscoredQuestions} question{score.unscoredQuestions === 1 ? "" : "s"} had no correct
          answer in the extracted key. They were excluded from the score and maximum marks instead of
          being guessed.
        </Alert>
      ) : null}
    </>
  );
}

function BreakdownCell({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: number;
  tone?: "green" | "red";
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2.5">
      <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
        {icon}
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 text-lg font-semibold tabular-nums",
          tone === "green" && "text-emerald-700",
          tone === "red" && "text-red-700",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function UnsolvedSummaryView({
  total,
  attempted,
  unattempted,
  timeTaken,
  hadKeyButNoAnswers,
  onExport,
  exporting,
}: {
  total: number;
  attempted: number;
  unattempted: number;
  timeTaken: number | null;
  hadKeyButNoAnswers: boolean;
  onExport: () => void;
  exporting: boolean;
}) {
  return (
    <>
      <Alert tone="info" className="mt-6" title="No score calculated">
        {hadKeyButNoAnswers
          ? "This paper was marked as solved, but no reliable answer key could be extracted. No answers were guessed."
          : "This paper has no answer key, so scores and accuracy are not calculated."}{" "}
        Export the response sheet below for manual evaluation.
      </Alert>

      <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Attempt summary">
        <StatCard label="Total questions" value={total} hint={pluralize(total, "question")} icon={<Flag className="h-4 w-4" aria-hidden />} />
        <StatCard label="Attempted" value={attempted} hint="Responses saved" icon={<CheckCircle2 className="h-4 w-4" aria-hidden />} tone={attempted > 0 ? "green" : "default"} />
        <StatCard label="Unattempted" value={unattempted} hint="Left blank" icon={<Eraser className="h-4 w-4" aria-hidden />} tone={unattempted > 0 ? "red" : "default"} />
        <StatCard label="Time taken" value={formatDuration(timeTaken)} hint="Recorded on submission" icon={<Timer className="h-4 w-4" aria-hidden />} />
      </section>

      <Card className="mt-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-zinc-900">Manual evaluation sheet</p>
          <p className="mt-0.5 text-[13px] text-zinc-500">
            A clean PDF containing every question number, your selected answers, and all unanswered
            questions.
          </p>
        </div>
        <Button variant="primary" size="md" onClick={onExport} loading={exporting}>
          <Download className="h-4 w-4" aria-hidden /> Download PDF
        </Button>
      </Card>
    </>
  );
}

function FilterButton({
  active,
  onClick,
  label,
  count,
  tone,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
  tone?: "green" | "red";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors",
        active
          ? "border-zinc-900 bg-zinc-900 text-white"
          : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50",
      )}
    >
      {label}
      <span
        className={cn(
          "rounded px-1 text-[10px]",
          active ? "bg-white/15" : tone === "green" ? "bg-emerald-50 text-emerald-700" : tone === "red" ? "bg-red-50 text-red-700" : "bg-zinc-100",
        )}
      >
        {count}
      </span>
    </button>
  );
}

function SolvedQuestionReview({
  question,
  number,
  selected,
}: {
  question: Question;
  number: number;
  selected: number | undefined;
}) {
  const scored = question.correctAnswer !== null;
  const isCorrect = scored && selected != null && selected === question.correctAnswer;
  const attempted = selected != null;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-zinc-900 px-1.5 text-[11px] font-semibold text-white">
            {number}
          </span>
          <span className="text-[12px] font-medium text-zinc-600">Question {number}</span>
        </div>
        {!scored ? (
          <Badge tone="neutral">Unscored</Badge>
        ) : !attempted ? (
          <Badge tone="amber">Unattempted</Badge>
        ) : isCorrect ? (
          <Badge tone="green">
            <CheckCircle2 className="h-3 w-3" aria-hidden /> Correct
          </Badge>
        ) : (
          <Badge tone="red">
            <XCircle className="h-3 w-3" aria-hidden /> Incorrect
          </Badge>
        )}
      </div>
      <div className="px-4 py-4 sm:px-5">
        <div className="question-text text-[14px] leading-relaxed text-zinc-900">{question.text}</div>
        <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
          {question.options.map((option, index) => {
            const correct = scored && index === question.correctAnswer;
            const chosen = index === selected;
            return (
              <div
                key={index}
                className={cn(
                  "flex items-start gap-2.5 rounded-lg border px-3 py-2.5",
                  correct
                    ? "border-emerald-300 bg-emerald-50"
                    : chosen
                      ? scored
                        ? "border-red-300 bg-red-50"
                        : "border-zinc-400 bg-zinc-50"
                      : "border-zinc-200 bg-white",
                )}
              >
                <span
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[10px] font-semibold",
                    correct
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : chosen
                        ? scored
                          ? "border-red-500 bg-red-500 text-white"
                          : "border-zinc-700 bg-zinc-700 text-white"
                        : "border-zinc-300 bg-white text-zinc-500",
                  )}
                >
                  {OPTION_LABELS[index]}
                </span>
                <span className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-zinc-800">{option}</span>
                <div className="flex shrink-0 flex-col items-end gap-1 text-[10px] font-medium">
                  {correct ? <span className="text-emerald-700">Correct</span> : null}
                  {chosen ? (
                    <span className={correct ? "text-emerald-700" : scored ? "text-red-700" : "text-zinc-700"}>
                      Your answer
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
        {question.explanation ? (
          <div className="mt-3.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Explanation</p>
            <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-zinc-700">
              {question.explanation}
            </p>
          </div>
        ) : null}
        {!scored ? (
          <p className="mt-3 text-[12px] text-amber-700">
            No correct answer was available for this question, so it is excluded from scoring.
          </p>
        ) : !attempted ? (
          <p className="mt-3 text-[12px] text-zinc-500">
            You left this question unanswered. The correct option is highlighted above.
          </p>
        ) : null}
      </div>
    </Card>
  );
}

function UnsolvedQuestionReview({
  question,
  number,
  selected,
}: {
  question: Question;
  number: number;
  selected: number | undefined;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-zinc-900 px-1.5 text-[11px] font-semibold text-white">
            {number}
          </span>
          <span className="text-[12px] font-medium text-zinc-600">Question {number}</span>
        </div>
        {selected == null ? <Badge tone="amber">Unanswered</Badge> : <Badge tone="blue">Answered</Badge>}
      </div>
      <div className="px-4 py-4 sm:px-5">
        <div className="question-text text-[14px] leading-relaxed text-zinc-900">{question.text}</div>
        <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
          {question.options.map((option, index) => {
            const chosen = index === selected;
            return (
              <div
                key={index}
                className={cn(
                  "flex items-start gap-2.5 rounded-lg border px-3 py-2.5",
                  chosen ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 bg-white",
                )}
              >
                <span
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[10px] font-semibold",
                    chosen ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-500",
                  )}
                >
                  {OPTION_LABELS[index]}
                </span>
                <span className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-zinc-800">{option}</span>
                {chosen ? <span className="shrink-0 text-[10px] font-medium text-zinc-700">Your answer</span> : null}
              </div>
            );
          })}
        </div>
        {selected == null ? (
          <p className="mt-3 inline-flex items-center gap-1 text-[12px] text-amber-700">
            <SkipForward className="h-3.5 w-3.5" aria-hidden /> This question will be listed as
            unanswered on the response sheet.
          </p>
        ) : null}
      </div>
    </Card>
  );
}
