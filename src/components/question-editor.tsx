"use client";

import { ArrowDown, ArrowUp, AlertTriangle, Trash2 } from "lucide-react";
import type { Question } from "@/lib/types";
import { OPTION_LABELS, cn } from "@/lib/utils";
import { Badge, Input, Textarea } from "./ui";

export function QuestionEditor({
  question,
  index,
  total,
  hasAnswerKey,
  issues = [],
  highlighted = false,
  onChange,
  onDelete,
  onMove,
}: {
  question: Question;
  index: number;
  total: number;
  hasAnswerKey: boolean;
  issues?: string[];
  highlighted?: boolean;
  onChange: (question: Question) => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const warnings = issues.length > 0 ? issues : question.warnings;
  const setOption = (optionIndex: number, value: string) => {
    const options = [...question.options];
    options[optionIndex] = value;
    onChange({ ...question, options, warnings: [] });
  };

  return (
    <div
      className={cn(
        "rounded-xl border bg-white transition-shadow",
        highlighted
          ? "border-amber-400 ring-2 ring-amber-300 ring-offset-2"
          : warnings.length > 0
            ? "border-amber-300"
            : "border-zinc-200",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-zinc-900 px-1.5 text-[11px] font-semibold text-white">
            {index + 1}
          </span>
          <span className="text-[13px] font-medium text-zinc-700">Question {index + 1}</span>
          {question.number !== index + 1 ? (
            <span className="text-[11px] text-zinc-400">paper #{question.number}</span>
          ) : null}
          {question.page !== null ? (
            <span className="text-[11px] text-zinc-400">page {question.page}</span>
          ) : null}
          {warnings.length > 0 ? (
            <Badge tone="amber">
              <AlertTriangle className="h-3 w-3" aria-hidden /> Q{index + 1} · {warnings.length} warning
              {warnings.length === 1 ? "" : "s"}
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-zinc-500 hover:border-zinc-200 hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-30"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label={`Move question ${index + 1} up`}
            title="Move up"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden />
          </button>
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-zinc-500 hover:border-zinc-200 hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-30"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            aria-label={`Move question ${index + 1} down`}
            title="Move down"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden />
          </button>
          <button
            type="button"
            className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-zinc-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            onClick={onDelete}
            aria-label={`Delete question ${index + 1}`}
            title="Delete question"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </div>

      <div className="space-y-3 p-4 sm:p-5">
        {warnings.length > 0 ? (
          <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
            {warnings.map((warning) => (
              <li key={warning} className="flex gap-1.5">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                <span>
                  <span className="font-semibold">Q{index + 1}:</span> {warning}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-zinc-600" htmlFor={`q-${question.id}`}>
            Question text
          </label>
          <Textarea
            id={`q-${question.id}`}
            value={question.text}
            onChange={(event) => onChange({ ...question, text: event.target.value, warnings: [] })}
            rows={2}
            className="question-text text-[13.5px]"
            placeholder="Question text"
          />
        </div>

        {hasAnswerKey ? (
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-zinc-600">Correct answer</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {OPTION_LABELS.map((label, optionIndex) => {
                const selected = question.correctAnswer === optionIndex;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...question,
                        correctAnswer: selected ? null : optionIndex,
                        warnings: [],
                      })
                    }
                    className={cn(
                      "h-8 min-w-8 rounded-md border px-2 text-[12px] font-semibold transition-colors",
                      selected
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-zinc-300 bg-white text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50",
                    )}
                    aria-pressed={selected}
                    aria-label={`Mark option ${label} correct`}
                  >
                    {label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => onChange({ ...question, correctAnswer: null, warnings: [] })}
                className={cn(
                  "h-8 rounded-md border px-2.5 text-[11px] font-medium transition-colors",
                  question.correctAnswer === null
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50",
                )}
                aria-pressed={question.correctAnswer === null}
              >
                Not set
              </button>
              {question.correctAnswer === null ? (
                <span className="text-[11px] text-amber-700">No key — excluded from scoring</span>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] text-zinc-500">
            Unsolved paper — answers are not scored or guessed. Your responses will be exported for
            manual evaluation.
          </p>
        )}

        <div>
          <p className="mb-1.5 text-[12px] font-medium text-zinc-600">Options</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {OPTION_LABELS.map((label, optionIndex) => (
              <div key={label} className="flex items-center gap-2">
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold",
                    question.correctAnswer === optionIndex && hasAnswerKey
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-zinc-200 bg-zinc-50 text-zinc-500",
                  )}
                >
                  {label}
                </span>
                <Input
                  value={question.options[optionIndex] ?? ""}
                  onChange={(event) => setOption(optionIndex, event.target.value)}
                  className="h-9 text-[13px]"
                  placeholder={`Option ${label}`}
                  aria-label={`Option ${label} text`}
                />
              </div>
            ))}
          </div>
        </div>

        <details className="rounded-lg border border-zinc-200 bg-zinc-50/50" open={Boolean(question.explanation)}>
          <summary className="cursor-pointer select-none px-3 py-2 text-[12px] font-medium text-zinc-600">
            Explanation <span className="font-normal text-zinc-400">(optional)</span>
          </summary>
          <div className="px-3 pb-3">
            <Textarea
              value={question.explanation ?? ""}
              onChange={(event) =>
                onChange({ ...question, explanation: event.target.value || null })
              }
              rows={2}
              className="bg-white text-[13px]"
              placeholder="Explanation from the paper, if available"
            />
          </div>
        </details>
      </div>
    </div>
  );
}
