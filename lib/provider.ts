export type ProviderPreset = {
  baseURL: string;
  defaultModel: string;
  keyEnv: string;
};

/**
 * Any OpenAI-compatible provider works. Groq and Gemini have real free tiers,
 * and OpenAI uses the same protocol, so the app only needs a base URL, a key,
 * and a model id.
 */
export const PROVIDERS: Record<string, ProviderPreset> = {
  groq: {
    baseURL: "https://api.groq.com/openai/v1",
    // gpt-oss-120b: 200K tokens/day on the free plan.
    defaultModel: "openai/gpt-oss-120b",
    keyEnv: "GROQ_API_KEY",
  },
  gemini: {
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    // Flash-Lite: 500 requests/day on the free plan.
    defaultModel: "gemini-3.5-flash-lite",
    keyEnv: "GEMINI_API_KEY",
  },
  openai: {
    baseURL: "https://api.openai.com/v1",
    defaultModel: "gpt-6.1-terra",
    keyEnv: "OPENAI_API_KEY",
  },
};

/** Provider lookup order when AI_PROVIDER is not set. */
export const PROVIDER_ORDER = ["groq", "gemini", "openai"] as const;

export type ResolvedProvider = {
  name: string;
  baseURL: string;
  apiKey: string;
  model: string;
};

export const CONFIGURATION_HINT =
  "Chat service is not configured. Set GROQ_API_KEY (free), GEMINI_API_KEY, or OPENAI_API_KEY.";

type Env = Record<string, string | undefined>;

function read(env: Env, key: string): string | undefined {
  const value = env[key];
  if (typeof value !== "string") return undefined;

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Resolution order:
 *   1. AI_BASE_URL (+ AI_API_KEY + AI_MODEL) for any custom endpoint
 *   2. AI_PROVIDER, if set explicitly
 *   3. The first provider in PROVIDER_ORDER whose API key is present
 *
 * Returns null when no complete configuration is available.
 */
export function resolveProvider(
  env: Env = process.env,
): ResolvedProvider | null {
  const explicit = read(env, "AI_PROVIDER")?.toLowerCase();
  const baseURL = read(env, "AI_BASE_URL");
  const model = read(env, "AI_MODEL");

  if (baseURL) {
    const apiKey = read(env, "AI_API_KEY");
    if (!apiKey || !model) return null;
    return { name: explicit || "custom", baseURL, apiKey, model };
  }

  const candidates: readonly string[] = explicit ? [explicit] : PROVIDER_ORDER;

  for (const name of candidates) {
    const preset = PROVIDERS[name];
    if (!preset) continue;

    const apiKey = read(env, preset.keyEnv);
    if (!apiKey) continue;

    return {
      name,
      baseURL: preset.baseURL,
      apiKey,
      model: model || preset.defaultModel,
    };
  }

  return null;
}
