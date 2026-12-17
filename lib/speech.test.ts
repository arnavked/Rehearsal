import { describe, expect, it } from "vitest";
import {
  cleanForSpeech,
  joinTranscript,
  MAX_SPEECH_CHUNK_CHARS,
  newSpeechQueue,
  pickVoice,
  settleQueue,
  splitForSpeech,
  takeSpeakablePrefix,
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

describe("takeSpeakablePrefix", () => {
  it("returns nothing until a sentence has finished", () => {
    expect(takeSpeakablePrefix("Can you walk me through")).toEqual({
      ready: "",
      rest: "Can you walk me through",
    });
  });

  it("holds back a sentence whose punctuation has no space after it yet", () => {
    expect(takeSpeakablePrefix("Thanks for joining.")).toEqual({
      ready: "",
      rest: "Thanks for joining.",
    });
  });

  it("splits at the last finished sentence and keeps the tail", () => {
    expect(
      takeSpeakablePrefix("Thanks. Tell me about it? And then wh"),
    ).toEqual({
      ready: "Thanks. Tell me about it? ",
      rest: "And then wh",
    });
  });

  it("does not split inside numbers or at line-less abbreviations", () => {
    expect(takeSpeakablePrefix("It grew 3.5x in v2.0 across")).toEqual({
      ready: "",
      rest: "It grew 3.5x in v2.0 across",
    });
  });

  it("treats a line break as the end of a segment", () => {
    expect(takeSpeakablePrefix("1. First point\n2. Sec")).toEqual({
      ready: "1. First point\n",
      rest: "2. Sec",
    });
  });

  it("never loses text: ready + rest rebuilds the input", () => {
    const text = 'He said "Yes!" Then left. Next';
    const { ready, rest } = takeSpeakablePrefix(text);
    expect(ready + rest).toBe(text);
  });
});

describe("takeSpeakablePrefix abbreviations", () => {
  it("does not cut after e.g., i.e. or a title", () => {
    expect(takeSpeakablePrefix("Name a tool, e.g. Python").ready).toBe("");
    expect(takeSpeakablePrefix("Ask Dr. Lee").ready).toBe("");
    expect(takeSpeakablePrefix("Name one, e.g. Python. Then").ready).toBe(
      "Name one, e.g. Python. ",
    );
  });
});

describe("settleQueue", () => {
  const queue = (over: Partial<ReturnType<typeof newSpeechQueue>>) => ({
    ...newSpeechQueue(false),
    ...over,
  });

  it("is busy while utterances are pending", () => {
    expect(settleQueue(queue({ pending: 1, ended: true }))).toEqual({
      idle: false,
      finish: false,
    });
  });

  it("stays busy between sentences of a reply still arriving", () => {
    expect(settleQueue(queue({ started: true }))).toEqual({
      idle: false,
      finish: false,
    });
  });

  it("finishes once when the reply has ended and nothing is pending", () => {
    expect(settleQueue(queue({ started: true, ended: true }))).toEqual({
      idle: true,
      finish: true,
    });
    expect(
      settleQueue(queue({ started: true, ended: true, done: true })).finish,
    ).toBe(false);
  });

  it("finishes straight away when there was nothing to say", () => {
    expect(settleQueue(queue({ ended: true })).finish).toBe(true);
  });

  it("never finishes a closed (stopped) queue", () => {
    expect(settleQueue(newSpeechQueue(true))).toEqual({
      idle: true,
      finish: false,
    });
  });
});
