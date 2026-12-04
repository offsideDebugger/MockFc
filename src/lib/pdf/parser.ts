import type { Question } from "@/lib/types";
import { createId } from "@/lib/utils";
import type { PdfLine } from "./types";

export interface ParseResult {
  questions: Question[];
  warnings: string[];
  answerKeyDetected: boolean;
  answerKeyConfidence: "high" | "partial" | "none";
  mappedAnswers: number;
  removedHeaderLines: number;
}

interface Candidate {
  index: number;
  number: number;
  rest: string;
}

interface OptionState {
  questionParts: string[];
  options: string[];
  explanationParts: string[];
  /** null until option A is found */
  optionCount: number;
  inExplanation: boolean;
  answerFromInline: number | null;
}

const STRICT_QUESTION_RE =
  /^\s*(?:Q(?:uestion)?\s*[.:#\-]?\s*)?(\d{1,3})\s*(?:\.(?!\d)|[)\]:]|[-])\s*(.*)$/i;
const LOOSE_QUESTION_RE = /^\s*(\d{1,3})\s+(?=[A-Z(\[])(.{2,})$/;
const PAGE_NUMBER_RE =
  /^\s*(?:page\s*)?(?:[ivxlcdm]{1,7}|\d{1,4})(?:\s*(?:of|\/)\s*\d{1,4})?\s*$/i;
const KEY_HEADING_RE =
  /^\s*(?:(?:cmat|mock|paper|section|final)\s+)?(answer\s*key(?:\s*(?:with|and|&)\s*(?:explanations?|solutions?))?|answer\s*sheet|answers|correct\s*answers|solutions?|explanations?)\s*[:\-–—]?\s*$/i;
const INLINE_ANSWER_RE =
  /(?:^|\s)(?:ans(?:wer)?|correct\s*(?:answer|option)|key)\s*[.:\-–—]?\s*[\(\[]?\s*([A-Da-d])\s*[\)\]]?(?=\s|$)/i;
const EXPLANATION_RE = /^\s*(?:explanation|solution|reason(?:ing)?)\s*[:\-–—]\s*(.*)$/i;
const OPTION_MARKER_RE = /(?:^|\s)[\(\[]?([A-Da-d])[\)\].:]\s*/g;
/** Bare option labels such as "A They avoid risk." (no period/bracket after the letter). */
const BARE_OPTION_MARKER_RE = /(?:^|\s)([A-Da-d])\s+(?=\S)/g;

function normalizeLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function normalizeForRepeat(text: string): string {
  return normalizeLine(text)
    .toLowerCase()
    .replace(/\d+/g, "#")
    .replace(/[^a-z#]+/g, " ")
    .trim();
}

function isHeaderFooterZone(line: PdfLine): boolean {
  if (!line.pageHeight) return false;
  const ratio = line.y / line.pageHeight;
  return ratio < 0.085 || ratio > 0.915;
}

/**
 * Removes repeated running headers/footers and page numbers without touching
 * genuine content. A repeated line is only removed inside the top/bottom
 * margins, so identical wording in the question body is preserved.
 */
export function removeHeadersAndFooters(lines: PdfLine[]): {
  lines: PdfLine[];
  removed: number;
} {
  const pages = new Set(lines.map((line) => line.page));
  const pageCount = Math.max(1, pages.size);
  const counts = new Map<string, Set<number>>();

  for (const line of lines) {
    if (!isHeaderFooterZone(line)) continue;
    const key = normalizeForRepeat(line.text);
    if (!key) continue;
    let set = counts.get(key);
    if (!set) {
      set = new Set();
      counts.set(key, set);
    }
    set.add(line.page);
  }

  const threshold = Math.max(3, Math.ceil(pageCount * 0.35));
  const repeated = new Set(
    [...counts.entries()].filter(([, set]) => set.size >= threshold).map(([key]) => key),
  );

  const kept = lines.filter((line) => {
    const text = normalizeLine(line.text);
    if (!text) return false;
    if (PAGE_NUMBER_RE.test(text)) return false;
    if (isHeaderFooterZone(line) && repeated.has(normalizeForRepeat(text))) return false;
    return true;
  });

  return { lines: kept, removed: lines.length - kept.length };
}

function findCandidates(lines: PdfLine[], loose: boolean): Candidate[] {
  const candidates: Candidate[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i].text;
    let match = STRICT_QUESTION_RE.exec(text);
    if (!match && loose) match = LOOSE_QUESTION_RE.exec(text);
    if (!match) continue;
    const number = Number.parseInt(match[1], 10);
    if (!Number.isFinite(number) || number < 1 || number > 300) continue;
    const rest = (match[2] ?? "").trim();
    // "2024." is excluded by the 1-3 digit limit. "1.5" is a decimal, but it
    // can only survive the sequence filter if it lines up with the paper.
    candidates.push({ index: i, number, rest });
  }
  return candidates;
}

interface Chain {
  candidates: Candidate[];
  gaps: number[];
}

function bestChain(candidates: Candidate[]): Chain {
  let best: Chain = { candidates: [], gaps: [] };
  let bestScore = -1;
  let bestStartsWithOne = false;

  for (let start = 0; start < candidates.length; start += 1) {
    const chain: Candidate[] = [candidates[start]];
    const gaps: number[] = [];
    let expected = candidates[start].number;

    for (let j = start + 1; j < candidates.length; j += 1) {
      const candidate = candidates[j];
      if (candidate.number === expected + 1) {
        chain.push(candidate);
        expected += 1;
      } else if (candidate.number > expected + 1 && candidate.number <= expected + 5) {
        // A gap of a few questions is common when extraction misses a line.
        gaps.push(expected + 1);
        chain.push(candidate);
        expected = candidate.number;
      } else if (candidate.number <= expected) {
        continue;
      } else if (candidate.number > expected + 5) {
        // Stop a chain at a large jump (usually entering the answer key).
        break;
      }
    }

    const startsWithOne = chain[0].number === 1;
    const score = chain.length;
    if (
      score > bestScore ||
      (score === bestScore && startsWithOne && !bestStartsWithOne)
    ) {
      best = { candidates: chain, gaps };
      bestScore = score;
      bestStartsWithOne = startsWithOne;
    }
  }

  return best;
}

function addText(target: string[], text: string): void {
  const clean = normalizeLine(text);
  if (clean) target.push(clean);
}

function joinParts(existing: string, incoming: string): string {
  const a = existing.trim();
  const b = incoming.trim();
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

function appendToCurrent(state: OptionState, text: string): void {
  const clean = normalizeLine(text);
  if (!clean) return;
  if (state.inExplanation) {
    addText(state.explanationParts, clean);
    return;
  }
  if (state.optionCount === 0) {
    addText(state.questionParts, clean);
  } else if (state.optionCount <= 4) {
    const index = state.optionCount - 1;
    state.options[index] = joinParts(state.options[index] ?? "", clean);
  } else {
    addText(state.explanationParts, clean);
  }
}

/**
 * Returns markers in alphabetical order starting from the next expected letter.
 * This prevents stray "(A)" or "B." fragments inside prose from being mistaken
 * for option labels.
 */
interface OptionMarker {
  index: number;
  end: number;
  letter: number;
}

/**
 * Finds runs of bare option labels:
 *
 *   A They introduce innovation.
 *   B They avoid risk.
 *   C They follow global trends.
 *   D They follow government policies.
 *
 * Only a complete, sequential A → B → C → D run is accepted. This keeps a
 * question line that happens to begin with "A " from being mistaken for an
 * option when the paper does not use bare labels.
 */
function findBareOptionSequences(lines: string[]): Map<number, OptionMarker[]> {
  const candidates: Array<OptionMarker & { line: number; atLineStart: boolean }> = [];
  lines.forEach((raw, lineIndex) => {
    const line = normalizeLine(raw);
    BARE_OPTION_MARKER_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = BARE_OPTION_MARKER_RE.exec(line)) !== null) {
      const letter = match[1].toUpperCase().charCodeAt(0) - 65;
      if (letter < 0 || letter > 3) continue;
      const markerStart = match.index + (match[0].startsWith(" ") ? 1 : 0);
      candidates.push({
        line: lineIndex,
        index: markerStart,
        end: match.index + match[0].length,
        letter,
        atLineStart: markerStart === 0,
      });
    }
  });

  let best: typeof candidates | null = null;
  let bestScore = -1;
  for (let start = 0; start < candidates.length; start += 1) {
    if (candidates[start].letter !== 0) continue;
    const run: typeof candidates = [candidates[start]];
    let expected = 1;
    for (let j = start + 1; j < candidates.length && expected < 4; j += 1) {
      if (candidates[j].letter === expected) {
        run.push(candidates[j]);
        expected += 1;
      }
    }
    if (expected !== 4) continue;
    const lineStartCount = run.filter((marker) => marker.atLineStart).length;
    const span = run[3].line - run[0].line;
    const score = lineStartCount * 100 - span;
    if (score > bestScore) {
      best = run;
      bestScore = score;
    }
  }

  const byLine = new Map<number, OptionMarker[]>();
  for (const marker of best ?? []) {
    const list = byLine.get(marker.line) ?? [];
    list.push({ index: marker.index, end: marker.end, letter: marker.letter });
    byLine.set(marker.line, list);
  }
  return byLine;
}

function collectOptionMarkers(
  line: string,
  state: OptionState,
  bareMarkers: OptionMarker[] = [],
): OptionMarker[] | null {
  const raw: OptionMarker[] = [];
  OPTION_MARKER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = OPTION_MARKER_RE.exec(line)) !== null) {
    const letter = match[1].toUpperCase().charCodeAt(0) - 65;
    if (letter < 0 || letter > 3) continue;
    // A marker must be at the start of the line or preceded by whitespace.
    const markerStart = match.index + (match[0].startsWith(" ") ? 1 : 0);
    if (markerStart > 0 && !/\s/.test(line[markerStart - 1])) continue;
    raw.push({ index: markerStart, end: match.index + match[0].length, letter });
  }
  raw.push(...bareMarkers);
  if (raw.length === 0) return null;
  raw.sort((a, b) => a.index - b.index);

  let expected = state.optionCount;
  if (expected === 0) expected = 0;
  const accepted: OptionMarker[] = [];
  for (const marker of raw) {
    if (marker.letter === expected) {
      accepted.push(marker);
      expected += 1;
      if (expected > 3) break;
    }
  }
  if (accepted.length === 0) return null;
  if (accepted[0].letter !== 0 && state.optionCount === 0) return null;
  return accepted;
}

function extractPairsFromLine(
  line: string,
  maxQuestion: number,
): Array<{ number: number; letter: number }> {
  const pairs: Array<{ number: number; letter: number }> = [];
  // Some PDFs emit every glyph as a separate run, producing "1 4 . ( A )".
  // Compact only strongly character-spaced lines before looking for key pairs.
  const tokens = line.split(/\s+/).filter(Boolean);
  const singles = tokens.filter((token) => token.length === 1).length;
  const source =
    tokens.length >= 8 && singles / tokens.length > 0.65 ? tokens.join("") : line;
  const re =
    /(?:^|[\s,;|/(])(?:Q(?:uestion)?\s*[.:#]?\s*)?(\d{1,3})\s*(?:[.)\]:\-–—]\s*)?[\(\[]?\s*([A-Da-d])\s*[\)\]]?(?=$|[\s,;|/.])/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const number = Number.parseInt(match[1], 10);
    if (number < 1 || number > maxQuestion) continue;
    pairs.push({
      number,
      letter: match[2].toUpperCase().charCodeAt(0) - 65,
    });
  }
  return pairs;
}

function extractTablePairs(
  lines: string[],
  maxQuestion: number,
): Array<{ number: number; letter: number }> {
  const pairs: Array<{ number: number; letter: number }> = [];
  for (let i = 0; i < lines.length - 1; i += 1) {
    const numberLine = lines[i].trim();
    if (!/^(?:\d{1,3}[\s,;|]+){2,}\d{1,3}\s*$/.test(numberLine)) continue;
    const numbers = numberLine.match(/\d{1,3}/g)?.map(Number) ?? [];
    if (numbers.length < 3) continue;

    for (let j = i + 1; j <= Math.min(i + 3, lines.length - 1); j += 1) {
      const letterLine = lines[j].trim();
      const letters = letterLine.match(/[A-Da-d]/g) ?? [];
      const compact = letterLine.replace(/[\s,;|()[\].]/g, "");
      if (letters.length !== numbers.length) continue;
      if (compact.length !== numbers.length) continue;
      numbers.forEach((number, index) => {
        if (number >= 1 && number <= maxQuestion) {
          pairs.push({
            number,
            letter: letters[index].toUpperCase().charCodeAt(0) - 65,
          });
        }
      });
      break;
    }
  }
  return pairs;
}

function findKeyStart(lines: string[]): { index: number; heading: string | null } | null {
  // A key can have several headings ("ANSWER KEY", then "EXPLANATIONS"), so the
  // earliest heading after the question section marks the start of the key.
  // This keeps answer tables out of the question body.
  const searchFrom = Math.floor(lines.length * 0.4);
  for (let i = searchFrom; i < lines.length; i += 1) {
    if (!KEY_HEADING_RE.test(lines[i])) continue;
    const tail = lines.slice(i + 1);
    const answersInTail =
      tail.reduce((sum, line) => sum + extractPairsFromLine(line, 300).length, 0) +
      extractTablePairs(tail, 300).length;
    if (answersInTail >= 1) return { index: i, heading: lines[i] };
  }

  // No heading: look for a dense answer-key tail (e.g. "1. B 2. C ...").
  const startSearch = Math.floor(lines.length * 0.55);
  let runStart = -1;
  let entries = 0;
  let bestStart = -1;
  let bestEntries = 0;
  for (let i = startSearch; i < lines.length; i += 1) {
    const pairCount = extractPairsFromLine(lines[i], 300).length;
    const isTableNumber = /^(?:\d{1,3}[\s,;|]+){2,}\d{1,3}\s*$/.test(lines[i].trim());
    const answerLike = pairCount > 0 || isTableNumber;
    if (answerLike) {
      if (runStart < 0) {
        runStart = i;
        entries = 0;
      }
      entries += Math.max(1, pairCount);
      if (entries >= 2 && entries > bestEntries) {
        bestStart = runStart;
        bestEntries = entries;
      }
    } else if (runStart >= 0) {
      // Allow blank lines inside the key, stop at real prose.
      if (lines[i].trim() === "") continue;
      runStart = -1;
      entries = 0;
    }
  }
  if (bestStart >= 0) return { index: bestStart, heading: null };
  return null;
}

/**
 * Parses a paper from positioned text lines. This function is pure so it can be
 * tested without a browser, and deliberately refuses to guess missing answers.
 */
export function parsePaper(
  rawLines: PdfLine[],
  options: { hasAnswerKey: boolean },
): ParseResult {
  const warnings: string[] = [];
  const cleaned = removeHeadersAndFooters(rawLines);
  const lines = cleaned.lines;

  if (lines.length === 0) {
    return {
      questions: [],
      warnings: ["No selectable text could be read from this PDF."],
      answerKeyDetected: false,
      answerKeyConfidence: "none",
      mappedAnswers: 0,
      removedHeaderLines: 0,
    };
  }

  const texts = lines.map((line) => line.text);
  const keyStart = findKeyStart(texts);
  const bodyLines = keyStart ? lines.slice(0, keyStart.index) : lines;
  const keyLines = keyStart ? lines.slice(keyStart.index + 1) : [];

  let candidates = findCandidates(bodyLines, false);
  let chain = bestChain(candidates);
  if (chain.candidates.length < 2) {
    const loose = findCandidates(bodyLines, true);
    const looseChain = bestChain(loose);
    if (looseChain.candidates.length > chain.candidates.length) {
      candidates = loose;
      chain = looseChain;
    }
  }

  if (chain.candidates.length === 0) {
    return {
      questions: [],
      warnings: [
        ...warnings,
        "No numbered questions were detected. The numbering style may be unsupported — you can add questions manually in the review screen.",
      ],
      answerKeyDetected: false,
      answerKeyConfidence: "none",
      mappedAnswers: 0,
      removedHeaderLines: cleaned.removed,
    };
  }

  if (chain.gaps.length > 0) {
    warnings.push(
      `Question numbering skips ${chain.gaps.slice(0, 6).join(", ")}${
        chain.gaps.length > 6 ? "…" : ""
      }. Those questions may have been missed.`,
    );
  }

  const ignored = candidates.filter((candidate) => !chain.candidates.includes(candidate));
  if (ignored.length > 0) {
    warnings.push(
      `${ignored.length} possible question marker${ignored.length === 1 ? "" : "s"} did not fit the numbered sequence and ${ignored.length === 1 ? "was" : "were"} not parsed. Review the paper carefully.`,
    );
  }

  const questions: Question[] = [];
  for (let index = 0; index < chain.candidates.length; index += 1) {
    const block = chain.candidates[index];
    const end = chain.candidates[index + 1]?.index ?? bodyLines.length;
    const state: OptionState = {
      questionParts: [],
      options: [],
      explanationParts: [],
      optionCount: 0,
      inExplanation: false,
      answerFromInline: null,
    };

    const blockLines = bodyLines.slice(block.index, end);
    addText(state.questionParts, block.rest);
    // Skip the question's own line so prose beginning with "A ..." cannot be
    // mistaken for the start of a bare-letter option set.
    const bareOptionMarkers = findBareOptionSequences(
      blockLines.slice(1).map((line) => line.text),
    );

    for (let li = 1; li < blockLines.length; li += 1) {
      const line = normalizeLine(blockLines[li].text);
      if (!line) continue;

      const explanationMatch = EXPLANATION_RE.exec(line);
      if (explanationMatch) {
        state.inExplanation = true;
        state.explanationParts.push(explanationMatch[1].trim());
        continue;
      }

      if (options.hasAnswerKey && state.answerFromInline === null) {
        const answerMatch = INLINE_ANSWER_RE.exec(line);
        if (answerMatch) {
          const letter = answerMatch[1].toUpperCase().charCodeAt(0) - 65;
          if (letter >= 0 && letter <= 3) {
            state.answerFromInline = letter;
            continue;
          }
        }
      }

      const markers = collectOptionMarkers(line, state, bareOptionMarkers.get(li - 1));
      if (markers) {
        let cursor = 0;
        for (const marker of markers) {
          const before = line.slice(cursor, marker.index);
          if (state.optionCount === 0) {
            addText(state.questionParts, before);
          } else if (state.inExplanation) {
            addText(state.explanationParts, before);
          } else {
            const current = state.optionCount - 1;
            state.options[current] = joinParts(state.options[current] ?? "", before);
          }
          if (marker.letter === 0) {
            state.options[0] = "";
            state.optionCount = 1;
          } else {
            state.options[marker.letter] = "";
            state.optionCount = marker.letter + 1;
          }
          cursor = marker.end;
        }
        appendToCurrent(state, line.slice(cursor));
        continue;
      }

      appendToCurrent(state, line);
    }

    const questionWarnings: string[] = [];
    const optionTexts = Array.from({ length: 4 }, (_, i) => normalizeLine(state.options[i] ?? ""));
    const populated = optionTexts.filter(Boolean).length;
    if (populated === 0) {
      questionWarnings.push("No A/B/C/D options were extracted.");
    } else if (populated < 4) {
      questionWarnings.push(`Only ${populated} of 4 options were extracted.`);
    }

    const text = state.questionParts.join("\n").trim();
    if (!text) questionWarnings.push("Question text is empty.");

    questions.push({
      id: createId("q"),
      number: block.number,
      text: text || `Question ${block.number}`,
      options: optionTexts,
      correctAnswer: state.answerFromInline,
      explanation: state.explanationParts.join("\n").trim() || null,
      warnings: questionWarnings,
      page: blockLines[0]?.page ?? null,
      source: "pdf",
    });
  }

  const maxQuestion = Math.max(...questions.map((question) => question.number));
  let mappedAnswers = 0;
  let answerKeyDetected = false;
  let answerKeyConfidence: ParseResult["answerKeyConfidence"] = "none";

  if (options.hasAnswerKey) {
    const keyLinesText = keyStart
      ? lines.slice(keyStart.index).map((line) => line.text)
      : [];

    const pairs: Array<{ number: number; letter: number; line: number }> = [];
    keyLinesText.forEach((line, lineIndex) => {
      for (const pair of extractPairsFromLine(line, maxQuestion)) {
        pairs.push({ ...pair, line: lineIndex });
      }
    });
    for (const pair of extractTablePairs(keyLinesText, maxQuestion)) {
      pairs.push({ ...pair, line: 0 });
    }

    if (pairs.length > 0) {
      answerKeyDetected = true;
      const byNumber = new Map<number, Set<number>>();
      for (const pair of pairs) {
        let set = byNumber.get(pair.number);
        if (!set) {
          set = new Set();
          byNumber.set(pair.number, set);
        }
        set.add(pair.letter);
      }

      const conflicts: number[] = [];
      for (const question of questions) {
        const letters = byNumber.get(question.number);
        if (!letters || letters.size === 0) continue;
        if (letters.size > 1) {
          conflicts.push(question.number);
          question.warnings.push(
            `Answer key contains conflicting answers (${[...letters]
              .map((letter) => String.fromCharCode(65 + letter))
              .join(", ")}). Left unresolved.`,
          );
          question.correctAnswer = null;
          continue;
        }
        // Only fill when the parser did not already find an explicit answer in
        // the question block. Conflicting inline/key answers are not guessed.
        const [letter] = [...letters];
        if (question.correctAnswer !== null && question.correctAnswer !== letter) {
          question.warnings.push(
            "Inline answer and answer key disagree. Left unresolved.",
          );
          question.correctAnswer = null;
        } else {
          question.correctAnswer = letter;
        }
      }

      mappedAnswers = questions.filter((q) => q.correctAnswer !== null).length;

      if (conflicts.length > 0) {
        warnings.push(
          `Conflicting answers were found for ${conflicts.length} question${
            conflicts.length === 1 ? "" : "s"
          }. They were left unanswered for you to review.`,
        );
      }

      const scoredRatio = questions.length > 0 ? mappedAnswers / questions.length : 0;
      answerKeyConfidence = scoredRatio >= 0.8 ? "high" : scoredRatio > 0 ? "partial" : "none";
      if (scoredRatio < 0.8) {
        warnings.push(
          `Only ${mappedAnswers} of ${questions.length} questions could be matched to the answer key. Missing answers were left blank.`,
        );
      }

      // Solutions are only attached when the key has an explanation section;
      // a plain answer table must not be mistaken for explanations.
      const heading = keyStart?.heading ?? "";
      const hasSolutionSection = /solution|explanation/i.test(heading) ||
        keyLinesText.some((line) => /^\s*(?:explanation|solution)/i.test(line));

      if (hasSolutionSection) {
        const explanations = extractSolutions(keyLinesText, maxQuestion);
        for (const question of questions) {
          const explanation = explanations.get(question.number);
          if (explanation && !question.explanation) question.explanation = explanation;
        }
      }
    } else {
      warnings.push(
        "An answer key was requested, but no reliable answer-key section was found. No answers were guessed.",
      );
    }

    const missing = questions.filter((q) => q.correctAnswer === null);
    if (answerKeyDetected && missing.length > 0 && mappedAnswers > 0) {
      // The partial-coverage warning above covers this; keep one concise note.
    } else if (!answerKeyDetected) {
      warnings.push(
        "You can still review the questions, but scores will only be calculated for questions with a correct answer.",
      );
    }
  } else {
    for (const question of questions) question.correctAnswer = null;
  }

  return {
    questions,
    warnings,
    answerKeyDetected,
    answerKeyConfidence,
    mappedAnswers,
    removedHeaderLines: cleaned.removed,
  };
}

function extractSolutions(lines: string[], maxQuestion: number): Map<number, string> {
  const result = new Map<number, string>();
  let currentQuestion: number | null = null;
  let currentText: string[] = [];

  const flush = () => {
    if (currentQuestion !== null && currentText.length > 0) {
      const text = currentText.join(" ").trim();
      if (text) result.set(currentQuestion, text);
    }
    currentText = [];
  };

  for (const raw of lines) {
    const line = normalizeLine(raw);
    if (!line) continue;
    if (KEY_HEADING_RE.test(line)) continue;

    const entry = /^\s*(?:Q(?:uestion)?\s*[.:#]?\s*)?(\d{1,3})\s*[.)\]:\-–—]?\s*[\(\[]?([A-Da-d])[\)\]]?\s*(.*)$/i.exec(line);
    if (entry) {
      const number = Number.parseInt(entry[1], 10);
      if (number >= 1 && number <= maxQuestion) {
        flush();
        currentQuestion = number;
        const rest = entry[3].trim();
        // Avoid swallowing the next table pair as explanation text.
        if (rest && extractPairsFromLine(rest, maxQuestion).length === 0 && rest.length > 8) {
          currentText.push(rest);
        }
        continue;
      }
    }

    if (currentQuestion !== null) {
      // Stop at a new page header or a table row.
      if (/^(?:\d{1,3}[\s,;|]+){2,}\d{1,3}\s*$/.test(line)) {
        flush();
        currentQuestion = null;
        continue;
      }
      currentText.push(line);
    }
  }
  flush();
  return result;
}
