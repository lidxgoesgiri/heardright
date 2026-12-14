"use client";

import { useState } from "react";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui/button";
import type { Report } from "@/lib/schemas";

type DotPlotProps = {
  trueScores: number[];
  heardScores: number[];
  medianTrue: number;
  medianHeard: number;
  rangeTrue: [number, number];
  rangeHeard: [number, number];
  runs?: Report["runs"];
  compact?: boolean;
};

function jitterOffsets(scores: number[]): number[] {
  const counts = new Map<number, number>();
  const seen = new Map<number, number>();
  for (const s of scores) counts.set(s, (counts.get(s) ?? 0) + 1);
  return scores.map((s) => {
    const total = counts.get(s) ?? 1;
    const idx = seen.get(s) ?? 0;
    seen.set(s, idx + 1);
    if (total === 1) return 0;
    return (idx - (total - 1) / 2) * 14;
  });
}

type PlotLayout = { width: number; padLeft: number; padRight: number; labelsAbove: boolean; labelSize: number; tickSize: number };
const WIDE: PlotLayout = { width: 620, padLeft: 172, padRight: 24, labelsAbove: false, labelSize: 12, tickSize: 11 };
const NARROW: PlotLayout = { width: 360, padLeft: 16, padRight: 16, labelsAbove: true, labelSize: 14, tickSize: 13 };

export function ScoreDotPlot({
  trueScores,
  heardScores,
  medianTrue,
  medianHeard,
  rangeTrue,
  rangeHeard,
  runs,
  compact = false,
}: DotPlotProps) {
  const { t } = useApp();
  const [showTable, setShowTable] = useState(false);

  const trueOffsets = jitterOffsets(trueScores);
  const heardOffsets = jitterOffsets(heardScores);
  const overlapLo = Math.max(rangeTrue[0], rangeHeard[0]);
  const overlapHi = Math.min(rangeTrue[1], rangeHeard[1]);
  const overlap = overlapLo <= overlapHi;
  const ariaLabel = `${t.report.dotPlotTitle}: ${t.landing.saidLabel} ${trueScores.join(", ")} (${t.landing.s4MedianLabel} ${medianTrue}); ${t.landing.s4ColHeard} ${heardScores.join(", ")} (${t.landing.s4MedianLabel} ${medianHeard}).`;

  // Two geometries: on phones the row labels move above the rows so the plot can use a narrower
  // viewBox and its text stays at about 11 px instead of shrinking to 6 px.
  const plot = (l: PlotLayout) => {
    const height = l.labelsAbove ? 184 : compact ? 156 : 180;
    const plotW = l.width - l.padLeft - l.padRight;
    const xFor = (score: number) => l.padLeft + (Math.max(0, Math.min(10, score)) / 10) * plotW;
    const yTrue = l.labelsAbove ? 58 : compact ? 48 : 54;
    const yHeard = l.labelsAbove ? 134 : compact ? 104 : 118;
    const rowLabel = (y: number, text: string) =>
      l.labelsAbove ? (
        <text
          x={l.padLeft}
          y={y - 24}
          fill="var(--ink)"
          fontSize={l.labelSize}
          fontFamily="var(--font-sans)"
          stroke="var(--surface)"
          strokeWidth={4}
          paintOrder="stroke"
        >
          {text}
        </text>
      ) : (
        <text x={l.padLeft - 12} y={y + 4} textAnchor="end" fill="var(--ink)" fontSize={l.labelSize} fontFamily="var(--font-sans)">
          {text}
        </text>
      );

    return (
      <svg viewBox={`0 0 ${l.width} ${height}`} role="img" aria-label={ariaLabel} className="h-auto w-full">
        {/* Vertical 0..10 grid ticks */}
        {[0, 2, 4, 6, 8, 10].map((tick) => {
          const x = xFor(tick);
          return (
            <g key={tick}>
              <line
                x1={x}
                y1={20}
                x2={x}
                y2={height - 28}
                stroke="var(--border-subtle)"
                strokeWidth="1"
                strokeDasharray={tick === 0 || tick === 10 ? undefined : "2 3"}
              />
              <text
                x={x}
                y={height - 10}
                textAnchor="middle"
                fill="var(--ink-muted)"
                fontSize={l.tickSize}
                fontFamily="var(--font-mono)"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Overlap shading if ranges touch or overlap */}
        {overlap && (
          <rect
            x={xFor(overlapLo)}
            y={22}
            width={Math.max(4, xFor(overlapHi) - xFor(overlapLo))}
            height={height - 52}
            fill="var(--border-subtle)"
            opacity={0.35}
          />
        )}

        {/* Row 1: What you said */}
        {rowLabel(yTrue, t.landing.saidLabel)}
        {/* Range bracket */}
        <line
          x1={xFor(rangeTrue[0])}
          y1={yTrue}
          x2={xFor(rangeTrue[1])}
          y2={yTrue}
          stroke="var(--heard-right)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity={0.45}
        />
        {/* Median tick */}
        <line x1={xFor(medianTrue)} y1={yTrue - 16} x2={xFor(medianTrue)} y2={yTrue + 16} stroke="var(--ink)" strokeWidth="2" />
        {/* Individual run dots (filled circles) */}
        {trueScores.map((s, idx) => (
          <circle
            key={`true-${idx}`}
            cx={xFor(s)}
            cy={yTrue + trueOffsets[idx]}
            r={6.5}
            fill="var(--heard-right)"
            stroke="var(--surface)"
            strokeWidth="2"
          />
        ))}

        {/* Row 2: What the machine heard */}
        {rowLabel(yHeard, t.landing.s4ColHeard)}
        {/* Range bracket */}
        <line
          x1={xFor(rangeHeard[0])}
          y1={yHeard}
          x2={xFor(rangeHeard[1])}
          y2={yHeard}
          stroke="var(--pencil)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity={0.45}
        />
        {/* Median tick */}
        <line x1={xFor(medianHeard)} y1={yHeard - 16} x2={xFor(medianHeard)} y2={yHeard + 16} stroke="var(--ink)" strokeWidth="2" />
        {/* Individual run dots (diamond shapes so shape also differentiates series) */}
        {heardScores.map((s, idx) => {
          const cx = xFor(s);
          const cy = yHeard + heardOffsets[idx];
          return (
            <polygon
              key={`heard-${idx}`}
              points={`${cx},${cy - 7.5} ${cx + 7.5},${cy} ${cx},${cy + 7.5} ${cx - 7.5},${cy}`}
              fill="var(--pencil)"
              stroke="var(--surface)"
              strokeWidth="2"
            />
          );
        })}
      </svg>
    );
  };

  return (
    <div className="space-y-4">
      <div className="sm:hidden">{plot(NARROW)}</div>
      <div className="hidden sm:block">{plot(WIDE)}</div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-heard-right" aria-hidden="true" />
            {t.landing.saidLabel} ({t.report.shapeCircle})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rotate-45 bg-pencil" aria-hidden="true" />
            {t.landing.s4ColHeard} ({t.report.shapeDiamond})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 bg-ink" aria-hidden="true" />
            {t.landing.s4MedianLabel}
          </span>
        </div>

        {runs && !compact && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowTable((v) => !v)}
            aria-expanded={showTable}
          >
            {showTable ? t.report.dotPlotHideTable : t.report.dotPlotToggleTable}
          </Button>
        )}
      </div>

      {/* Screen-reader table always available; visually toggled on demand */}
      {runs ? (
        <div className={showTable ? "overflow-x-auto" : "sr-only"}>
          <table className="w-full border-collapse text-left text-xs">
            <caption className="sr-only">{t.report.dotPlotTableCaption}</caption>
            <thead>
              <tr className="border-b border-border-subtle text-ink-muted">
                <th className="py-2 pr-3 font-medium">{t.report.colVersion}</th>
                <th className="py-2 pr-3 font-medium">{t.attempt.gradingRun}</th>
                <th className="py-2 pr-3 font-medium">{t.attempt.gradingSeed}</th>
                <th className="py-2 pr-3 font-medium">{t.report.colTotal}</th>
                <th className="py-2 pr-3 font-medium">{t.report.rubricRelevance}</th>
                <th className="py-2 pr-3 font-medium">{t.report.rubricStructure}</th>
                <th className="py-2 pr-3 font-medium">{t.report.rubricSpecificity}</th>
                <th className="py-2 pr-3 font-medium">{t.report.rubricClarity}</th>
                <th className="py-2 font-medium">{t.report.colReason}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle font-mono tabular-nums">
              {runs.true.map((r) => (
                <tr key={`t-${r.run}`}>
                  <td className="py-2 pr-3 font-sans">{t.landing.saidLabel}</td>
                  <td className="py-2 pr-3">#{r.run}</td>
                  <td className="py-2 pr-3">{r.seed}</td>
                  <td className="py-2 pr-3 font-medium">{r.total}/10</td>
                  <td className="py-2 pr-3">{r.scores.relevance}/3</td>
                  <td className="py-2 pr-3">{r.scores.structure}/3</td>
                  <td className="py-2 pr-3">{r.scores.specificity}/2</td>
                  <td className="py-2 pr-3">{r.scores.clarity}/2</td>
                  <td className="py-2 font-sans text-ink-muted">{r.reason}</td>
                </tr>
              ))}
              {runs.heard.map((r) => (
                <tr key={`h-${r.run}`}>
                  <td className="py-2 pr-3 font-sans">{t.landing.s4ColHeard}</td>
                  <td className="py-2 pr-3">#{r.run}</td>
                  <td className="py-2 pr-3">{r.seed}</td>
                  <td className="py-2 pr-3 font-medium">{r.total}/10</td>
                  <td className="py-2 pr-3">{r.scores.relevance}/3</td>
                  <td className="py-2 pr-3">{r.scores.structure}/3</td>
                  <td className="py-2 pr-3">{r.scores.specificity}/2</td>
                  <td className="py-2 pr-3">{r.scores.clarity}/2</td>
                  <td className="py-2 font-sans text-ink-muted">{r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <table className="sr-only">
          <caption>{t.report.dotPlotTableCaption}</caption>
          <thead>
            <tr>
              <th>{t.report.colVersion}</th>
              <th>{t.report.colScores}</th>
              <th>{t.landing.s4MedianLabel}</th>
              <th>{t.report.rangeLabel}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t.landing.saidLabel}</td>
              <td>{trueScores.join(", ")}</td>
              <td>{medianTrue}</td>
              <td>
                {rangeTrue[0]}–{rangeTrue[1]}
              </td>
            </tr>
            <tr>
              <td>{t.landing.s4ColHeard}</td>
              <td>{heardScores.join(", ")}</td>
              <td>{medianHeard}</td>
              <td>
                {rangeHeard[0]}–{rangeHeard[1]}
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
