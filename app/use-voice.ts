"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  cleanForSpeech,
  joinTranscript,
  pickVoice,
  splitForSpeech,
} from "@/lib/speech";

// The Web Speech recognition API is not in TypeScript's DOM types yet (and is
// prefixed in Chrome/Safari), so describe the small part we use.
interface RecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEventLike {
  results: ArrayLike<RecognitionResultLike>;
}
interface RecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => RecognitionLike;

function getRecognitionConstructor(): RecognitionConstructor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed":
    "Microphone access is blocked. Allow it in your browser's site settings, or type your reply.",
  "service-not-allowed":
    "Speech recognition is not allowed in this browser. Type your reply instead.",
  "audio-capture": "No microphone was found. Type your reply instead.",
  network: "Speech recognition needs an internet connection.",
};

interface UseVoiceOptions {
  personaId: string;
  /** Called with the full text for the reply box while dictating. */
  onTranscript: (text: string) => void;
  /** Called every time speech is detected (used to time out silence). */
  onHeard?: () => void;
}

/**
 * Browser-based voice: dictation (speech-to-text) and reading replies aloud
 * (text-to-speech). Both are optional; callers should check the *Supported
 * flags and keep typing available.
 */
export function useVoice({
  personaId,
  onTranscript,
  onHeard,
}: UseVoiceOptions) {
  const [sttSupported, setSttSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState("");

  const recognitionRef = useRef<RecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const baseRef = useRef("");
  const sessionFinalsRef = useRef("");
  const speakTokenRef = useRef(0);
  // First and last time speech was heard since the last reply was sent. The
  // gap between them approximates speaking time, without counting the pause
  // before you start or after you finish.
  const firstHeardRef = useRef<number | null>(null);
  const lastHeardRef = useRef<number | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const onTranscriptRef = useRef(onTranscript);
  const onHeardRef = useRef(onHeard);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onHeardRef.current = onHeard;
  });

  useEffect(() => {
    setSttSupported(getRecognitionConstructor() !== null);

    const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
    setTtsSupported(synth !== null);

    const loadVoices = () => {
      voicesRef.current = synth?.getVoices() ?? [];
    };
    loadVoices();
    synth?.addEventListener("voiceschanged", loadVoices);

    return () => {
      wantListeningRef.current = false;
      recognitionRef.current?.abort();
      synth?.removeEventListener("voiceschanged", loadVoices);
      synth?.cancel();
    };
  }, []);

  const stopSpeaking = useCallback(() => {
    speakTokenRef.current += 1;
    queueRef.current = {
      pending: 0,
      started: false,
      ended: true,
      done: true,
    };
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  // Speech is a queue so a reply can be spoken sentence by sentence while it is
  // still being written. `pending` counts utterances not finished yet, and
  // `ended` says no more text is coming.
  const queueRef = useRef<{
    pending: number;
    started: boolean;
    ended: boolean;
    done: boolean;
    onDone?: () => void;
  }>({ pending: 0, started: false, ended: true, done: true });

  const settleSpeech = useCallback((token: number) => {
    if (token !== speakTokenRef.current) return;

    const queue = queueRef.current;
    if (queue.pending > 0) return;

    // Between sentences of a reply that is still arriving, stay "speaking"
    // instead of flickering to idle each time speech catches up with the text.
    if (queue.started && !queue.ended) return;

    setSpeaking(false);
    if (queue.ended && !queue.done) {
      queue.done = true;
      queue.onDone?.();
    }
  }, []);

  /** Starts a new spoken reply, cutting off whatever was being said. */
  const beginSpeech = useCallback(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    speakTokenRef.current += 1;
    queueRef.current = {
      pending: 0,
      started: false,
      ended: false,
      done: false,
    };
    setSpeaking(false);
  }, []);

  /** Adds text to the current spoken reply; it plays after what is queued. */
  const enqueueSpeech = useCallback(
    (text: string) => {
      if (!("speechSynthesis" in window)) return;

      const chunks = splitForSpeech(cleanForSpeech(text));
      const token = speakTokenRef.current;
      const voice = pickVoice(voicesRef.current, personaId);

      for (const chunk of chunks) {
        const utterance = new SpeechSynthesisUtterance(chunk);
        if (voice) utterance.voice = voice;
        utterance.lang = voice?.lang ?? "en-US";

        queueRef.current.pending += 1;

        // Events from a cancelled utterance can arrive after a newer reply has
        // begun, so every handler checks it still belongs to the current one.
        utterance.onstart = () => {
          if (token !== speakTokenRef.current) return;
          queueRef.current.started = true;
          setSpeaking(true);
        };
        utterance.onend = () => {
          if (token !== speakTokenRef.current) return;
          queueRef.current.pending -= 1;
          settleSpeech(token);
        };
        utterance.onerror = (event) => {
          // "canceled" / "interrupted" mean we stopped it on purpose.
          if (event.error === "canceled" || event.error === "interrupted") {
            return;
          }
          if (token !== speakTokenRef.current) return;
          queueRef.current.pending -= 1;
          settleSpeech(token);
        };

        window.speechSynthesis.speak(utterance);
      }
    },
    [personaId, settleSpeech],
  );

  /**
   * Says no more text is coming. `onDone` runs once everything queued has been
   * spoken, or straight away if there was nothing to say (or no speech
   * engine), so the hands-free loop can never stall.
   */
  const finishSpeech = useCallback(
    (onDone?: () => void) => {
      queueRef.current.ended = true;
      queueRef.current.onDone = onDone;
      settleSpeech(speakTokenRef.current);
    },
    [settleSpeech],
  );

  /** Speaks a complete piece of text. */
  const speak = useCallback(
    (text: string, onDone?: () => void) => {
      beginSpeech();
      enqueueSpeech(text);
      finishSpeech(onDone);
    },
    [beginSpeech, enqueueSpeech, finishSpeech],
  );

  /** Returns the speaking time (ms) heard since the last call, then resets. */
  const takeDictationMs = useCallback(() => {
    const first = firstHeardRef.current;
    const last = lastHeardRef.current;
    firstHeardRef.current = null;
    lastHeardRef.current = null;

    return first !== null && last !== null ? Math.round(last - first) : 0;
  }, []);

  const stopListening = useCallback(() => {
    wantListeningRef.current = false;
    recognitionRef.current?.stop();
  }, []);

  const startListening = useCallback(
    (currentText: string) => {
      const Recognition = getRecognitionConstructor();
      if (!Recognition || wantListeningRef.current) return;

      // Don't let the microphone pick up the interviewer's voice.
      stopSpeaking();
      setVoiceError("");

      baseRef.current = currentText;
      sessionFinalsRef.current = "";
      wantListeningRef.current = true;

      const recognition = new Recognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || "en-US";

      recognition.onresult = (event) => {
        let finals = "";
        let interim = "";
        for (let index = 0; index < event.results.length; index += 1) {
          const result = event.results[index];
          if (result.isFinal) finals += result[0].transcript;
          else interim += result[0].transcript;
        }

        const now = performance.now();
        firstHeardRef.current ??= now;
        lastHeardRef.current = now;

        onHeardRef.current?.();

        sessionFinalsRef.current = finals;
        onTranscriptRef.current(
          joinTranscript(baseRef.current, finals + interim),
        );
      };

      recognition.onerror = (event) => {
        if (event.error === "no-speech" || event.error === "aborted") return;

        wantListeningRef.current = false;
        setVoiceError(
          ERROR_MESSAGES[event.error] ??
            "Speech recognition stopped unexpectedly. You can keep typing.",
        );
      };

      recognition.onend = () => {
        // Browsers end a session after a stretch of silence. Keep what was
        // heard and start a new session while the user still wants to talk.
        baseRef.current = joinTranscript(
          baseRef.current,
          sessionFinalsRef.current,
        );
        sessionFinalsRef.current = "";

        if (
          wantListeningRef.current &&
          recognitionRef.current === recognition
        ) {
          window.setTimeout(() => {
            if (!wantListeningRef.current) return;
            try {
              recognition.start();
            } catch {
              wantListeningRef.current = false;
              setListening(false);
            }
          }, 250);
          return;
        }

        setListening(false);
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
        setListening(true);
      } catch {
        wantListeningRef.current = false;
        setVoiceError("Could not start the microphone. Try again.");
      }
    },
    [stopSpeaking],
  );

  return {
    sttSupported,
    ttsSupported,
    listening,
    speaking,
    voiceError,
    startListening,
    stopListening,
    takeDictationMs,
    speak,
    beginSpeech,
    enqueueSpeech,
    finishSpeech,
    stopSpeaking,
  };
}
