import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

vi.mock("@/lib/db", async () => {
  const { createMemoryDb } = await import("./helpers/memory-db");
  return { db: createMemoryDb() };
});

// Grading waits move a mocked clock instead of sleeping, so a 20 s rate-limit wait costs no test time.
vi.mock("@/lib/providers/call", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/providers/call")>()),
  sleep: vi.fn(async (ms: number) => void vi.setSystemTime(Date.now() + ms)),
}));

import { GET as getAttempt } from "@/app/api/attempts/[id]/route";
import { GET as compare } from "@/app/api/attempts/[id]/compare/route";
import { POST as correct } from "@/app/api/attempts/[id]/correction/route";
import { POST as grade } from "@/app/api/attempts/[id]/grade/route";
import { POST as createAttemptRoute, GET as listAttemptsRoute } from "@/app/api/attempts/route";
import { GET as cleanup } from "@/app/api/cron/cleanup/route";
import { GET as demo } from "@/app/api/demo/sample/route";
import { GET as health } from "@/app/api/health/route";
import { GET as questions } from "@/app/api/questions/route";
import { DELETE as deleteSession, PATCH as patchSession } from "@/app/api/sessions/[id]/route";
import { POST as createSession } from "@/app/api/sessions/route";
import { db } from "@/lib/db";
import { breakerRetryAfterSec, callProvider, ProviderError, resetBreakers, sleep } from "@/lib/providers/call";
import { noteGraderCooldown, resetGraderCooldowns } from "@/lib/quota";
import {
  attemptCreatedSchema,
  attemptPendingSchema,
  compareSchema,
  correctionResultSchema,
  errorSchema,
  questionsSchema,
  reportSchema,
  sessionAttemptsSchema,
  sessionCreatedSchema,
} from "@/lib/schemas";
import type { MemoryDb } from "./helpers/memory-db";
import { makeWav } from "./helpers/wav";

const memory = db as MemoryDb;
// Fake values for tests only; "SECRET" marks the ones that must never appear in a response.
const SECRETS = {
  GROQ_API_KEY: "fake-groq-key-SECRET",
  CLOUDFLARE_ACCOUNT_ID: "fake-account",
  CLOUDFLARE_API_TOKEN: "fake-cloudflare-token-SECRET",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "fake-supabase-key-SECRET",
  IP_HASH_SALT: "fake-salt-SECRET",
  CRON_SECRET: "fake-cron-SECRET",
};

const CORRECTED = "I deployed our payment service on Kubernetes in 2023 with a team of twelve engineers, and we cut latency by forty percent.";
const ENGINE_A = "I deployed our payment service on Kubernetes in 2023 with a team of 12 engineers, and we cut latency by 40%.";
const ENGINE_B = "I deployed our payment service on cooper nettie in 2023 with a team of twelve engineers and we cut latency by fourteen percent.";

// ------------------------------------------------------------------ fake providers

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | "timeout";
const fake = {
  groq: [] as Reply[],
  cloudflare: [] as Reply[],
  chat: null as null | ((user: string, model: string) => Reply),
  calls: { groq: 0, cloudflare: 0, chat: 0 },
  chatModels: [] as string[],
  cloudflareRequests: [] as { url: string; contentType: string | null; body: unknown }[],
};
const scoresFor = (user: string) =>
  user.includes("cooper")
    ? { relevance: 3, structure: 2, specificity: 1, clarity: 0, reason: "Key terms are unclear." }
    : { relevance: 3, structure: 2, specificity: 2, clarity: 1, reason: "Concrete and relevant.", total: 99 };
const chatOk = (content: string, remaining = "7900"): Reply => ({
  status: 200,
  body: { choices: [{ message: { content } }], usage: { total_tokens: 900 } },
  headers: { "x-ratelimit-remaining-tokens": remaining, "x-ratelimit-reset-tokens": "7.5s" },
});

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  const reply = (r: Reply) =>
    r === "timeout"
      ? Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError"))
      : Promise.resolve(Response.json(r.body ?? {}, { status: r.status, headers: r.headers }));
  if (url.endsWith("/audio/transcriptions")) {
    fake.calls.groq++;
    return reply(fake.groq.shift() ?? { status: 200, body: { text: ENGINE_A, words: [] } });
  }
  if (url.startsWith("https://api.cloudflare.com/")) {
    fake.calls.cloudflare++;
    fake.cloudflareRequests.push({ url, contentType: new Headers(init?.headers).get("content-type"), body: init?.body });
    return reply(fake.cloudflare.shift() ?? { status: 200, body: { success: true, result: { text: ENGINE_B } } });
  }
  if (url.endsWith("/chat/completions")) {
    fake.calls.chat++;
    const body = JSON.parse(String(init?.body));
    fake.chatModels.push(body.model);
    const user = body.messages[1].content as string;
    return reply(fake.chat ? fake.chat(user, body.model) : chatOk(JSON.stringify(scoresFor(user))));
  }
  throw new Error(`Unexpected fetch: ${url}`);
}

// ------------------------------------------------------------------ helpers

type AnyHandler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const BASE = "http://localhost";
const IP = "203.0.113.7";

function call(handler: unknown, path: string, init: RequestInit & { token?: string; id?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set("x-forwarded-for", IP);
  if (init.token) headers.set("authorization", `Bearer ${init.token}`);
  if (typeof init.body === "string") headers.set("content-type", "application/json");
  const req = new Request(`${BASE}${path}`, { ...init, headers });
  const params: Record<string, string> = init.id ? { id: init.id } : {};
  return (handler as AnyHandler)(req, { params: Promise.resolve(params) });
}

async function expectShape<T>(res: Response, status: number, schema: z.ZodType<T>): Promise<T> {
  const body = await res.json();
  expect(res.status, JSON.stringify(body)).toBe(status);
  const parsed = schema.safeParse(body);
  expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues)).toBe(true);
  return parsed.data as T;
}

const expectError = async (res: Response, status: number, code: string) => {
  const body = await expectShape(res, status, errorSchema);
  expect(body.error.code).toBe(code);
  return body.error;
};

async function newSession(consentResearch = true) {
  return expectShape(await call(createSession, "/api/sessions", { method: "POST", body: JSON.stringify({ consentResearch }) }), 201, sessionCreatedSchema);
}

function attemptForm(extra: Record<string, string> = {}, seconds = 10) {
  const form = new FormData();
  form.set("questionId", "q2");
  form.set("userTerms", JSON.stringify(["Kubernetes"]));
  form.set("audio", new File([makeWav({ seconds })], "answer.wav", { type: "audio/wav" }));
  for (const [k, v] of Object.entries(extra)) form.set(k, v);
  return form;
}

const postAttempt = (token: string, form = attemptForm(), headers: Record<string, string> = {}) =>
  call(createAttemptRoute, "/api/attempts", { method: "POST", token, body: form, headers });

async function transcribedAttempt(token: string, form?: FormData) {
  return expectShape(await postAttempt(token, form), 201, attemptCreatedSchema);
}

const postCorrection = (token: string, id: string, body: unknown) =>
  call(correct, `/api/attempts/${id}/correction`, { method: "POST", token, id, body: JSON.stringify(body) });

const postGrade = (token: string, id: string, body?: unknown) =>
  call(grade, `/api/attempts/${id}/grade`, { method: "POST", token, id, ...(body ? { body: JSON.stringify(body) } : {}) });

async function gradedAttempt(token: string, form?: FormData) {
  const created = await transcribedAttempt(token, form);
  await expectShape(await postCorrection(token, created.attemptId, { correctedText: CORRECTED }), 200, correctionResultSchema);
  const report = await expectShape(await postGrade(token, created.attemptId), 200, reportSchema);
  return { created, report };
}

// ------------------------------------------------------------------ setup

beforeAll(() => {
  Object.assign(process.env, SECRETS);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

beforeEach(() => {
  memory.reset();
  resetBreakers();
  resetGraderCooldowns();
  vi.mocked(sleep).mockClear();
  Object.assign(fake, { groq: [], cloudflare: [], chat: null, calls: { groq: 0, cloudflare: 0, chat: 0 }, chatModels: [] });
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ------------------------------------------------------------------ tests

describe("sessions and auth", () => {
  it("creates an anonymous session with a 32-byte token and stores only its hash", async () => {
    const s = await newSession();
    const stored = [...memory.state.sessions.values()][0];
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.tokenHash).not.toContain(s.token);
    expect(stored.ipHash).not.toContain(IP);
  });

  it("rejects a bad body and a non-JSON content type", async () => {
    await expectError(await call(createSession, "/api/sessions", { method: "POST", body: JSON.stringify({ consent: true }) }), 400, "invalid_request");
    const req = new Request(`${BASE}/api/sessions`, { method: "POST", body: "consentResearch=true", headers: { "content-type": "text/plain" } });
    await expectError(await (createSession as AnyHandler)(req, { params: Promise.resolve({}) }), 415, "unsupported_media_type");
  });

  it("answers 401 without a valid token", async () => {
    const id = crypto.randomUUID();
    await expectError(await call(getAttempt, `/api/attempts/${id}`, { id }), 401, "unauthorized");
    await expectError(await call(getAttempt, `/api/attempts/${id}`, { id, token: "x".repeat(43) }), 401, "unauthorized");
  });

  it("deletes a session with all its data; the old token then stops working", async () => {
    const s = await newSession();
    const { created } = await gradedAttempt(s.token);
    const res = await call(deleteSession, `/api/sessions/${s.sessionId}`, { method: "DELETE", token: s.token, id: s.sessionId });
    expect(res.status).toBe(204);
    expect(memory.state.attempts.size + memory.state.results.size + memory.state.transcripts.size).toBe(0);
    await expectError(await call(getAttempt, `/api/attempts/${created.attemptId}`, { token: s.token, id: created.attemptId }), 401, "unauthorized");
    const other = await newSession();
    await expectError(await call(getAttempt, `/api/attempts/${created.attemptId}`, { token: other.token, id: created.attemptId }), 404, "not_found");
  });

  it("changes research consent on its own session only", async () => {
    const a = await newSession(false);
    const b = await newSession(false);
    const patch = (token: string, id: string, body: unknown) =>
      call(patchSession, `/api/sessions/${id}`, { method: "PATCH", token, id, body: JSON.stringify(body) });
    expect((await patch(a.token, a.sessionId, { consentResearch: true })).status).toBe(200);
    expect(memory.state.sessions.get(a.sessionId)?.consentResearch).toBe(true);
    await expectError(await patch(a.token, b.sessionId, { consentResearch: true }), 404, "not_found");
    expect(memory.state.sessions.get(b.sessionId)?.consentResearch).toBe(false);
    await expectError(await patch(a.token, a.sessionId, { consent: false }), 400, "invalid_request");
  });

  it("will not delete someone else's session", async () => {
    const a = await newSession();
    const b = await newSession();
    await expectError(await call(deleteSession, `/api/sessions/${b.sessionId}`, { method: "DELETE", token: a.token, id: b.sessionId }), 404, "not_found");
    expect(memory.state.sessions.size).toBe(2);
  });
});

describe("questions, demo, health, cron", () => {
  it("serves the question bank with cache headers", async () => {
    const res = await call(questions, "/api/questions");
    const list = await expectShape(res, 200, questionsSchema);
    expect(list).toHaveLength(8);
    expect(res.headers.get("cache-control")).toContain("s-maxage");
  });

  it("serves a labelled sample report without touching any provider", async () => {
    const report = await expectShape(await call(demo, "/api/demo/sample"), 200, reportSchema);
    expect(report.sample?.label).toBe("contoh");
    expect(report.verdict).toBe("meaningful");
    expect(fake.calls).toEqual({ groq: 0, cloudflare: 0, chat: 0 });
  });

  it("reports provider status without leaking any secret", async () => {
    const res = await call(health, "/api/health");
    const text = await res.text();
    expect(res.status).toBe(200);
    for (const secret of Object.values(SECRETS).filter((v) => v.includes("SECRET"))) expect(text).not.toContain(secret);
    expect(JSON.parse(text)).toMatchObject({ status: "ok", mode: "normal", providers: { engine_a: { configured: true } } });
  });

  it("protects the cleanup cron with the cron secret", async () => {
    await expectError(await call(cleanup, "/api/cron/cleanup"), 401, "unauthorized");
    const res = await call(cleanup, "/api/cron/cleanup", { headers: { authorization: `Bearer ${SECRETS.CRON_SECRET}` } });
    expect(res.status).toBe(200);
  });
});

describe("POST /api/attempts", () => {
  it("transcribes with both engines in parallel and stores no audio", async () => {
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    expect(created).toMatchObject({ questionId: "q2", audioSeconds: 10, displaySource: "engine_a", flags: [], mode: "normal" });
    expect(Object.keys(created.transcripts).sort()).toEqual(["engine_a", "engine_b"]);
    expect(JSON.stringify([...memory.state.attempts.values(), ...memory.state.transcripts.values()])).not.toContain("RIFF");
  });

  it("asks Engine B for English with loop guards, sending the WAV as base64 JSON", async () => {
    fake.cloudflareRequests = [];
    const s = await newSession();
    await transcribedAttempt(s.token);
    expect(fake.cloudflareRequests).toHaveLength(1);
    const [req] = fake.cloudflareRequests;
    expect(req.url).toMatch(/\/ai\/run\/@cf\/openai\/whisper-large-v3-turbo$/);
    expect(req.contentType).toBe("application/json");
    const body = JSON.parse(String(req.body));
    expect(body).toMatchObject({ language: "en", vad_filter: true, condition_on_previous_text: false });
    expect(Buffer.from(body.audio, "base64").equals(Buffer.from(makeWav({ seconds: 10 })))).toBe(true);
  });

  it("treats an empty Engine B transcript as a failed engine when Engine A heard speech", async () => {
    fake.cloudflare.push({ status: 200, body: { success: true, result: { text: "" } } });
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    expect(created.flags).toEqual(["engine_b_failed", "degraded"]);
    expect(Object.keys(created.transcripts)).toEqual(["engine_a"]);
  });

  it("still sends raw WAV bytes when ENGINE_B_MODEL is the older @cf/openai/whisper", async () => {
    const previous = process.env.ENGINE_B_MODEL;
    process.env.ENGINE_B_MODEL = "@cf/openai/whisper";
    fake.cloudflareRequests = [];
    try {
      const s = await newSession();
      await transcribedAttempt(s.token);
      const [req] = fake.cloudflareRequests;
      expect(req.url).toMatch(/\/ai\/run\/@cf\/openai\/whisper$/);
      expect(req.contentType).toBe("application/octet-stream");
      expect(Buffer.from(req.body as ArrayBuffer).equals(Buffer.from(makeWav({ seconds: 10 })))).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.ENGINE_B_MODEL;
      else process.env.ENGINE_B_MODEL = previous;
    }
  });

  it("keeps going with one engine when the other returns 500, and marks the attempt degraded", async () => {
    fake.cloudflare.push({ status: 500 }, { status: 500 });
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    expect(fake.calls.cloudflare).toBe(2);
    expect(created.flags).toEqual(["engine_b_failed", "degraded"]);
    expect(Object.keys(created.transcripts)).toEqual(["engine_a"]);
  });

  it("retries once after a 429 and succeeds", async () => {
    fake.groq.push({ status: 429, headers: { "retry-after": "1" } });
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    expect(fake.calls.groq).toBe(2);
    expect(created.flags).toEqual([]);
  });

  it("treats a timeout as a failed engine", async () => {
    fake.groq.push("timeout", "timeout");
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    expect(created.flags).toEqual(["engine_a_failed", "degraded"]);
    expect(created.displaySource).toBe("engine_b");
  });

  it("answers 502 when both engines fail", async () => {
    fake.groq.push({ status: 500 }, { status: 500 });
    fake.cloudflare.push({ status: 503 }, { status: 503 });
    const s = await newSession();
    const err = await expectError(await postAttempt(s.token), 502, "transcription_failed");
    expect(err.details).toEqual({ engine_a: "http_500", engine_b: "http_503" });
  });

  it("replays an Idempotency-Key without spending quota again", async () => {
    const s = await newSession();
    const headers = { "idempotency-key": "upload-1234" };
    const first = await expectShape(await postAttempt(s.token, attemptForm(), headers), 201, attemptCreatedSchema);
    const second = await expectShape(await postAttempt(s.token, attemptForm(), headers), 201, attemptCreatedSchema);
    expect(second.attemptId).toBe(first.attemptId);
    expect(fake.calls).toMatchObject({ groq: 1, cloudflare: 1 });
  });

  it("validates the audio with clear errors", async () => {
    const s = await newSession();
    await expectError(await postAttempt(s.token, attemptForm({}, 3)), 400, "audio_too_short");
    const stereo = attemptForm();
    stereo.set("audio", new File([makeWav({ seconds: 10, channels: 2 })], "a.wav"));
    await expectError(await postAttempt(s.token, stereo), 415, "unsupported_audio");
    await expectError(await postAttempt(s.token, attemptForm({ questionId: "q99" })), 400, "invalid_question");
    expect(fake.calls.groq).toBe(0);
  });

  it("rejects a silent recording before any engine call and before the hourly limit", async () => {
    const s = await newSession();
    const silent = attemptForm();
    silent.set("audio", new File([makeWav({ seconds: 6, silent: true })], "silent.wav", { type: "audio/wav" }));
    for (let k = 0; k < 6; k++) await expectError(await postAttempt(s.token, silent), 422, "no_speech_detected");
    expect(fake.calls).toMatchObject({ groq: 0, cloudflare: 0 });
    await transcribedAttempt(s.token);
  });

  it("limits attempts to 5 per hour per IP", async () => {
    const s = await newSession();
    for (let k = 0; k < 5; k++) await transcribedAttempt(s.token);
    const err = await expectError(await postAttempt(s.token), 429, "rate_limited");
    expect(err.retryAfterSec).toBeGreaterThan(0);
  });

  it("lets HEARDRIGHT_ATTEMPTS_PER_HOUR override the hourly limit", async () => {
    process.env.HEARDRIGHT_ATTEMPTS_PER_HOUR = "2";
    try {
      const s = await newSession();
      for (let k = 0; k < 2; k++) await transcribedAttempt(s.token);
      await expectError(await postAttempt(s.token), 429, "rate_limited");
    } finally {
      delete process.env.HEARDRIGHT_ATTEMPTS_PER_HOUR;
    }
  });

  it("closes new attempts at 95% of both grader budgets", async () => {
    memory.setUsage("groq_llm:openai/gpt-oss-120b", "tokens", 196_000);
    memory.setUsage("groq_llm:qwen/qwen3.8-27b", "tokens", 196_000);
    const s = await newSession();
    const err = await expectError(await postAttempt(s.token), 429, "budget_exhausted");
    expect(err.retryAfterSec).toBeGreaterThan(0);
    expect(fake.calls.groq).toBe(0);
  });

  it("exposes both measured grader budgets and starts saving at 80 requests", async () => {
    const primary = "groq_llm:openai/gpt-oss-120b";
    memory.setUsage(primary, "requests", 79);
    const before = await (await call(health, "/api/health")).json();
    expect(before).toMatchObject({
      mode: "normal",
      providers: {
        grader_primary: { usage: { requests: { used: 79, limit: 100, pct: 79 } } },
        grader_fallback: { usage: { requests: { used: 0, limit: 100 } } },
      },
    });
    memory.setUsage(primary, "requests", 80);
    const { report } = await gradedAttempt((await newSession()).token);
    expect(report).toMatchObject({ mode: "saver", runsPerVersion: 2, graderModel: "openai/gpt-oss-120b" });
  });

  it("moves the whole report to the fallback after 95 primary requests", async () => {
    memory.setUsage("groq_llm:openai/gpt-oss-120b", "requests", 95);
    const { report } = await gradedAttempt((await newSession()).token);
    expect(report).toMatchObject({ mode: "saver", runsPerVersion: 2, graderModel: "qwen/qwen3.8-27b" });
    expect(new Set(fake.chatModels)).toEqual(new Set(["qwen/qwen3.8-27b"]));
  });

  it("leaves the no-quota sample open when both grader request budgets close", async () => {
    memory.setUsage("groq_llm:openai/gpt-oss-120b", "requests", 95);
    memory.setUsage("groq_llm:qwen/qwen3.8-27b", "requests", 95);
    await expectError(await postAttempt((await newSession()).token), 429, "budget_exhausted");
    await expectShape(await call(demo, "/api/demo/sample"), 200, reportSchema);
    expect(fake.calls).toEqual({ groq: 0, cloudflare: 0, chat: 0 });
  });

  it("turns engine B off in saver mode when Cloudflare neurons run low", async () => {
    memory.setUsage("cloudflare_whisper", "neurons", 8_200);
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    expect(created.mode).toBe("saver");
    expect(created.flags).toEqual(["engine_b_skipped", "degraded"]);
    expect(fake.calls.cloudflare).toBe(0);
  });
});

describe("correction, grading and report", () => {
  it("runs the full loop: correct, grade 3x per version, and build an honest report", async () => {
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    const correction = await expectShape(await postCorrection(s.token, created.attemptId, { correctedText: CORRECTED }), 200, correctionResultSchema);
    expect(correction.alignments.engine_a?.wer).toBe(0);
    expect(correction.alignments.engine_b).toMatchObject({ s: 2, d: 0, i: 1, n: 22 });
    expect(correction.missedTerms).toEqual([
      { term: "kubernetes", kind: "term", heardAs: "cooper nettie", source: "engine_b" },
      { term: "40", kind: "number", heardAs: "14", source: "engine_b" },
    ]);

    const report = await expectShape(await postGrade(s.token, created.attemptId, { company: "Acme", position: "Backend Engineer" }), 200, reportSchema);
    expect(fake.calls.chat).toBe(6);
    expect(report).toMatchObject({
      heardSource: "engine_b",
      scores: { true: [8, 8, 8], heard: [6, 6, 6] },
      median: { true: 8, heard: 6 },
      gap: 2,
      verdict: "meaningful",
      graderModel: "openai/gpt-oss-120b",
      runsPerVersion: 3,
    });
    expect(report.runs.true.map((r) => r.seed)).toEqual([11, 22, 33]);
    expect(report.tips.map((t) => t.id)).toEqual(["T1", "T2", "T5"]);
    expect(report.emailTemplate.body).toContain("Dear Acme recruitment team");

    const again = await expectShape(await postGrade(s.token, created.attemptId), 200, reportSchema);
    expect(again).toEqual(report);
    expect(fake.calls.chat).toBe(6);

    const stored = await expectShape(await call(getAttempt, `/api/attempts/${created.attemptId}`, { token: s.token, id: created.attemptId }), 200, reportSchema);
    expect(stored.gap).toBe(2);
  });

  it("shows transcripts before grading", async () => {
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    const view = await expectShape(await call(getAttempt, `/api/attempts/${created.attemptId}`, { token: s.token, id: created.attemptId }), 200, attemptPendingSchema);
    expect(view.status).toBe("transcribed");
  });

  it("blocks grading before correction with 409 invalid_state", async () => {
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    await expectError(await postGrade(s.token, created.attemptId), 409, "invalid_state");
  });

  it("asks for confirmation when a correction looks like a rewrite, then flags the attempt", async () => {
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    const rewrite = "Honestly my best project was redesigning the whole onboarding flow for new customers at a fintech startup last summer.";
    const err = await expectError(await postCorrection(s.token, created.attemptId, { correctedText: rewrite }), 422, "rewrite_suspected");
    expect(err.details.reasons).toContain("edit_ratio");
    const ok = await expectShape(await postCorrection(s.token, created.attemptId, { correctedText: rewrite, confirmRewrite: true }), 200, correctionResultSchema);
    expect(ok.flags).toEqual(["rewrite_suspected", "rewrite_confirmed"]);
  });

  it("clears rewrite_suspected when an honest correction follows a 422 warning", async () => {
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    const rewrite = "Honestly my best project was redesigning the whole onboarding flow for new customers at a fintech startup last summer.";
    await expectError(await postCorrection(s.token, created.attemptId, { correctedText: rewrite }), 422, "rewrite_suspected");
    const honest = await expectShape(await postCorrection(s.token, created.attemptId, { correctedText: CORRECTED }), 200, correctionResultSchema);
    expect(honest.flags).not.toContain("rewrite_suspected");
    const report = await expectShape(await postGrade(s.token, created.attemptId), 200, reportSchema);
    expect(report.flags).not.toContain("rewrite_suspected");
  });

  it("does not stain an already-saved honest correction when a later 422 rewrite is backed out (B15)", async () => {
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    await expectShape(await postCorrection(s.token, created.attemptId, { correctedText: CORRECTED }), 200, correctionResultSchema);
    const rewrite = "Honestly my best project was redesigning the whole onboarding flow for new customers at a fintech startup last summer.";
    await expectError(await postCorrection(s.token, created.attemptId, { correctedText: rewrite }), 422, "rewrite_suspected");
    const report = await expectShape(await postGrade(s.token, created.attemptId), 200, reportSchema);
    expect(report.flags).not.toContain("rewrite_suspected");
  });

  it("falls back cleanly when the primary's 429 cannot be waited out, and keeps the next attempt off the primary while it cools down (B9)", async () => {
    // 45 s plus the 15 s reserve does not fit the 50 s grading budget.
    fake.chat = (user, model) =>
      model === "openai/gpt-oss-120b"
        ? { status: 429, headers: { "retry-after": "45" } }
        : chatOk(JSON.stringify(scoresFor(user)));
    const s = await newSession();
    const { report } = await gradedAttempt(s.token);
    expect(report.graderModel).toBe("qwen/qwen3.8-27b");
    expect(report.runs.true.length).toBe(3);
    expect(report.runs.heard.length).toBe(3);
    expect(sleep).not.toHaveBeenCalled();
    fake.chatModels = [];
    const next = await gradedAttempt(s.token);
    expect(next.report.graderModel).toBe("qwen/qwen3.8-27b");
    expect(fake.chatModels).not.toContain("openai/gpt-oss-120b");
  });

  it("waits out a 20 s grader 429 on the same model instead of failing or switching models (B9)", async () => {
    let primaryHits = 0;
    fake.chat = (user, model) =>
      model === "openai/gpt-oss-120b" && ++primaryHits === 1
        ? { status: 429, headers: { "retry-after": "20" } }
        : chatOk(JSON.stringify(scoresFor(user)));
    const s = await newSession();
    const { report } = await gradedAttempt(s.token);
    expect(report.graderModel).toBe("openai/gpt-oss-120b");
    expect(new Set(fake.chatModels)).toEqual(new Set(["openai/gpt-oss-120b"]));
    expect(sleep).toHaveBeenCalledWith(20_000, expect.any(AbortSignal));
  });

  it("answers 429 with the provider's retry-after when no wait fits the grading budget", async () => {
    fake.chat = () => ({ status: 429, headers: { "retry-after": "50" } });
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    await postCorrection(s.token, created.attemptId, { correctedText: CORRECTED });
    const res = await postGrade(s.token, created.attemptId);
    expect(res.headers.get("retry-after")).toBe("50");
    expect((await expectError(res, 429, "rate_limited")).retryAfterSec).toBe(50);
    expect(new Set(fake.chatModels)).toEqual(new Set(["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]));
    expect(sleep).not.toHaveBeenCalled();
    expect(memory.state.attempts.get(created.attemptId)?.status).toBe("corrected");
  });

  it("waits out a short grader cooldown before grading, and reports the soonest one when it cannot fit (B9)", async () => {
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    await postCorrection(s.token, created.attemptId, { correctedText: CORRECTED });
    noteGraderCooldown("openai/gpt-oss-120b", 40);
    noteGraderCooldown("qwen/qwen3.8-27b", 90);
    expect((await expectError(await postGrade(s.token, created.attemptId), 429, "rate_limited")).retryAfterSec).toBe(40);
    expect(fake.calls.chat).toBe(0);

    resetGraderCooldowns();
    noteGraderCooldown("openai/gpt-oss-120b", 8);
    noteGraderCooldown("qwen/qwen3.8-27b", 30);
    const report = await expectShape(await postGrade(s.token, created.attemptId), 200, reportSchema);
    expect(report.graderModel).toBe("openai/gpt-oss-120b");
    expect(sleep).toHaveBeenCalledWith(8_000);
  });

  it("retries a short primary grader 429 inside budget and completes on the primary model (B9)", async () => {
    let primaryHits = 0;
    fake.chat = (user, model) => {
      if (model === "openai/gpt-oss-120b" && ++primaryHits === 1) {
        return { status: 429, headers: { "retry-after": "1" } };
      }
      return chatOk(JSON.stringify(scoresFor(user)));
    };
    const s = await newSession();
    const { report } = await gradedAttempt(s.token);
    expect(report.graderModel).toBe("openai/gpt-oss-120b");
    expect(primaryHits).toBeGreaterThanOrEqual(7);
  });

  it("retries an invalid grader answer once, then answers 502 and leaves the attempt gradable", async () => {
    fake.chat = () => chatOk("not json at all");
    const s = await newSession();
    const created = await transcribedAttempt(s.token);
    await postCorrection(s.token, created.attemptId, { correctedText: CORRECTED });
    await expectError(await postGrade(s.token, created.attemptId), 502, "grader_invalid_output");
    expect(memory.state.attempts.get(created.attemptId)?.status).toBe("corrected");
    fake.chat = null;
    await expectShape(await postGrade(s.token, created.attemptId), 200, reportSchema);
  });

  it("keeps the next attempt on the primary when its per-minute tokens run low (B9)", async () => {
    fake.chat = (user) => chatOk(JSON.stringify(scoresFor(user)), "500");
    const s = await newSession();
    await gradedAttempt(s.token);
    const { report } = await gradedAttempt(s.token);
    expect(report.graderModel).toBe("openai/gpt-oss-120b");
    expect(new Set(fake.chatModels)).toEqual(new Set(["openai/gpt-oss-120b"]));
  });

  it("grades 2x per version in saver mode", async () => {
    memory.setUsage("groq_whisper", "audio_seconds", 24_000);
    const s = await newSession();
    const { report } = await gradedAttempt(s.token);
    expect(report).toMatchObject({ mode: "saver", runsPerVersion: 2, scores: { true: [8, 8], heard: [6, 6] } });
  });

  it("hides another session's attempt behind 404", async () => {
    const a = await newSession();
    const b = await newSession();
    const created = await transcribedAttempt(a.token);
    await expectError(await postCorrection(b.token, created.attemptId, { correctedText: CORRECTED }), 404, "not_found");
    await expectError(await call(getAttempt, "/api/attempts/not-a-uuid", { token: a.token, id: "not-a-uuid" }), 404, "not_found");
  });
});

describe("GET /api/attempts/{id}/compare", () => {
  it("shows what changed after a re-recording", async () => {
    const s = await newSession();
    const { created: parent } = await gradedAttempt(s.token);
    const fixedB = "I deployed our payment service on Kubernetes in 2023 with a team of twelve engineers and we cut latency by fourteen percent.";
    fake.cloudflare.push({ status: 200, body: { success: true, result: { text: fixedB } } });
    const { created: child } = await gradedAttempt(s.token, attemptForm({ parentAttemptId: parent.attemptId }));
    const diff = await expectShape(await call(compare, `/api/attempts/${child.attemptId}/compare`, { token: s.token, id: child.attemptId }), 200, compareSchema);
    // Kubernetes is now heard, so the heard version stops losing points and the gap closes from 2 to 0.
    expect(diff).toEqual({ parentId: parent.attemptId, deltaWer: { engine_a: 0, engine_b: -0.0909 }, deltaGap: -2, newlyCaughtTerms: ["kubernetes"] });
  });

  it("includes parentAttemptId on the pending view and the graded report of a re-recording", async () => {
    const s = await newSession();
    const { created: parent } = await gradedAttempt(s.token);
    const child = await transcribedAttempt(s.token, attemptForm({ parentAttemptId: parent.attemptId }));
    const view = (id: string) => call(getAttempt, `/api/attempts/${id}`, { token: s.token, id });
    const pending = await expectShape(await view(child.attemptId), 200, attemptPendingSchema);
    expect(pending.parentAttemptId).toBe(parent.attemptId);
    await postCorrection(s.token, child.attemptId, { correctedText: CORRECTED });
    const report = await expectShape(await postGrade(s.token, child.attemptId), 200, reportSchema);
    expect(report.parentAttemptId).toBe(parent.attemptId);
    expect((await expectShape(await view(child.attemptId), 200, reportSchema)).parentAttemptId).toBe(parent.attemptId);
    expect((await expectShape(await view(parent.attemptId), 200, reportSchema)).parentAttemptId).toBeNull();
  });

  it("needs a graded parent", async () => {
    const s = await newSession();
    const parent = await transcribedAttempt(s.token);
    const { created: child } = await gradedAttempt(s.token, attemptForm({ parentAttemptId: parent.attemptId }));
    await expectError(await call(compare, `/api/attempts/${child.attemptId}/compare`, { token: s.token, id: child.attemptId }), 409, "not_graded");
  });
});

describe("GET /api/attempts", () => {
  it("lists only the caller session's attempts, newest first", async () => {
    const a = await newSession();
    const b = await newSession();
    const { created: first } = await gradedAttempt(a.token);
    const second = await transcribedAttempt(a.token);
    await transcribedAttempt(b.token);
    await expectError(await call(listAttemptsRoute, "/api/attempts"), 401, "unauthorized");

    const res = await call(listAttemptsRoute, "/api/attempts", { token: a.token });
    const body = await expectShape(res, 200, sessionAttemptsSchema);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body.attempts.map((x) => x.attemptId)).toEqual([second.attemptId, first.attemptId]);
    expect(body.attempts[0]).toMatchObject({ questionId: "q2", status: "transcribed", parentAttemptId: null });
    expect(body.attempts[0].verdict).toBeUndefined();
    expect(body.attempts[1]).toMatchObject({ status: "graded", verdict: "meaningful", gap: 2 });
  });
});

describe("provider retries", () => {
  it("reports a rate limit, not an outage, when the retry after a 429 runs out of time", async () => {
    const ctrl = new AbortController();
    let calls = 0;
    const send = (signal: AbortSignal) => {
      calls++;
      if (calls === 1) return Promise.resolve(new Response("{}", { status: 429, headers: { "retry-after": "0.1" } }));
      return new Promise<Response>((_, reject) =>
        signal.addEventListener("abort", () => reject(new DOMException("The operation was aborted", "AbortError"))),
      );
    };
    setTimeout(() => ctrl.abort(), 1400);
    const err = await callProvider("test_grader", send, ctrl.signal).catch((e: unknown) => e);
    expect(calls).toBe(2);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as ProviderError).status).toBe(429);
  });

  it("keeps the breaker closed on per-minute rate limits of up to 60 s", async () => {
    const send = () => Promise.resolve(new Response("{}", { status: 429, headers: { "retry-after": "45" } }));
    for (let k = 0; k < 3; k++) await callProvider("test_grader", send, new AbortController().signal).catch(() => {});
    expect(breakerRetryAfterSec("test_grader")).toBe(0);
  });

  it("retries a 5xx quickly even when the response carries a token-refill header", async () => {
    let calls = 0;
    const send = () =>
      Promise.resolve(
        ++calls === 1
          ? new Response("{}", { status: 500, headers: { "x-ratelimit-reset-tokens": "7.5s" } })
          : new Response("{}", { status: 200 }),
      );
    const res = await callProvider("test_engine", send, new AbortController().signal);
    expect(res.status).toBe(200);
    expect(calls).toBe(2);
  });
});
