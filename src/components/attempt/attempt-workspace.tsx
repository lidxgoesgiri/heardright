"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useApp } from "@/components/providers";
import { ErrorState } from "@/components/error-state";
import { CorrectionEditor } from "@/components/attempt/correction-editor";
import { GradingSlots } from "@/components/attempt/grading-slots";
import { ReportSkeleton, ReportView } from "@/components/report/report-view";
import { Button } from "@/components/ui/button";
import {
  ApiClientError,
  fetchAttempt,
  gradeAttempt,
  type AttemptPending,
  type ServiceMode,
} from "@/lib/api";
import type { Report } from "@/lib/schemas";

function runWithViewTransition(update: () => void, afterFocus?: () => void) {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };
  if (typeof doc.startViewTransition === "function") {
    const vt = doc.startViewTransition(update);
    vt.finished.finally(() => {
      afterFocus?.();
    });
  } else {
    update();
    window.setTimeout(() => afterFocus?.(), 0);
  }
}

export function AttemptWorkspace({ attemptId, mode }: { attemptId: string; mode: ServiceMode }) {
  const { t } = useApp();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<AttemptPending | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const [revealedScores, setRevealedScores] = useState<{ true: number[]; heard: number[] } | null>(null);
  const [lastEmailOpts, setLastEmailOpts] = useState<{ company?: string; position?: string; interviewDate?: string }>({});
  const [error, setError] = useState<ApiClientError | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const hasParent = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return Boolean(window.sessionStorage.getItem(`hr.parent.${attemptId}`));
      } catch {
        return false;
      }
    },
    () => false,
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const data = await fetchAttempt(attemptId);
        if (!active) return;
        if (data.status === "graded") {
          setReport(data);
          setPending(null);
          setIsGrading(false);
        } else {
          setPending(data);
          setReport(null);
          setIsGrading(data.status === "grading");
        }
        setError(null);
      } catch (e) {
        if (!active) return;
        setError(e instanceof ApiClientError ? e : new ApiClientError(500, "generic", t.errors.generic));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [attemptId, reloadTick, t.errors.generic]);

  function triggerReload() {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }

  async function handleStartGrading(emailOpts: { company?: string; position?: string; interviewDate?: string }) {
    setLastEmailOpts(emailOpts);
    setError(null);
    runWithViewTransition(
      () => {
        setIsGrading(true);
        setRevealedScores(null);
      },
      () => headingRef.current?.focus(),
    );

    try {
      const graded = await gradeAttempt(attemptId, emailOpts);
      setRevealedScores(graded.scores);
      window.setTimeout(() => {
        runWithViewTransition(
          () => {
            setReport(graded);
            setPending(null);
            setIsGrading(false);
          },
          () => headingRef.current?.focus(),
        );
      }, 450);
    } catch (e) {
      if (e instanceof ApiClientError && (e.code === "invalid_state" || e.code === "grading_in_progress")) {
        triggerReload();
        return;
      }
      setError(e instanceof ApiClientError ? e : new ApiClientError(500, "generic", t.errors.generic));
      setIsGrading(false);
    }
  }

  if (loading) {
    return <ReportSkeleton />;
  }

  if (error?.status === 401 || error?.code === "unauthorized") {
    return (
      <section className="mx-auto max-w-lg rounded-[12px] border border-border-subtle bg-surface p-8 text-center">
        <h1 className="text-title text-ink">{t.attempt.sessionExpiredTitle}</h1>
        <p className="mt-2 text-sm text-ink-muted">{t.attempt.sessionExpiredDesc}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Button asChild>
            <Link href="/start">{t.attempt.startOver}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/sample">{t.mode.viewSample}</Link>
          </Button>
        </div>
      </section>
    );
  }

  const activeStep = report ? 3 : isGrading ? 2 : 1;

  return (
    <div className="space-y-6">
      <nav aria-label="Progress" className="flex flex-wrap items-center gap-2 text-xs font-mono">
        {[
          { step: 1, label: t.attempt.stepCorrection },
          { step: 2, label: t.attempt.stepGrading },
          { step: 3, label: t.attempt.stepReport },
        ].map((item) => (
          <span
            key={item.step}
            aria-current={activeStep === item.step ? "step" : undefined}
            className={`rounded-full border px-3 py-1 ${
              activeStep === item.step
                ? "border-ink bg-ink text-canvas"
                : activeStep > item.step
                  ? "border-heard-right/45 bg-heard-right-tint text-ink"
                  : "border-border-subtle bg-surface text-ink-muted"
            }`}
          >
            {item.label}
          </span>
        ))}
      </nav>

      {error && (
        <ErrorState
          error={error}
          onRetry={
            pending?.status === "corrected"
              ? () => void handleStartGrading(lastEmailOpts)
              : triggerReload
          }
        />
      )}

      {report ? (
        <ReportView report={report} hasParent={hasParent} headingRef={headingRef} />
      ) : isGrading ? (
        <GradingSlots mode={mode} scores={revealedScores} headingRef={headingRef} />
      ) : pending ? (
        <CorrectionEditor
          attempt={pending}
          onStartGrading={handleStartGrading}
          onSyncAttempt={triggerReload}
          headingRef={headingRef}
        />
      ) : null}
    </div>
  );
}
