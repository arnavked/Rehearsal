import { describe, expect, it } from "vitest";
import {
  chunkResumeText,
  isValidResumeChunks,
  MAX_RESUME_CHUNK_CHARS,
  retrieveResumeChunks,
  tokenize,
} from "./resume-rag";

describe("tokenize", () => {
  it("strips trailing punctuation but keeps c++, c# and node.js intact", () => {
    expect(
      tokenize("Built the checkout app. Used C++, C# and Node.js."),
    ).toEqual(expect.arrayContaining(["app", "c++", "c#", "node.js"]));
    expect(tokenize("shipped app.")).toEqual(["shipped", "app"]);
  });

  it("drops short filler words", () => {
    expect(tokenize("It is my job to be in charge of it")).toEqual([
      "job",
      "charge",
    ]);
  });
});

describe("retrieveResumeChunks keyword matching", () => {
  it("matches a sentence-final word against the same word mid-sentence", () => {
    const chunks = ["Led payments migration at Acme", "Hobbies: climbing"];
    expect(retrieveResumeChunks(chunks, "I owned the payments.", 1)).toEqual([
      chunks[0],
    ]);
  });
});

describe("chunkResumeText", () => {
  it("keeps every chunk within the hard size limit", () => {
    const text = "experience shipped production systems ".repeat(700);
    const chunks = chunkResumeText(text);

    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_RESUME_CHUNK_CHARS);
    }
    expect(isValidResumeChunks(chunks)).toBe(true);
  });

  it("hard-splits a single pathological token instead of emitting an oversized chunk", () => {
    const chunks = chunkResumeText(
      "a".repeat(MAX_RESUME_CHUNK_CHARS * 2 + 123),
    );

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_RESUME_CHUNK_CHARS);
      expect(chunk.length).toBeGreaterThan(0);
    }
    expect(isValidResumeChunks(chunks)).toBe(true);
  });

  it("does not lose words from normal text", () => {
    const words = Array.from({ length: 4_000 }, (_, index) => `word${index}`);
    const chunks = chunkResumeText(words.join(" "));
    const joined = chunks.join(" ");

    for (const word of words) {
      expect(joined).toContain(word);
    }
  });

  it("returns an empty list for empty input", () => {
    expect(chunkResumeText("   \n\t  ")).toEqual([]);
  });
});

describe("retrieveResumeChunks", () => {
  it("ranks the chunk that matches the query first", () => {
    const chunks = [
      "I led a Kubernetes migration for the payments team.",
      "I enjoy cooking pasta on weekends.",
    ];

    const result = retrieveResumeChunks(
      chunks,
      "tell me about your kubernetes work",
    );
    expect(result[0]).toContain("Kubernetes");
  });

  it("falls back to the first chunks when nothing matches", () => {
    const chunks = ["alpha beta", "gamma delta"];
    expect(retrieveResumeChunks(chunks, "zzz zzz")).toEqual(chunks);
  });
});
