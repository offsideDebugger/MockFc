import type { Attempt, MockDefinition } from "./types";
import { createId } from "./utils";

const MOCKS_KEY = "cmat.mocklab.mocks.v1";
const ATTEMPTS_KEY = "cmat.mocklab.attempts.v1";

export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

function readArray<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeArray<T>(key: string, value: T[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event("cmat-storage"));
  } catch (error) {
    const quota =
      error instanceof DOMException &&
      (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED");
    throw new StorageError(
      quota
        ? "Browser storage is full. Delete some older attempts from storage or use a smaller paper."
        : "Could not save data in this browser. Check that local storage is enabled.",
    );
  }
}

export function listMocks(): MockDefinition[] {
  return readArray<MockDefinition>(MOCKS_KEY);
}

export function getMock(id: string): MockDefinition | null {
  return listMocks().find((mock) => mock.id === id) ?? null;
}

export function saveMock(mock: MockDefinition): void {
  const mocks = listMocks();
  const index = mocks.findIndex((item) => item.id === mock.id);
  if (index >= 0) mocks[index] = mock;
  else mocks.push(mock);
  writeArray(MOCKS_KEY, mocks);
}

export function deleteMock(id: string): void {
  writeArray(
    MOCKS_KEY,
    listMocks().filter((mock) => mock.id !== id),
  );
}

export function listAttempts(): Attempt[] {
  return readArray<Attempt>(ATTEMPTS_KEY);
}

export function getAttempt(id: string): Attempt | null {
  return listAttempts().find((attempt) => attempt.id === id) ?? null;
}

export function saveAttempt(attempt: Attempt): void {
  const attempts = listAttempts();
  const index = attempts.findIndex((item) => item.id === attempt.id);
  if (index >= 0) attempts[index] = attempt;
  else attempts.push(attempt);
  writeArray(ATTEMPTS_KEY, attempts);
}

export function deleteAttempt(id: string): void {
  writeArray(
    ATTEMPTS_KEY,
    listAttempts().filter((attempt) => attempt.id !== id),
  );
}

export function createAttempt(mock: MockDefinition): Attempt {
  const now = new Date().toISOString();
  return {
    id: createId("att"),
    mockId: mock.id,
    status: "not_started",
    createdAt: now,
    startedAt: null,
    endsAt: null,
    submittedAt: null,
    answers: {},
    marked: {},
    visited: mock.questions.length > 0 ? [mock.questions[0].id] : [],
    currentIndex: 0,
    durationSeconds: Math.max(1, Math.round(mock.durationMinutes * 60)),
    timeTakenSeconds: null,
    submitReason: null,
    version: 1,
  };
}

export function markAttemptStarted(attempt: Attempt, now = new Date()): Attempt {
  const startedAt = now.toISOString();
  const endsAt = new Date(now.getTime() + attempt.durationSeconds * 1000).toISOString();
  return {
    ...attempt,
    status: "in_progress",
    startedAt,
    endsAt,
    submittedAt: null,
    timeTakenSeconds: null,
    submitReason: null,
  };
}

export function finalizeAttempt(
  attempt: Attempt,
  reason: Attempt["submitReason"],
  now = new Date(),
): Attempt {
  let elapsed = attempt.durationSeconds;
  if (attempt.startedAt && reason === "manual") {
    const started = new Date(attempt.startedAt).getTime();
    elapsed = Math.min(attempt.durationSeconds, Math.max(0, Math.round((now.getTime() - started) / 1000)));
  }
  return {
    ...attempt,
    status: "submitted",
    submittedAt: now.toISOString(),
    timeTakenSeconds: elapsed,
    submitReason: reason,
  };
}

export function remainingSeconds(attempt: Attempt, now = Date.now()): number {
  if (!attempt.endsAt) return attempt.durationSeconds;
  const ends = new Date(attempt.endsAt).getTime();
  if (Number.isNaN(ends)) return attempt.durationSeconds;
  return Math.max(0, Math.ceil((ends - now) / 1000));
}

export function isAttemptExpired(attempt: Attempt, now = Date.now()): boolean {
  if (attempt.status !== "in_progress" || !attempt.endsAt) return false;
  return new Date(attempt.endsAt).getTime() <= now;
}

export function attemptsForMock(mockId: string): Attempt[] {
  return listAttempts()
    .filter((attempt) => attempt.mockId === mockId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getActiveAttempts(): Array<{ attempt: Attempt; mock: MockDefinition | null }> {
  const mocks = new Map(listMocks().map((mock) => [mock.id, mock]));
  return listAttempts()
    .filter((attempt) => attempt.status !== "submitted")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((attempt) => ({ attempt, mock: mocks.get(attempt.mockId) ?? null }));
}
