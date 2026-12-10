import { describe, expect, it } from "vitest";
import { resolveProvider } from "./provider";

describe("resolveProvider", () => {
  it("returns null when nothing is configured", () => {
    expect(resolveProvider({})).toBeNull();
  });

  it("prefers Groq when several keys are present", () => {
    const resolved = resolveProvider({
      GROQ_API_KEY: "gsk_test",
      GEMINI_API_KEY: "gm_test",
      OPENAI_API_KEY: "sk_test",
    });

    expect(resolved).toEqual({
      name: "groq",
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: "gsk_test",
      model: "openai/gpt-oss-120b",
    });
  });

  it("falls back to Gemini when only that key is set", () => {
    const resolved = resolveProvider({ GEMINI_API_KEY: "gm_test" });

    expect(resolved?.name).toBe("gemini");
    expect(resolved?.model).toBe("gemini-3.5-flash-lite");
    expect(resolved?.baseURL).toContain("generativelanguage.googleapis.com");
  });

  it("falls back to OpenAI when only that key is set", () => {
    const resolved = resolveProvider({ OPENAI_API_KEY: "sk_test" });

    expect(resolved?.name).toBe("openai");
    expect(resolved?.model).toBe("gpt-6.1-terra");
  });

  it("honours an explicit AI_PROVIDER", () => {
    const resolved = resolveProvider({
      AI_PROVIDER: "gemini",
      GROQ_API_KEY: "gsk_test",
      GEMINI_API_KEY: "gm_test",
    });

    expect(resolved?.name).toBe("gemini");
  });

  it("returns null when AI_PROVIDER names an unknown provider", () => {
    expect(
      resolveProvider({ AI_PROVIDER: "nope", GROQ_API_KEY: "gsk_test" }),
    ).toBeNull();
  });

  it("returns null when the chosen provider has no key", () => {
    expect(resolveProvider({ AI_PROVIDER: "gemini" })).toBeNull();
  });

  it("lets AI_MODEL override the provider default", () => {
    const resolved = resolveProvider({
      GROQ_API_KEY: "gsk_test",
      AI_MODEL: "qwen/qwen3.8-27b",
    });

    expect(resolved?.model).toBe("qwen/qwen3.8-27b");
  });

  it("supports a custom OpenAI-compatible endpoint", () => {
    const resolved = resolveProvider({
      AI_BASE_URL: "https://example.com/v1",
      AI_API_KEY: "custom_key",
      AI_MODEL: "my-model",
    });

    expect(resolved).toEqual({
      name: "custom",
      baseURL: "https://example.com/v1",
      apiKey: "custom_key",
      model: "my-model",
    });
  });

  it("requires both a key and a model for a custom endpoint", () => {
    expect(
      resolveProvider({ AI_BASE_URL: "https://example.com/v1" }),
    ).toBeNull();
  });

  it("ignores blank values", () => {
    expect(resolveProvider({ GROQ_API_KEY: "   " })).toBeNull();
  });
});
