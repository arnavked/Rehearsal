"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { MAX_MESSAGE_LENGTH } from "@/lib/chat-limits";
import { getMessageText } from "@/lib/chat-validation";
import { PERSONAS, type Persona } from "@/lib/personas";

// Identifies the hidden "end of rehearsal" message by id, so a user who happens
// to type the same text is never mistaken for it.
const FEEDBACK_MESSAGE_ID = "feedback-request";
const FEEDBACK_REQUEST =
  "[The rehearsal has ended. Please drop character and give me feedback on how I handled this conversation.]";

export default function Home() {
  const [selected, setSelected] = useState<Persona | null>(null);

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-stage-bg font-ui text-stage-paper">
      <Header />
      {selected ? (
        <RehearsalRoom
          key={selected.id}
          persona={selected}
          onExit={() => setSelected(null)}
        />
      ) : (
        <CastingGrid onSelect={setSelected} />
      )}
    </main>
  );
}

function Header() {
  return (
    <header className="relative shrink-0 overflow-hidden border-b border-stage-border">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 600px 300px at 20% -10%, rgba(201,162,39,0.18), transparent)",
        }}
      />
      <div className="relative mx-auto max-w-5xl px-6 py-10">
        <p className="font-script text-xs tracking-wide text-stage-paperMuted">
          before you&apos;re on stage for real
        </p>
        <h1 className="mt-2 font-display text-4xl italic text-stage-paper">
          Rehearsal
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-stage-paperMuted">
          Run the difficult conversation once in here first — the interview, the
          angry customer, the negotiation — before you run it for real.
        </p>
      </div>
    </header>
  );
}

function CastingGrid({ onSelect }: { onSelect: (p: Persona) => void }) {
  return (
    <div className="mx-auto min-h-0 w-full max-w-5xl flex-1 overflow-y-auto px-6 py-10">
      <h2 className="font-display text-lg text-stage-paper">
        Choose who you&apos;re rehearsing against
      </h2>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {PERSONAS.map((p) => (
          <button
            key={p.id}
            onClick={() => onSelect(p)}
            className="group text-left rounded-sm border border-stage-border bg-stage-surface p-5 transition-colors hover:border-stage-brass focus-visible:border-stage-brass"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-display text-lg text-stage-paper">
                  {p.name}
                </div>
                <div className="text-xs text-stage-paperMuted">{p.role}</div>
              </div>
              <span
                className="shrink-0 rounded-sm border px-2 py-0.5 text-[11px]"
                style={{
                  borderColor: p.tension === "high" ? "#B4533C" : "#6B7A70",
                  color: p.tension === "high" ? "#D98B77" : "#9FB0A5",
                }}
              >
                {p.tag}
              </span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-stage-paperMuted">
              {p.cardLine}
            </p>
            <p className="mt-4 font-script text-xs text-stage-brass opacity-0 transition-opacity group-hover:opacity-100">
              start rehearsal →
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

function RehearsalRoom({
  persona,
  onExit,
}: {
  persona: Persona;
  onExit: () => void;
}) {
  const [ended, setEnded] = useState(false);
  const [resumeChunks, setResumeChunks] = useState<string[]>([]);
  const [resumeFileName, setResumeFileName] = useState("");
  const [resumeError, setResumeError] = useState("");
  const [isReadingResume, setIsReadingResume] = useState(false);
  const [input, setInput] = useState("");

  // useChat creates its chat (and transport) once, so the transport must read
  // the latest resume through a ref. Capturing `resumeChunks` directly would
  // freeze it at its initial empty value and the resume would never be sent.
  const resumeChunksRef = useRef<string[]>(resumeChunks);
  useEffect(() => {
    resumeChunksRef.current = resumeChunks;
  }, [resumeChunks]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: () => ({
          personaId: persona.id,
          mode: "roleplay",
          resumeChunks: resumeChunksRef.current,
        }),
      }),
    [persona.id],
  );

  const initialMessages: UIMessage[] = [
    {
      id: "opening",
      role: "assistant",
      parts: [{ type: "text", text: persona.opening }],
    },
  ];

  const { messages, sendMessage, regenerate, stop, error, status } = useChat({
    messages: initialMessages,
    transport,
  });

  const isLoading = status === "submitted" || status === "streaming";

  const transcriptRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const element = transcriptRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, isLoading, ended]);

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input.trim();
    if (!text || isLoading || isReadingResume) return;

    setInput("");
    await sendMessage({ text });
  }

  async function requestFeedback() {
    setEnded(true);
    await sendMessage(
      {
        id: FEEDBACK_MESSAGE_ID,
        role: "user",
        parts: [{ type: "text", text: FEEDBACK_REQUEST }],
      },
      { body: { mode: "feedback" } },
    );
  }

  const visibleMessages = messages.filter(
    (message) => message.id !== FEEDBACK_MESSAGE_ID,
  );
  const feedbackRequestIndex = messages.findIndex(
    (message) => message.id === FEEDBACK_MESSAGE_ID,
  );
  // Assistant replies after the feedback request are the coach's.
  const coachMessageIds = new Set(
    feedbackRequestIndex >= 0
      ? messages
          .slice(feedbackRequestIndex + 1)
          .filter((message) => message.role === "assistant")
          .map((message) => message.id)
      : [],
  );

  async function copyTranscript() {
    const text = visibleMessages
      .map((message) => {
        const speaker = message.role === "user" ? "YOU" : persona.name;
        return `${speaker}: ${getMessageText(message)}`;
      })
      .join("\n\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-6 py-8">
      <div className="flex items-center justify-between border-b border-stage-border pb-4">
        <div>
          <button
            onClick={onExit}
            className="font-script text-xs text-stage-paperMuted hover:text-stage-brass"
          >
            ← choose someone else
          </button>
          <div className="mt-2 font-display text-xl text-stage-paper">
            {persona.name}
            <span className="ml-2 text-sm font-normal not-italic text-stage-paperMuted">
              — {persona.role}
            </span>
          </div>
        </div>
        {!ended && (
          <button
            onClick={requestFeedback}
            disabled={isLoading || isReadingResume || messages.length < 3}
            className="rounded-sm border border-stage-brass px-3 py-1.5 text-xs text-stage-brass transition-opacity hover:opacity-80 disabled:opacity-30"
          >
            End rehearsal — get feedback
          </button>
        )}
      </div>

      <div
        ref={transcriptRef}
        className="script-scroll mt-6 min-h-0 flex-1 space-y-5 overflow-y-auto pr-1"
        role="region"
        aria-label="Rehearsal conversation"
        aria-busy={isLoading}
      >
        {visibleMessages.map((m) => {
          const isCoachMessage = ended && coachMessageIds.has(m.id);

          return (
            <div key={m.id} className="font-script text-[15px] leading-relaxed">
              <span
                className={
                  m.role === "user"
                    ? "text-stage-sage"
                    : isCoachMessage
                      ? "text-stage-brass"
                      : "text-stage-paper"
                }
              >
                {m.role === "user"
                  ? "YOU"
                  : isCoachMessage
                    ? "COACH"
                    : persona.name.split(" ")[0].toUpperCase()}
              </span>
              <span className="text-stage-paperMuted">: </span>
              <span className="whitespace-pre-wrap text-stage-paper">
                {getMessageText(m)}
              </span>
            </div>
          );
        })}
        {isLoading && (
          <p
            className="font-script text-xs text-stage-paperMuted"
            role="status"
            aria-live="polite"
          >
            {ended
              ? "Your coach is reviewing the conversation…"
              : `${persona.name.split(" ")[0]} is responding…`}
          </p>
        )}
      </div>

      {error && (
        <div
          className="mt-4 flex items-center justify-between gap-4 border border-stage-clay p-3 text-sm text-stage-paperMuted"
          role="alert"
        >
          <span>
            {ended
              ? "Feedback failed to load. Your transcript is still here."
              : "That reply failed to send."}
            <span className="mt-1 block text-xs text-stage-paperMuted">
              {error.message}
            </span>
          </span>
          <button
            type="button"
            onClick={() =>
              regenerate({
                body: {
                  personaId: persona.id,
                  mode: ended ? "feedback" : "roleplay",
                  ...(!ended ? { resumeChunks } : {}),
                },
              })
            }
            className="shrink-0 text-stage-brass underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {persona.id === "hiring-manager" && (
        <section className="mt-6 max-h-[40vh] shrink-0 overflow-y-auto rounded-sm border border-stage-border bg-stage-surface p-4">
          <label
            className="block text-sm text-stage-paper"
            htmlFor="resume-upload"
          >
            Optional: tailor this interview to your resume
          </label>
          <p
            id="resume-help"
            className="mt-1 text-xs leading-relaxed text-stage-paperMuted"
          >
            Upload a PDF, DOCX, TXT, or Markdown file (5 MB max). Relevant
            passages are sent to the configured AI provider during the
            interview. Rehearsal does not save the file or resume text.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input
              id="resume-upload"
              type="file"
              accept=".pdf,.docx,.txt,.md"
              aria-describedby="resume-help"
              aria-label="Upload a resume"
              disabled={isLoading || isReadingResume}
              onChange={async (event: ChangeEvent<HTMLInputElement>) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (!file) return;

                setResumeError("");
                setIsReadingResume(true);
                try {
                  const formData = new FormData();
                  formData.set("file", file);
                  const response = await fetch("/api/resume", {
                    method: "POST",
                    body: formData,
                  });
                  // A proxy or crashed function can answer with an HTML error page,
                  // so never assume the body is JSON.
                  let result: { chunks?: string[]; error?: string } = {};
                  try {
                    result = (await response.json()) as typeof result;
                  } catch {
                    throw new Error(
                      response.status === 413
                        ? "Resume file is too large for this server."
                        : `The server could not process this resume (error ${response.status}). Try a smaller file or a DOCX/TXT version.`,
                    );
                  }

                  if (!response.ok || !Array.isArray(result.chunks)) {
                    throw new Error(
                      result.error ?? "Could not read this resume.",
                    );
                  }

                  setResumeChunks(result.chunks);
                  setResumeFileName(file.name);
                } catch (uploadError) {
                  setResumeError(
                    uploadError instanceof Error
                      ? uploadError.message
                      : "Could not read this resume.",
                  );
                } finally {
                  setIsReadingResume(false);
                }
              }}
              className="max-w-full text-xs text-stage-paperMuted file:mr-3 file:rounded-sm file:border-0 file:bg-stage-brass file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-stage-bg"
            />
            {resumeFileName && (
              <>
                <span className="text-xs text-stage-sage">
                  Ready: {resumeFileName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setResumeChunks([]);
                    setResumeFileName("");
                    setResumeError("");
                  }}
                  disabled={isLoading || isReadingResume}
                  className="text-xs text-stage-paperMuted underline underline-offset-2 disabled:opacity-50"
                >
                  Remove
                </button>
              </>
            )}
            {isReadingResume && (
              <span className="text-xs text-stage-paperMuted" role="status">
                Reading resume…
              </span>
            )}
          </div>
          {resumeError && (
            <p className="mt-2 text-xs text-stage-clay" role="alert">
              {resumeError}
            </p>
          )}
        </section>
      )}

      {!ended && (
        <form
          onSubmit={submitMessage}
          className="mt-6 shrink-0 border-t border-stage-border pt-4"
        >
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (!isLoading && !isReadingResume && input.trim()) {
                    event.currentTarget.form?.requestSubmit();
                  }
                }
              }}
              rows={2}
              placeholder="Deliver your line… (Enter to send, Shift+Enter for a new line)"
              aria-label="Your reply"
              maxLength={MAX_MESSAGE_LENGTH}
              disabled={isLoading || isReadingResume}
              className="min-h-[2.5rem] flex-1 resize-none bg-transparent font-script text-sm leading-relaxed text-stage-paper placeholder:text-stage-paperMuted focus:outline-none disabled:opacity-50"
              autoFocus
            />
            {isLoading ? (
              <button
                type="button"
                onClick={() => stop()}
                className="shrink-0 rounded-sm border border-stage-clay px-4 py-1.5 text-xs text-stage-clay"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={isReadingResume || !input.trim()}
                className="shrink-0 rounded-sm bg-stage-brass px-4 py-1.5 text-xs font-medium text-stage-bg disabled:opacity-30"
              >
                Send
              </button>
            )}
          </div>
          <div className="mt-1 flex justify-between gap-4 text-[11px] text-stage-paperMuted">
            <span>
              Your messages are sent to the configured AI provider to write
              replies. Rehearsal does not save them.
            </span>
            <span className="shrink-0">
              {input.length}/{MAX_MESSAGE_LENGTH}
            </span>
          </div>
        </form>
      )}

      {ended && (
        <div className="mt-6 flex shrink-0 flex-wrap items-center gap-2 border-t border-stage-border pt-4">
          <button
            onClick={onExit}
            className="rounded-sm border border-stage-border px-4 py-1.5 text-xs text-stage-paperMuted hover:border-stage-brass hover:text-stage-brass"
          >
            Start a new rehearsal
          </button>
          <button
            type="button"
            onClick={copyTranscript}
            className="rounded-sm border border-stage-border px-4 py-1.5 text-xs text-stage-paperMuted hover:border-stage-brass hover:text-stage-brass"
          >
            {copied ? "Copied" : "Copy transcript"}
          </button>
        </div>
      )}
    </div>
  );
}
