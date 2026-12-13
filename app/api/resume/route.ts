import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import {
  isSafeZip,
  looksLikePdf,
  looksLikeText,
  looksLikeZip,
} from "@/lib/file-checks";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { readBodyLimited } from "@/lib/read-body";
import {
  chunkResumeText,
  MAX_RESUME_TEXT_CHARS,
  normalizeResumeText,
} from "@/lib/resume-rag";

export const runtime = "nodejs";
export const maxDuration = 30;

// Vercel rejects request bodies over 4.5 MB before they reach the function, so
// stay safely under that (file plus multipart overhead).
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const RESUME_RATE_LIMIT = {
  name: "resume",
  limit: 10,
  windowMs: 60_000,
} as const;

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function POST(req: Request) {
  const limited = await rateLimit(req, RESUME_RATE_LIMIT);
  if (!limited.success) return tooManyRequests(limited);

  const contentLength = Number(req.headers.get("content-length"));
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_FILE_BYTES + 64 * 1024
  ) {
    return errorResponse("Resume file is too large (4 MB maximum).", 413);
  }

  // Enforce the size cap while reading; Content-Length alone can be spoofed
  // or missing (chunked uploads).
  const raw = await readBodyLimited(req, MAX_FILE_BYTES + 64 * 1024);
  if (raw === null) {
    return errorResponse("Resume file is too large (4 MB maximum).", 413);
  }

  let formData: FormData;
  try {
    formData = await new Response(raw, {
      headers: { "content-type": req.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    return errorResponse("Could not read the uploaded file.", 400);
  }

  const file = formData.get("file");
  if (!file || typeof file === "string") {
    return errorResponse("Choose a resume file to upload.", 400);
  }
  if (file.size === 0) {
    return errorResponse("The selected file is empty.", 400);
  }
  if (file.size > MAX_FILE_BYTES) {
    return errorResponse("Resume file is too large (4 MB maximum).", 413);
  }

  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !["pdf", "docx", "txt", "md"].includes(extension)) {
    return errorResponse("Use a PDF, DOCX, TXT, or Markdown file.", 415);
  }

  // The extension is client-controlled, so check the bytes match it.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const matchesType =
    extension === "pdf"
      ? looksLikePdf(bytes)
      : extension === "docx"
        ? looksLikeZip(bytes) && isSafeZip(bytes)
        : looksLikeText(bytes);
  if (!matchesType) {
    return errorResponse(
      "This file does not look like a valid resume of that type.",
      415,
    );
  }

  let text: string;
  try {
    if (extension === "pdf") {
      const parser = new PDFParse({
        data: Buffer.from(bytes),
      });
      try {
        text = (await parser.getText()).text;
      } finally {
        await parser.destroy();
      }
    } else if (extension === "docx") {
      const result = await mammoth.extractRawText({
        buffer: Buffer.from(bytes),
      });
      text = result.value;
    } else {
      text = new TextDecoder().decode(bytes);
    }
  } catch {
    return errorResponse(
      "Could not extract text. Check that the document is valid and try again.",
      422,
    );
  }

  const normalizedText = normalizeResumeText(text);
  if (normalizedText.length < 40) {
    return errorResponse(
      "No readable text found. Scanned image-only PDFs are not supported yet.",
      422,
    );
  }
  if (normalizedText.length > MAX_RESUME_TEXT_CHARS) {
    return errorResponse(
      "Resume text is too long. Keep it under 30,000 characters and try again.",
      422,
    );
  }

  return Response.json({ chunks: chunkResumeText(normalizedText) });
}
