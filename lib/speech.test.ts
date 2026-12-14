import { describe, expect, it } from "vitest";
import {
  cleanForSpeech,
  joinTranscript,
  MAX_SPEECH_CHUNK_CHARS,
  pickVoice,
  splitForSpeech,
  voicePhase,
} from "./speech";

describe("cleanForSpeech", () => {
  it("removes markdown symbols, links and code blocks", () => {
    expect(
      cleanForSpeech(
        "**Great** answer. See [the docs](http://x.io) `now`.\n\n```js\ncode()\n```",
      ),
    ).toBe("Great answer. See the docs now.");
  });

  it("collapses whitespace", () => {
    expect(cleanForSpeech("  one \n\n two  ")).toBe("one two");
  });
});

describe("splitForSpeech", () => {
  it("keeps short text as one chunk", () => {
    expect(splitForSpeech("Hello there. How are you?")).toEqual([
      "Hello there. How are you?",
    ]);
  });

  it("keeps every chunk within the limit and loses no words", () => {
    const text = Array.from(
      { length: 30 },
      (_, index) => `Sentence number ${index} is a fairly ordinary sentence.`,
    ).join(" ");
    const chunks = splitForSpeech(text);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_SPEECH_CHUNK_CHARS);
    }
    expect(chunks.join(" ")).toBe(text);
  });

  it("breaks one very long sentence on word boundaries", () => {
    const text = "word ".repeat(100).trim();
    const chunks = splitForSpeech(text, 50);

    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(50);
    expect(chunks.join(" ")).toBe(text);
  });

  it("returns nothing for empty text", () => {
    expect(splitForSpeech("")).toEqual([]);
  });
});

describe("pickVoice", () => {
  const voices = [
    { name: "Zira", lang: "en-US" },
    { name: "David", lang: "en-US" },
    { name: "Hortense", lang: "fr-FR" },
    { name: "Ravi", lang: "en-IN" },
  ];

  it("only returns English voices and is deterministic", () => {
    const first = pickVoice(voices, "hiring-manager");
    expect(first?.lang.startsWith("en")).toBe(true);
    expect(pickVoice(voices, "hiring-manager")).toBe(first);
  });

  it("returns null when no English voice exists", () => {
    expect(pickVoice([{ name: "Hortense", lang: "fr-FR" }], "x")).toBeNull();
  });
});

describe("joinTranscript", () => {
  it("joins with a single space and ignores empty sides", () => {
    expect(joinTranscript("Hello ", " world")).toBe("Hello world");
    expect(joinTranscript("", "world")).toBe("world");
    expect(joinTranscript("Hello", "")).toBe("Hello");
  });
});

describe("voicePhase", () => {
  const idle = {
    busy: false,
    speaking: false,
    listening: false,
    paused: false,
  };

  it("prioritises thinking, then speaking, then listening", () => {
    expect(voicePhase({ ...idle, busy: true, speaking: true })).toBe(
      "thinking",
    );
    expect(voicePhase({ ...idle, speaking: true, listening: true })).toBe(
      "speaking",
    );
    expect(voicePhase({ ...idle, listening: true })).toBe("listening");
  });

  it("distinguishes a paused mic from an open turn", () => {
    expect(voicePhase({ ...idle, paused: true })).toBe("paused");
    expect(voicePhase(idle)).toBe("your-turn");
  });
});
