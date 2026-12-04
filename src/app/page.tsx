"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Clock3,
  FileText,
  FolderOpen,
  Plus,
  ShieldCheck,
  Target,
  Trophy,
} from "lucide-react";
import { AttemptTable, attemptStatus } from "@/components/attempt-table";
import { SiteHeader } from "@/components/site-header";
import { Badge, Button, Card, StatCard } from "@/components/ui";
import { buildAttemptView, computeDashboardStats, type AttemptView } from "@/lib/analytics";
import { listAttempts, listMocks } from "@/lib/storage";
import type { Attempt, MockDefinition } from "@/lib/types";
import { formatDate, formatDuration, pluralize } from "@/lib/utils";

export default function DashboardPage() {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [mocks, setMocks] = useState<MockDefinition[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setAttempts(listAttempts());
    setMocks(listMocks());
    setLoaded(true);
  }, []);

  const { active, completed, stats } = useMemo(() => {
    const mocksById = new Map(mocks.map((mock) => [mock.id, mock]));
    const allViews = attempts
      .map((attempt) => buildAttemptView(attempt, mocksById.get(attempt.mockId) ?? null))
      .sort((a, b) =>
        (b.attempt.submittedAt ?? b.attempt.createdAt).localeCompare(
          a.attempt.submittedAt ?? a.attempt.createdAt,
        ),
      );
    const activeViews = allViews.filter((view) => view.attempt.status !== "submitted");
    const completedViews = allViews.filter((view) => view.attempt.status === "submitted");
    return {
      active: activeViews,
      completed: completedViews,
      stats: computeDashboardStats(allViews),
    };
  }, [attempts, mocks]);

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
        <section className="flex flex-col gap-6 border-b border-zinc-200 pb-10 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              CMAT practice, without the clutter
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-[40px] sm:leading-[1.1]">
              CMAT Mock Lab
            </h1>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-zinc-600">
              Turn any CMAT question-paper PDF into a timed mock test. Extract questions, review
              the paper, sit the exam, and evaluate your answers — all inside your browser.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/create">
              <Button variant="primary" size="lg">
                <Plus className="h-4 w-4" aria-hidden />
                Create Mock
              </Button>
            </Link>
            <Link href="/history">
              <Button variant="secondary" size="lg">
                <FolderOpen className="h-4 w-4" aria-hidden />
                History
              </Button>
            </Link>
          </div>
        </section>

        {active.length > 0 ? (
          <section className="mt-8" aria-label="Unfinished attempts">
            <div className="space-y-3">
              {active.map((view) => (
                <ActiveAttemptBanner key={view.attempt.id} view={view} />
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Statistics">
          <StatCard
            label="Mocks completed"
            value={loaded ? stats.completed : "—"}
            hint={stats.completed === 0 && loaded ? "Your first result starts here" : "Submitted tests"}
            icon={<FileText className="h-4 w-4" aria-hidden />}
          />
          <StatCard
            label="Average score"
            value={loaded ? (stats.averageScore === null ? "—" : `${stats.averageScore}`) : "—"}
            hint={stats.solvedCompleted > 0 ? `Across ${pluralize(stats.solvedCompleted, "solved mock")}` : "Requires an answer key"}
            icon={<Target className="h-4 w-4" aria-hidden />}
            tone={stats.averageScore !== null && stats.averageScore < 0 ? "red" : "default"}
          />
          <StatCard
            label="Best score"
            value={loaded ? (stats.bestScore === null ? "—" : `${stats.bestScore}`) : "—"}
            hint="Highest raw CMAT score"
            icon={<Trophy className="h-4 w-4" aria-hidden />}
          />
          <StatCard
            label="Average accuracy"
            value={loaded ? (stats.averageAccuracy === null ? "—" : `${stats.averageAccuracy}%`) : "—"}
            hint="Correct answers ÷ attempted"
            icon={<BarChart3 className="h-4 w-4" aria-hidden />}
          />
        </section>

        <section className="mt-10" aria-labelledby="history-heading">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 id="history-heading" className="text-base font-semibold tracking-tight text-zinc-900">
                Previous attempts
              </h2>
              <p className="mt-0.5 text-sm text-zinc-500">
                {loaded && completed.length > 0
                  ? `${pluralize(completed.length, "completed mock")} saved on this device`
                  : "Results and response sheets stay on this device."}
              </p>
            </div>
            {completed.length > 6 ? (
              <Link
                href="/history"
                className="inline-flex items-center gap-1 text-[13px] font-medium text-zinc-700 underline-offset-4 hover:underline"
              >
                View all <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            ) : null}
          </div>
          <Card className="overflow-hidden">
            {!loaded ? (
              <div className="px-5 py-10 text-center text-sm text-zinc-500">Loading attempts…</div>
            ) : (
              <AttemptTable
                views={completed.slice(0, 6)}
                emptyAction={
                  <Link href="/create">
                    <Button variant="primary" size="sm">
                      <Plus className="h-3.5 w-3.5" aria-hidden /> Create your first mock
                    </Button>
                  </Link>
                }
              />
            )}
          </Card>
        </section>

        <section className="mt-10 grid gap-4 rounded-xl border border-zinc-200 bg-white p-5 sm:grid-cols-3 sm:p-6">
          <div>
            <p className="text-[13px] font-semibold text-zinc-900">PDF to exam in one flow</p>
            <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
              Upload a solved or unsolved paper. The parser identifies questions, options and answer
              keys — then you review everything before starting.
            </p>
          </div>
          <div>
            <p className="text-[13px] font-semibold text-zinc-900">Real exam conditions</p>
            <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
              A deadline-based timer, question palette, mark-for-review and automatic submission keep
              practice honest.
            </p>
          </div>
          <div>
            <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-zinc-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden /> Private by design
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
              No account, no server, no uploads. Your PDFs and attempts are processed and stored
              locally in this browser.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>CMAT Mock Lab · +4 correct / −1 incorrect / 0 unattempted</p>
          <p className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Data never leaves your browser
          </p>
        </div>
      </footer>
    </div>
  );
}

function ActiveAttemptBanner({ view }: { view: AttemptView }) {
  const status = attemptStatus(view);
  const mock = view.mock;
  const label =
    view.attempt.status === "not_started"
      ? "Ready to start"
      : view.expired
        ? "Time expired"
        : "Test in progress";

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-white text-amber-700">
          <Clock3 className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold text-zinc-900">
              {mock?.name ?? "Unfinished mock"}
            </p>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <p className="mt-0.5 text-[13px] text-zinc-600">
            {label}
            {mock ? ` · ${pluralize(mock.questions.length, "question")} · ${mock.durationMinutes} min` : ""}
            {view.attempt.status === "in_progress" && !view.expired
              ? " · Your progress is saved automatically."
              : ""}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            Created {formatDate(view.attempt.createdAt)}
            {view.attempt.timeTakenSeconds
              ? ` · ${formatDuration(view.attempt.timeTakenSeconds)} recorded`
              : ""}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Link href={`/exam/${view.attempt.id}`}>
          <Button variant="primary" size="sm">
            {view.attempt.status === "not_started" ? "Open mock" : view.expired ? "Submit now" : "Resume test"}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </Link>
      </div>
    </div>
  );
}
