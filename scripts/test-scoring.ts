import { computeScore, computeUnsolvedSummary } from "../src/lib/scoring";
import { computeDashboardStats, type AttemptView } from "../src/lib/analytics";
import type { Attempt, MockDefinition, Question } from "../src/lib/types";

let failures = 0;

function check(condition: boolean, message: string): void {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    failures += 1;
  }
}

function question(id: string, correctAnswer: number | null): Question {
  return {
    id,
    number: Number(id.replace(/\D/g, "")) || 1,
    text: `Question ${id}`,
    options: ["one", "two", "three", "four"],
    correctAnswer,
    explanation: null,
    warnings: [],
    page: 1,
    source: "pdf",
  };
}

function mock(questions: Question[], hasAnswerKey = true): MockDefinition {
  return {
    id: "mock",
    name: "Test mock",
    durationMinutes: 180,
    hasAnswerKey,
    createdAt: new Date().toISOString(),
    questions,
    sourceFileName: null,
    extraction: {
      pageCount: 1,
      usedOcr: false,
      scannedPageCount: 0,
      answerKeyDetected: hasAnswerKey,
      answerKeyConfidence: hasAnswerKey ? "high" : "none",
      mappedAnswers: questions.filter((item) => item.correctAnswer !== null).length,
      removedHeaderLines: 0,
      warnings: [],
    },
  };
}

function attempt(answers: Record<string, number>, status: Attempt["status"] = "submitted"): Attempt {
  return {
    id: "attempt",
    mockId: "mock",
    status,
    createdAt: new Date().toISOString(),
    startedAt: new Date().toISOString(),
    endsAt: new Date().toISOString(),
    submittedAt: new Date().toISOString(),
    answers,
    marked: {},
    visited: [],
    currentIndex: 0,
    durationSeconds: 10800,
    timeTakenSeconds: 600,
    submitReason: "manual",
    version: 1,
  };
}

const mixed = mock([question("q1", 1), question("q2", 2), question("q3", 0)]);

{
  const score = computeScore(mixed, attempt({ q1: 1, q2: 0 }));
  check(score.correct === 1, "mixed: one correct");
  check(score.incorrect === 1, "mixed: one incorrect");
  check(score.unattempted === 1, "mixed: one unattempted");
  check(score.attempted === 2, "mixed: two attempted");
  check(score.totalScore === 3, "mixed: +4 -1 = 3");
  check(score.maxScore === 12, "mixed: maximum is 12");
  check(score.accuracy === 50, "mixed: accuracy is 50%");
  check(score.percentageScore === 25, "mixed: percentage is 25%");
}

{
  const score = computeScore(mixed, attempt({ q1: 0, q2: 0, q3: 1 }));
  check(score.totalScore === -3, "negative: three incorrect gives -3");
  check(score.percentageScore === -25, "negative: percentage is -25%");
  check(score.accuracy === 0, "negative: accuracy is 0%");
}

{
  const partiallyKeyed = mock([question("q1", 1), question("q2", null), question("q3", 2)]);
  const score = computeScore(partiallyKeyed, attempt({ q1: 1, q2: 0 }));
  check(score.totalQuestions === 3, "unscored: total keeps all questions");
  check(score.scoredQuestions === 2, "unscored: only keyed questions are scored");
  check(score.unscoredQuestions === 1, "unscored: one question is unscored");
  check(score.maxScore === 8, "unscored: maximum ignores the unscored question");
  check(score.correct === 1, "unscored: correct count");
  check(score.unattempted === 1, "unscored: unattempted counts scored questions only");
}

{
  const unsolvedMock = mock([question("q1", null), question("q2", null), question("q3", null)], false);
  const summary = computeUnsolvedSummary(unsolvedMock, attempt({ q1: 0, q3: 3 }));
  check(summary.totalQuestions === 3, "unsolved: total");
  check(summary.attempted === 2, "unsolved: attempted");
  check(summary.unattempted === 1, "unsolved: unattempted");
}

{
  const views: AttemptView[] = [
    {
      attempt: attempt({}),
      mock: mixed,
      score: { totalScore: 8, accuracy: 100 } as AttemptView["score"],
      unsolved: null,
      expired: false,
    },
    {
      attempt: attempt({}),
      mock: mixed,
      score: { totalScore: -2, accuracy: 50 } as AttemptView["score"],
      unsolved: null,
      expired: false,
    },
    {
      attempt: attempt({}, "in_progress"),
      mock: mixed,
      score: null,
      unsolved: null,
      expired: false,
    },
    {
      attempt: attempt({}),
      mock: mock([question("q1", null)], false),
      score: null,
      unsolved: { totalQuestions: 1, attempted: 1, unattempted: 0, timeTakenSeconds: 600 },
      expired: false,
    },
  ];
  const stats = computeDashboardStats(views);
  check(stats.completed === 3, "stats: completed submitted attempts");
  check(stats.solvedCompleted === 2, "stats: only solved attempts contribute to score stats");
  check(stats.averageScore === 3, "stats: average score");
  check(stats.bestScore === 8, "stats: best score");
  check(stats.averageAccuracy === 75, "stats: average accuracy");
}

if (failures > 0) {
  console.error(`\n${failures} scoring test(s) failed`);
  process.exit(1);
}
console.log("All scoring tests passed.");
