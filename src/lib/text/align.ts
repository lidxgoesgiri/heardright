export const ALIGN_VERSION = "align-v1";

export type OpKind = "match" | "sub" | "del" | "ins";
export type AlignOp = { op: OpKind; ref?: string; hyp?: string; refIndex?: number; hypIndex?: number };
export type WerStats = { wer: number; s: number; d: number; i: number; n: number };

/**
 * align-v1: word-level Levenshtein, every edit costs 1.
 * Backtrace tie order is fixed (match, sub, del, ins) so the same input always gives the same ops.
 */
export function align(ref: string[], hyp: string[]): AlignOp[] {
  const n = ref.length;
  const m = hyp.length;
  const w = m + 1;
  const dp = new Uint32Array((n + 1) * w);
  for (let i = 0; i <= n; i++) dp[i * w] = i;
  for (let j = 0; j <= m; j++) dp[j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const diag = dp[(i - 1) * w + j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1);
      dp[i * w + j] = Math.min(diag, dp[(i - 1) * w + j] + 1, dp[i * w + j - 1] + 1);
    }
  }

  const ops: AlignOp[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const cur = dp[i * w + j];
    if (i > 0 && j > 0 && ref[i - 1] === hyp[j - 1] && cur === dp[(i - 1) * w + j - 1]) {
      ops.push({ op: "match", ref: ref[i - 1], hyp: hyp[j - 1], refIndex: i - 1, hypIndex: j - 1 });
      i--;
      j--;
    } else if (i > 0 && j > 0 && cur === dp[(i - 1) * w + j - 1] + 1) {
      ops.push({ op: "sub", ref: ref[i - 1], hyp: hyp[j - 1], refIndex: i - 1, hypIndex: j - 1 });
      i--;
      j--;
    } else if (i > 0 && cur === dp[(i - 1) * w + j] + 1) {
      ops.push({ op: "del", ref: ref[i - 1], refIndex: i - 1 });
      i--;
    } else {
      ops.push({ op: "ins", hyp: hyp[j - 1], hypIndex: j - 1 });
      j--;
    }
  }
  return ops.reverse();
}

/** WER = (S + D + I) / N, with N = words in the corrected (reference) text. */
export function werStats(ops: AlignOp[], n: number): WerStats {
  let s = 0;
  let d = 0;
  let i = 0;
  for (const o of ops) {
    if (o.op === "sub") s++;
    else if (o.op === "del") d++;
    else if (o.op === "ins") i++;
  }
  const wer = n === 0 ? (i > 0 ? 1 : 0) : (s + d + i) / n;
  return { wer, s, d, i, n };
}
