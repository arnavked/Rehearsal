import type { UIMessage } from "ai";
import { MAX_MESSAGE_LENGTH } from "./chat-limits";

export type ChatMode = "roleplay" | "feedback";

export const MAX_MESSAGES = 40;
export const MAX_TRANSCRIPT_LENGTH = 24_000;
export const MAX_FEEDBACK_OVERHEAD = MAX_MESSAGE_LENGTH + 256;
/** Hard cap on how many raw messages a feedback request may carry. */
const MAX_FEEDBACK_INPUT_MESSAGES = 200;

type TextPart = { type: "text"; text: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTextPart(value: unknown): value is TextPart {
  return (
    isObject(value) &&
    value.type === "text" &&
    typeof value.text === "string" &&
    value.text.trim().length > 0
  );
}

/**
 * Concatenates the text parts of a message. Non-text parts (files, reasoning,
 * tool calls) are ignored so they can never reach the model prompt.
 */
export function getMessageText(message: Pick<UIMessage, "parts">): string {
  return message.parts
    .filter(isTextPart)
    .map((part) => part.text)
    .join("");
}

/**
 * Validates the shape and size of a client transcript. Returns a cleaned copy
 * that only contains text parts, or null when the transcript is unacceptable.
 */
export function sanitizeTranscript(
  value: unknown,
  mode: ChatMode,
): UIMessage[] | null {
  const isFeedback = mode === "feedback";
  const messageLimit = isFeedback ? MAX_MESSAGES + 3 : MAX_MESSAGES;
  const transcriptLimit = isFeedback
    ? MAX_TRANSCRIPT_LENGTH + MAX_FEEDBACK_OVERHEAD
    : MAX_TRANSCRIPT_LENGTH;

  // Feedback requests are trimmed to fit (below) instead of rejected, so a
  // conversation that hit the roleplay limit can still be reviewed.
  const inputLimit = isFeedback ? MAX_FEEDBACK_INPUT_MESSAGES : messageLimit;

  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > inputLimit
  ) {
    return null;
  }

  const sanitized: UIMessage[] = [];
  let transcriptLength = 0;

  for (let index = 0; index < value.length; index += 1) {
    const message = value[index];
    if (!isObject(message)) return null;

    // Only plain user/assistant turns are supported. System and tool roles
    // from a client request must never become part of the model prompt.
    if (message.role !== "user" && message.role !== "assistant") return null;
    if (!Array.isArray(message.parts)) return null;

    const text = message.parts
      .filter(isTextPart)
      .map((part) => part.text)
      .join("");

    // Drop empty assistant frames (e.g. an interrupted stream) but reject an
    // empty user turn, which would produce an invalid request.
    if (text.trim().length === 0) {
      if (message.role === "user") return null;
      continue;
    }
    if (text.length > MAX_MESSAGE_LENGTH) return null;

    transcriptLength += text.length;
    if (!isFeedback && transcriptLength > transcriptLimit) return null;

    sanitized.push({
      id: typeof message.id === "string" ? message.id : `message-${index}`,
      role: message.role,
      parts: [{ type: "text", text }],
    });
  }

  if (sanitized.length === 0) return null;
  if (sanitized[sanitized.length - 1].role !== "user") return null;

  if (isFeedback) {
    // Drop the oldest messages until the transcript fits, always keeping the
    // final message (the feedback request).
    let start = 0;
    while (
      start < sanitized.length - 1 &&
      (sanitized.length - start > messageLimit ||
        transcriptLength > transcriptLimit)
    ) {
      transcriptLength -= getMessageText(sanitized[start]).length;
      start += 1;
    }
    return sanitized.slice(start);
  }

  return sanitized;
}

/**
 * Consecutive same-role messages are merged into a single turn so every
 * provider receives a clean, strictly alternating transcript.
 */
export function normalizeMessages(messages: UIMessage[]): UIMessage[] {
  const normalized: UIMessage[] = [];

  for (const message of messages) {
    const previous = normalized[normalized.length - 1];
    if (previous?.role === message.role) {
      normalized[normalized.length - 1] = {
        ...previous,
        parts: [
          {
            type: "text",
            text: `${getMessageText(previous)}\n\n${getMessageText(message)}`,
          },
        ],
      };
    } else {
      normalized.push(message);
    }
  }

  return normalized;
}

/**
 * Providers vary on whether the first turn may be an assistant message (for
 * example, Anthropic requires a user-first transcript). The client seeds the
 * transcript with the persona's spoken opening as an assistant message, so move
 * it into the system prompt instead of sending it as the first turn.
 */
export function splitLeadingOpening(messages: UIMessage[]): {
  transcript: UIMessage[];
  opening: string | null;
} {
  if (messages[0]?.role === "assistant") {
    return {
      transcript: messages.slice(1),
      opening: getMessageText(messages[0]),
    };
  }

  return { transcript: messages, opening: null };
}
