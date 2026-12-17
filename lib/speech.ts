/**
 * Pure helpers for voice mode. Browser APIs live in app/use-voice.ts; keeping
 * the text handling here makes it testable without a browser.
 */

/** Chrome cuts off long utterances (~15 s), so speak in short chunks. */
export const MAX_SPEECH_CHUNK_CHARS = 180;

/** Removes markup a speech engine would read out loud ("asterisk asterisk"). */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits text into sentence-sized pieces no longer than `max` characters. */
export function splitForSpeech(
  text: string,
  max: number = MAX_SPEECH_CHUNK_CHARS,
): string[] {
  const sentences = text
    .split(/(?<=[.!?…])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const push = (piece: string) => {
    if (piece) chunks.push(piece);
  };

  for (const sentence of sentences) {
    // A single very long sentence is broken on word boundaries.
    if (sentence.length > max) {
      push(current);
      current = "";

      let line = "";
      for (const word of sentence.split(" ")) {
        if (line && line.length + 1 + word.length > max) {
          push(line);
          line = word;
        } else {
          line = line ? `${line} ${word}` : word;
        }
      }
      current = line;
      continue;
    }

    if (current && current.length + 1 + sentence.length > max) {
      push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }

  push(current);
  return chunks;
}

export interface VoiceLike {
  lang: string;
  name: string;
}

function hash(text: string): number {
  let value = 0;
  for (let index = 0; index < text.length; index += 1) {
    value = (value * 31 + text.charCodeAt(index)) >>> 0;
  }
  return value;
}

/**
 * Chooses an English voice for a persona. The choice is deterministic, so the
 * same persona always sounds the same, and different personas tend to sound
 * different when the device offers several voices.
 */
export function pickVoice<T extends VoiceLike>(
  voices: readonly T[],
  personaId: string,
): T | null {
  const english = voices
    .filter((voice) => voice.lang.toLowerCase().startsWith("en"))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (english.length === 0) return null;

  return english[hash(personaId) % english.length];
}

/** Appends dictated text to existing text with a single separating space. */
export function joinTranscript(base: string, addition: string): string {
  const left = base.replace(/\s+$/, "");
  const right = addition.trim();
  if (!left) return right;
  if (!right) return left;
  return `${left} ${right}`;
}

/** How long you can stay silent in voice mode before your answer is sent. */
export const SILENCE_SEND_MS = 6_000;

export type VoicePhase =
  "thinking" | "speaking" | "listening" | "paused" | "your-turn";

/**
 * Where a voice conversation is right now, in priority order: waiting on the
 * interviewer, the interviewer talking, you talking, or idle (mic paused or
 * unavailable).
 */
export function voicePhase(state: {
  busy: boolean;
  speaking: boolean;
  listening: boolean;
  paused: boolean;
}): VoicePhase {
  if (state.busy) return "thinking";
  if (state.speaking) return "speaking";
  if (state.listening) return "listening";
  return state.paused ? "paused" : "your-turn";
}

/**
 * For speaking a reply while it is still being written: splits off everything
 * up to the last finished sentence ("ready") and keeps the unfinished tail
 * ("rest") for later. A sentence only counts as finished once whitespace
 * follows its punctuation, so a half-written "3.5" or "e.g" is never cut.
 */
export function takeSpeakablePrefix(text: string): {
  ready: string;
  rest: string;
} {
  const boundary = /[.!?…]+["'\u201d\u2019)\]]*\s+|\n+/g;
  let cut = 0;

  for (let match = boundary.exec(text); match; match = boundary.exec(text)) {
    // "2. " at the start of a list item is a marker, not the end of a sentence.
    const plainDot = /^\.\s+$/.test(match[0]);
    const isListMarker =
      plainDot && /(?:^|\s)\d{1,2}$/.test(text.slice(0, match.index));
    // "e.g. Python" or "Dr. Lee" must not be split into two utterances.
    const isAbbreviation =
      plainDot &&
      /\b(?:e\.g|i\.e|vs|Dr|Mr|Mrs|Ms|U\.S)\.$/i.test(
        text.slice(0, match.index + 1),
      );
    if (isListMarker || isAbbreviation) continue;

    cut = match.index + match[0].length;
  }

  return { ready: text.slice(0, cut), rest: text.slice(cut) };
}

/**
 * Bookkeeping for a spoken reply. `pending` is utterances not finished yet,
 * `started` that one has begun, `ended` that no more text is coming and
 * `done` that the finish callback has run.
 */
export type SpeechQueue = {
  pending: number;
  started: boolean;
  ended: boolean;
  done: boolean;
};

/** A fresh queue; `closed` means nothing is being spoken. */
export const newSpeechQueue = (closed: boolean): SpeechQueue => ({
  pending: 0,
  started: false,
  ended: closed,
  done: closed,
});

/**
 * Where a queue stands after an utterance ends. `idle`: not speaking any
 * more (between sentences of a reply still arriving it stays false, so the
 * screen does not flicker). `finish`: run the finish callback now, once.
 */
export function settleQueue(queue: SpeechQueue): {
  idle: boolean;
  finish: boolean;
} {
  const idle = queue.pending === 0 && !(queue.started && !queue.ended);
  return { idle, finish: idle && queue.ended && !queue.done };
}
