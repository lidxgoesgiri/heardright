import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db, type Session } from "./db";
import { env } from "./env";
import { ApiError } from "./http";

export const SESSION_TTL_DAYS = 30;
export const SESSION_REQUESTS_PER_MINUTE = 20;

export const newToken = () => randomBytes(32).toString("base64url");
export const sha256Hex = (value: string) => createHash("sha256").update(value).digest("hex");

/** Only a salted hash of the client IP is ever stored. */
export function clientIpHash(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "unknown";
  return sha256Hex(`${env.ipHashSalt()}:${ip}`);
}

const WINDOW_MS = { minute: 60_000, hour: 3_600_000, day: 86_400_000 };

export async function enforceRateLimit(key: string, window: keyof typeof WINDOW_MS, limit: number) {
  const now = Date.now();
  const start = Math.floor(now / WINDOW_MS[window]) * WINDOW_MS[window];
  const count = await db.hitRateLimit(`${key}:${window}`, new Date(start).toISOString());
  if (count > limit) {
    throw new ApiError(429, "rate_limited", `Too many requests: the limit is ${limit} per ${window}.`, { limit, window }, (start + WINDOW_MS[window] - now) / 1000);
  }
}

/** Resolves the bearer token to a live session (401 otherwise) and applies the per-session rate limit. */
export async function requireSession(req: Request): Promise<Session> {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get("authorization") ?? "");
  const session = match && (await db.findSessionByTokenHash(sha256Hex(match[1])));
  if (!session || Date.parse(session.lastSeenAt) < Date.now() - SESSION_TTL_DAYS * 86_400_000) {
    throw new ApiError(401, "unauthorized", "Missing or invalid session token.");
  }
  await enforceRateLimit(`session:${session.id}`, "minute", SESSION_REQUESTS_PER_MINUTE);
  await db.touchSession(session.id);
  return session;
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
