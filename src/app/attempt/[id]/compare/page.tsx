"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Mic } from "lucide-react";
import { motion } from "motion/react";
import { SiteHeader } from "@/components/site-header";
import { ErrorState } from "@/components/error-state";
import { useApp } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiClientError,
  fetchAttempt,
  fetchCompare,
  type CompareResult,
} from "@/lib/api";
import type { Report } from "@/lib/schemas";

export default function ComparePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useApp();
  const [loading, setLoading] = useState(true);
  const [compare, setCompare] = useState<CompareResult | null>(null);
  const [currentReport, setCurrentReport] = useState<Report | null>(null);
  const [parentReport, setParentReport] = useState<Report | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const cmp = await fetchCompare(id);
        if (!active) return;
        setCompare(cmp);
        const [cur, prev] = await Promise.all([
          fetchAttempt(id).catch(() => null),
          fetchAttempt(cmp.parentId).catch(() => null),
        ]);
        if (!active) return;
        if (cur && cur.status === "graded") setCurrentReport(cur);
        if (prev && prev.status === "graded") setParentReport(prev);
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
  }, [id, reloadTick, t.errors.generic]);

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }

  const noChanges =
    compare !== null &&
    compare.deltaGap === 0 &&
    compare.newlyCaughtTerms.length === 0 &&
    Object.values(compare.deltaWer).every((v) => v === 0);

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link href={`/attempt/${encodeURIComponent(id)}`}>
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t.compare.backToReport}</span>
            </Link>
          </Button>
          {currentReport && (
            <Button asChild size="sm">
              <Link
                href={`/record?q=${encodeURIComponent(currentReport.questionId)}&parent=${encodeURIComponent(id)}`}
              >
                <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t.compare.recordAgain}</span>
              </Link>
            </Button>
          )}
        </div>

        <h1 className="text-display text-ink">{t.compare.title}</h1>
        <p className="mt-2 max-w-2xl text-base text-ink-muted">{t.compare.subtitle}</p>

        {loading && (
          <div className="mt-6 space-y-4">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        )}

        {!loading && error && (
          <div className="mt-6">
            <ErrorState
              error={error}
              onRetry={handleRetry}
              fallbackAttemptHref={`/attempt/${encodeURIComponent(id)}`}
            />
          </div>
        )}

        {!loading && compare && (
          <div className="mt-6 space-y-6">
            {noChanges && (
              <div className="rounded-[12px] border border-border-subtle bg-surface p-5 text-sm text-ink-muted">
                {t.compare.noChangeNotice}
              </div>
            )}

            {parentReport && currentReport && (
              <div className="grid gap-4 sm:grid-cols-2">
                <section className="rounded-[12px] border border-border-subtle bg-surface p-5">
                  <p className="text-xs text-ink-muted">{t.compare.beforeCol}</p>
                  <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-ink">
                    {parentReport.median.true} → {parentReport.median.heard}
                  </p>
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    {t.report.scoreGap}: {parentReport.gap > 0 ? `+${parentReport.gap}` : parentReport.gap} ({t.report.verdictBadge[parentReport.verdict]})
                  </p>
                </section>

                <section className="rounded-[12px] border border-border-subtle bg-surface p-5">
                  <p className="text-xs text-ink-muted">{t.compare.afterCol}</p>
                  <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-ink">
                    {currentReport.median.true} → {currentReport.median.heard}
                  </p>
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    {t.report.scoreGap}: {currentReport.gap > 0 ? `+${currentReport.gap}` : currentReport.gap} ({t.report.verdictBadge[currentReport.verdict]})
                  </p>
                </section>
              </div>
            )}

            <div className="grid gap-6 sm:grid-cols-2">
              <section className="rounded-[12px] border border-border-subtle bg-surface p-6">
                <h2 className="text-title text-ink">{t.compare.deltaWerTitle}</h2>
                <ul className="mt-4 space-y-3">
                  {(["engine_a", "engine_b", "web_speech"] as const).map((src) => {
                    const delta = compare.deltaWer[src];
                    if (delta === undefined) return null;
                    const pct = Math.round(delta * 1000) / 10;
                    const improved = delta < 0;
                    const worsened = delta > 0;
                    return (
                      <li key={src} className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-mono text-ink">{t.engines[src]}</span>
                        <span
                          className={`font-mono font-medium tabular-nums ${
                            improved ? "text-heard-right" : worsened ? "text-pencil" : "text-ink-muted"
                          }`}
                        >
                          {pct > 0 ? `+${pct.toFixed(1)}` : pct.toFixed(1)}%{" "}
                          <span className="font-sans text-xs font-normal text-ink-muted">
                            ({improved ? t.compare.improved : worsened ? t.compare.worsened : t.compare.unchanged})
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="rounded-[12px] border border-border-subtle bg-surface p-6">
                <h2 className="text-title text-ink">{t.compare.deltaGapTitle}</h2>
                <p
                  className={`mt-4 font-mono text-3xl font-medium tabular-nums ${
                    compare.deltaGap < 0
                      ? "text-heard-right"
                      : compare.deltaGap > 0
                        ? "text-pencil"
                        : "text-ink"
                  }`}
                >
                  {compare.deltaGap > 0 ? `+${compare.deltaGap}` : compare.deltaGap}{" "}
                  <span className="font-sans text-sm font-normal text-ink-muted">{t.report.pointsUnit}</span>
                </p>
              </section>
            </div>

            <section className="rounded-[12px] border border-border-subtle bg-surface p-6">
              <h2 className="text-title text-ink">{t.compare.newlyCaughtTitle}</h2>
              {compare.newlyCaughtTerms.length === 0 ? (
                <p className="mt-3 text-sm text-ink-muted">{t.compare.newlyCaughtEmpty}</p>
              ) : (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {compare.newlyCaughtTerms.map((term, idx) => (
                    <motion.li
                      key={term}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.06, duration: 0.24 }}
                    >
                      <Badge variant="heardRight" className="min-h-9 px-3 text-sm">
                        <Check className="h-4 w-4 text-heard-right" strokeWidth={2} aria-hidden="true" />
                        <span className="font-mono">{term}</span>
                      </Badge>
                    </motion.li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}
