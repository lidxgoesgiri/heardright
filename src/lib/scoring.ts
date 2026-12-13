export const GAP_VERSION = "gap-v1";

export type Verdict = "meaningful" | "not_meaningful" | "reversed";

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * gap-v1: the gap counts only when it beats the grader's own noise.
 * Meaningful = median gap of at least 1 point AND the lowest "true" score beats the highest "heard" score.
 */
export function judgeGap(trueScores: number[], heardScores: number[]) {
  const medianTrue = median(trueScores);
  const medianHeard = median(heardScores);
  const gap = medianTrue - medianHeard;
  const verdict: Verdict =
    gap >= 1 && Math.min(...trueScores) > Math.max(...heardScores)
      ? "meaningful"
      : -gap >= 1
        ? "reversed"
        : "not_meaningful";
  return {
    medianTrue,
    medianHeard,
    gap,
    verdict,
    range: {
      true: [Math.min(...trueScores), Math.max(...trueScores)] as [number, number],
      heard: [Math.min(...heardScores), Math.max(...heardScores)] as [number, number],
    },
  };
}
