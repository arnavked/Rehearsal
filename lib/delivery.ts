/**
 * Delivery metrics for a rehearsal: how long answers are, how many filler
 * words they contain, and (for dictated answers) roughly how fast they were
 * spoken. Everything here is a plain function so the client can show the
 * numbers and the server can recompute them from the transcript.
 */

export interface FillerCount {
  word: string;
  count: number;
}

export interface DeliveryStats {
  answers: number;
  totalWords: number;
  avgWords: number;
  longestWords: number;
  fillerTotal: number;
  topFillers: FillerCount[];
  /** Approximate words per minute across dictated answers, if any. */
  paceWpm: number | null;
}

const SINGLE_FILLERS = new Set([
  "um",
  "umm",
  "uh",
  "uhh",
  "er",
  "erm",
  "hmm",
  "ah",
  "basically",
  "actually",
  "literally",
  "honestly",
]);

const PHRASE_FILLERS = new Set(["you know", "i mean", "sort of", "kind of"]);

// "like" is a filler only some of the time ("I like it", "would like to").
// Skip the common non-filler uses; the result is a heuristic, not a verdict.
const LIKE_NOT_FILLER_AFTER = new Set([
  "i",
  "you",
  "we",
  "they",
  "i'd",
  "we'd",
  "you'd",
  "they'd",
  "would",
  "to",
  "do",
  "don't",
  "didn't",
  "doesn't",
  "not",
  "and",
  "look",
  "looks",
  "feel",
  "feels",
  "sound",
  "sounds",
  "seems",
  "something",
  "anything",
  "nothing",
  "someone",
  "just",
  "more",
  "much",
  "exactly",
  "people",
]);

export function tokenizeWords(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? []
  );
}

export function countWords(text: string): number {
  return tokenizeWords(text).length;
}

export function countFillers(text: string): FillerCount[] {
  const tokens = tokenizeWords(text);
  const counts = new Map<string, number>();
  const bump = (word: string) => counts.set(word, (counts.get(word) ?? 0) + 1);

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const next = tokens[index + 1];

    if (next && PHRASE_FILLERS.has(`${token} ${next}`)) {
      bump(`${token} ${next}`);
      index += 1;
      continue;
    }

    if (SINGLE_FILLERS.has(token)) {
      bump(token);
    } else if (
      token === "like" &&
      next !== "to" &&
      !LIKE_NOT_FILLER_AFTER.has(tokens[index - 1] ?? "")
    ) {
      bump("like");
    }
  }

  return [...counts.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
}

/** Pace is only meaningful for dictated answers long enough to measure. */
export const MIN_PACE_MS = 5_000;
export const MIN_PACE_WORDS = 10;

export function computePaceWpm(
  samples: readonly { words: number; ms: number }[],
): number | null {
  let words = 0;
  let ms = 0;

  for (const sample of samples) {
    if (sample.ms >= MIN_PACE_MS && sample.words >= MIN_PACE_WORDS) {
      words += sample.words;
      ms += sample.ms;
    }
  }

  if (ms === 0) return null;
  return Math.round(words / (ms / 60_000));
}

/** Accepts only a believable number from the client (it is not trusted). */
export function sanitizePace(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < 20 || value > 400) return null;
  return Math.round(value);
}

export function analyzeDelivery(
  answers: readonly string[],
  paceWpm: number | null = null,
): DeliveryStats | null {
  const wordCounts = answers.map(countWords).filter((count) => count > 0);
  if (wordCounts.length === 0) return null;

  const fillerTotals = new Map<string, number>();
  for (const answer of answers) {
    for (const { word, count } of countFillers(answer)) {
      fillerTotals.set(word, (fillerTotals.get(word) ?? 0) + count);
    }
  }

  const allFillers = [...fillerTotals.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));

  const totalWords = wordCounts.reduce((sum, count) => sum + count, 0);

  return {
    answers: wordCounts.length,
    totalWords,
    avgWords: Math.round(totalWords / wordCounts.length),
    longestWords: Math.max(...wordCounts),
    fillerTotal: allFillers.reduce((sum, filler) => sum + filler.count, 0),
    topFillers: allFillers.slice(0, 3),
    paceWpm,
  };
}

export type PaceLabel = "slow" | "steady" | "fast";

/** Conversational speech is typically about 110-160 words per minute. */
export function paceLabel(wpm: number): PaceLabel {
  if (wpm < 110) return "slow";
  if (wpm > 165) return "fast";
  return "steady";
}

/** Plain-language summary handed to the coach as extra context. */
export function describeDelivery(stats: DeliveryStats): string {
  const fillers =
    stats.fillerTotal === 0
      ? "no filler words detected"
      : `${stats.fillerTotal} filler word${stats.fillerTotal === 1 ? "" : "s"} (most common: ${stats.topFillers
          .map((filler) => `"${filler.word}" x${filler.count}`)
          .join(", ")})`;

  const pace =
    stats.paceWpm === null
      ? "pace not measured (answers were typed or too short)"
      : `about ${stats.paceWpm} words per minute (${paceLabel(stats.paceWpm)})`;

  return [
    `- Answers: ${stats.answers}, averaging ${stats.avgWords} words (longest ${stats.longestWords}).`,
    `- Fillers: ${fillers}.`,
    `- Speaking pace: ${pace}.`,
  ].join("\n");
}

/**
 * Extra system-prompt text for the feedback coach, or "" when there is
 * nothing to measure. Built on the server from the transcript so the numbers
 * cannot be made up by a client (only the pace comes from the browser, and it
 * is range-checked).
 */
export function buildDeliveryContext(
  answers: readonly string[],
  paceWpm: number | null,
): string {
  const stats = analyzeDelivery(answers, paceWpm);
  if (!stats) return "";

  return [
    'Delivery metrics measured from the user\'s answers. Filler and pace figures are approximate, and browser dictation often leaves out "um" and "uh":',
    describeDelivery(stats),
    "If one of these is clearly worth changing, add ONE short delivery note to your feedback that cites the number. Otherwise leave delivery out. Never invent metrics.",
  ].join("\n");
}
