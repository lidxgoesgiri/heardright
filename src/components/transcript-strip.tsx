"use client";

import { useMemo } from "react";
import { useApp } from "@/components/providers";
import { MisheardMark } from "@/components/misheard-mark";
import { formatTemplate } from "@/i18n";
import { cn } from "@/lib/utils";

export type StripOp = {
  op: "match" | "sub" | "del" | "ins";
  ref?: string;
  hyp?: string;
  refIndex?: number;
  hypIndex?: number;
};

export function TranscriptStrip({
  ops,
  engineLabel,
  highlightTerm,
  viewTransition = false,
  className,
}: {
  ops: StripOp[];
  engineLabel: string;
  highlightTerm?: string | null;
  viewTransition?: boolean;
  className?: string;
}) {
  const { t } = useApp();

  const normalizedHighlight = highlightTerm?.trim().toLowerCase() ?? "";

  const stats = useMemo(() => {
    let errors = 0;
    let totalRef = 0;
    for (const o of ops) {
      if (o.ref !== undefined) totalRef++;
      if (o.op !== "match") errors++;
    }
    return { errors, totalRef };
  }, [ops]);

  const srSummary = formatTemplate(t.report.diffSummaryTemplate, {
    engine: engineLabel,
    errors: stats.errors,
    total: stats.totalRef,
  });

  const isHighlighted = (word: string | undefined) => {
    if (!normalizedHighlight || !word) return false;
    return normalizedHighlight.split(/\s+/).includes(word.toLowerCase());
  };

  return (
    <div
      className={cn(
        "rounded-[12px] border border-border-subtle bg-surface p-4 sm:p-6",
        viewTransition && "vt-transcript-strip",
        className,
      )}
    >
      <p className="sr-only">{srSummary}</p>

      {/* Top lane: What you said (Instrument Serif italic) */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span>{t.landing.saidLabel}</span>
          <span className="font-mono tabular-nums">
            {formatTemplate(t.report.wordsCount, { count: stats.totalRef })}
          </span>
        </div>
        <p className="text-serif-spoken flex flex-wrap gap-x-1.5 gap-y-1 text-ink">
          {ops.map((o, idx) => {
            if (o.op === "ins") return null;
            const word = o.ref ?? "";
            const changed = o.op === "sub" || o.op === "del";
            const activeJump = isHighlighted(word);
            return (
              <span
                key={`ref-${idx}`}
                data-ref-word={word.toLowerCase()}
                className={cn(
                  "inline-block rounded-[4px] px-0.5",
                  activeJump && "bg-pencil-tint hr-term-pulse",
                )}
              >
                {changed ? (
                  <MisheardMark kind="circle" tone="pencil" strokeWidth={1.5} padding={[1, 4]}>
                    <span className="font-normal text-ink">{word}</span>
                  </MisheardMark>
                ) : (
                  <span>{word}</span>
                )}
              </span>
            );
          })}
        </p>
      </div>

      <div className="my-4 border-t border-border-subtle" />

      {/* Bottom lane: What the machine heard (Geist Mono) */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span className="font-mono">{engineLabel}</span>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-pencil" aria-hidden="true" />
              {t.report.diffLegendSub}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 border border-pencil" aria-hidden="true" />
              {t.report.diffLegendDel}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 bg-caution" aria-hidden="true" />
              {t.report.diffLegendIns}
            </span>
          </div>
        </div>

        <p className="text-mono-transcript flex flex-wrap gap-x-1.5 gap-y-1.5 text-ink">
          {ops.map((o, idx) => {
            const activeJump = isHighlighted(o.ref) || isHighlighted(o.hyp);
            if (o.op === "match") {
              return (
                <span key={`hyp-${idx}`} className="text-ink/85">
                  {o.hyp}
                </span>
              );
            }
            if (o.op === "sub") {
              return (
                <span
                  key={`hyp-${idx}`}
                  data-diff-term={(o.ref ?? "").toLowerCase()}
                  className={cn(
                    "inline-flex items-baseline rounded-[4px] bg-pencil-tint px-1.5 py-0.5 text-ink",
                    activeJump && "ring-2 ring-pencil hr-term-pulse",
                  )}
                  title={`${t.landing.saidLabel}: ${o.ref}`}
                >
                  <del className="decoration-pencil decoration-2">{o.hyp}</del>
                </span>
              );
            }
            if (o.op === "del") {
              return (
                <span
                  key={`hyp-${idx}`}
                  data-diff-term={(o.ref ?? "").toLowerCase()}
                  className={cn(
                    "inline-flex items-baseline rounded-[4px] border border-dashed border-pencil px-1.5 py-0.5 text-xs text-pencil",
                    activeJump && "bg-pencil-tint ring-2 ring-pencil hr-term-pulse",
                  )}
                  aria-label={`${t.report.diffLegendDel}: ${o.ref}`}
                >
                  [{o.ref}]
                </span>
              );
            }
            return (
              <ins
                key={`hyp-${idx}`}
                className="inline-flex items-baseline rounded-[4px] bg-caution-tint px-1.5 py-0.5 text-ink no-underline underline-offset-2 border-b border-caution"
              >
                +{o.hyp}
              </ins>
            );
          })}
        </p>
      </div>
    </div>
  );
}
