"use client";

import { useApp } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import type { Report } from "@/lib/schemas";

const ORDER = ["engine_a", "engine_b", "web_speech"] as const;

export function WerBars({ wer, heardSource }: { wer: Report["wer"]; heardSource: Report["heardSource"] }) {
  const { t } = useApp();
  const entries = ORDER.filter((src) => wer[src] !== undefined).map((src) => ({
    source: src,
    value: wer[src] ?? 0,
  }));
  const maxVal = Math.max(0.25, ...entries.map((e) => e.value));

  return (
    <div className="space-y-4">
      {entries.map((entry) => {
        const pct = Math.round(entry.value * 1000) / 10;
        const barRatio = Math.min(1, entry.value / maxVal);
        const isHeard = entry.source === heardSource;
        const isWebSpeech = entry.source === "web_speech";
        const label = t.engines[entry.source];
        const barColor = isHeard ? "var(--pencil)" : entry.value <= 0.05 ? "var(--heard-right)" : "var(--ink-muted)";

        return (
          <div key={entry.source} className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-medium text-ink">{label}</span>
                {isHeard && <Badge variant="pencil">{t.report.gradedAsHeard}</Badge>}
                {isWebSpeech && <Badge variant="muted">{t.report.webSpeechBadge}</Badge>}
              </div>
              <span className="font-mono text-sm font-medium tabular-nums text-ink">{pct.toFixed(1)}%</span>
            </div>

            <svg
              viewBox="0 0 320 12"
              role="img"
              aria-label={`${label} WER ${pct.toFixed(1)}%`}
              className="h-3 w-full"
              preserveAspectRatio="none"
            >
              <rect x="0" y="2" width="320" height="8" rx="4" fill="var(--border-subtle)" />
              <rect
                x="0"
                y="2"
                width={Math.max(4, Math.round(barRatio * 320))}
                height="8"
                rx="4"
                fill={barColor}
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
