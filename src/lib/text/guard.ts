import { align } from "./align";

export const GUARD_VERSION = "guard-v1";
export const GUARD_MAX_EDIT_PCT = 35;
export const GUARD_MAX_INSERT_RUN = 6;
export const GUARD_MAX_LENGTH_CHANGE_PCT = 30;

export type GuardReason = "edit_ratio" | "insert_run" | "length_change";
export type GuardResult = {
  suspected: boolean;
  reasons: GuardReason[];
  editRatio: number;
  maxInsertRun: number;
  lengthChange: number;
};

/**
 * guard-v1: flags a correction that looks like a rewritten answer rather than fixed mishearings.
 * Compares the corrected text with the transcript the user was shown (engine A).
 */
export function checkCorrection(shown: string[], corrected: string[]): GuardResult {
  let edits = 0;
  let run = 0;
  let maxInsertRun = 0;
  for (const o of align(shown, corrected)) {
    if (o.op !== "match") edits++;
    run = o.op === "ins" ? run + 1 : 0;
    maxInsertRun = Math.max(maxInsertRun, run);
  }
  const base = Math.max(1, shown.length);
  const lengthDiff = Math.abs(corrected.length - shown.length);
  const reasons: GuardReason[] = [];
  // Integer comparisons, so a value exactly at a threshold never trips on float rounding.
  if (edits * 100 > GUARD_MAX_EDIT_PCT * base) reasons.push("edit_ratio");
  if (maxInsertRun > GUARD_MAX_INSERT_RUN) reasons.push("insert_run");
  if (lengthDiff * 100 > GUARD_MAX_LENGTH_CHANGE_PCT * base) reasons.push("length_change");
  return {
    suspected: reasons.length > 0,
    reasons,
    editRatio: edits / base,
    maxInsertRun,
    lengthChange: lengthDiff / base,
  };
}
