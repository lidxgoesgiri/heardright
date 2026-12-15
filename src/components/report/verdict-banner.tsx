"use client";

import { motion } from "motion/react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { useApp } from "@/components/providers";
import { MisheardMark } from "@/components/misheard-mark";
import { formatTemplate } from "@/i18n";
import type { Report } from "@/lib/schemas";

// The final value from the first frame, faded in: a count-up from 0 flashed scores that were never given (e.g. 2/10 over "Range 10–10").
function ScoreNumber({ value, decimals = 0 }: { value: number; decimals?: number }) {
  return (
    <motion.span
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.24, ease: "easeOut" }}
      className="font-mono tabular-nums"
    >
      {value.toFixed(decimals)}
    </motion.span>
  );
}

export function VerdictBanner({ report }: { report: Report }) {
  const { t } = useApp();

  const config =
    report.verdict === "meaningful"
      ? {
          title: t.report.verdictMeaningfulTitle,
          desc: t.report.verdictMeaningfulDesc,
          tone: "pencil" as const,
          Icon: AlertTriangle,
          iconClass: "text-pencil",
        }
      : report.verdict === "reversed"
        ? {
            title: t.report.verdictReversedTitle,
            desc: t.report.verdictReversedDesc,
            tone: "heard-right" as const,
            Icon: CheckCircle2,
            iconClass: "text-heard-right",
          }
        : {
            title: t.report.verdictNotMeaningfulTitle,
            desc: t.report.verdictNotMeaningfulDesc,
            tone: "ink-muted" as const,
            Icon: Info,
            iconClass: "text-ink-muted",
          };

  const decimals = Number.isInteger(report.gap) && Number.isInteger(report.median.true) ? 0 : 1;

  return (
    <section
      aria-labelledby="verdict-heading"
      className="rounded-[12px] border border-border-subtle bg-surface p-6 sm:p-8"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <div className="flex items-start gap-4">
            <config.Icon className={`mt-1.5 h-5 w-5 shrink-0 ${config.iconClass}`} strokeWidth={1.75} aria-hidden="true" />
            <div className="pl-2">
              <MisheardMark kind="bracket" tone={config.tone} padding={[4, 8]} strokeWidth={2}>
                <h2 id="verdict-heading" className="text-title text-ink">
                  {config.title}
                </h2>
              </MisheardMark>
            </div>
          </div>
          <p className="text-base leading-relaxed text-ink-muted">{config.desc}</p>
          <p className="text-sm leading-relaxed text-ink-muted">{t.report.simulation}</p>
        </div>

        <dl className="grid shrink-0 grid-cols-3 gap-4 border-t border-border-subtle pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div>
            <dt className="text-xs text-ink-muted">{t.report.medianSaid}</dt>
            <dd className="mt-1 text-2xl font-medium text-ink">
              <ScoreNumber value={report.median.true} decimals={decimals} />
              <span className="ml-0.5 text-sm text-ink-muted">/10</span>
            </dd>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
              {t.report.rangeLabel} {report.range.true[0]}–{report.range.true[1]}
            </p>
          </div>

          <div>
            <dt className="text-xs text-ink-muted">{t.report.medianHeard}</dt>
            <dd className="mt-1 text-2xl font-medium text-ink">
              <ScoreNumber value={report.median.heard} decimals={decimals} />
              <span className="ml-0.5 text-sm text-ink-muted">/10</span>
            </dd>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
              {t.report.rangeLabel} {report.range.heard[0]}–{report.range.heard[1]}
            </p>
          </div>

          <div>
            <dt className="text-xs text-ink-muted">{t.report.scoreGap}</dt>
            <dd
              className={`mt-1 text-2xl font-medium ${
                report.verdict === "meaningful"
                  ? "text-pencil"
                  : report.verdict === "reversed"
                    ? "text-heard-right"
                    : "text-ink"
              }`}
            >
              {report.gap > 0 ? "+" : ""}
              <ScoreNumber value={report.gap} decimals={decimals} />
              <span className="ml-1 text-xs font-normal text-ink-muted">{t.report.pointsUnit}</span>
            </dd>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
              {formatTemplate(t.report.runsCount, { n: report.runsPerVersion })}
            </p>
          </div>
        </dl>
      </div>
    </section>
  );
}
