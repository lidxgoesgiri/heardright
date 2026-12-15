import { db } from "./db";
import { env } from "./env";
import { log, secondsUntilUtcMidnight } from "./http";
import { breakerRetryAfterSec } from "./providers/call";
import { graderProvider } from "./providers/groq";

export const SAVER_AT = 0.8;
export const CLOSED_AT = 0.95;
// whisper-large-v3-turbo: $0.000513 per audio minute at $0.011 per 1,000 neurons.
// shortcut: the older @cf/openai/whisper costs about 12% less, so with that override usage is overcounted (the safe side).
export const NEURONS_PER_AUDIO_MINUTE = 46.64;
export const GROQ_MIN_BILLED_SEC = 10;

// App counters reset at 00:00 UTC. Both Groq grader models advertised 100 requests/day
// on 15 Dec (public/evidence/validation.json). The provider can refill continuously.
export const LIMITS = {
  groq_whisper: { requests: 2000, audio_seconds: 28800 },
  cloudflare_whisper: { neurons: 10000 },
  grader: { requests: 100, tokens: 200000 },
};

export type Mode = "normal" | "saver" | "closed";
export type Usage = Map<string, number>;

export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

export async function loadUsage(): Promise<Usage> {
  const rows = await db.getUsage(utcDay());
  return new Map(rows.map((r) => [`${r.provider}|${r.metric}`, r.used]));
}

export function usedFraction(usage: Usage, provider: string, limits: Record<string, number>): number {
  return Math.max(0, ...Object.entries(limits).map(([metric, limit]) => (usage.get(`${provider}|${metric}`) ?? 0) / limit));
}

/** Usage is best effort: a failed counter write must not fail the user's request. */
export function recordUsage(provider: string, metric: string, amount: number) {
  return db.addUsage(utcDay(), provider, metric, amount).catch(() => log("warn", "usage_record_failed", { provider, metric }));
}

/**
 * Degradation ladder: saver at 80% of any quota (engine B off when its neurons run low, 2 grader runs),
 * closed when both grader models or both engines pass 95%.
 */
export function computeMode(usage: Usage) {
  const a = usedFraction(usage, "groq_whisper", LIMITS.groq_whisper);
  const b = usedFraction(usage, "cloudflare_whisper", LIMITS.cloudflare_whisper);
  const gp = usedFraction(usage, graderProvider(env.graderModel()), LIMITS.grader);
  const gf = usedFraction(usage, graderProvider(env.graderFallbackModel()), LIMITS.grader);
  const engineA = a < CLOSED_AT;
  // Engine B steps aside at 80% to save neurons, but keeps going to 95% when engine A is out.
  const engineB = b < (engineA ? SAVER_AT : CLOSED_AT);
  const closed = (gp >= CLOSED_AT && gf >= CLOSED_AT) || (!engineA && !engineB);
  const saver = !closed && [a, b, gp, gf].some((f) => f >= SAVER_AT);
  const mode: Mode = closed ? "closed" : saver ? "saver" : "normal";
  return {
    mode,
    engineA,
    engineB,
    runsPerVersion: (saver ? 2 : 3) as 2 | 3,
    used: { engine_a: a, engine_b: b, grader_primary: gp, grader_fallback: gf },
  };
}

// shortcut: grader rate-limit cooldowns, kept in this instance only.
const cooldownUntil = new Map<string, number>();

/** Remembers a grader 429 that the grading budget could not wait out. Overlapping cooldowns keep the later end. */
export function noteGraderCooldown(model: string, retryAfterSec: number) {
  cooldownUntil.set(model, Math.max(cooldownUntil.get(model) ?? 0, Date.now() + retryAfterSec * 1000));
}

export const resetGraderCooldowns = () => cooldownUntil.clear();

/**
 * One model grades the whole attempt. The fallback takes over while the primary has an open breaker,
 * a rate-limit cooldown, or 95% of its daily budget used.
 */
export function pickGraderModel(usage: Usage): { model: string } | { retryAfterSec: number; exhausted: boolean } {
  let wait = Infinity;
  let exhausted = true;
  for (const model of [env.graderModel(), env.graderFallbackModel()]) {
    if (usedFraction(usage, graderProvider(model), LIMITS.grader) >= CLOSED_AT) continue;
    exhausted = false;
    const blockedSec = Math.max(breakerRetryAfterSec(graderProvider(model)), ((cooldownUntil.get(model) ?? 0) - Date.now()) / 1000);
    if (blockedSec > 0) {
      wait = Math.min(wait, blockedSec);
      continue;
    }
    return { model };
  }
  return { retryAfterSec: exhausted ? secondsUntilUtcMidnight() : Math.max(1, Math.ceil(wait)), exhausted };
}
