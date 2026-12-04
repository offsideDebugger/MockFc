"use client";

import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileQuestion,
  Loader2,
  Play,
  TimerOff,
} from "lucide-react";
import type { AttemptView } from "@/lib/analytics";
import { formatDate, formatDuration } from "@/lib/utils";
import { Badge } from "./ui";

export function attemptHref(view: AttemptView): string {
  return view.attempt.status === "submitted"
    ? `/results/${view.attempt.id}`
    : `/exam/${view.attempt.id}`;
}

export function attemptStatus(view: AttemptView): {
  label: string;
  tone: "neutral" | "green" | "red" | "amber" | "violet" | "blue";
} {
  if (view.attempt.status === "submitted") {
    if (view.score) return { label: "Completed", tone: "green" };
    return { label: "Awaiting evaluation", tone: "blue" };
  }
  if (view.attempt.status === "in_progress") {
    if (view.expired) return { label: "Time expired", tone: "red" };
    return { label: "In progress", tone: "amber" };
  }
  return { label: "Not started", tone: "neutral" };
}

function ScoreCell({ view }: { view: AttemptView }) {
  if (view.attempt.status !== "submitted") {
    return <span className="text-sm text-zinc-400">—</span>;
  }
  if (view.score) {
    return (
      <div>
        <span
          className={
            view.score.totalScore < 0
              ? "text-sm font-semibold text-red-700"
              : "text-sm font-semibold text-zinc-900"
          }
        >
          {view.score.totalScore > 0 ? "+" : ""}
          {view.score.totalScore}
        </span>
        <span className="ml-1 text-xs text-zinc-400">/ {view.score.maxScore}</span>
      </div>
    );
  }
  return <Badge tone="blue">No key</Badge>;
}

function AccuracyCell({ view }: { view: AttemptView }) {
  if (view.attempt.status !== "submitted") return <span className="text-sm text-zinc-400">—</span>;
  if (view.score) {
    return <span className="text-sm tabular-nums text-zinc-700">{view.score.accuracy}%</span>;
  }
  if (view.unsolved) {
    return (
      <span className="text-xs text-zinc-500">
        {view.unsolved.attempted}/{view.unsolved.totalQuestions} attempted
      </span>
    );
  }
  return <span className="text-sm text-zinc-400">—</span>;
}

function TimeCell({ view }: { view: AttemptView }) {
  if (view.attempt.status === "submitted") {
    return <span className="text-sm tabular-nums text-zinc-600">{formatDuration(view.attempt.timeTakenSeconds)}</span>;
  }
  if (view.attempt.status === "in_progress") {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-amber-700">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Active
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm text-zinc-500">
      <Clock3 className="h-3.5 w-3.5" aria-hidden /> {view.mock?.durationMinutes ?? "—"} min
    </span>
  );
}

function ActionCell({ view }: { view: AttemptView }) {
  if (view.attempt.status === "submitted") {
    return (
      <Link
        href={attemptHref(view)}
        className="inline-flex items-center gap-1 text-[13px] font-medium text-zinc-800 underline-offset-4 hover:underline"
      >
        View result <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    );
  }
  return (
    <Link
      href={attemptHref(view)}
      className="inline-flex items-center gap-1 text-[13px] font-medium text-zinc-800 underline-offset-4 hover:underline"
    >
      {view.attempt.status === "not_started" ? (
        <>
          <Play className="h-3.5 w-3.5" aria-hidden /> Start
        </>
      ) : (
        <>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden /> Resume
        </>
      )}
    </Link>
  );
}

export function AttemptTable({
  views,
  emptyAction,
}: {
  views: AttemptView[];
  emptyAction?: React.ReactNode;
}) {
  if (views.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 text-zinc-400">
          <FileQuestion className="h-5 w-5" aria-hidden />
        </div>
        <p className="text-sm font-medium text-zinc-800">No attempts yet</p>
        <p className="mt-1 max-w-sm text-sm text-zinc-500">
          Create a mock from a CMAT question-paper PDF and your attempts will appear here.
        </p>
        {emptyAction ? <div className="mt-4">{emptyAction}</div> : null}
      </div>
    );
  }

  return (
    <div>
      <div className="hidden grid-cols-[minmax(0,1fr)_125px_110px_80px_85px_80px_90px] gap-3 border-b border-zinc-200 px-5 py-2.5 text-[11px] font-medium uppercase tracking-wide text-zinc-500 lg:grid">
        <span>Mock</span>
        <span>Attempted</span>
        <span>Status</span>
        <span>Score</span>
        <span>Accuracy</span>
        <span>Time</span>
        <span className="text-right">Action</span>
      </div>
      <ul className="divide-y divide-zinc-100">
        {views.map((view) => {
          const status = attemptStatus(view);
          return (
            <li
              key={view.attempt.id}
              className="grid gap-x-3 gap-y-2 px-5 py-3.5 transition-colors hover:bg-zinc-50/70 lg:grid-cols-[minmax(0,1fr)_125px_110px_80px_85px_80px_90px] lg:items-center"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-500">
                  {view.attempt.status === "submitted" ? (
                    <CheckCircle2 className="h-4 w-4" aria-hidden />
                  ) : view.expired ? (
                    <TimerOff className="h-4 w-4" aria-hidden />
                  ) : (
                    <Clock3 className="h-4 w-4" aria-hidden />
                  )}
                </span>
                <div className="min-w-0">
                  <Link
                    href={attemptHref(view)}
                    className="block truncate text-sm font-medium text-zinc-900 hover:underline underline-offset-4"
                  >
                    {view.mock?.name ?? "Mock unavailable"}
                  </Link>
                  <p className="mt-0.5 truncate text-xs text-zinc-500">
                    {view.mock
                      ? `${view.mock.questions.length} questions · ${view.mock.hasAnswerKey ? "Solved paper" : "Unsolved paper"}`
                      : "The original mock data is missing from this browser."}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 lg:hidden">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    <ScoreCell view={view} />
                    <span className="text-xs text-zinc-400">·</span>
                    <AccuracyCell view={view} />
                    <span className="text-xs text-zinc-400">·</span>
                    <TimeCell view={view} />
                  </div>
                </div>
              </div>
              <div className="hidden text-sm text-zinc-600 lg:block">{formatDate(view.attempt.submittedAt ?? view.attempt.createdAt)}</div>
              <div className="hidden lg:block">
                <Badge tone={status.tone}>{status.label}</Badge>
              </div>
              <div className="hidden lg:block">
                <ScoreCell view={view} />
              </div>
              <div className="hidden lg:block">
                <AccuracyCell view={view} />
              </div>
              <div className="hidden lg:block">
                <TimeCell view={view} />
              </div>
              <div className="lg:col-start-7 lg:row-start-1 lg:justify-self-end">
                <ActionCell view={view} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
