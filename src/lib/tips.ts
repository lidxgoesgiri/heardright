import type { Verdict } from "./scoring";
import type { AlignOp } from "./text/align";
import type { MissedTerm } from "./text/keywords";

export const TIPS_VERSION = "tips-v2";

export type TipId = "T1" | "T2" | "T3" | "T4" | "T5" | "T6";
export type Tip = { id: TipId; id_ID: string; en: string; terms?: string[] };
export type TimedWord = { word: string; start: number; end: number };

// Fixed catalog: advice is chosen by rules, never written by a model. Nothing here may touch how someone sounds.
export const TIP_CATALOG: Record<TipId, { id_ID: string; en: string }> = {
  T1: {
    id_ID: "Sebut istilah ini bersama fungsinya, lalu rekam ulang dan periksa transkripnya.",
    en: "Say the term alongside what it does, then record again and check the transcript.",
  },
  T2: {
    id_ID: "Ucapkan angka bersama satuannya, misalnya \"thirty percent\" atau \"five years\".",
    en: "Say numbers together with their unit, for example \"thirty percent\" or \"five years\".",
  },
  T3: {
    id_ID: "Eja nama yang jarang dipakai satu kali, lalu lanjutkan jawabanmu.",
    en: "Spell an uncommon name once, then continue your answer.",
  },
  T4: {
    id_ID: "Beri jeda pendek sebelum istilah penting.",
    en: "Leave a short pause before important terms.",
  },
  T5: {
    id_ID: "Selisih skornya berarti. Kamu boleh meminta peninjauan oleh manusia; template email sudah disiapkan.",
    en: "The score gap is meaningful. You may ask for a human review; an email template is included.",
  },
  T6: {
    id_ID: "Jawabanmu tertangkap dengan baik oleh mesin. Fokuslah ke isi jawaban.",
    en: "The engines captured your answer well. Focus on the content of your answer.",
  },
};

const FAST_WORDS_PER_SEC = 3.2;
const RATE_HALF_WINDOW_SEC = 1.5;

/**
 * tips-v2 rule 4: errors pile up where engine A timestamps show more than 3.2 words per second.
 * Fires when at least 2 erroneous words sit in fast stretches and their error rate beats the slow stretches.
 */
export function errorsClusterInFastSpeech(
  refLength: number,
  heardOps: AlignOp[],
  engineAOps: AlignOp[],
  wordsA: TimedWord[],
): boolean {
  if (refLength === 0 || wordsA.length === 0) return false;
  // shortcut: normalized tokens map to timestamped words by position, close enough for a speaking-rate estimate.
  const hypCount = Math.max(1, engineAOps.filter((o) => o.hypIndex !== undefined).length);
  const timeOfHyp = (k: number) => wordsA[Math.min(wordsA.length - 1, Math.floor((k * wordsA.length) / hypCount))].start;

  const refTime: number[] = new Array(refLength).fill(wordsA[0].start);
  let lastT = wordsA[0].start;
  for (const o of engineAOps) {
    if (o.hypIndex !== undefined) lastT = timeOfHyp(o.hypIndex);
    if (o.refIndex !== undefined) refTime[o.refIndex] = lastT;
  }

  const starts = wordsA.map((w) => w.start);
  const isFast = (t: number) =>
    starts.filter((s) => Math.abs(s - t) <= RATE_HALF_WINDOW_SEC).length / (2 * RATE_HALF_WINDOW_SEC) > FAST_WORDS_PER_SEC;

  const errorAt = new Set<number>();
  let next = refLength - 1;
  for (let k = heardOps.length - 1; k >= 0; k--) {
    const o = heardOps[k];
    if (o.refIndex !== undefined) {
      next = o.refIndex;
      if (o.op !== "match") errorAt.add(o.refIndex);
    } else errorAt.add(next);
  }

  let fastWords = 0;
  let fastErrors = 0;
  let slowWords = 0;
  let slowErrors = 0;
  for (let r = 0; r < refLength; r++) {
    if (isFast(refTime[r])) {
      fastWords++;
      if (errorAt.has(r)) fastErrors++;
    } else {
      slowWords++;
      if (errorAt.has(r)) slowErrors++;
    }
  }
  if (fastErrors < 2) return false;
  return slowWords === 0 || fastErrors / fastWords > slowErrors / slowWords;
}

/** tips-v2: rules run in order and at most three tips come back. */
export function selectTips(input: {
  missed: MissedTerm[];
  verdict: Verdict;
  heardWer: number;
  fastErrorCluster: boolean;
}): Tip[] {
  const termsOf = (kind: MissedTerm["kind"]) => [...new Set(input.missed.filter((m) => m.kind === kind).map((m) => m.term))];
  const tip = (id: TipId, terms: string[] = []): Tip => ({ id, ...TIP_CATALOG[id], ...(terms.length ? { terms } : {}) });
  const rules: [boolean, () => Tip][] = [
    [termsOf("term").length > 0, () => tip("T1", termsOf("term"))],
    [termsOf("number").length > 0, () => tip("T2", termsOf("number"))],
    [termsOf("name").length > 0, () => tip("T3", termsOf("name"))],
    [input.fastErrorCluster, () => tip("T4")],
    [input.verdict === "meaningful", () => tip("T5")],
    [input.verdict !== "meaningful" && input.heardWer < 0.05, () => tip("T6")],
  ];
  return rules
    .filter(([fires]) => fires)
    .slice(0, 3)
    .map(([, make]) => make());
}
