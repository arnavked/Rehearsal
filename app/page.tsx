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
import { FEEDBACK_MESSAGE_ID, FEEDBACK_REQUEST } from "@/lib/feedback";
import {
  analyzeDelivery,
  computePaceWpm,
  countWords,
  paceLabel,
} from "@/lib/delivery";
import { MAX_MESSAGE_LENGTH } from "@/lib/chat-limits";
import { getMessageText } from "@/lib/chat-validation";
import { PERSONAS, type Persona } from "@/lib/personas";
import {
  MAX_JOB_DESCRIPTION_CHARS,
  normalizeJobDescription,
} from "@/lib/job-description";
import { SILENCE_SEND_MS, takeSpeakablePrefix, voicePhase } from "@/lib/speech";
import { useVoice } from "./use-voice";

type RehearsalMessage = UIMessage<{ dictatedMs?: number }>;

/** Length, filler and pace figures for everything the user said. */
function computeDelivery(messages: RehearsalMessage[]) {
  const answers = messages.filter((message) => message.role === "user");

  return analyzeDelivery(
    answers.map(getMessageText),
    computePaceWpm(
      answers.map((message) => ({
        words: countWords(getMessageText(message)),
        ms: message.metadata?.dictatedMs ?? 0,
      })),
    ),
  );
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div>
      <dt className="text-[11px] text-stage-paperMuted">{label}</dt>
      <dd className="mt-0.5 font-display text-xl text-stage-paper">{value}</dd>
      <dd className="mt-0.5 text-[11px] leading-snug text-stage-paperMuted">
        {hint}
      </dd>
    </div>
  );
}

function DeliveryCard({
  stats,
}: {
  stats: NonNullable<ReturnType<typeof computeDelivery>>;
}) {
  const lengthHint =
    stats.avgWords < 25
      ? "On the short side"
      : stats.avgWords > 150
        ? "On the long side"
        : "Comfortable length";
  const fillerHint =
    stats.fillerTotal === 0
      ? "None spotted"
      : stats.topFillers
          .map((filler) => `"${filler.word}" ×${filler.count}`)
          .join(", ");

  return (
    <section
      aria-label="Delivery summary"
      className="rounded-lg border border-stage-border bg-stage-surfaceRaised/60 p-4"
    >
      <h2 className="text-[11px] font-medium uppercase tracking-wider text-stage-paperMuted">
        Your delivery
      </h2>
      <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat
          label="Answers"
          value={String(stats.answers)}
          hint={`${stats.totalWords} words in total`}
        />
        <Stat
          label="Average length"
          value={`${stats.avgWords} words`}
          hint={lengthHint}
        />
        <Stat
          label="Filler words"
          value={String(stats.fillerTotal)}
          hint={fillerHint}
        />
        <Stat
          label="Speaking pace"
          value={stats.paceWpm === null ? "—" : `${stats.paceWpm} wpm`}
          hint={
            stats.paceWpm === null
              ? "Dictate an answer to measure"
              : `${paceLabel(stats.paceWpm)} (about 110–160 is typical)`
          }
        />
      </dl>
      <p className="mt-3 text-[11px] leading-relaxed text-stage-paperMuted">
        Estimates only. Browser dictation often leaves out &ldquo;um&rdquo; and
        &ldquo;uh&rdquo;, so filler counts can be low.
      </p>
    </section>
  );
}

export default function Home() {
  const [selected, setSelected] = useState<Persona | null>(null);

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-stage-bg font-ui text-stage-paper">
      <Header compact={selected !== null} />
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

function Header({ compact }: { compact: boolean }) {
  if (compact) {
    return (
      <header className="shrink-0 border-b border-stage-border">
        <div className="mx-auto flex max-w-5xl items-baseline gap-3 px-4 py-3 sm:px-6">
          <h1 className="font-display text-xl italic text-stage-paper">
            Rehearsal
          </h1>
          <p className="hidden text-xs text-stage-paperMuted sm:block">
            before you&apos;re on stage for real
          </p>
        </div>
      </header>
    );
  }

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

const PHASE_COPY = {
  thinking: { label: "{name} is thinking…", hint: "One moment." },
  speaking: {
    label: "{name} is speaking",
    hint: "Tap the mic to skip ahead and answer now.",
  },
  listening: {
    label: "Listening…",
    hint: "Speak your answer. It is sent after about 6 seconds of silence. Tap to pause the mic.",
  },
  paused: { label: "Mic paused", hint: "Tap the mic to talk, or type below." },
  "your-turn": {
    label: "Your turn",
    hint: "Tap the mic to talk, or type below.",
  },
} as const;

function VoicePanel({
  phase,
  name,
  micAvailable,
  captions,
  onCaptions,
  canSendNow,
  onSendNow,
  onOrb,
}: {
  phase: ReturnType<typeof voicePhase>;
  name: string;
  micAvailable: boolean;
  captions: boolean;
  onCaptions: (value: boolean) => void;
  canSendNow: boolean;
  onSendNow: () => void;
  onOrb: () => void;
}) {
  const copy = PHASE_COPY[phase];
  const hint = micAvailable
    ? copy.hint
    : "Your browser can't hear you, so type your answers. Replies are still spoken.";
  const orbStyle =
    phase === "listening"
      ? "animate-pulse border-stage-clay bg-stage-clay/20 text-stage-clay"
      : phase === "speaking"
        ? "animate-pulse border-stage-brass bg-stage-brass/15 text-stage-brass"
        : phase === "thinking"
          ? "animate-pulse border-stage-border text-stage-paperMuted"
          : "border-stage-border text-stage-paperMuted hover:border-stage-brass hover:text-stage-brass";

  return (
    <div className="mt-3 flex items-center gap-3 rounded-lg border border-stage-border bg-stage-surfaceRaised/60 p-3">
      <button
        type="button"
        onClick={onOrb}
        disabled={phase === "thinking" || !micAvailable}
        aria-label={
          phase === "listening"
            ? "Pause the microphone"
            : phase === "speaking"
              ? "Skip and answer now"
              : "Start talking"
        }
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors disabled:cursor-default ${orbStyle}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <rect x="6" y="1.75" width="4" height="7.5" rx="2" />
          <path d="M3.75 7.5a4.25 4.25 0 008.5 0M8 11.75v2.5" />
        </svg>
      </button>
      <div className="min-w-0 flex-1" role="status" aria-live="polite">
        <p className="text-sm text-stage-paper">
          {copy.label.replace("{name}", name)}
        </p>
        <p className="text-[11px] leading-snug text-stage-paperMuted">{hint}</p>
      </div>
      {canSendNow && (
        <button
          type="button"
          onClick={onSendNow}
          className="shrink-0 rounded-md border border-stage-brass px-3 py-1.5 text-xs text-stage-brass hover:opacity-80"
        >
          Send now
        </button>
      )}
      <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-stage-paperMuted">
        <input
          type="checkbox"
          checked={captions}
          onChange={(event) => onCaptions(event.target.checked)}
          className="accent-[#C9A227]"
        />
        Captions
      </label>
    </div>
  );
}

function JobDescriptionPanel({
  name,
  draft,
  onDraft,
  hasSaved,
  onSave,
  onCancel,
  onRemove,
}: {
  name: string;
  draft: string;
  onDraft: (value: string) => void;
  hasSaved: boolean;
  onSave: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  return (
    <section
      aria-label="Job description"
      className="mt-3 shrink-0 rounded-lg border border-stage-border bg-stage-surfaceRaised/60 p-3"
    >
      <label htmlFor="job-description" className="text-sm text-stage-paper">
        Job description
      </label>
      <p className="mt-0.5 text-[11px] leading-snug text-stage-paperMuted">
        Paste the posting so {name} asks about the real role and the coach can
        judge your fit. It is sent to the AI provider and not saved.
      </p>
      <textarea
        id="job-description"
        value={draft}
        onChange={(event) => onDraft(event.target.value)}
        maxLength={MAX_JOB_DESCRIPTION_CHARS}
        rows={5}
        placeholder="Paste the job description here…"
        autoFocus
        className="script-scroll mt-2 max-h-48 w-full resize-y rounded-md border border-stage-border bg-stage-bg/60 p-2 text-sm leading-relaxed text-stage-paper placeholder:text-stage-paperMuted focus:border-stage-brass focus:outline-none"
      />
      <div className="mt-2 flex items-center gap-2">
        <span className="mr-auto text-[11px] tabular-nums text-stage-paperMuted">
          {draft.length}/{MAX_JOB_DESCRIPTION_CHARS}
        </span>
        {hasSaved && (
          <button
            type="button"
            onClick={onRemove}
            className="text-xs text-stage-paperMuted underline underline-offset-2 hover:text-stage-paper"
          >
            Remove
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-stage-border px-3 py-1.5 text-xs text-stage-paperMuted hover:border-stage-brass hover:text-stage-brass"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={!draft.trim()}
          className="rounded-md bg-stage-brass px-3 py-1.5 text-xs font-medium text-stage-bg transition-opacity hover:opacity-90 disabled:opacity-30"
        >
          Save
        </button>
      </div>
    </section>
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
  const [jobDescription, setJobDescription] = useState("");
  const [jdDraft, setJdDraft] = useState("");
  const [jdOpen, setJdOpen] = useState(false);

  // useChat creates its chat (and transport) once, so the transport must read
  // the latest resume through a ref. Capturing `resumeChunks` directly would
  // freeze it at its initial empty value and the resume would never be sent.
  const resumeChunksRef = useRef<string[]>(resumeChunks);
  const jobDescriptionRef = useRef(jobDescription);
  useEffect(() => {
    resumeChunksRef.current = resumeChunks;
    jobDescriptionRef.current = jobDescription;
  }, [resumeChunks, jobDescription]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport<RehearsalMessage>({
        api: "/api/chat",
        body: () => ({
          personaId: persona.id,
          mode: "roleplay",
          resumeChunks: resumeChunksRef.current,
          jobDescription: jobDescriptionRef.current,
        }),
      }),
    [persona.id],
  );

  const initialMessages: RehearsalMessage[] = [
    {
      id: "opening",
      role: "assistant",
      parts: [{ type: "text", text: persona.opening }],
    },
  ];

  const { messages, sendMessage, regenerate, stop, error, status } =
    useChat<RehearsalMessage>({
      messages: initialMessages,
      transport,
    });

  const isLoading = status === "submitted" || status === "streaming";

  // "chat" is typing only; "voice" is a hands-free spoken conversation.
  const [mode, setMode] = useState<"chat" | "voice">("chat");
  const [captions, setCaptions] = useState(false);
  const [micPaused, setMicPaused] = useState(false);
  const voiceMode = mode === "voice";

  // Callbacks below run from timers and speech events, so they read the
  // newest values through this ref instead of capturing stale ones.
  const latest = useRef({ voiceMode, micPaused, ended, input });
  useEffect(() => {
    latest.current = { voiceMode, micPaused, ended, input };
  });

  const silenceTimerRef = useRef<number | null>(null);
  const sendTextRef = useRef<(text: string) => Promise<void>>(async () => {});
  const startTurnRef = useRef<() => void>(() => {});

  function clearSilenceTimer() {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }

  const {
    sttSupported,
    ttsSupported,
    listening,
    speaking,
    voiceError,
    startListening,
    stopListening,
    takeDictationMs,
    beginSpeech,
    enqueueSpeech,
    finishSpeech,
    stopSpeaking,
  } = useVoice({
    personaId: persona.id,
    onTranscript: (text) => setInput(text.slice(0, MAX_MESSAGE_LENGTH)),
    // In voice mode, a stretch of silence after you spoke sends the answer.
    onHeard: () => {
      if (!latest.current.voiceMode) return;
      clearSilenceTimer();
      silenceTimerRef.current = window.setTimeout(() => {
        silenceTimerRef.current = null;
        void sendTextRef.current(latest.current.input);
      }, SILENCE_SEND_MS);
    },
  });

  useEffect(() => clearSilenceTimer, []);

  // Opens the mic for your turn (voice mode, mic not paused, not finished).
  useEffect(() => {
    startTurnRef.current = () => {
      const state = latest.current;
      if (!state.voiceMode || state.micPaused || state.ended) return;
      if (!sttSupported) return;
      startListening(state.input);
    };
  });

  // Voice mode: speak the interviewer's reply sentence by sentence while it
  // is still streaming in, then open the mic once the last sentence is spoken.
  const lastSpokenIdRef = useRef<string | null>(null);
  const speechStreamRef = useRef<{
    id: string;
    spokenChars: number;
    muted: boolean;
  } | null>(null);

  useEffect(() => {
    if (!voiceMode || ended) return;

    if (status === "error") {
      // A failed reply: stop talking and let the error banner take over.
      if (speechStreamRef.current) {
        speechStreamRef.current = null;
        stopSpeaking();
      }
      return;
    }
    if (status !== "streaming" && status !== "ready") return;

    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return;
    if (lastSpokenIdRef.current === last.id) return;

    let stream = speechStreamRef.current;
    if (!stream || stream.id !== last.id) {
      beginSpeech();
      stream = { id: last.id, spokenChars: 0, muted: false };
      speechStreamRef.current = stream;
    }

    const unspoken = getMessageText(last).slice(stream.spokenChars);

    if (status === "ready") {
      // Reply complete: speak what is left, then open the mic for your turn.
      lastSpokenIdRef.current = last.id;
      speechStreamRef.current = null;
      // If you skipped ahead mid-reply, the mic is already open: stay quiet.
      if (stream.muted) return;

      enqueueSpeech(unspoken);
      finishSpeech(() => startTurnRef.current());
      return;
    }

    if (stream.muted) return;

    const { ready } = takeSpeakablePrefix(unspoken);
    if (ready) {
      stream.spokenChars += ready.length;
      enqueueSpeech(ready);
    }
  }, [
    voiceMode,
    ended,
    status,
    messages,
    beginSpeech,
    enqueueSpeech,
    finishSpeech,
    stopSpeaking,
  ]);

  function switchMode(next: "chat" | "voice") {
    if (next === mode) return;

    clearSilenceTimer();
    stopListening();
    stopSpeaking();
    speechStreamRef.current = null;
    setMicPaused(false);
    setMode(next);

    // Entering voice mode replays the latest interviewer message so you hear
    // the question you are about to answer.
    if (next === "voice") lastSpokenIdRef.current = null;
  }

  function pauseMic() {
    clearSilenceTimer();
    setMicPaused(true);
    stopListening();
  }

  function takeTurn() {
    // Cut the interviewer off (if talking) and start listening right away.
    clearSilenceTimer();
    stopSpeaking();
    // If the reply is still streaming in, don't talk over you with the rest.
    if (speechStreamRef.current) speechStreamRef.current.muted = true;
    setMicPaused(false);
    if (sttSupported) startListening(input);
  }

  const phase = voicePhase({
    busy: isLoading && !speaking,
    speaking,
    listening,
    paused: micPaused,
  });

  const transcriptRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const element = transcriptRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, isLoading, ended]);

  async function sendText(raw: string) {
    const text = raw.trim();
    if (!text || isLoading || isReadingResume) return;

    clearSilenceTimer();
    stopListening();
    stopSpeaking();
    setInput("");
    // Remember how long the answer was spoken (0 when it was typed) so the
    // end-of-rehearsal summary can estimate speaking pace.
    const dictatedMs = takeDictationMs();
    await sendMessage({
      text,
      metadata: dictatedMs > 0 ? { dictatedMs } : undefined,
    });
  }

  useEffect(() => {
    sendTextRef.current = sendText;
  });

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendText(input);
  }

  async function requestFeedback() {
    clearSilenceTimer();
    stopListening();
    stopSpeaking();
    setEnded(true);
    await sendMessage(
      {
        id: FEEDBACK_MESSAGE_ID,
        role: "user",
        parts: [{ type: "text", text: FEEDBACK_REQUEST }],
      },
      {
        body: {
          mode: "feedback",
          paceWpm: computeDelivery(visibleMessages)?.paceWpm ?? null,
        },
      },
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

  const delivery = ended ? computeDelivery(visibleMessages) : null;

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

  const resumeInputRef = useRef<HTMLInputElement>(null);

  async function uploadResume(file: File) {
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
        throw new Error(result.error ?? "Could not read this resume.");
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
  }

  function removeResume() {
    setResumeChunks([]);
    setResumeFileName("");
    setResumeError("");
  }

  const firstName = persona.name.split(" ")[0];
  const canAttachResume = persona.id === "hiring-manager" && !ended;

  function openJobEditor() {
    setJdDraft(jobDescription);
    setJdOpen(true);
  }

  function saveJobDescription() {
    setJobDescription(normalizeJobDescription(jdDraft));
    setJdOpen(false);
  }

  function removeJobDescription() {
    setJobDescription("");
    setJdDraft("");
    setJdOpen(false);
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4 pb-4 pt-4 sm:px-6">
      <div className="flex items-center justify-between gap-3 pb-3">
        <div className="min-w-0">
          <button
            onClick={onExit}
            className="text-xs text-stage-paperMuted transition-colors hover:text-stage-brass"
          >
            ← Choose someone else
          </button>
          <div className="mt-1 truncate font-display text-lg text-stage-paper">
            {persona.name}
            <span className="ml-2 font-ui text-xs font-normal not-italic text-stage-paperMuted">
              {persona.role}
            </span>
          </div>
        </div>
        {!ended && (
          <div
            role="group"
            aria-label="Conversation mode"
            className="inline-flex shrink-0 rounded-md border border-stage-border p-0.5 text-xs"
          >
            {(["chat", "voice"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                disabled={option === "voice" && !ttsSupported}
                title={
                  option === "voice" && !ttsSupported
                    ? "Your browser can't play spoken replies"
                    : undefined
                }
                onClick={() => switchMode(option)}
                className={`rounded px-3 py-1 capitalize transition-colors disabled:opacity-40 ${
                  mode === option
                    ? "bg-stage-brass text-stage-bg"
                    : "text-stage-paperMuted hover:text-stage-paper"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        )}
        {!ended && (
          <button
            onClick={requestFeedback}
            disabled={isLoading || isReadingResume || messages.length < 3}
            className="shrink-0 rounded-md border border-stage-brass px-3 py-1.5 text-xs text-stage-brass transition-opacity hover:opacity-80 disabled:opacity-30"
          >
            End &amp; get feedback
          </button>
        )}
      </div>

      <div
        ref={transcriptRef}
        className="script-scroll min-h-0 flex-1 space-y-5 overflow-y-auto rounded-lg border border-stage-border bg-stage-surface/40 p-4 sm:p-5"
        role="region"
        aria-label="Rehearsal conversation"
        aria-busy={isLoading}
      >
        {visibleMessages.map((m) => {
          const isUser = m.role === "user";
          const isCoach = ended && coachMessageIds.has(m.id);
          const label = isUser ? "You" : isCoach ? "Coach" : firstName;
          // In voice mode you listen instead of reading, unless captions are on.
          const hideText = voiceMode && !captions && !ended && !isUser;

          return (
            <div
              key={m.id}
              className={`flex flex-col gap-1 ${isUser ? "items-end" : "items-start"}`}
            >
              <span
                className={`px-1 text-[11px] font-medium uppercase tracking-wider ${
                  isCoach ? "text-stage-brass" : "text-stage-paperMuted"
                }`}
              >
                {label}
              </span>
              <div
                className={`max-w-[88%] whitespace-pre-wrap rounded-2xl border px-4 py-3 text-[15px] leading-relaxed text-stage-paper ${
                  isUser
                    ? "rounded-br-sm border-stage-sage/40 bg-stage-surfaceRaised"
                    : isCoach
                      ? "rounded-bl-sm border-stage-brass/50 bg-stage-brass/10"
                      : "rounded-bl-sm border-stage-border bg-stage-surface"
                }`}
              >
                {hideText ? (
                  <span className="italic text-stage-paperMuted">
                    Spoken reply — turn on captions to read it
                  </span>
                ) : (
                  getMessageText(m)
                )}
              </div>
            </div>
          );
        })}
        {ended && delivery && <DeliveryCard stats={delivery} />}
        {isLoading && (
          <p
            className="px-1 text-xs italic text-stage-paperMuted"
            role="status"
            aria-live="polite"
          >
            {ended
              ? "Your coach is reviewing the conversation…"
              : `${firstName} is responding…`}
          </p>
        )}
      </div>

      {error && (
        <div
          className="mt-3 flex items-center justify-between gap-4 rounded-md border border-stage-clay p-3 text-sm text-stage-paperMuted"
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
                  ...(ended
                    ? {
                        paceWpm:
                          computeDelivery(visibleMessages)?.paceWpm ?? null,
                      }
                    : { resumeChunks }),
                },
              })
            }
            className="shrink-0 text-stage-brass underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {canAttachResume && jdOpen && (
        <JobDescriptionPanel
          name={firstName}
          draft={jdDraft}
          onDraft={setJdDraft}
          hasSaved={jobDescription.length > 0}
          onSave={saveJobDescription}
          onCancel={() => setJdOpen(false)}
          onRemove={removeJobDescription}
        />
      )}

      {!ended && voiceMode && (
        <VoicePanel
          phase={phase}
          name={firstName}
          micAvailable={sttSupported}
          captions={captions}
          onCaptions={setCaptions}
          canSendNow={input.trim().length > 0 && !isLoading}
          onSendNow={() => void sendText(input)}
          onOrb={() => {
            if (phase === "listening") pauseMic();
            else if (phase !== "thinking") takeTurn();
          }}
        />
      )}

      {!ended && (
        <form onSubmit={submitMessage} className="mt-3 shrink-0">
          <div className="rounded-lg border border-stage-border bg-stage-surface transition-colors focus-within:border-stage-brass">
            <textarea
              value={input}
              onChange={(event) => {
                // Typing while dictating would be overwritten by the next
                // speech result, so hand control back to the keyboard.
                if (listening) stopListening();
                clearSilenceTimer();
                setInput(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (!isLoading && !isReadingResume && input.trim()) {
                    event.currentTarget.form?.requestSubmit();
                  }
                }
              }}
              rows={2}
              placeholder={
                voiceMode
                  ? "Your words appear here as you speak…"
                  : `Reply to ${firstName}…`
              }
              aria-label="Your reply"
              maxLength={MAX_MESSAGE_LENGTH}
              disabled={isLoading || isReadingResume}
              className="block max-h-40 min-h-[3.25rem] w-full resize-none bg-transparent px-4 pb-1 pt-3 text-[15px] leading-relaxed text-stage-paper placeholder:text-stage-paperMuted focus:outline-none disabled:opacity-50"
              autoFocus
            />
            <div className="flex flex-wrap items-center gap-2 px-3 pb-2 pt-1">
              {canAttachResume && (
                <>
                  <input
                    ref={resumeInputRef}
                    id="resume-upload"
                    type="file"
                    accept=".pdf,.docx,.txt,.md"
                    aria-label="Upload a resume"
                    className="sr-only"
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) void uploadResume(file);
                    }}
                  />
                  {resumeFileName ? (
                    <span className="inline-flex max-w-[60%] items-center gap-1.5 rounded-full border border-stage-sage/50 bg-stage-surfaceRaised py-1 pl-3 pr-1 text-xs text-stage-paper">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        className="h-3.5 w-3.5 shrink-0 text-stage-sage"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        <path d="M4 1.75h5.5L12.25 4.5v9.75H4z" />
                        <path d="M9.5 1.75V4.5h2.75" />
                      </svg>
                      <span className="truncate" title={resumeFileName}>
                        {resumeFileName}
                      </span>
                      <button
                        type="button"
                        onClick={removeResume}
                        disabled={isReadingResume}
                        aria-label={`Remove resume ${resumeFileName}`}
                        title="Remove resume"
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-stage-paperMuted transition-colors hover:bg-stage-border hover:text-stage-paper disabled:opacity-50"
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 12 12"
                          className="h-2.5 w-2.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        >
                          <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
                        </svg>
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => resumeInputRef.current?.click()}
                      disabled={isLoading || isReadingResume}
                      aria-describedby="resume-help"
                      className="inline-flex items-center gap-1.5 rounded-full border border-stage-border px-3 py-1 text-xs text-stage-paperMuted transition-colors hover:border-stage-brass hover:text-stage-brass disabled:opacity-50"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        className="h-3.5 w-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M13 7.5l-4.9 4.9a3 3 0 01-4.2-4.2l5.2-5.2a2 2 0 112.8 2.8L6.8 11a1 1 0 01-1.4-1.4l4.6-4.6" />
                      </svg>
                      {isReadingResume ? "Reading resume…" : "Attach resume"}
                    </button>
                  )}
                </>
              )}
              {canAttachResume &&
                (jobDescription ? (
                  <span className="inline-flex max-w-[60%] items-center gap-1.5 rounded-full border border-stage-sage/50 bg-stage-surfaceRaised py-1 pl-3 pr-1 text-xs text-stage-paper">
                    <button
                      type="button"
                      onClick={openJobEditor}
                      title="Edit job description"
                      className="truncate hover:text-stage-brass"
                    >
                      Job description
                    </button>
                    <button
                      type="button"
                      onClick={removeJobDescription}
                      aria-label="Remove job description"
                      title="Remove job description"
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-stage-paperMuted transition-colors hover:bg-stage-border hover:text-stage-paper"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 12 12"
                        className="h-2.5 w-2.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      >
                        <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
                      </svg>
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={openJobEditor}
                    className="inline-flex items-center gap-1.5 rounded-full border border-stage-border px-3 py-1 text-xs text-stage-paperMuted transition-colors hover:border-stage-brass hover:text-stage-brass"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      className="h-3.5 w-3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    >
                      <rect x="2" y="5" width="12" height="8.25" rx="1.5" />
                      <path d="M6 5V3.5A1 1 0 017 2.5h2a1 1 0 011 1V5" />
                    </svg>
                    Add job description
                  </button>
                ))}
              <span className="ml-auto text-[11px] tabular-nums text-stage-paperMuted">
                {input.length}/{MAX_MESSAGE_LENGTH}
              </span>
              {isLoading ? (
                <button
                  type="button"
                  onClick={() => stop()}
                  className="shrink-0 rounded-md border border-stage-clay px-4 py-1.5 text-xs text-stage-clay"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isReadingResume || !input.trim()}
                  className="shrink-0 rounded-md bg-stage-brass px-4 py-1.5 text-xs font-medium text-stage-bg transition-opacity hover:opacity-90 disabled:opacity-30"
                >
                  Send
                </button>
              )}
            </div>
          </div>

          {voiceError && (
            <p className="mt-2 text-xs text-stage-clay" role="alert">
              {voiceError}
            </p>
          )}
          {resumeError && (
            <p className="mt-2 text-xs text-stage-clay" role="alert">
              {resumeError}
            </p>
          )}
          <p
            id="resume-help"
            className="mt-2 text-[11px] leading-relaxed text-stage-paperMuted"
          >
            Enter to send · Shift+Enter for a new line.
            {canAttachResume && !resumeFileName
              ? " Resume: PDF, DOCX, TXT or Markdown, 4 MB max."
              : ""}{" "}
            Messages
            {canAttachResume
              ? ", resume passages and the job description"
              : ""}{" "}
            are sent to the configured AI provider; Rehearsal doesn&apos;t save
            them.
            {sttSupported
              ? " Dictation uses your browser's speech recognition, which may send audio to its provider."
              : ""}
          </p>
        </form>
      )}

      {ended && (
        <div className="mt-4 flex shrink-0 flex-wrap items-center gap-2">
          <button
            onClick={onExit}
            className="rounded-md border border-stage-border px-4 py-1.5 text-xs text-stage-paperMuted hover:border-stage-brass hover:text-stage-brass"
          >
            Start a new rehearsal
          </button>
          <button
            type="button"
            onClick={copyTranscript}
            className="rounded-md border border-stage-border px-4 py-1.5 text-xs text-stage-paperMuted hover:border-stage-brass hover:text-stage-brass"
          >
            {copied ? "Copied" : "Copy transcript"}
          </button>
        </div>
      )}
    </div>
  );
}
