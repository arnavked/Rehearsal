/**
 * Cheap content checks for uploaded resumes. The file extension comes from the
 * client and proves nothing, so confirm the bytes look like what it claims.
 */

const MAX_ZIP_ENTRIES = 2_000;
const MAX_ZIP_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;

function startsWith(bytes: Uint8Array, signature: number[], at = 0): boolean {
  return signature.every((value, index) => bytes[at + index] === value);
}

/** PDFs begin with "%PDF-" (some writers put a few bytes of junk first). */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, 1024);
  for (let index = 0; index + 5 <= head.length; index += 1) {
    if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d], index)) return true;
  }
  return false;
}

/** DOCX files are ZIP archives, which begin with "PK\x03\x04". */
export function looksLikeZip(bytes: Uint8Array): boolean {
  return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
}

/** Plain text and Markdown never contain NUL bytes. */
export function looksLikeText(bytes: Uint8Array): boolean {
  return !bytes.subarray(0, 8192).includes(0);
}

/**
 * Guards against ZIP bombs by reading the archive's central directory (no
 * decompression) and rejecting archives that declare too many entries or
 * would expand to too much data. Returns false for malformed archives too.
 */
export function isSafeZip(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Find the end-of-central-directory record, searching back from the end.
  let eocd = -1;
  const lowest = Math.max(0, bytes.length - 22 - 0xffff);
  for (let index = bytes.length - 22; index >= lowest; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd === -1) return false;

  const entryCount = view.getUint16(eocd + 10, true);
  const directoryOffset = view.getUint32(eocd + 16, true);

  // 0xFFFF / 0xFFFFFFFF mean ZIP64, which a resume never needs.
  if (entryCount === 0xffff || directoryOffset === 0xffffffff) return false;
  if (entryCount > MAX_ZIP_ENTRIES) return false;

  let offset = directoryOffset;
  let totalUncompressed = 0;

  for (let entry = 0; entry < entryCount; entry += 1) {
    if (offset + 46 > bytes.length) return false;
    if (view.getUint32(offset, true) !== 0x02014b50) return false;

    const uncompressed = view.getUint32(offset + 24, true);
    if (uncompressed === 0xffffffff) return false;

    totalUncompressed += uncompressed;
    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) return false;

    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return true;
}
