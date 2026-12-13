import { describe, expect, it } from "vitest";
import { getClientId, rateLimit } from "./rate-limit";

function request(headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/chat", { headers });
}

describe("getClientId", () => {
  it("uses the left-most address by default", () => {
    const req = request({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" });
    expect(getClientId(req, undefined)).toBe("1.1.1.1");
  });

  it("ignores spoofed left-most entries when trusted hops are set", () => {
    const req = request({ "x-forwarded-for": "9.9.9.9, 1.1.1.1, 2.2.2.2" });
    expect(getClientId(req, "1")).toBe("2.2.2.2");
    expect(getClientId(req, "2")).toBe("1.1.1.1");
  });

  it("does not run past the start of the list", () => {
    const req = request({ "x-forwarded-for": "1.1.1.1" });
    expect(getClientId(req, "5")).toBe("1.1.1.1");
  });

  it("falls back to x-real-ip, then unknown", () => {
    expect(getClientId(request({ "x-real-ip": "3.3.3.3" }), undefined)).toBe(
      "3.3.3.3",
    );
    expect(getClientId(request(), undefined)).toBe("unknown");
  });
});

describe("rateLimit (in-memory)", () => {
  it("blocks after the limit and tracks clients separately", async () => {
    const options = { name: "test-limit", limit: 2, windowMs: 60_000 };
    const a = () => request({ "x-forwarded-for": "10.0.0.1" });

    expect((await rateLimit(a(), options)).success).toBe(true);
    expect((await rateLimit(a(), options)).success).toBe(true);
    const blocked = await rateLimit(a(), options);
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);

    const other = request({ "x-forwarded-for": "10.0.0.2" });
    expect((await rateLimit(other, options)).success).toBe(true);
  });

  it("stays bounded when flooded with distinct addresses", async () => {
    const options = { name: "test-flood", limit: 1, windowMs: 60_000 };
    for (let index = 0; index < 6_000; index += 1) {
      await rateLimit(request({ "x-forwarded-for": `ip-${index}` }), options);
    }
    // The oldest address was evicted, so it is treated as new again.
    const first = await rateLimit(
      request({ "x-forwarded-for": "ip-0" }),
      options,
    );
    expect(first.success).toBe(true);
  });
});
