/**
 * Lightweight per-IP rate limiting for the API routes.
 *
 * Uses a fixed-window counter. If Upstash Redis REST credentials are present
 * (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN) the counter is shared
 * across serverless instances. Otherwise it falls back to an in-memory counter,
 * which only protects within a single process/isolate. Configure Upstash (or a
 * hosting-level WAF rule) for strong limits on a public deployment.
 *
 * Only Web APIs are used here so the module works in both the edge and Node
 * runtimes.
 */

export interface RateLimitOptions {
  /** Namespace so different routes do not share a bucket. */
  name: string;
  /** Maximum number of requests allowed per window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

interface MemoryBucket {
  count: number;
  expiresAt: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();
const MAX_MEMORY_BUCKETS = 5_000;

/**
 * Picks the client IP from x-forwarded-for.
 *
 * Every proxy appends to that header, but the client can also send its own
 * value, so the left-most entry is spoofable unless the platform overwrites
 * the header (Vercel does). If you run behind a known number of proxies, set
 * TRUSTED_PROXY_HOPS to that number: the entry that many places from the
 * right is the address your outermost trusted proxy actually saw. When it is
 * unset the left-most entry is used.
 */
export function getClientId(
  req: Request,
  trustedHops: string | undefined = process.env.TRUSTED_PROXY_HOPS,
): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const entries = forwarded
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    const hops = Number.parseInt(trustedHops ?? "", 10);

    if (entries.length > 0) {
      if (Number.isInteger(hops) && hops > 0) {
        return entries[Math.max(0, entries.length - hops)];
      }
      return entries[0];
    }
  }

  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function pruneMemory(now: number): void {
  if (memoryBuckets.size < MAX_MEMORY_BUCKETS) return;

  for (const [key, bucket] of memoryBuckets) {
    if (bucket.expiresAt <= now) memoryBuckets.delete(key);
  }

  // If every bucket is still live (for example, many spoofed addresses), evict
  // the oldest entries so the map can never grow without bound. Maps iterate
  // in insertion order, so the first keys are the oldest.
  let excess = memoryBuckets.size - MAX_MEMORY_BUCKETS + 1;
  for (const key of memoryBuckets.keys()) {
    if (excess <= 0) break;
    memoryBuckets.delete(key);
    excess -= 1;
  }
}

function incrementMemory(key: string, expiresAt: number, now: number): number {
  pruneMemory(now);

  const existing = memoryBuckets.get(key);
  if (!existing || existing.expiresAt <= now) {
    memoryBuckets.set(key, { count: 1, expiresAt });
    return 1;
  }

  existing.count += 1;
  return existing.count;
}

async function incrementUpstash(
  baseUrl: string,
  token: string,
  key: string,
  ttlMs: number,
): Promise<number | null> {
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", key],
        ["PEXPIRE", key, ttlMs],
      ]),
      cache: "no-store",
    });

    if (!response.ok) return null;

    const data: unknown = await response.json();
    if (!Array.isArray(data)) return null;

    const first = data[0];
    if (typeof first !== "object" || first === null) return null;

    const value = (first as { result?: unknown }).result;
    return typeof value === "number" ? value : null;
  } catch {
    // If the shared store is unreachable, fall back to the in-memory counter.
    return null;
  }
}

export async function rateLimit(
  req: Request,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowId = Math.floor(now / options.windowMs);
  const resetAt = (windowId + 1) * options.windowMs;
  const clientId = getClientId(req);
  const key = `rate:${options.name}:${clientId}:${windowId}`;

  let count: number | null = null;
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (upstashUrl && upstashToken) {
    const ttlMs = Math.max(2_000, options.windowMs * 2);
    count = await incrementUpstash(upstashUrl, upstashToken, key, ttlMs);
  }

  if (count === null) {
    count = incrementMemory(key, resetAt, now);
  }

  return {
    success: count <= options.limit,
    limit: options.limit,
    remaining: Math.max(0, options.limit - count),
    resetAt,
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
  };
}

export function tooManyRequests(result: RateLimitResult): Response {
  return Response.json(
    {
      error: "Too many requests. Please slow down and try again shortly.",
      retryAfterSeconds: result.retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": String(result.remaining),
        "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
      },
    },
  );
}
