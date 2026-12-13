import { describe, expect, it } from "vitest";
import {
  isSafeZip,
  looksLikePdf,
  looksLikeText,
  looksLikeZip,
} from "./file-checks";

const encode = (text: string) => new TextEncoder().encode(text);

/** Builds just enough of a ZIP (central directory + end record) to inspect. */
function zipWithEntries(sizes: number[]): Uint8Array {
  const name = encode("a.txt");
  const entrySize = 46 + name.length;
  const total = 4 + sizes.length * entrySize + 22;
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);

  bytes.set([0x50, 0x4b, 0x03, 0x04], 0);
  let offset = 4;
  for (const size of sizes) {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint32(offset + 24, size, true);
    view.setUint16(offset + 28, name.length, true);
    bytes.set(name, offset + 46);
    offset += entrySize;
  }

  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 10, sizes.length, true);
  view.setUint32(offset + 16, 4, true);
  return bytes;
}

describe("file signatures", () => {
  it("recognises PDFs", () => {
    expect(looksLikePdf(encode("%PDF-1.7\n..."))).toBe(true);
    expect(looksLikePdf(encode("<html>not a pdf</html>"))).toBe(false);
  });

  it("recognises ZIP containers", () => {
    expect(looksLikeZip(zipWithEntries([10]))).toBe(true);
    expect(looksLikeZip(encode("hello"))).toBe(false);
  });

  it("rejects binary data posing as text", () => {
    expect(looksLikeText(encode("Plain resume text"))).toBe(true);
    expect(looksLikeText(new Uint8Array([0x68, 0x00, 0x69]))).toBe(false);
  });
});

describe("isSafeZip", () => {
  it("accepts a small archive", () => {
    expect(isSafeZip(zipWithEntries([1_000, 20_000]))).toBe(true);
  });

  it("rejects an archive that would expand too far", () => {
    expect(isSafeZip(zipWithEntries([60_000_000, 60_000_000]))).toBe(false);
  });

  it("rejects archives with too many entries", () => {
    expect(isSafeZip(zipWithEntries(new Array(2_001).fill(1)))).toBe(false);
  });

  it("rejects malformed archives", () => {
    expect(isSafeZip(encode("PK\u0003\u0004 not really a zip"))).toBe(false);
  });
});
