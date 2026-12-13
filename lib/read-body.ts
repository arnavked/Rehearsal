/**
 * Reads a request body while enforcing a byte limit as the data arrives.
 *
 * The Content-Length header is only a hint: a chunked request has none, and a
 * client can lie about it. Reading the stream ourselves means an oversized body
 * is cut off instead of being buffered in full by req.json() / req.formData().
 *
 * Returns null when the body is larger than `maxBytes`.
 */
export async function readBodyLimited(
  req: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!req.body) return new Uint8Array(0);

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
