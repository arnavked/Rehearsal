export const MAX_RESUME_TEXT_CHARS = 30_000;
export const MAX_RESUME_CHUNKS = 48;
export const MAX_RESUME_CHUNK_CHARS = 1_800;
export const MAX_RESUME_CHUNK_TOTAL_CHARS = 40_000;

const CHUNK_TARGET_CHARS = 1_500;
const OVERLAP_WORDS = 25;

const STOP_WORDS = new Set([
  "about",
  "after",
  "all",
  "any",
  "because",
  "just",
  "like",
  "much",
  "only",
  "over",
  "some",
  "than",
  "then",
  "very",
  "while",
  "yes",
  "again",
  "also",
  "and",
  "are",
  "been",
  "am",
  "an",
  "as",
  "at",
  "be",
  "by",
  "do",
  "he",
  "if",
  "in",
  "is",
  "it",
  "me",
  "my",
  "no",
  "of",
  "on",
  "or",
  "so",
  "to",
  "up",
  "us",
  "we",
  "before",
  "being",
  "but",
  "can",
  "could",
  "did",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "her",
  "him",
  "his",
  "how",
  "into",
  "its",
  "more",
  "not",
  "our",
  "out",
  "she",
  "that",
  "the",
  "their",
  "them",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

export function normalizeResumeText(text: string): string {
  return text
    .replace(/\u0000/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[\t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkResumeText(text: string): string[] {
  const words = normalizeResumeText(text).split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let currentWords: string[] = [];
  let currentLength = 0;

  // Emit a chunk, hard-splitting it if it somehow exceeds the maximum size.
  // `isValidResumeChunks` rejects any chunk longer than MAX_RESUME_CHUNK_CHARS,
  // so every string returned here must stay within that bound.
  const emit = (chunk: string) => {
    for (let start = 0; start < chunk.length; start += MAX_RESUME_CHUNK_CHARS) {
      const piece = chunk.slice(start, start + MAX_RESUME_CHUNK_CHARS);
      if (piece.trim()) chunks.push(piece);
    }
  };

  const flush = () => {
    if (currentWords.length === 0) return;

    emit(currentWords.join(" "));

    // Carry a small overlap into the next chunk, but only if it leaves room
    // for new content under the hard maximum.
    let overlapWords = currentWords.slice(-OVERLAP_WORDS);
    while (
      overlapWords.length > 0 &&
      overlapWords.join(" ").length > MAX_RESUME_CHUNK_CHARS - 1
    ) {
      overlapWords = overlapWords.slice(1);
    }

    currentWords = overlapWords;
    currentLength = currentWords.join(" ").length;
  };

  for (const word of words) {
    // A single token longer than a whole chunk (e.g. a huge URL) is emitted on
    // its own so it cannot push a normal chunk past the maximum size.
    if (word.length > MAX_RESUME_CHUNK_CHARS) {
      flush();
      emit(word);
      currentWords = [];
      currentLength = 0;
      continue;
    }

    if (currentWords.length > 0) {
      const nextLength = currentLength + 1 + word.length;
      if (nextLength > CHUNK_TARGET_CHARS) {
        flush();

        // If the overlap plus this word would still overflow, drop the overlap.
        if (
          currentWords.length > 0 &&
          currentLength + 1 + word.length > MAX_RESUME_CHUNK_CHARS
        ) {
          currentWords = [];
          currentLength = 0;
        }
      }
    }

    currentLength += (currentWords.length > 0 ? 1 : 0) + word.length;
    currentWords.push(word);
  }

  if (currentWords.length > 0) {
    emit(currentWords.join(" "));
  }

  return chunks.slice(0, MAX_RESUME_CHUNKS);
}

export function isValidResumeChunks(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length > MAX_RESUME_CHUNKS) return false;

  let totalLength = 0;
  for (const chunk of value) {
    if (
      typeof chunk !== "string" ||
      chunk.trim().length === 0 ||
      chunk.length > MAX_RESUME_CHUNK_CHARS
    ) {
      return false;
    }

    totalLength += chunk.length;
    if (totalLength > MAX_RESUME_CHUNK_TOTAL_CHARS) return false;
  }

  return true;
}

/**
 * Lowercases text into search terms. Inner punctuation is kept so "c++",
 * "c#" and "node.js" stay intact, but leading and trailing dots are stripped
 * so a word at the end of a sentence ("app.") still matches "app".
 */
export function tokenize(text: string): string[] {
  const terms: string[] = [];

  for (const raw of text.toLowerCase().match(/[a-z0-9+#.]{2,}/g) ?? []) {
    const term = raw.replace(/^\.+|\.+$/g, "");
    if (term.length < 2 || STOP_WORDS.has(term) || /^\d+$/.test(term)) continue;
    terms.push(term);
  }

  return terms;
}

export function retrieveResumeChunks(
  chunks: string[],
  query: string,
  limit = 3,
): string[] {
  if (chunks.length === 0) return [];

  const queryTerms = [...new Set(tokenize(query))].slice(0, 80);
  if (queryTerms.length === 0) return chunks.slice(0, limit);

  const ranked = chunks
    .map((chunk, index) => {
      const termCounts = new Map<string, number>();
      for (const term of tokenize(chunk)) {
        termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
      }

      const score = queryTerms.reduce((total, term) => {
        const count = termCounts.get(term) ?? 0;
        return total + (count > 0 ? 1 + Math.log1p(Math.min(count, 3)) : 0);
      }, 0);

      return { chunk, index, score };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, limit)
    .sort((left, right) => left.index - right.index);

  return ranked.length > 0
    ? ranked.map((item) => item.chunk)
    : chunks.slice(0, limit);
}
