"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { AttemptTable } from "@/components/attempt-table";
import { SiteHeader } from "@/components/site-header";
import { Button, Card } from "@/components/ui";
import { buildAttemptView, computeDashboardStats } from "@/lib/analytics";
import { listAttempts, listMocks } from "@/lib/storage";
import type { Attempt, MockDefinition } from "@/lib/types";
import { pluralize } from "@/lib/utils";

export default function HistoryPage() {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [mocks, setMocks] = useState<MockDefinition[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setAttempts(listAttempts());
    setMocks(listMocks());
    setLoaded(true);
  }, []);

  const { views, stats } = useMemo(() => {
    const mocksById = new Map(mocks.map((mock) => [mock.id, mock]));
    const allViews = attempts
      .map((attempt) => buildAttemptView(attempt, mocksById.get(attempt.mockId) ?? null))
      .sort((a, b) =>
        (b.attempt.submittedAt ?? b.attempt.createdAt).localeCompare(
          a.attempt.submittedAt ?? a.attempt.createdAt,
        ),
      );
    return { views: allViews, stats: computeDashboardStats(allViews) };
  }, [attempts, mocks]);

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-zinc-500 hover:text-zinc-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Dashboard
            </Link>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">Mock history</h1>
            <p className="mt-1 text-sm text-zinc-600">
              {loaded
                ? `${pluralize(views.length, "attempt")} stored locally · ${stats.completed} completed · ${stats.solvedCompleted} scored`
                : "Loading saved attempts…"}
            </p>
          </div>
          <Link href="/create">
            <Button variant="primary" size="md">
              <Plus className="h-4 w-4" aria-hidden /> Create Mock
            </Button>
          </Link>
        </div>

        <Card className="mt-6 overflow-hidden">
          {!loaded ? (
            <div className="px-5 py-12 text-center text-sm text-zinc-500">Loading attempts…</div>
          ) : (
            <AttemptTable
              views={views}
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

        <p className="mt-4 text-[12px] leading-relaxed text-zinc-500">
          Attempts are stored in this browser only. Clearing site data or using a different browser
          will not carry history across.
        </p>
      </main>
    </div>
  );
}
