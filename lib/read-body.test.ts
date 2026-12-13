import { describe, expect, it } from "vitest";
import { readBodyLimited } from "./read-body";

function post(body: BodyInit) {
  return new Request("http://localhost/api", { method: "POST", body });
}

describe("readBodyLimited", () => {
  it("returns the whole body when it fits", async () => {
    const body = await readBodyLimited(post("hello"), 10);
    expect(new TextDecoder().decode(body!)).toBe("hello");
  });

  it("returns null once the body exceeds the limit", async () => {
    expect(await readBodyLimited(post("x".repeat(100)), 10)).toBeNull();
  });

  it("enforces the limit on streamed bodies without Content-Length", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let index = 0; index < 5; index += 1) {
          controller.enqueue(new Uint8Array(10));
        }
        controller.close();
      },
    });
    const req = new Request("http://localhost/api", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);

    expect(await readBodyLimited(req, 25)).toBeNull();
  });
});
