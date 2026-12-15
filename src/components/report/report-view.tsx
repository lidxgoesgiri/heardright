"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, GitCompareArrows, Mic } from "lucide-react";
import { useApp } from "@/components/providers";
import { SampleBadge } from "@/components/sample-badge";
import { SampleEvidence } from "@/components/report/sample-evidence";
import { TranscriptStrip } from "@/components/transcript-strip";
import { VerdictBanner } from "@/components/report/verdict-banner";
import { ScoreDotPlot } from "@/components/report/score-dot-plot";
import { WerBars } from "@/components/report/wer-bars";
import { TipsList } from "@/components/report/tips-list";
import { EmailTemplateCard } from "@/components/report/email-template-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { questionById } from "@/lib/questions";
import type { Report } from "@/lib/schemas";

const ENGINE_ORDER = ["engine_a", "engine_b", "web_speech"] as const;

export function ReportSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="rounded-[12px] border border-border-subtle bg-surface p-6 sm:p-8">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="mt-3 h-4 w-full max-w-xl" />
        <div className="mt-6 grid grid-cols-3 gap-4">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-[12px] border border-border-subtle bg-surface p-6">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-4 h-40 w-full" />
        </div>
        <div className="rounded-[12px] border border-border-subtle bg-surface p-6">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-4 h-40 w-full" />
        </div>
      </div>
      <div className="rounded-[12px] border border-border-subtle bg-surface p-6">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="mt-4 h-36 w-full" />
      </div>
    </div>
  );
}

export function ReportView({
  report,
  isSample = false,
  hasParent = false,
  headingRef,
}: {
  report: Report;
  isSample?: boolean;
  hasParent?: boolean;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useApp();
  const sources = useMemo(
    () => ENGINE_ORDER.filter((s) => report.alignments[s] !== undefined),
    [report.alignments],
  );
  const [activeSource, setActiveSource] = useState<(typeof ENGINE_ORDER)[number]>(
    sources.includes(report.heardSource) ? report.heardSource : (sources[0] ?? "engine_a"),
  );
  const [highlightTerm, setHighlightTerm] = useState<string | null>(null);
  const diffSectionRef = useRef<HTMLElement | null>(null);

  const question = questionById(report.questionId);
  const showSampleBadge = isSample || Boolean(report.sample);

  function handleJumpToTerm(term: string, source: (typeof ENGINE_ORDER)[number]) {
    if (sources.includes(source)) setActiveSource(source);
    setHighlightTerm(null);
    window.setTimeout(() => {
      setHighlightTerm(term);
      diffSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 30);
  }

  const recordAgainHref = isSample
    ? "/start"
    : `/record?q=${encodeURIComponent(report.questionId)}&parent=${encodeURIComponent(report.attemptId)}`;

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {showSampleBadge && <SampleBadge />}
            {report.mode !== "normal" && (
              <Badge variant="caution" className="font-mono text-xs">
                {report.mode === "saver" ? t.report.modeSaver : t.report.modeClosed}
              </Badge>
            )}
          </div>
          <h1 ref={headingRef} tabIndex={-1} className="text-display text-ink outline-none">
            {question ? question.text : t.nav.sampleReport}
          </h1>
          {report.sample?.note && (
            <p className="text-sm text-ink-muted">
              {report.attemptId === "sample" ? t.report.sampleNotice : report.sample.note}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isSample && hasParent && (
            <Button asChild variant="secondary">
              <Link href={`/attempt/${encodeURIComponent(report.attemptId)}/compare`}>
                <GitCompareArrows className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t.report.compareAttempts}</span>
              </Link>
            </Button>
          )}
          <Button asChild>
            <Link href={recordAgainHref}>
              <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{isSample ? t.report.sampleCta : t.report.recordAgain}</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Verdict banner */}
      <VerdictBanner report={report} />

      {/* Score dot plot + WER bars (top-aligned: opening the score table must not stretch the WER card) */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <section
          aria-labelledby="dotplot-heading"
          className="min-w-0 rounded-[12px] border border-border-subtle bg-surface p-6 lg:col-span-7"
        >
          <h3 id="dotplot-heading" className="text-title text-ink">
            {t.report.dotPlotTitle}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">{t.report.dotPlotSubtitle}</p>
          <div className="mt-5">
            <ScoreDotPlot
              trueScores={report.scores.true}
              heardScores={report.scores.heard}
              medianTrue={report.median.true}
              medianHeard={report.median.heard}
              rangeTrue={report.range.true}
              rangeHeard={report.range.heard}
              runs={report.runs}
            />
          </div>
        </section>

        <section
          aria-labelledby="wer-heading"
          className="min-w-0 rounded-[12px] border border-border-subtle bg-surface p-6 lg:col-span-5"
        >
          <h3 id="wer-heading" className="text-title text-ink">
            {t.report.werTitle}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">{t.report.werSubtitle}</p>
          <div className="mt-5">
            <WerBars wer={report.wer} heardSource={report.heardSource} />
          </div>
        </section>
      </div>

      {isSample && report.attemptId === "sample" && <SampleEvidence />}

      {/* Missed key terms */}
      <section aria-labelledby="missed-heading" className="rounded-[12px] border border-border-subtle bg-surface p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="missed-heading" className="text-title text-ink">
            {t.report.missedTitle}
          </h3>
          {report.missedTerms.length > 0 && (
            <p className="text-xs text-ink-muted">{t.report.missedJumpHint}</p>
          )}
        </div>

        {report.missedTerms.length === 0 ? (
          <p className="mt-3 text-sm font-medium text-heard-right">{t.report.missedEmpty}</p>
        ) : (
          <ul className="mt-4 flex flex-wrap gap-2">
            {report.missedTerms.map((item, idx) => (
              <li key={`${item.source}-${item.term}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handleJumpToTerm(item.term, item.source)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-pencil/40 bg-pencil-tint px-3.5 py-1.5 text-sm text-ink transition-colors duration-[160ms] hover:border-pencil cursor-pointer"
                >
                  <span className="font-serif italic text-base">{item.term}</span>
                  <span className="text-xs text-ink-muted">{t.report.missedHeardAs}</span>
                  <span className="font-mono text-xs line-through decoration-pencil">
                    {item.heardAs || t.report.missedDropped}
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    ({t.engines[item.source]})
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Word-by-word transcript diff */}
      <section ref={diffSectionRef} aria-labelledby="diff-heading" className="space-y-3">
        <div>
          <h3 id="diff-heading" className="text-title text-ink">
            {t.report.diffTitle}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">{t.report.diffSubtitle}</p>
        </div>

        <Tabs
          value={activeSource}
          onValueChange={(v) => setActiveSource(v as (typeof ENGINE_ORDER)[number])}
        >
          <TabsList>
            {sources.map((src) => {
              const werPct = ((report.wer[src] ?? 0) * 100).toFixed(1);
              return (
                <TabsTrigger key={src} value={src}>
                  <span className="font-mono">{t.engines[src]}</span>
                  <span className="font-mono text-xs text-ink-muted">{werPct}%</span>
                </TabsTrigger>
              );
            })}
          </TabsList>

          {sources.map((src) => {
            const alignment = report.alignments[src];
            if (!alignment) return null;
            return (
              <TabsContent key={src} value={src}>
                <TranscriptStrip
                  ops={alignment.ops}
                  engineLabel={`${t.engines[src]} (${(alignment.wer * 100).toFixed(1)}% WER, S:${alignment.s} D:${alignment.d} I:${alignment.i})`}
                  highlightTerm={highlightTerm}
                  viewTransition={src === activeSource}
                />
              </TabsContent>
            );
          })}
        </Tabs>
      </section>

      {/* Grader runs & reasons */}
      <section aria-labelledby="runs-heading" className="rounded-[12px] border border-border-subtle bg-surface p-6">
        <h3 id="runs-heading" className="text-title text-ink">
          {t.report.runsTitle}
        </h3>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          {(["true", "heard"] as const).map((version) => (
            <div key={version} className="space-y-3">
              <h4 className="text-sm font-medium text-ink">
                {version === "true" ? t.landing.saidLabel : `${t.landing.s4ColHeard} (${t.engines[report.heardSource]})`}
              </h4>
              <ul className="space-y-2.5">
                {report.runs[version].map((run) => (
                  <li
                    key={`${version}-${run.run}`}
                    className="rounded-[8px] border border-border-subtle bg-canvas p-3.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-ink-muted">
                        {t.attempt.gradingRun} #{run.run} / {t.attempt.gradingSeed} {run.seed}
                      </span>
                      <span className="font-mono text-base font-medium tabular-nums text-ink">
                        {run.total}/10
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-ink">{run.reason}</p>
                    <p className="mt-2 font-mono text-xs tabular-nums text-ink-muted">
                      {t.report.rubricRelevance} {run.scores.relevance}/3, {t.report.rubricStructure}{" "}
                      {run.scores.structure}/3, {t.report.rubricSpecificity} {run.scores.specificity}/2,{" "}
                      {t.report.rubricClarity} {run.scores.clarity}/2
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Tips + Email */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <TipsList tips={report.tips} />
        <EmailTemplateCard
          subject={report.emailTemplate.subject}
          body={report.emailTemplate.body}
          verdict={report.verdict}
        />
      </div>

      {/* Audit metadata & rule versions */}
      <section aria-labelledby="meta-heading" className="rounded-[12px] border border-border-subtle bg-surface p-6">
        <h3 id="meta-heading" className="text-sm font-medium text-ink">
          {t.report.metaTitle}
        </h3>
        <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-ink-muted">{t.report.metaModel}</dt>
            <dd className="mt-0.5 font-mono text-ink">{report.graderModel}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">{t.report.metaRuns}</dt>
            <dd className="mt-0.5 font-mono tabular-nums text-ink">{report.runsPerVersion}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">{t.report.metaAudio}</dt>
            <dd className="mt-0.5 font-mono tabular-nums text-ink">{report.audioSeconds.toFixed(1)}s</dd>
          </div>
          <div>
            <dt className="text-ink-muted">{t.report.metaMode}</dt>
            <dd className="mt-0.5 font-mono text-ink">{report.mode}</dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3 text-xs">
          <span className="text-ink-muted">{t.report.metaRules}:</span>
          {Object.entries(report.ruleVersions).map(([k, v]) => (
            <Badge key={k} variant="muted" className="font-mono text-[11px]">
              {v}
            </Badge>
          ))}
          {report.flags.length > 0 && (
            <>
              <span className="ml-2 text-ink-muted">{t.report.metaFlags}:</span>
              {report.flags.map((f) => (
                <Badge key={f} variant="default" title={f} className="text-[11px]">
                  {(t.report.flagLabels as Record<string, string | undefined>)[f] ?? f}
                </Badge>
              ))}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
