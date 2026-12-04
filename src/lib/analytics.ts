import { computeScore, computeUnsolvedSummary } from "./scoring";
import type {
  Attempt,
  MockDefinition,
  ScoreSummary,
  UnsolvedSummary,
} from "./types";
import { isAttemptExpired } from "./storage";

export function isScoredMock(mock: MockDefinition): boolean {
  return mock.hasAnswerKey && mock.questions.some((question) => question.correctAnswer !== null);
}

export interface AttemptView {
  attempt: Attempt;
  mock: MockDefinition | null;
  score: ScoreSummary | null;
  unsolved: UnsolvedSummary | null;
  expired: boolean;
}

export function buildAttemptView(
  attempt: Attempt,
  mock: MockDefinition | null,
): AttemptView {
  const expired = isAttemptExpired(attempt);
  if (!mock) return { attempt, mock: null, score: null, unsolved: null, expired };
  if (attempt.status !== "submitted") {
    return { attempt, mock, score: null, unsolved: null, expired };
  }
  if (isScoredMock(mock)) {
    return { attempt, mock, score: computeScore(mock, attempt), unsolved: null, expired };
  }
  return {
    attempt,
    mock,
    score: null,
    unsolved: computeUnsolvedSummary(mock, attempt),
    expired,
  };
}

export interface DashboardStats {
  completed: number;
  solvedCompleted: number;
  averageScore: number | null;
  bestScore: number | null;
  averageAccuracy: number | null;
}

export function computeDashboardStats(views: AttemptView[]): DashboardStats {
  const completed = views.filter((view) => view.attempt.status === "submitted");
  const solved = completed.filter((view) => view.score !== null);
  const scores = solved.map((view) => view.score!.totalScore);
  const accuracies = solved.map((view) => view.score!.accuracy);

  return {
    completed: completed.length,
    solvedCompleted: solved.length,
    averageScore: scores.length
      ? Math.round((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 10) / 10
      : null,
    bestScore: scores.length ? Math.max(...scores) : null,
    averageAccuracy: accuracies.length
      ? Math.round((accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length) * 10) / 10
      : null,
  };
}
