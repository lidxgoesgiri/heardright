"use client";

import { motion } from "motion/react";
import { useApp } from "@/components/providers";
import type { ServiceMode } from "@/lib/api";

const SEEDS = [11, 22, 33] as const;

export function GradingSlots({
  mode = "normal",
  scores,
  headingRef,
}: {
  mode?: ServiceMode;
  scores?: { true: number[]; heard: number[] } | null;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useApp();
  const runsCount = mode === "saver" ? 2 : 3;
  const activeSeeds = SEEDS.slice(0, runsCount);

  return (
    <section aria-live="polite" aria-busy={!scores} className="space-y-6">
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="text-display text-ink outline-none">
          {mode === "saver" ? t.attempt.gradingTitleSaver : t.attempt.gradingTitle}
        </h1>
        <p className="mt-2 max-w-2xl text-base text-ink-muted">{t.attempt.gradingSubtitle}</p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {(["true", "heard"] as const).map((version) => {
          const colLabel = version === "true" ? t.attempt.gradingColTrue : t.attempt.gradingColHeard;
          return (
            <div key={version} className="rounded-[12px] border border-border-subtle bg-surface p-5">
              <h2 className="text-sm font-medium text-ink">{colLabel}</h2>
              <div className="mt-4 grid grid-cols-3 gap-3">
                {activeSeeds.map((seed, idx) => {
                  const score = scores?.[version]?.[idx];
                  return (
                    <div
                      key={`${version}-${seed}`}
                      className="flex flex-col items-center justify-between rounded-[8px] border border-border-subtle bg-canvas p-4 text-center"
                    >
                      <span className="font-mono text-[11px] text-ink-muted">
                        {t.attempt.gradingSeed} {seed}
                      </span>
                      <div className="mt-3 flex h-10 w-full items-center justify-center">
                        {score !== undefined ? (
                          <motion.span
                            initial={{ opacity: 0, scale: 0.7 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }}
                            className="font-mono text-2xl font-medium tabular-nums text-ink"
                          >
                            {score}
                          </motion.span>
                        ) : (
                          <div className="hr-shimmer-bar h-7 w-12 rounded-[6px] bg-border-subtle/70" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
