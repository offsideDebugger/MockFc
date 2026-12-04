export interface Question {
  id: string;
  /** Original question number from the paper (or sequence number for manual questions). */
  number: number;
  text: string;
  options: string[];
  /** Index 0-3 into options. null means no key / unknown. */
  correctAnswer: number | null;
  explanation: string | null;
  warnings: string[];
  page: number | null;
  source: "pdf" | "manual";
}

export interface ExtractionSummary {
  pageCount: number;
  usedOcr: boolean;
  scannedPageCount: number;
  answerKeyDetected: boolean;
  answerKeyConfidence: "high" | "partial" | "none";
  mappedAnswers: number;
  removedHeaderLines: number;
  warnings: string[];
}

export interface MockDefinition {
  id: string;
  name: string;
  durationMinutes: number;
  hasAnswerKey: boolean;
  createdAt: string;
  questions: Question[];
  sourceFileName: string | null;
  extraction: ExtractionSummary;
}

export type AttemptStatus = "not_started" | "in_progress" | "submitted";
export type SubmitReason = "manual" | "timeout";

export interface Attempt {
  id: string;
  mockId: string;
  status: AttemptStatus;
  createdAt: string;
  startedAt: string | null;
  endsAt: string | null;
  submittedAt: string | null;
  /** question id -> selected option index */
  answers: Record<string, number>;
  /** question id -> marked for review */
  marked: Record<string, boolean>;
  /** question ids the user has visited */
  visited: string[];
  currentIndex: number;
  durationSeconds: number;
  timeTakenSeconds: number | null;
  submitReason: SubmitReason | null;
  version: 1;
}

export interface ScoreSummary {
  totalQuestions: number;
  scoredQuestions: number;
  unscoredQuestions: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  attempted: number;
  totalScore: number;
  maxScore: number;
  accuracy: number;
  percentageScore: number;
}

export interface UnsolvedSummary {
  totalQuestions: number;
  attempted: number;
  unattempted: number;
  timeTakenSeconds: number | null;
}

export interface AttemptWithMock {
  attempt: Attempt;
  mock: MockDefinition | null;
}
