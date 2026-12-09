import { MAX_MESSAGE_LENGTH } from "@/lib/chat-limits";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatMode = "roleplay" | "feedback";

export const MAX_MESSAGES = 40;
export const MAX_TRANSCRIPT_LENGTH = 24_000;
export const MAX_FEEDBACK_OVERHEAD = MAX_MESSAGE_LENGTH + 256;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (!isObject(value)) return false;

  return (
    (value.role === "user" || value.role === "assistant") &&
    typeof value.content === "string" &&
    value.content.trim().length > 0 &&
    value.content.length <= MAX_MESSAGE_LENGTH
  );
}

export function isValidTranscript(
  value: unknown,
  mode: ChatMode,
): value is ChatMessage[] {
  const messageLimit = mode === "feedback" ? MAX_MESSAGES + 3 : MAX_MESSAGES;
  const transcriptLimit =
    mode === "feedback"
      ? MAX_TRANSCRIPT_LENGTH + MAX_FEEDBACK_OVERHEAD
      : MAX_TRANSCRIPT_LENGTH;

  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > messageLimit
  ) {
    return false;
  }

  let transcriptLength = 0;
  for (let index = 0; index < value.length; index += 1) {
    const message = value[index];
    if (!isChatMessage(message)) return false;

    // The app only supports plain text user/assistant turns. System and tool
    // roles from a client request must never become part of the model prompt.
    transcriptLength += message.content.length;
    if (transcriptLength > transcriptLimit) return false;
  }

  return value[value.length - 1].role === "user";
}

export function normalizeMessages(messages: ChatMessage[]): ChatMessage[] {
  const normalized: ChatMessage[] = [];

  for (const message of messages) {
    const previous = normalized[normalized.length - 1];
    if (previous?.role === message.role) {
      normalized[normalized.length - 1] = {
        ...previous,
        content: `${previous.content}\n\n${message.content}`,
      };
    } else {
      normalized.push(message);
    }
  }

  return normalized;
}

/**
 * Anthropic requires the first message in `messages` to use the user role.
 * The client seeds the transcript with the persona's spoken opening as an
 * assistant message, so move it into the system prompt instead of sending it
 * as the first turn.
 */
export function splitLeadingOpening(messages: ChatMessage[]): {
  transcript: ChatMessage[];
  opening: string | null;
} {
  if (messages[0]?.role === "assistant") {
    return { transcript: messages.slice(1), opening: messages[0].content };
  }

  return { transcript: messages, opening: null };
}
