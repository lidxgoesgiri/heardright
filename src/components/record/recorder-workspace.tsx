"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Mic, MicOff, RotateCcw, Send, Square, Upload } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useApp } from "@/components/providers";
import { formatTemplate } from "@/i18n";
import { ErrorState } from "@/components/error-state";
import { TermChipsInput, type TermChip } from "@/components/record/term-chips-input";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ApiClientError,
  createAttempt,
  generateIdempotencyKey,
  type ServiceMode,
} from "@/lib/api";
import {
  AudioFileError,
  decodeAudioFileToWav,
  MAX_RECORD_SEC,
  MIN_RECORD_SEC,
  WavRecorder,
  type RecordingResult,
} from "@/lib/audio/wav-recorder";
import { QUESTION_NUMBERS, questionById, QUESTIONS } from "@/lib/questions";

type SpeechRecognitionResultLike = {
  [index: number]: { transcript: string };
  isFinal: boolean;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// The recording itself is the problem: sending it again cannot work and still counts against the hourly limit.
const RE_RECORD_CODES = new Set([
  "no_speech_detected",
  "audio_too_short",
  "audio_too_long",
  "audio_too_large",
  "unsupported_audio",
]);
// Server limit for webSpeechText (attemptFields in src/lib/schemas.ts).
const MAX_WEB_SPEECH_CHARS = 2000;

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export function RecorderWorkspace({
  questionId,
  parentAttemptId,
  mode,
}: {
  questionId: string;
  parentAttemptId?: string;
  mode: ServiceMode;
}) {
  const { t, locale } = useApp();
  const router = useRouter();
  const reducedMotion = useReducedMotion();

  const question = questionById(questionId) ?? QUESTIONS[1];

  const [phase, setPhase] = useState<"idle" | "recording" | "ready" | "submitting">("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [recording, setRecording] = useState<RecordingResult | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [terms, setTerms] = useState<TermChip[]>([]);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const webSpeechSupported = useSyncExternalStore(
    () => () => {},
    () => Boolean(getSpeechRecognitionCtor()),
    () => false,
  );
  const [webSpeechEnabled, setWebSpeechEnabled] = useState(false);
  const [webSpeechText, setWebSpeechText] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState<ApiClientError | { code: string; message?: string } | null>(null);
  // Cooldown timestamp lives in workspace state so clicking "Record again" never drops an active 429 lock (B12).
  const [rateLimitedActive, setRateLimitedActive] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownNow, setCooldownNow] = useState(0);
  const [isDecoding, setIsDecoding] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  const audioUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const decodingRef = useRef(false);
  const recorderRef = useRef<WavRecorder | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const timerRef = useRef<number>(0);
  const stoppingRef = useRef(false);
  const startingRef = useRef(false);
  const submittingRef = useRef(false);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === "audioinput"));
    } catch {
      // Ignore device enumeration failures before permission.
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.enumerateDevices) {
      void navigator.mediaDevices
        .enumerateDevices()
        .then((list) => {
          if (active) setDevices(list.filter((d) => d.kind === "audioinput"));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      cancelAnimationFrame(rafRef.current);
      window.clearInterval(timerRef.current);
      recorderRef.current?.cleanup();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop error.
      }
    };
  }, []);

  useEffect(() => {
    if (cooldownUntil <= 0) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setCooldownNow(now);
      if (now >= cooldownUntil) {
        setCooldownUntil(0);
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  // Owns the playback URL of the current take: revoked whenever the take is replaced or dropped.
  const replaceRecording = useCallback((next: RecordingResult | null) => {
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = next ? URL.createObjectURL(next.blob) : null;
    setAudioUrl(audioUrlRef.current);
    setRecording(next);
  }, []);

  /** A finished take (recorded or uploaded) becomes reviewable; short or silent takes are flagged before any upload. */
  const acceptTake = useCallback(
    (result: RecordingResult) => {
      replaceRecording(result);
      setIdempotencyKey(generateIdempotencyKey());
      setElapsedSec(result.durationSec);
      setMicLevel(0);
      setPhase("ready");
      const tooShort = result.durationSec < MIN_RECORD_SEC;
      setStatusMessage(
        tooShort
          ? t.record.minWarning
          : result.isSilent
            ? t.errors.no_speech_detected
            : `${t.record.recordingReady} (${formatTime(result.durationSec)})`,
      );
      setError(tooShort ? { code: "audio_too_short" } : result.isSilent ? { code: "no_speech_detected" } : null);
    },
    [replaceRecording, t.errors.no_speech_detected, t.record.minWarning, t.record.recordingReady],
  );

  const stopRecording = useCallback(async () => {
    if (stoppingRef.current || !recorderRef.current) return;
    stoppingRef.current = true;
    cancelAnimationFrame(rafRef.current);
    window.clearInterval(timerRef.current);
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore recognition stop errors.
    }
    recognitionRef.current = null;

    try {
      acceptTake(await recorderRef.current.stop());
    } finally {
      stoppingRef.current = false;
    }
  }, [acceptTake]);

  async function handleFile(file: File | undefined) {
    if (!file || decodingRef.current || startingRef.current || phase === "recording" || phase === "submitting") return;
    decodingRef.current = true;
    setIsDecoding(true);
    setError(null);
    setStatusMessage(t.record.decodingAudio);
    try {
      acceptTake(await decodeAudioFileToWav(file));
    } catch (e) {
      replaceRecording(null);
      setElapsedSec(0);
      setPhase("idle");
      setError({ code: e instanceof AudioFileError ? e.code : "file_decode_failed" });
    } finally {
      decodingRef.current = false;
      setIsDecoding(false);
    }
  }

  async function startRecording() {
    // Block double clicks and prevent mic capture from racing an active audio-file decode (B13).
    if (mode === "closed" || startingRef.current || decodingRef.current) return;
    startingRef.current = true;
    cancelAnimationFrame(rafRef.current);
    window.clearInterval(timerRef.current);
    recorderRef.current?.cleanup();
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore recognition stop errors.
    }
    recognitionRef.current = null;
    setError(null);
    replaceRecording(null);
    setWebSpeechText("");

    try {
      const recorder = new WavRecorder();
      recorderRef.current = recorder;
      const analyser = await recorder.start(selectedDeviceId || undefined);
      void refreshDevices();

      startTimeRef.current = performance.now();
      setElapsedSec(0);
      setPhase("recording");
      setStatusMessage(t.record.recordingActive);

      // Optional Chrome Web Speech (off by default)
      if (webSpeechEnabled) {
        const Ctor = getSpeechRecognitionCtor();
        if (Ctor) {
          try {
            const rec = new Ctor();
            rec.continuous = true;
            rec.interimResults = true;
            rec.lang = "en-US";
            rec.onresult = (ev) => {
              const parts: string[] = [];
              for (let i = 0; i < ev.results.length; i++) {
                const seg = ev.results[i]?.[0]?.transcript;
                if (seg) parts.push(seg.trim());
              }
              setWebSpeechText(parts.join(" ").trim());
            };
            rec.onerror = () => {
              // Non-fatal: Web Speech is optional.
            };
            rec.start();
            recognitionRef.current = rec;
          } catch {
            // Ignore Web Speech init failure.
          }
        }
      }

      // Live timer + auto-stop at 120 seconds
      timerRef.current = window.setInterval(() => {
        const sec = (performance.now() - startTimeRef.current) / 1000;
        setElapsedSec(Math.min(MAX_RECORD_SEC, sec));
        if (sec >= MAX_RECORD_SEC) {
          setStatusMessage(t.record.maxReached);
          void stopRecording();
        }
      }, 200);

      // AnalyserNode waveform & mic level ring (~30fps cap)
      const data = new Uint8Array(analyser.frequencyBinCount);
      let lastDraw = 0;
      const draw = (now: number) => {
        if (!recorderRef.current?.getAnalyser()) return;
        if (now - lastDraw >= 33) {
          lastDraw = now;
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const centered = (data[i] - 128) / 128;
            sumSq += centered * centered;
          }
          const rms = Math.min(1, Math.sqrt(sumSq / data.length) * 3.2);
          setMicLevel(rms);

          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext("2d");
            if (ctx) {
              const w = canvas.width;
              const h = canvas.height;
              ctx.clearRect(0, 0, w, h);
              const bars = 32;
              const step = Math.max(1, Math.floor(data.length / bars));
              const gap = 4;
              const barW = (w - gap * (bars - 1)) / bars;
              const styles = getComputedStyle(document.documentElement);
              const inkColor = styles.getPropertyValue("--ink").trim() || "CanvasText";
              const pencilColor = styles.getPropertyValue("--pencil").trim() || "CanvasText";
              for (let b = 0; b < bars; b++) {
                const sample = Math.abs(data[b * step] - 128) / 128;
                const barH = Math.max(4, Math.min(h - 4, sample * h * 2.1));
                const x = b * (barW + gap);
                const y = (h - barH) / 2;
                ctx.fillStyle = sample > 0.35 ? pencilColor : inkColor;
                ctx.fillRect(x, y, barW, barH);
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(draw);
      };
      rafRef.current = requestAnimationFrame(draw);
    } catch (e) {
      const domErr = e as { name?: string };
      if (domErr?.name === "NotAllowedError" || domErr?.name === "PermissionDeniedError") {
        setError({ code: "mic_denied" });
      } else if (
        domErr?.name === "NotFoundError" ||
        domErr?.name === "DevicesNotFoundError" ||
        domErr?.name === "OverconstrainedError"
      ) {
        // No input device, or the previously selected external mic was unplugged: reset to default & refresh list (B16).
        if (selectedDeviceId) setSelectedDeviceId("");
        void refreshDevices();
        setError({ code: "mic_not_found" });
      } else {
        setError({ code: "generic", message: e instanceof Error ? e.message : undefined });
      }
      setPhase("idle");
    } finally {
      startingRef.current = false;
    }
  }

  const remainingCooldownSec = cooldownUntil > cooldownNow ? Math.ceil((cooldownUntil - cooldownNow) / 1000) : 0;
  const isCoolingDown = remainingCooldownSec > 0 || rateLimitedActive;

  async function handleSubmit() {
    if (
      submittingRef.current ||
      !recording ||
      recording.durationSec < MIN_RECORD_SEC ||
      recording.isSilent ||
      isCoolingDown ||
      !idempotencyKey
    ) {
      return;
    }
    submittingRef.current = true;
    setError(null);
    setPhase("submitting");
    setStatusMessage(t.record.listeningTitle);

    try {
      const created = await createAttempt({
        audioBlob: recording.blob,
        questionId: question.id,
        userTerms: terms,
        parentAttemptId,
        webSpeechText:
          webSpeechEnabled && webSpeechText.trim()
            ? webSpeechText.trim().slice(0, MAX_WEB_SPEECH_CHARS)
            : undefined,
        idempotencyKey,
      });
      if (parentAttemptId && typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(`hr.parent.${created.attemptId}`, parentAttemptId);
        } catch {
          // Ignore sessionStorage errors.
        }
      }
      router.push(`/attempt/${encodeURIComponent(created.attemptId)}`);
    } catch (e) {
      submittingRef.current = false;
      if (e instanceof ApiClientError && e.code === "unsupported_audio") {
        console.error("WAV encoder rejected by server:", e);
      }
      const nextErr = e instanceof ApiClientError ? e : new ApiClientError(500, "generic", t.errors.generic);
      setError(nextErr);
      if (nextErr.code === "rate_limited") {
        const now = Date.now();
        setCooldownNow(now);
        setCooldownUntil(now + Math.max(1, Math.ceil(nextErr.retryAfterSec ?? 30)) * 1000);
      }
      if (e instanceof ApiClientError && RE_RECORD_CODES.has(e.code)) {
        // Drop the rejected take so the only way forward is a new recording.
        replaceRecording(null);
        setIdempotencyKey(null);
        setElapsedSec(0);
        setPhase("idle");
      } else {
        setPhase("ready");
      }
    }
  }

  const canResend =
    phase === "ready" && recording !== null && recording.durationSec >= MIN_RECORD_SEC && !recording.isSilent;
  const takeStatus = !recording
    ? ""
    : recording.durationSec < MIN_RECORD_SEC
      ? t.errors.audio_too_short
      : recording.isSilent
        ? t.errors.no_speech_detected
        : t.record.recordingReady;

  const nearLimit = phase === "recording" && elapsedSec >= 110;
  const ringScale = phase === "recording" && !reducedMotion ? 1 + micLevel * 0.28 : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link href="/start">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t.record.backToQuestions}</span>
          </Link>
        </Button>
        <Badge variant="muted" className="font-mono text-xs">
          {formatTemplate(t.start.questionNumber, { n: QUESTION_NUMBERS[question.id] })} ·{" "}
          {(t.start.categoryLabels as Record<string, string | undefined>)[question.category] ?? question.category}
        </Badge>
      </div>

      {parentAttemptId && (
        <Alert variant="heardRight">
          <p className="text-sm font-medium text-ink">{t.record.reRecordingBanner}</p>
        </Alert>
      )}

      {/* Question prompt */}
      <section className="rounded-[12px] border border-border-subtle bg-surface p-6">
        <h1 className="text-title text-ink sm:text-[1.75rem]">{question.text}</h1>
        <p className="mt-2 text-sm text-ink-muted">{t.record.durationHint}</p>
        {locale === "id" && <p className="mt-1 text-sm text-ink-muted">{t.start.englishInterviewNotice}</p>}
      </section>

      {/* Main recording surface OR Dual Engine Listening surface */}
      {phase === "submitting" ? (
        <section
          aria-live="polite"
          className="vt-transcript-strip rounded-[12px] border border-border-subtle bg-surface p-6 sm:p-8"
        >
          <h2 className="text-title text-ink">{t.record.listeningTitle}</h2>
          <p className="mt-1 text-sm text-ink-muted">{t.record.listeningDesc}</p>

          <div className="mt-6 space-y-3">
            {[t.record.engineALabel, t.record.engineBLabel].map((label) => (
              <div
                key={label}
                className="flex items-center justify-between gap-4 rounded-[8px] border border-border-subtle bg-canvas p-4"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-pencil" aria-hidden="true" />
                  <span className="font-mono text-sm text-ink">{label}</span>
                </div>
                <span className="font-mono text-xs text-ink-muted">{t.record.engineWaiting}</span>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="rounded-[12px] border border-border-subtle bg-surface p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            {/* Screen-reader live status */}
            <p className="sr-only" aria-live="polite">
              {statusMessage}
            </p>

            {/* Centered Record Button with real mic-level ring */}
            <div className="relative flex h-32 w-32 items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-2 rounded-full border-2 border-pencil/45 transition-transform duration-[90ms] ease-[var(--ease-out)]"
                style={{
                  transform: `scale(${ringScale})`,
                  opacity: phase === "recording" ? 0.35 + micLevel * 0.65 : 0,
                }}
              />
              {phase === "ready" ? (
                // Review state: a status mark, not a third button next to "Record again" and "Transcribe".
                <div
                  role="img"
                  aria-label={takeStatus}
                  className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full border-2 ${
                    canResend ? "border-heard-right text-heard-right" : "border-border-subtle text-ink-muted"
                  }`}
                >
                  {canResend ? (
                    <Check className="h-8 w-8" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <MicOff className="h-8 w-8" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </div>
              ) : (
                <motion.button
                  type="button"
                  disabled={mode === "closed" || isDecoding}
                  whileHover={reducedMotion ? undefined : { scale: 1.02 }}
                  whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                  transition={{ duration: 0.09 }}
                  onClick={() => {
                    if (phase === "recording") void stopRecording();
                    else void startRecording();
                  }}
                  aria-label={phase === "recording" ? t.record.stopRecording : t.record.startRecording}
                  aria-pressed={phase === "recording"}
                  className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full border-2 transition-[background-color,border-color,color] duration-[160ms] cursor-pointer disabled:opacity-45 ${
                    phase === "recording"
                      ? "border-pencil bg-pencil text-canvas"
                      : "border-ink bg-ink text-canvas"
                  }`}
                >
                  <motion.span layout transition={{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }}>
                    {phase === "recording" ? (
                      <Square className="h-8 w-8 fill-current" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Mic className="h-8 w-8" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </motion.span>
                </motion.button>
              )}
            </div>

            {/* Timer */}
            <div className="mt-4 flex flex-col items-center gap-1">
              <p
                className={`font-mono text-2xl font-medium tabular-nums ${
                  nearLimit ? "text-caution" : "text-ink"
                }`}
              >
                {formatTime(elapsedSec)}{" "}
                <span className="text-base text-ink-muted">/ 2:00</span>
              </p>
              {nearLimit && (
                <p className="text-sm font-medium text-caution">{t.record.tenSecondsLeft}</p>
              )}
              {canResend && recording && (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-heard-right">
                  <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {t.record.recordingReady} ({Math.round(recording.blob.size / 1024)} KB WAV)
                  </span>
                </p>
              )}
            </div>

            {/* Playback of the take once it is ready, the live waveform otherwise */}
            {phase === "ready" && audioUrl ? (
              <audio controls src={audioUrl} aria-label={t.record.playbackLabel} className="mt-5 w-full max-w-md" />
            ) : (
              <div className="mt-5 w-full max-w-md rounded-[8px] border border-border-subtle bg-canvas px-3 py-2">
                <canvas
                  ref={canvasRef}
                  width={384}
                  height={48}
                  aria-hidden="true"
                  className="h-12 w-full"
                />
              </div>
            )}

            {/* Upload instead of recording */}
            {phase === "idle" && mode !== "closed" && (
              <div className="mt-5 flex flex-col items-center gap-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".wav,.mp3,.m4a,.webm,.ogg,audio/*"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    void handleFile(file);
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isDecoding}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{isDecoding ? t.record.decodingAudio : t.record.uploadAudioBtn}</span>
                </Button>
                <p className="text-xs text-ink-muted">{t.record.uploadHint}</p>
              </div>
            )}

            {/* Action buttons when ready */}
            {phase === "ready" && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    replaceRecording(null);
                    setError(null);
                    setElapsedSec(0);
                    setPhase("idle");
                  }}
                >
                  <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t.record.reRecord}</span>
                </Button>
                <Button
                  type="button"
                  disabled={!canResend || isCoolingDown}
                  onClick={() => void handleSubmit()}
                >
                  <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {remainingCooldownSec > 0 && !error
                      ? formatTime(remainingCooldownSec)
                      : error && canResend
                        ? t.record.retrySubmit
                        : t.record.submitRecording}
                  </span>
                </Button>
              </div>
            )}
            {phase === "ready" && remainingCooldownSec > 0 && !error && (
              <p className="mt-2 text-xs text-caution">
                {formatTemplate(t.errors.rate_limited, { countdown: formatTime(remainingCooldownSec) })}
              </p>
            )}

            {/* Live Web Speech preview if opted in */}
            {webSpeechEnabled && webSpeechText && (
              <div className="mt-5 w-full max-w-xl rounded-[8px] border border-border-subtle bg-canvas p-3 text-left">
                <p className="text-xs text-ink-muted">{t.record.webSpeechLive}</p>
                <p className="mt-1 font-mono text-xs text-ink">{webSpeechText}</p>
              </div>
            )}

            {/* Microphone selector when multiple devices or after mic error */}
            {devices.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs text-ink-muted">
                <label htmlFor="mic-select">{t.record.micSelect}:</label>
                <select
                  id="mic-select"
                  value={selectedDeviceId}
                  disabled={phase === "recording" || isDecoding}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="h-11 min-w-[210px] max-w-full rounded-[6px] border border-border-input bg-canvas px-2.5 py-2 text-xs leading-normal text-ink"
                >
                  <option value="">{t.record.micDefault}</option>
                  {devices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || formatTemplate(t.record.micFallback, { n: idx + 1 })}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </section>
      )}

      {error && (
        <ErrorState
          error={error}
          onRetry={canResend ? () => void handleSubmit() : () => void startRecording()}
          retryLabel={canResend ? t.record.retrySubmit : t.record.reRecord}
          onCooldownChange={setRateLimitedActive}
        />
      )}

      {/* Options below the recorder: dimmed and inert while the engines run */}
      <div
        aria-disabled={phase === "submitting" || undefined}
        className={`space-y-6 transition-opacity duration-[160ms] ${phase === "submitting" ? "pointer-events-none opacity-55" : ""}`}
      >
        {/* Key terms chips */}
        <TermChipsInput value={terms} onChange={setTerms} disabled={phase === "submitting"} />

        {/* Optional Chrome Web Speech toggle (OFF by default) */}
        <section aria-labelledby="webspeech-heading" className="rounded-[12px] border border-border-subtle bg-surface p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 id="webspeech-heading" className="text-sm font-medium text-ink">
                {t.record.webSpeechTitle}
              </h2>
              <p className="text-sm text-ink-muted">
                {webSpeechSupported ? t.record.webSpeechDesc : t.record.webSpeechUnsupported}
              </p>
            </div>
            <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={webSpeechEnabled}
                disabled={!webSpeechSupported || phase === "recording" || phase === "submitting"}
                onChange={(e) => setWebSpeechEnabled(e.target.checked)}
                className="h-5 w-5 rounded-[4px] border border-border-input accent-ink"
                aria-label={t.record.webSpeechTitle}
              />
            </label>
          </div>
        </section>
      </div>
    </div>
  );
}
