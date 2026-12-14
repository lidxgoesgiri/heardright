"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Check, CheckCircle2 } from "lucide-react";
import { useApp } from "@/components/providers";
import { ErrorState } from "@/components/error-state";
import { Alert } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { formatTemplate } from "@/i18n";
import {
  ApiClientError,
  submitCorrection,
  type AttemptPending,
  type CorrectionResult,
} from "@/lib/api";
import { checkCorrection, GUARD_MAX_EDIT_PCT } from "@/lib/text/guard";
import { applyHint, engineDiffHints } from "@/lib/text/hints";
import { normalize } from "@/lib/text/normalize";

// Same limit as correctionBody in src/lib/schemas.ts (checked after trimming).
const MAX_CORRECTION_CHARS = 2000;
const SHOW_COUNT_FROM = 1800;

export function CorrectionEditor({
  attempt,
  onCorrected,
  onStartGrading,
  onSyncAttempt,
  headingRef,
}: {
  attempt: AttemptPending;
  onCorrected?: (correctedText: string, result: CorrectionResult) => void;
  onStartGrading: () => void;
  onSyncAttempt: () => void;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useApp();
  const shownSource = attempt.displaySource;
  const altSource = shownSource === "engine_a" ? "engine_b" : "engine_a";
  const shownText = attempt.transcripts[shownSource]?.text ?? "";
  const altText = attempt.transcripts[altSource]?.text;

  const [correctedText, setCorrectedText] = useState(
    attempt.transcripts.corrected?.text ?? shownText,
  );
  const [submitting, setSubmitting] = useState(false);
  // One hint popover open at a time; a used hint shows a check and cannot be applied twice.
  const [openHintKey, setOpenHintKey] = useState<string | null>(null);
  const [appliedHints, setAppliedHints] = useState<ReadonlySet<string>>(() => new Set());
  const [correctionResult, setCorrectionResult] = useState<CorrectionResult | null>(
    attempt.status === "corrected" && attempt.alignments
      ? {
          alignments: attempt.alignments,
          missedTerms: attempt.missedTerms ?? [],
          flags: attempt.flags,
          guard: { reasons: [], editRatio: 0, maxInsertRun: 0, lengthChange: 0 },
        }
      : null,
  );
  const [rewriteError, setRewriteError] = useState<ApiClientError | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);

  const shownTokens = useMemo(() => normalize(shownText), [shownText]);
  const draftTokens = useMemo(() => normalize(correctedText), [correctedText]);
  const liveGuard = useMemo(
    () => checkCorrection(shownTokens, draftTokens),
    [shownTokens, draftTokens],
  );
  const diffHints = useMemo(() => engineDiffHints(shownText, altText), [shownText, altText]);

  const editPct = Math.round(liveGuard.editRatio * 100);
  const overThreshold = editPct > GUARD_MAX_EDIT_PCT || liveGuard.suspected;
  const charCount = correctedText.trim().length;
  const tooLong = charCount > MAX_CORRECTION_CHARS;

  async function handleSubmit(confirmRewrite = false) {
    const text = correctedText.trim();
    setSubmitting(true);
    setError(null);
    setRewriteError(null);
    try {
      const res = await submitCorrection(attempt.attemptId, {
        correctedText: text,
        ...(confirmRewrite ? { confirmRewrite: true } : {}),
      });
      setCorrectionResult(res);
      onCorrected?.(text, res);
    } catch (e) {
      if (e instanceof ApiClientError) {
        if (e.code === "rewrite_suspected") {
          setRewriteError(e);
        } else if (e.code === "invalid_state" || e.code === "grading_in_progress") {
          onSyncAttempt();
        } else {
          setError(e);
        }
      } else {
        setError(new ApiClientError(500, "generic", t.errors.generic));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const rewriteReasons = useMemo(() => {
    if (!rewriteError) return [];
    const details = rewriteError.details;
    const reasons = Array.isArray(details.reasons) ? (details.reasons as string[]) : [];
    const lines: string[] = [];
    if (reasons.includes("edit_ratio")) {
      const pct = Math.round(Number(details.editRatio ?? 0) * 100);
      lines.push(formatTemplate(t.attempt.rewriteReasonEditRatio, { pct }));
    }
    if (reasons.includes("insert_run")) {
      lines.push(formatTemplate(t.attempt.rewriteReasonInsertRun, { count: Number(details.maxInsertRun ?? 0) }));
    }
    if (reasons.includes("length_change")) {
      const pct = Math.round(Number(details.lengthChange ?? 0) * 100);
      lines.push(formatTemplate(t.attempt.rewriteReasonLengthChange, { pct }));
    }
    return lines;
  }, [rewriteError, t.attempt]);

  const engineBFailed = attempt.flags.includes("engine_b_failed") || attempt.flags.includes("engine_b_skipped");
  const engineAFailed = attempt.flags.includes("engine_a_failed") || attempt.flags.includes("engine_a_skipped");

  return (
    <div className="space-y-6">
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="text-display text-ink outline-none">
          {t.attempt.correctionTitle}
        </h1>
        <p className="mt-2 max-w-2xl text-base text-ink-muted">{t.attempt.correctionSubtitle}</p>
      </div>

      {(engineBFailed || engineAFailed) && (
        <Alert variant="caution">
          <p className="text-sm font-medium text-ink">
            {engineBFailed ? t.attempt.degradedEngineB : t.attempt.degradedEngineA}
          </p>
        </Alert>
      )}

      {/* Engine A vs B disagreement hints */}
      {altText && (
        <section
          aria-labelledby="diff-hints-heading"
          className="vt-transcript-strip rounded-[12px] border border-border-subtle bg-surface p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="diff-hints-heading" className="text-sm font-medium text-ink">
              {t.attempt.diffHintsTitle}
            </h2>
            <span className="font-mono text-xs text-ink-muted">
              {t.engines[shownSource]} vs {t.engines[altSource]}
            </span>
          </div>

          {diffHints.length === 0 ? (
            <p className="mt-2 text-sm text-heard-right">{t.attempt.diffHintsEmpty}</p>
          ) : (
            <>
              <p className="mt-1 text-xs text-ink-muted">{t.attempt.diffHintsClick}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {diffHints.map((hint) => {
                  const key = `${hint.at}-${hint.shown}`;
                  const applied = appliedHints.has(key);
                  return (
                    <Popover key={key} open={openHintKey === key} onOpenChange={(o) => setOpenHintKey(o ? key : null)}>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          aria-label={applied ? `${hint.shown} → ${hint.alt} (${t.attempt.hintApplied})` : undefined}
                          className={`inline-flex min-h-11 items-center gap-1.5 rounded-[6px] border px-3 py-1.5 font-mono text-sm transition-colors duration-[160ms] cursor-pointer ${
                            applied
                              ? "border-heard-right/45 bg-heard-right-tint text-ink"
                              : "border-border-subtle bg-canvas text-ink hover:border-pencil"
                          }`}
                        >
                          {applied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-heard-right" strokeWidth={2} aria-hidden="true" />
                              <span>{hint.alt}</span>
                            </>
                          ) : (
                            <span className="border-b-2 border-dotted border-pencil pb-0.5">{hint.shown}</span>
                          )}
                        </button>
                      </PopoverTrigger>
                      <PopoverContent>
                        <p className="text-xs text-ink-muted">
                          {altSource === "engine_b" ? t.attempt.engineBHeard : t.attempt.engineAHeard}
                        </p>
                        <p className="mt-1 font-mono text-base font-medium text-ink">{hint.alt}</p>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="mt-3 w-full"
                          disabled={applied}
                          onClick={() => {
                            setCorrectedText((prev) => applyHint(prev, hint));
                            setCorrectionResult(null);
                            setAppliedHints((prev) => new Set(prev).add(key));
                            setOpenHintKey(null);
                          }}
                        >
                          {applied && <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                          <span>{applied ? t.attempt.hintApplied : t.attempt.useAltWord}</span>
                        </Button>
                      </PopoverContent>
                    </Popover>
                  );
                })}
              </div>
            </>
          )}

          <details className="mt-4 border-t border-border-subtle pt-1">
            <summary className="min-h-11 cursor-pointer py-2.5 text-sm text-ink-muted transition-colors duration-[160ms] hover:text-ink">
              {t.attempt.showFullTranscripts}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {([shownSource, altSource] as const).map((src) => (
                <div key={src} className="rounded-[8px] border border-border-subtle bg-canvas p-3">
                  <p className="text-xs font-medium text-ink-muted">{t.engines[src]}</p>
                  <p className="mt-1.5 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ink">
                    {attempt.transcripts[src]?.text}
                  </p>
                </div>
              ))}
            </div>
          </details>
        </section>
      )}

      {/* Main editor + live guard-v1 change meter */}
      <section className="rounded-[12px] border border-border-subtle bg-surface p-5 sm:p-6">
        <label htmlFor="correction-textarea" className="block text-sm font-medium text-ink">
          {t.attempt.editorLabel}
        </label>
        <Textarea
          id="correction-textarea"
          rows={7}
          value={correctedText}
          aria-describedby={charCount > SHOW_COUNT_FROM ? "correction-char-count" : undefined}
          onChange={(e) => {
            setCorrectedText(e.target.value);
            setCorrectionResult(null);
          }}
          className="mt-2 font-mono text-[0.9375rem] leading-relaxed"
        />
        {charCount > SHOW_COUNT_FROM && (
          <p
            id="correction-char-count"
            className={`mt-2 font-mono text-xs tabular-nums ${tooLong ? "font-medium text-caution" : "text-ink-muted"}`}
          >
            {formatTemplate(tooLong ? t.attempt.charCountOver : t.attempt.charCount, {
              count: charCount,
              max: MAX_CORRECTION_CHARS,
            })}
          </p>
        )}

        {/* Change meter */}
        <div className="mt-4 space-y-2" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted">{t.attempt.changeMeterLabel}</span>
            <span
              className={`font-mono font-medium tabular-nums ${
                overThreshold ? "text-caution" : "text-heard-right"
              }`}
            >
              {editPct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-border-subtle">
            <div
              className={`h-full w-full origin-left rounded-full transition-transform duration-[240ms] ease-[var(--ease-out)] ${
                overThreshold ? "bg-caution" : "bg-heard-right"
              }`}
              style={{ transform: `scaleX(${Math.min(1, Math.max(0.02, liveGuard.editRatio))})` }}
            />
          </div>
          <p className={`text-xs ${overThreshold ? "font-medium text-caution" : "text-ink-muted"}`}>
            {overThreshold ? t.attempt.changeMeterCaution : t.attempt.changeMeterSafe}
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={submitting || !correctedText.trim() || tooLong}
            onClick={() => void handleSubmit(false)}
          >
            {submitting ? t.attempt.checkingCorrection : t.attempt.checkCorrection}
          </Button>
        </div>
      </section>

      {error && <ErrorState error={error} onRetry={() => void handleSubmit(false)} />}

      {/* Alignment summary + optional email details + Grade button */}
      {correctionResult && (
        <section
          aria-live="polite"
          className="space-y-5 rounded-[12px] border border-heard-right/45 bg-surface p-6"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-heard-right" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <h2 className="text-title text-ink">{t.attempt.correctionDoneTitle}</h2>
              <p className="mt-1 text-sm text-ink-muted">{t.attempt.correctionDoneSummary}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["engine_a", "engine_b", "web_speech"] as const).map((src) => {
              const al = correctionResult.alignments[src];
              if (!al) return null;
              return (
                <Badge key={src} variant="default" className="font-mono text-xs">
                  {t.engines[src]}: {(al.wer * 100).toFixed(1)}% WER
                </Badge>
              );
            })}
            <Badge variant={correctionResult.missedTerms.length > 0 ? "pencil" : "heardRight"} className="font-mono text-xs">
              {correctionResult.missedTerms.length === 1
                ? t.attempt.missedTermsOne
                : formatTemplate(t.attempt.missedTermsCount, { count: correctionResult.missedTerms.length })}
            </Badge>
          </div>

          <Button type="button" size="lg" onClick={onStartGrading}>
            <span>{t.attempt.gradeBothBtn}</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </section>
      )}

      {/* 422 rewrite_suspected confirmation dialog */}
      <AlertDialog open={Boolean(rewriteError)} onOpenChange={(o) => !o && setRewriteError(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-2 text-caution">
              <AlertTriangle className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <AlertDialogTitle>{t.attempt.rewriteDialogTitle}</AlertDialogTitle>
            </div>
            <AlertDialogDescription>{t.attempt.rewriteDialogDesc}</AlertDialogDescription>
          </AlertDialogHeader>

          {rewriteReasons.length > 0 && (
            <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-ink">
              {rewriteReasons.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setRewriteError(null)}>
              {t.attempt.rewriteEditAgain}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleSubmit(true)}>
              {t.attempt.rewriteConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
