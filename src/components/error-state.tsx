"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useApp } from "@/components/providers";
import { formatTemplate } from "@/i18n";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

type ErrorLike = ApiClientError | { code: string; message?: string; retryAfterSec?: number };

type ErrorStateProps = {
  error: ErrorLike;
  onRetry?: () => void;
  retryLabel?: string;
  fallbackAttemptHref?: string;
  /** Called with true while a rate-limit countdown runs, false when it ends or the error goes away. */
  onCooldownChange?: (active: boolean) => void;
};

function ErrorStateInner({
  error,
  onRetry,
  retryLabel,
  fallbackAttemptHref,
  onCooldownChange,
}: ErrorStateProps) {
  const { t } = useApp();
  const initialCountdown = error.code === "rate_limited" ? Math.max(1, Math.ceil(error.retryAfterSec ?? 30)) : 0;
  const [remaining, setRemaining] = useState(initialCountdown);

  useEffect(() => {
    if (initialCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [initialCountdown]);

  const code = error.code;
  const message = (() => {
    if (code === "rate_limited") {
      return formatTemplate(t.errors.rate_limited, { countdown: formatCountdown(remaining) });
    }
    const mapped = (t.errors as Record<string, string | undefined>)[code];
    return mapped ?? error.message ?? t.errors.generic;
  })();

  const showSampleLink =
    code === "budget_exhausted" || code === "not_configured" || code === "database_unavailable";
  const canRetryNow = Boolean(onRetry) && (code !== "rate_limited" || remaining === 0);
  // The alert is a live region: a number that changes every second must stay out of it, or screen readers repeat it.
  const ticking = code === "rate_limited" && remaining > 0;

  // Lets the page lock its own submit button for as long as the countdown runs. Pass a stable callback (a state setter).
  useEffect(() => {
    onCooldownChange?.(ticking);
    return () => onCooldownChange?.(false);
  }, [ticking, onCooldownChange]);

  return (
    <Alert variant={code === "rate_limited" ? "caution" : "pencil"} aria-live="polite">
      <div className="flex items-start gap-3">
        <AlertCircle
          className={`mt-0.5 h-5 w-5 shrink-0 ${code === "rate_limited" ? "text-caution" : "text-pencil"}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <AlertTitle>
            {code === "rate_limited" ? (
              <>
                <span aria-hidden="true">{message}</span>
                <span className="sr-only">
                  {formatTemplate(t.errors.rate_limited, { countdown: formatCountdown(initialCountdown) })}
                </span>
              </>
            ) : (
              message
            )}
          </AlertTitle>
          {code === "unsupported_audio" && (
            <AlertDescription className="font-mono text-xs">{code}</AlertDescription>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {onRetry && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!canRetryNow}
                onClick={onRetry}
                aria-label={ticking ? retryLabel ?? t.start.retry : undefined}
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span aria-hidden={ticking || undefined}>
                  {ticking ? formatCountdown(remaining) : retryLabel ?? t.start.retry}
                </span>
              </Button>
            )}
            {showSampleLink && (
              <Button asChild size="sm">
                <Link href="/sample">{t.mode.viewSample}</Link>
              </Button>
            )}
            {fallbackAttemptHref && (code === "not_graded" || code === "no_parent") && (
              <Button asChild size="sm" variant="secondary">
                <Link href={fallbackAttemptHref}>{t.compare.openAttempt}</Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </Alert>
  );
}

export function ErrorState(props: ErrorStateProps) {
  const key = `${props.error.code}-${props.error.retryAfterSec ?? 0}-${props.error.message ?? ""}`;
  return <ErrorStateInner key={key} {...props} />;
}
