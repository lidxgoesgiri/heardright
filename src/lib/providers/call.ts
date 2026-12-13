import { log } from "../http";

export class ProviderError extends Error {
  constructor(
    public provider: string,
    public status: number | null,
    public reason: string,
    public retryAfterSec?: number,
  ) {
    super(`${provider}: ${reason}`);
  }
}

const BREAKER_FAILURES = 3;
const BREAKER_OPEN_MS = 120_000;
// shortcut: breaker state lives in the function instance, not shared across instances; move to the DB if instances multiply.
const breakers = new Map<string, { failures: number; openUntil: number }>();

export function breakerRetryAfterSec(provider: string, now = Date.now()): number {
  const b = breakers.get(provider);
  return b && b.openUntil > now ? Math.ceil((b.openUntil - now) / 1000) : 0;
}

function recordOutcome(provider: string, success: boolean) {
  const b = breakers.get(provider) ?? { failures: 0, openUntil: 0 };
  if (success) b.failures = 0;
  else if (++b.failures >= BREAKER_FAILURES) {
    b.failures = 0;
    b.openUntil = Date.now() + BREAKER_OPEN_MS;
    log("warn", "breaker_open", { provider });
  }
  breakers.set(provider, b);
}

export const resetBreakers = () => breakers.clear();

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

/**
 * Calls a provider once, retries once after a random pause on 429, 5xx or a network error,
 * and opens a 2-minute circuit breaker after 3 failures in a row.
 */
export async function callProvider(
  provider: string,
  send: (signal: AbortSignal) => Promise<Response>,
  signal: AbortSignal,
): Promise<Response> {
  const wait = breakerRetryAfterSec(provider);
  if (wait > 0) throw new ProviderError(provider, null, "circuit_open", wait);

  for (let attempt = 0; ; attempt++) {
    const started = Date.now();
    let res: Response | null = null;
    try {
      res = await send(signal);
    } catch {
      // network error or timeout; handled below
    }
    if (res?.ok) {
      recordOutcome(provider, true);
      log("info", "provider_call", { provider, status: res.status, latency_ms: Date.now() - started });
      return res;
    }

    const reason = signal.aborted ? "timeout" : res ? `http_${res.status}` : "network_error";
    const retryAfterHeader = Number(res?.headers.get("retry-after"));
    const retryAfter = Number.isFinite(retryAfterHeader) && retryAfterHeader > 0 ? retryAfterHeader : undefined;
    await res?.body?.cancel().catch(() => {});
    log("warn", "provider_call", { provider, status: res?.status ?? null, reason, latency_ms: Date.now() - started });

    const retryable = !res || res.status === 429 || res.status >= 500;
    if (retryable && attempt === 0 && !signal.aborted && (retryAfter ?? 0) <= 3) {
      await sleep(250 + Math.random() * 750 + (retryAfter ?? 0) * 1000, signal);
      if (!signal.aborted) continue;
    }
    if (retryable) recordOutcome(provider, false);
    throw new ProviderError(provider, res?.status ?? null, signal.aborted ? "timeout" : reason, retryAfter);
  }
}

/** Parses Groq reset durations such as "7.66s", "2m59.56s" or "450ms" into seconds. */
export function parseDurationSec(value: string | null): number | undefined {
  if (!value) return undefined;
  const unit: Record<string, number> = { ms: 0.001, h: 3600, m: 60, s: 1 };
  let total = 0;
  let matched = false;
  for (const [, num, u] of value.matchAll(/([\d.]+)(ms|h|m|s)/g)) {
    matched = true;
    total += Number(num) * unit[u];
  }
  return matched ? total : undefined;
}
