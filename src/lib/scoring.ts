import type { Attempt, MockDefinition, ScoreSummary, UnsolvedSummary } from "./types";
import { round } from "./utils";

export const MARK_CORRECT = 4;
export const MARK_INCORRECT = -1;

/**
 * CMAT scoring. Questions without a correct answer (unscored) are excluded from
 * scoring rather than guessed. They remain visible in the total question count.
 */
export function computeScore(mock: MockDefinition, attempt: Attempt): ScoreSummary {
  const questions = mock.questions;
  const scored = questions.filter((q) => q.correctAnswer !== null);
  let correct = 0;
  let incorrect = 0;
  let unattempted = 0;

  for (const question of scored) {
    const selected = attempt.answers[question.id];
    if (selected == null) {
      unattempted += 1;
    } else if (selected === question.correctAnswer) {
      correct += 1;
    } else {
      incorrect += 1;
    }
  }

  const attempted = correct + incorrect;
  const totalScore = correct * MARK_CORRECT + incorrect * MARK_INCORRECT;
  const maxScore = scored.length * MARK_CORRECT;
  const accuracy = attempted > 0 ? (correct / attempted) * 100 : 0;
  const percentageScore = maxScore > 0 ? (totalScore / maxScore) * 100 : 0;

  return {
    totalQuestions: questions.length,
    scoredQuestions: scored.length,
    unscoredQuestions: questions.length - scored.length,
    correct,
    incorrect,
    unattempted,
    attempted,
    totalScore,
    maxScore,
    accuracy: round(accuracy, 1),
    percentageScore: round(percentageScore, 1),
  };
}

export function computeUnsolvedSummary(mock: MockDefinition, attempt: Attempt): UnsolvedSummary {
  const attempted = mock.questions.filter((q) => attempt.answers[q.id] != null).length;
  return {
    totalQuestions: mock.questions.length,
    attempted,
    unattempted: mock.questions.length - attempted,
    timeTakenSeconds: attempt.timeTakenSeconds,
  };
}

export function isAnswerCorrect(
  question: MockDefinition["questions"][number],
  attempt: Attempt,
): boolean | null {
  if (question.correctAnswer === null) return null;
  const selected = attempt.answers[question.id];
  if (selected == null) return null;
  return selected === question.correctAnswer;
}
