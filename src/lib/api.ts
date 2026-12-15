import { z } from "zod";
import demoAttempt from "@/data/demo-attempt.json";
import { QUESTIONS, questionById } from "@/lib/questions";
import {
  attemptCreatedSchema,
  attemptPendingSchema,
  compareSchema,
  correctionResultSchema,
  errorSchema,
  modeSchema,
  questionsSchema,
  reportSchema,
  sessionAttemptsSchema,
  sessionCreatedSchema,
  type AttemptSummary,
  type Report,
} from "@/lib/schemas";
import { align, werStats } from "@/lib/text/align";
import { checkCorrection } from "@/lib/text/guard";
import { collectKeywords, findMissedTerms } from "@/lib/text/keywords";
import { normalize } from "@/lib/text/normalize";
import { judgeGap } from "@/lib/scoring";
import { selectTips, TIPS_VERSION } from "@/lib/tips";
import { buildEmail, EMAIL_VERSION } from "@/lib/email";

export type StoredSession = {
  sessionId: string;
  token: string;
  consentResearch: boolean;
};

export type QuestionItem = z.infer<typeof questionsSchema>[number];
export type AttemptCreated = z.infer<typeof attemptCreatedSchema>;
export type CorrectionResult = z.infer<typeof correctionResultSchema>;
export type AttemptPending = z.infer<typeof attemptPendingSchema>;
export type AttemptViewResponse = Report | AttemptPending;
export type CompareResult = z.infer<typeof compareSchema>;
export type ServiceMode = z.infer<typeof modeSchema>;
export type HealthResponse = {
  status: "ok" | "degraded";
  mode: ServiceMode;
};

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  readonly retryAfterSec?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
    retryAfterSec?: number,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfterSec = retryAfterSec;
  }
}

const SESSION_KEY = "hr.session";
export const SESSION_CHANGE_EVENT = "hr:session-change";
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";

// In-memory fallbacks keep the current tab working when strict privacy settings block localStorage (B1).
let memorySession: StoredSession | null = null;
let memoryConsentDraft: boolean | null = null;
let cachedSessionKey: string | null | undefined;
let cachedSessionObj: StoredSession | null = null;

export function readStoredSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) {
      memorySession = null;
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.sessionId === "string" && typeof parsed.token === "string") {
      memorySession = {
        sessionId: parsed.sessionId,
        token: parsed.token,
        consentResearch: Boolean(parsed.consentResearch),
      };
      return memorySession;
    }
    memorySession = null;
    return null;
  } catch {
    return memorySession;
  }
}

/** Reference-stable snapshot for useSyncExternalStore; falls back to memory when localStorage is blocked. */
export function getSessionSnapshot(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (raw === cachedSessionKey) return cachedSessionObj;
    cachedSessionKey = raw;
    cachedSessionObj = readStoredSession();
    return cachedSessionObj;
  } catch {
    return memorySession;
  }
}

/** useSyncExternalStore subscription for the stored session (this tab and other tabs). */
export function subscribeSession(callback: () => void) {
  window.addEventListener(SESSION_CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(SESSION_CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function writeStoredSession(session: StoredSession | null) {
  if (typeof window === "undefined") return;
  memorySession = session;
  cachedSessionKey = session ? JSON.stringify(session) : null;
  cachedSessionObj = session;
  try {
    if (session) {
      window.localStorage.setItem(SESSION_KEY, cachedSessionKey!);
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Storage blocked: memorySession still holds the session for this tab.
  }
  window.dispatchEvent(new CustomEvent(SESSION_CHANGE_EVENT, { detail: session }));
}

const CONSENT_DRAFT_KEY = "hr.consentDraft";

/** Research consent as /start shows it: an unsaved tick wins over the stored session, so a reload keeps it. */
export function readConsentChoice(): boolean {
  try {
    const draft = window.localStorage.getItem(CONSENT_DRAFT_KEY);
    if (draft === "true" || draft === "false") {
      memoryConsentDraft = draft === "true";
      return memoryConsentDraft;
    }
    memoryConsentDraft = null;
  } catch {
    if (memoryConsentDraft !== null) return memoryConsentDraft;
  }
  return readStoredSession()?.consentResearch ?? false;
}

/** Stores an unsaved consent tick; `null` drops it once the session holds the choice or is deleted. */
export function writeConsentDraft(value: boolean | null) {
  if (typeof window === "undefined") return;
  memoryConsentDraft = value;
  try {
    if (value === null) window.localStorage.removeItem(CONSENT_DRAFT_KEY);
    else window.localStorage.setItem(CONSENT_DRAFT_KEY, String(value));
  } catch {
    // Storage blocked: memoryConsentDraft keeps the choice for this tab.
  }
  window.dispatchEvent(new CustomEvent(SESSION_CHANGE_EVENT));
}

export function generateIdempotencyKey(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return `hr-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

async function parseError(res: Response): Promise<ApiClientError> {
  try {
    const json = await res.json();
    const parsed = errorSchema.safeParse(json);
    if (parsed.success) {
      const { code, message, details, retryAfterSec } = parsed.data.error;
      return new ApiClientError(res.status, code, message, details, retryAfterSec);
    }
  } catch {
    // Non-JSON error body.
  }
  const retryHeader = Number(res.headers.get("retry-after"));
  return new ApiClientError(
    res.status,
    res.status === 401 ? "unauthorized" : "request_failed",
    res.statusText || "Request failed",
    {},
    Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined,
  );
}

// ---------------------------------------------------------------- Mock layer (NEXT_PUBLIC_USE_MOCK=true)

type MockAttemptRecord = {
  attemptId: string;
  questionId: string;
  parentAttemptId?: string;
  createdAt?: string;
  audioSeconds: number;
  userTerms: Array<{ term: string; kind: "term" | "name" }>;
  status: "transcribed" | "corrected" | "graded";
  flags: string[];
  displaySource: "engine_a" | "engine_b";
  transcripts: {
    engine_a?: { text: string; words: Array<{ word: string; start: number; end: number }>; latencyMs: number | null };
    engine_b?: { text: string; words: Array<{ word: string; start: number; end: number }>; latencyMs: number | null };
    web_speech?: { text: string; words: Array<{ word: string; start: number; end: number }>; latencyMs: number | null };
    corrected?: { text: string; words: Array<{ word: string; start: number; end: number }>; latencyMs: number | null };
  };
  alignments?: CorrectionResult["alignments"];
  missedTerms?: CorrectionResult["missedTerms"];
  report?: Report;
};

const MOCK_STORE_KEY = "hr.mock.attempts";

function readMockStore(): Record<string, MockAttemptRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, MockAttemptRecord>) : {};
  } catch {
    return {};
  }
}

function writeMockStore(store: Record<string, MockAttemptRecord>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors.
  }
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function randomUuid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "00000000-0000-4000-8000-000000000001";
}

function buildMockSampleReport(): Report {
  const refTokens = normalize(demoAttempt.corrected);
  const question = questionById(demoAttempt.questionId) ?? QUESTIONS[1];
  const terms = demoAttempt.userTerms as Array<{ term: string; kind: "term" | "name" }>;
  const keywords = collectKeywords(question.keyTerms, terms, refTokens);
  const opsA = align(refTokens, normalize(demoAttempt.transcripts.engine_a));
  const opsB = align(refTokens, normalize(demoAttempt.transcripts.engine_b));
  const statA = werStats(opsA, refTokens.length);
  const statB = werStats(opsB, refTokens.length);
  const missedA = findMissedTerms(keywords, refTokens, opsA).map((m) => ({ ...m, source: "engine_a" as const }));
  const missedB = findMissedTerms(keywords, refTokens, opsB).map((m) => ({ ...m, source: "engine_b" as const }));
  const trueTotals = demoAttempt.grades.true.map((g) => g.relevance + g.structure + g.specificity + g.clarity);
  const heardTotals = demoAttempt.grades.heard.map((g) => g.relevance + g.structure + g.specificity + g.clarity);
  const gap = judgeGap(trueTotals, heardTotals);
  const seeds = [11, 22, 33];

  return {
    attemptId: demoAttempt.attemptId,
    questionId: demoAttempt.questionId,
    status: "graded",
    audioSeconds: demoAttempt.audioSeconds,
    wer: { engine_a: Math.round(statA.wer * 1e4) / 1e4, engine_b: Math.round(statB.wer * 1e4) / 1e4 },
    heardSource: "engine_b",
    scores: { true: trueTotals, heard: heardTotals },
    median: { true: gap.medianTrue, heard: gap.medianHeard },
    range: gap.range,
    gap: gap.gap,
    verdict: gap.verdict,
    missedTerms: [...missedA, ...missedB],
    alignments: {
      engine_a: { ...statA, wer: Math.round(statA.wer * 1e4) / 1e4, ops: opsA },
      engine_b: { ...statB, wer: Math.round(statB.wer * 1e4) / 1e4, ops: opsB },
    },
    runs: {
      true: demoAttempt.grades.true.map((g, k) => ({
        run: k + 1,
        seed: seeds[k],
        total: trueTotals[k],
        scores: { relevance: g.relevance, structure: g.structure, specificity: g.specificity, clarity: g.clarity },
        reason: g.reason,
      })),
      heard: demoAttempt.grades.heard.map((g, k) => ({
        run: k + 1,
        seed: seeds[k],
        total: heardTotals[k],
        scores: { relevance: g.relevance, structure: g.structure, specificity: g.specificity, clarity: g.clarity },
        reason: g.reason,
      })),
    },
    tips: selectTips({
      missed: [...missedA, ...missedB],
      verdict: gap.verdict,
      heardWer: statB.wer,
      fastErrorCluster: false,
    }),
    emailTemplate: buildEmail({
      heardWer: statB.wer,
      missedTerms: [...new Set(missedB.map((m) => m.term))],
    }),
    graderModel: demoAttempt.graderModel,
    runsPerVersion: 3,
    flags: ["sample"],
    mode: "normal",
    ruleVersions: {
      norm: "norm-v1",
      align: "align-v1",
      guard: "guard-v1",
      grader: "grader-v1",
      gap: "gap-v1",
      tips: TIPS_VERSION,
      email: EMAIL_VERSION,
    },
    sample: { label: demoAttempt.label, note: demoAttempt.note },
  };
}

// ---------------------------------------------------------------- Public API functions

export async function fetchHealth(): Promise<HealthResponse> {
  if (USE_MOCK) return { status: "ok", mode: "normal" };
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) return { status: "degraded", mode: "normal" };
    const data = (await res.json()) as { status?: string; mode?: unknown };
    const mode = modeSchema.safeParse(data.mode);
    return {
      status: data.status === "ok" ? "ok" : "degraded",
      mode: mode.success ? mode.data : "normal",
    };
  } catch {
    return { status: "degraded", mode: "normal" };
  }
}

export async function fetchSampleReport(): Promise<Report> {
  if (USE_MOCK) {
    await delay(250);
    return reportSchema.parse(buildMockSampleReport());
  }
  const res = await fetch("/api/demo/sample", { cache: "no-store" });
  if (!res.ok) throw await parseError(res);
  return reportSchema.parse(await res.json());
}

export async function fetchQuestions(): Promise<QuestionItem[]> {
  if (USE_MOCK) {
    await delay(150);
    return QUESTIONS.map(({ id, text, category }) => ({ id, text, category }));
  }
  const res = await fetch("/api/questions");
  if (!res.ok) throw await parseError(res);
  return questionsSchema.parse(await res.json());
}

export async function createSession(consentResearch: boolean): Promise<StoredSession> {
  if (USE_MOCK) {
    await delay(150);
    const session: StoredSession = {
      sessionId: randomUuid(),
      token: "m".repeat(43),
      consentResearch,
    };
    writeStoredSession(session);
    return session;
  }
  const res = await fetch("/api/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ consentResearch }),
  });
  if (!res.ok) throw await parseError(res);
  const created = sessionCreatedSchema.parse(await res.json());
  const session: StoredSession = { ...created, consentResearch };
  writeStoredSession(session);
  return session;
}

/**
 * Applies research consent to the current session, so attempts already recorded follow the new choice.
 * Creates a session when there is none, or when the stored one has expired.
 */
export async function updateSessionConsent(consentResearch: boolean): Promise<StoredSession> {
  const session = readStoredSession();
  if (!session) return createSession(consentResearch);
  if (session.consentResearch === consentResearch) return session;
  if (!USE_MOCK) {
    const res = await fetch(`/api/sessions/${encodeURIComponent(session.sessionId)}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ consentResearch }),
    });
    if (res.status === 401 || res.status === 404) return createSession(consentResearch);
    if (!res.ok) throw await parseError(res);
  }
  const updated: StoredSession = { ...session, consentResearch };
  writeStoredSession(updated);
  return updated;
}

/**
 * A consent click on /start. With a session it is saved at once: an unsaved untick would leave the server
 * counting attempts the user believes they withdrew. Without a session it waits as a draft for the first question.
 * If saving fails the draft is dropped, so the checkbox shows the stored choice again, and the error is rethrown.
 */
export async function changeConsent(value: boolean): Promise<void> {
  writeConsentDraft(value);
  if (!readStoredSession()) return;
  try {
    await updateSessionConsent(value);
  } finally {
    writeConsentDraft(null);
  }
}

export async function ensureSession(consentResearch = false): Promise<StoredSession> {
  const existing = readStoredSession();
  if (existing) return existing;
  return createSession(consentResearch);
}

async function fetchWithSession(
  input: string,
  init: RequestInit,
  options: { retryOn401: boolean; consentFallback?: boolean },
): Promise<Response> {
  let session = readStoredSession();
  if (!session) {
    if (!options.retryOn401) {
      throw new ApiClientError(401, "unauthorized", "Missing or invalid session token.");
    }
    session = await createSession(options.consentFallback ?? false);
  }

  const send = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };

  let res = await send(session.token);
  if (res.status === 401 && options.retryOn401) {
    const fresh = await createSession(session.consentResearch);
    res = await send(fresh.token);
  }
  return res;
}

export async function createAttempt(params: {
  audioBlob: Blob;
  questionId: string;
  userTerms: Array<{ term: string; kind: "term" | "name" }>;
  parentAttemptId?: string;
  webSpeechText?: string;
  idempotencyKey: string;
}): Promise<AttemptCreated> {
  if (USE_MOCK) {
    await delay(750);
    const attemptId = randomUuid();
    const isRetry = Boolean(params.parentAttemptId);
    const transcripts: MockAttemptRecord["transcripts"] = {
      engine_a: {
        text: demoAttempt.transcripts.engine_a,
        words: [],
        latencyMs: 644,
      },
      engine_b: {
        text: isRetry
          ? demoAttempt.transcripts.engine_a.replace("40%", "forty percent")
          : demoAttempt.transcripts.engine_b.replace("cooper netties", "Kabir Netts"),
        words: [],
        latencyMs: 1348,
      },
      ...(params.webSpeechText
        ? { web_speech: { text: params.webSpeechText, words: [], latencyMs: null } }
        : {}),
    };
    const record: MockAttemptRecord = {
      attemptId,
      questionId: params.questionId,
      parentAttemptId: params.parentAttemptId,
      createdAt: new Date().toISOString(),
      audioSeconds: Math.max(5, Math.min(120, Math.round(((params.audioBlob.size - 44) / 32000) * 100) / 100)),
      userTerms: params.userTerms,
      status: "transcribed",
      flags: ["sample"],
      displaySource: "engine_a",
      transcripts,
    };
    const store = readMockStore();
    store[attemptId] = record;
    writeMockStore(store);
    return attemptCreatedSchema.parse({
      attemptId: record.attemptId,
      questionId: record.questionId,
      audioSeconds: record.audioSeconds,
      transcripts: record.transcripts,
      displaySource: record.displaySource,
      flags: record.flags,
      mode: "normal",
    });
  }

  const form = new FormData();
  form.append("audio", new File([params.audioBlob], "answer.wav", { type: "audio/wav" }));
  form.append("questionId", params.questionId);
  if (params.parentAttemptId) form.append("parentAttemptId", params.parentAttemptId);
  if (params.webSpeechText) form.append("webSpeechText", params.webSpeechText);
  if (params.userTerms.length > 0) form.append("userTerms", JSON.stringify(params.userTerms));

  const res = await fetchWithSession(
    "/api/attempts",
    {
      method: "POST",
      headers: { "Idempotency-Key": params.idempotencyKey },
      body: form,
    },
    { retryOn401: true },
  );
  if (!res.ok) throw await parseError(res);
  return attemptCreatedSchema.parse(await res.json());
}

export async function fetchAttempt(attemptId: string): Promise<AttemptViewResponse> {
  if (USE_MOCK) {
    await delay(180);
    const store = readMockStore();
    const record = store[attemptId];
    if (!record) throw new ApiClientError(401, "unauthorized", "Session expired or attempt not found.");
    if (record.status === "graded" && record.report) {
      return reportSchema.parse({ ...record.report, parentAttemptId: record.parentAttemptId ?? null });
    }
    return attemptPendingSchema.parse({
      parentAttemptId: record.parentAttemptId ?? null,
      attemptId: record.attemptId,
      questionId: record.questionId,
      status: record.status,
      audioSeconds: record.audioSeconds,
      flags: record.flags,
      displaySource: record.displaySource,
      transcripts: record.transcripts,
      alignments: record.alignments,
      missedTerms: record.missedTerms,
    });
  }

  const res = await fetchWithSession(`/api/attempts/${encodeURIComponent(attemptId)}`, { method: "GET" }, { retryOn401: false });
  if (!res.ok) throw await parseError(res);
  const json = await res.json();
  if (json && json.status === "graded") return reportSchema.parse(json);
  return attemptPendingSchema.parse(json);
}

export async function submitCorrection(
  attemptId: string,
  body: { correctedText: string; confirmRewrite?: boolean },
): Promise<CorrectionResult> {
  if (USE_MOCK) {
    await delay(300);
    const store = readMockStore();
    const record = store[attemptId];
    if (!record) throw new ApiClientError(404, "not_found", "Attempt not found.");
    const shownText = record.transcripts[record.displaySource]?.text ?? "";
    const refTokens = normalize(body.correctedText);
    const guard = checkCorrection(normalize(shownText), refTokens);
    if (guard.suspected && !body.confirmRewrite) {
      throw new ApiClientError(
        422,
        "rewrite_suspected",
        "This looks like a rewritten answer, not fixed mishearings.",
        {
          reasons: guard.reasons,
          editRatio: Math.round(guard.editRatio * 1e4) / 1e4,
          maxInsertRun: guard.maxInsertRun,
          lengthChange: Math.round(guard.lengthChange * 1e4) / 1e4,
        },
      );
    }
    const question = questionById(record.questionId) ?? QUESTIONS[1];
    const keywords = collectKeywords(question.keyTerms, record.userTerms, refTokens);
    const alignments: CorrectionResult["alignments"] = {};
    const missedTerms: CorrectionResult["missedTerms"] = [];
    for (const src of ["engine_a", "engine_b", "web_speech"] as const) {
      const tr = record.transcripts[src];
      if (!tr) continue;
      const ops = align(refTokens, normalize(tr.text));
      const stats = werStats(ops, refTokens.length);
      alignments[src] = { ...stats, wer: Math.round(stats.wer * 1e4) / 1e4, ops };
      for (const m of findMissedTerms(keywords, refTokens, ops)) {
        missedTerms.push({ ...m, source: src });
      }
    }
    record.transcripts.corrected = { text: body.correctedText, words: [], latencyMs: null };
    record.alignments = alignments;
    record.missedTerms = missedTerms;
    record.status = "corrected";
    if (guard.suspected) record.flags = [...new Set([...record.flags, "rewrite_suspected", "rewrite_confirmed"])];
    store[attemptId] = record;
    writeMockStore(store);
    return correctionResultSchema.parse({
      alignments,
      missedTerms,
      flags: record.flags,
      guard: {
        reasons: guard.reasons,
        editRatio: Math.round(guard.editRatio * 1e4) / 1e4,
        maxInsertRun: guard.maxInsertRun,
        lengthChange: Math.round(guard.lengthChange * 1e4) / 1e4,
      },
    });
  }

  const res = await fetchWithSession(
    `/api/attempts/${encodeURIComponent(attemptId)}/correction`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { retryOn401: false },
  );
  if (!res.ok) throw await parseError(res);
  return correctionResultSchema.parse(await res.json());
}

export async function gradeAttempt(
  attemptId: string,
  body?: { company?: string; position?: string; interviewDate?: string },
): Promise<Report> {
  if (USE_MOCK) {
    await delay(1400);
    const store = readMockStore();
    const record = store[attemptId];
    if (!record || !record.alignments) throw new ApiClientError(409, "invalid_state", "Attempt not corrected yet.");
    const sample = buildMockSampleReport();
    const isRetry = Boolean(record.parentAttemptId);
    const heardSource = (record.alignments.engine_b?.wer ?? 0) > (record.alignments.engine_a?.wer ?? 0) ? "engine_b" : "engine_a";
    const heardWer = record.alignments[heardSource]?.wer ?? 0;
    const trueRuns = sample.runs.true;
    const heardRuns = isRetry
      ? [
          { run: 1, seed: 11, total: 8, scores: { relevance: 3, structure: 2, specificity: 2, clarity: 1 }, reason: "Clear technical terms and outcome." },
          { run: 2, seed: 22, total: 8, scores: { relevance: 3, structure: 2, specificity: 2, clarity: 1 }, reason: "Concrete structure with metrics." },
          { run: 3, seed: 33, total: 7, scores: { relevance: 3, structure: 2, specificity: 1, clarity: 1 }, reason: "Relevant answer with minor slip." },
        ]
      : sample.runs.heard;
    const gap = judgeGap(
      trueRuns.map((r) => r.total),
      heardRuns.map((r) => r.total),
    );
    const missed = record.missedTerms ?? [];
    const report: Report = {
      ...sample,
      attemptId: record.attemptId,
      questionId: record.questionId,
      audioSeconds: record.audioSeconds,
      wer: Object.fromEntries(Object.entries(record.alignments).map(([k, v]) => [k, v.wer])),
      heardSource,
      scores: { true: trueRuns.map((r) => r.total), heard: heardRuns.map((r) => r.total) },
      median: { true: gap.medianTrue, heard: gap.medianHeard },
      range: gap.range,
      gap: gap.gap,
      verdict: gap.verdict,
      missedTerms: missed,
      alignments: record.alignments,
      runs: { true: trueRuns, heard: heardRuns },
      tips: selectTips({
        missed: missed.filter((m) => m.source !== "web_speech"),
        verdict: gap.verdict,
        heardWer,
        fastErrorCluster: false,
      }),
      emailTemplate: buildEmail({
        ...body,
        heardWer,
        missedTerms: [...new Set(missed.filter((m) => m.source === heardSource).map((m) => m.term))],
      }),
      flags: record.flags,
      sample: { label: "contoh", note: "Mock mode response (NEXT_PUBLIC_USE_MOCK=true)." },
      parentAttemptId: record.parentAttemptId ?? null,
    };
    record.report = report;
    record.status = "graded";
    store[attemptId] = record;
    writeMockStore(store);
    return reportSchema.parse(report);
  }

  const payload = body
    ? Object.fromEntries(Object.entries(body).filter(([, v]) => typeof v === "string" && v.trim().length > 0))
    : undefined;
  const hasPayload = payload && Object.keys(payload).length > 0;

  const res = await fetchWithSession(
    `/api/attempts/${encodeURIComponent(attemptId)}/grade`,
    {
      method: "POST",
      ...(hasPayload ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) } : {}),
    },
    { retryOn401: false },
  );
  if (!res.ok) throw await parseError(res);
  return reportSchema.parse(await res.json());
}

/** The current session's recent attempts, newest first; empty before a session exists. */
export async function fetchSessionAttempts(signal?: AbortSignal): Promise<AttemptSummary[]> {
  if (USE_MOCK) {
    return Object.values(readMockStore())
      .reverse()
      .map((r) => ({
        attemptId: r.attemptId,
        questionId: r.questionId,
        parentAttemptId: r.parentAttemptId ?? null,
        status: r.status,
        createdAt: r.createdAt ?? new Date(0).toISOString(),
        ...(r.report ? { verdict: r.report.verdict, gap: r.report.gap } : {}),
      }));
  }
  if (!readStoredSession()) return [];
  const res = await fetchWithSession("/api/attempts", { method: "GET", signal }, { retryOn401: false });
  if (!res.ok) throw await parseError(res);
  return sessionAttemptsSchema.parse(await res.json()).attempts;
}

export async function fetchCompare(attemptId: string): Promise<CompareResult> {
  if (USE_MOCK) {
    await delay(200);
    const store = readMockStore();
    const record = store[attemptId];
    if (!record?.parentAttemptId) throw new ApiClientError(409, "no_parent", "This attempt is not a re-recording.");
    const parent = store[record.parentAttemptId];
    if (!parent?.report || !record.report) throw new ApiClientError(409, "not_graded", "Both attempts must be graded.");
    const deltaWer: CompareResult["deltaWer"] = {};
    for (const src of ["engine_a", "engine_b", "web_speech"] as const) {
      const a = parent.report.wer[src];
      const b = record.report.wer[src];
      if (a !== undefined && b !== undefined) deltaWer[src] = Math.round((b - a) * 1e4) / 1e4;
    }
    const prevMissed = new Set(parent.report.missedTerms.filter((m) => m.source !== "web_speech").map((m) => m.term));
    const curMissed = new Set(record.report.missedTerms.filter((m) => m.source !== "web_speech").map((m) => m.term));
    const newlyCaughtTerms = [...prevMissed].filter((t) => !curMissed.has(t));
    return compareSchema.parse({
      parentId: parent.attemptId,
      deltaWer,
      deltaGap: record.report.gap - parent.report.gap,
      newlyCaughtTerms,
    });
  }

  const res = await fetchWithSession(
    `/api/attempts/${encodeURIComponent(attemptId)}/compare`,
    { method: "GET" },
    { retryOn401: false },
  );
  if (!res.ok) throw await parseError(res);
  return compareSchema.parse(await res.json());
}

export async function deleteCurrentSession(): Promise<void> {
  const session = readStoredSession();
  if (!session) return;
  writeConsentDraft(null);
  if (USE_MOCK) {
    await delay(200);
    writeStoredSession(null);
    writeMockStore({});
    return;
  }
  const res = await fetch(`/api/sessions/${encodeURIComponent(session.sessionId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${session.token}` },
  });
  if (res.status !== 204 && res.status !== 401 && res.status !== 404) {
    throw await parseError(res);
  }
  // Drain the empty body: Chrome cancels an unread 204 stream and logs the DELETE as net::ERR_ABORTED.
  await res.text().catch(() => "");
  writeStoredSession(null);
}
