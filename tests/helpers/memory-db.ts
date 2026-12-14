import { randomUUID } from "node:crypto";
import type { Alignment, Attempt, Db, Grade, Result, Session, Transcript } from "@/lib/db";
import type { GraderScores } from "@/lib/grader";

type StoredSession = Session & { tokenHash: string; ipHash: string };
type StoredAttempt = Attempt & { idempotencyKey: string | null; gradingStartedAt: string | null };

/** In-memory stand-in for the Supabase repository. Values are cloned in and out like a real database. */
export function createMemoryDb() {
  const clone = structuredClone;
  const s = {
    sessions: new Map<string, StoredSession>(),
    attempts: new Map<string, StoredAttempt>(),
    transcripts: new Map<string, Transcript[]>(),
    alignments: new Map<string, Alignment[]>(),
    grades: new Map<string, Grade[]>(),
    results: new Map<string, Result>(),
    usage: new Map<string, number>(),
    rateLimits: new Map<string, number>(),
    cache: new Map<string, { scores: GraderScores; createdAt: string }>(),
  };
  const publicAttempt = (a: StoredAttempt): Attempt =>
    clone({
      id: a.id,
      sessionId: a.sessionId,
      questionId: a.questionId,
      parentAttemptId: a.parentAttemptId,
      status: a.status,
      audioSeconds: a.audioSeconds,
      flags: a.flags,
      userTerms: a.userTerms,
      graderModel: a.graderModel,
      createdAt: a.createdAt,
    });

  const db: Db & { reset(): void; state: typeof s; setUsage(provider: string, metric: string, used: number): void } = {
    state: s,
    reset() {
      Object.values(s).forEach((m) => m.clear());
    },
    setUsage(provider, metric, used) {
      s.usage.set(`${new Date().toISOString().slice(0, 10)}|${provider}|${metric}`, used);
    },

    async createSession({ tokenHash, consentResearch, ipHash }) {
      const session: StoredSession = { id: randomUUID(), consentResearch, lastSeenAt: new Date().toISOString(), tokenHash, ipHash };
      s.sessions.set(session.id, session);
      return { id: session.id, consentResearch, lastSeenAt: session.lastSeenAt };
    },
    async findSessionByTokenHash(tokenHash) {
      const found = [...s.sessions.values()].find((x) => x.tokenHash === tokenHash);
      return found ? { id: found.id, consentResearch: found.consentResearch, lastSeenAt: found.lastSeenAt } : null;
    },
    async touchSession(id) {
      const x = s.sessions.get(id);
      if (x) x.lastSeenAt = new Date().toISOString();
    },
    async updateSessionConsent(id, consentResearch) {
      const x = s.sessions.get(id);
      if (x) x.consentResearch = consentResearch;
    },
    async deleteSession(id) {
      if (!s.sessions.delete(id)) return false;
      for (const a of [...s.attempts.values()].filter((x) => x.sessionId === id)) {
        s.attempts.delete(a.id);
        s.transcripts.delete(a.id);
        s.alignments.delete(a.id);
        s.grades.delete(a.id);
        s.results.delete(a.id);
      }
      return true;
    },
    async createAttempt(a, transcripts) {
      const attempt: StoredAttempt = {
        id: randomUUID(),
        sessionId: a.sessionId,
        questionId: a.questionId,
        parentAttemptId: a.parentAttemptId,
        status: "transcribed",
        audioSeconds: a.audioSeconds,
        flags: clone(a.flags),
        userTerms: clone(a.userTerms),
        graderModel: null,
        createdAt: new Date().toISOString(),
        idempotencyKey: a.idempotencyKey,
        gradingStartedAt: null,
      };
      s.attempts.set(attempt.id, attempt);
      s.transcripts.set(attempt.id, clone(transcripts));
      return publicAttempt(attempt);
    },
    async findAttemptByIdempotencyKey(sessionId, key, sinceIso) {
      const found = [...s.attempts.values()].find((a) => a.sessionId === sessionId && a.idempotencyKey === key && a.createdAt >= sinceIso);
      return found ? publicAttempt(found) : null;
    },
    async getAttempt(sessionId, id) {
      const a = s.attempts.get(id);
      return a && a.sessionId === sessionId ? publicAttempt(a) : null;
    },
    async listAttempts(sessionId, limit = 20) {
      // Reversed insertion order breaks createdAt ties the way a real clock would (later insert = newer).
      return [...s.attempts.values()]
        .filter((a) => a.sessionId === sessionId)
        .reverse()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
        .map((a) => {
          const r = s.results.get(a.id);
          return {
            attemptId: a.id,
            questionId: a.questionId,
            parentAttemptId: a.parentAttemptId,
            status: a.status,
            createdAt: a.createdAt,
            ...(r ? { verdict: r.verdict, gap: r.gap } : {}),
          };
        });
    },
    async updateAttempt(id, patch) {
      const a = s.attempts.get(id);
      if (a) Object.assign(a, clone(patch));
    },
    async claimGrading(id, staleBeforeIso) {
      const a = s.attempts.get(id);
      if (!a) return false;
      const stale = a.status === "grading" && (a.gradingStartedAt ?? "") < staleBeforeIso;
      if (a.status !== "corrected" && !stale) return false;
      a.status = "grading";
      a.gradingStartedAt = new Date().toISOString();
      return true;
    },
    async getTranscripts(attemptId) {
      return clone(s.transcripts.get(attemptId) ?? []);
    },
    async saveCorrection(attemptId, corrected, alignments, flags) {
      const list = (s.transcripts.get(attemptId) ?? []).filter((t) => t.source !== "corrected");
      s.transcripts.set(attemptId, [...list, clone(corrected)]);
      s.alignments.set(attemptId, clone(alignments));
      Object.assign(s.attempts.get(attemptId) as StoredAttempt, { status: "corrected", flags: clone(flags) });
    },
    async getAlignments(attemptId) {
      return clone(s.alignments.get(attemptId) ?? []);
    },
    async saveGrading(attemptId, grades, result, graderModel) {
      s.grades.set(attemptId, clone(grades));
      s.results.set(attemptId, clone(result));
      Object.assign(s.attempts.get(attemptId) as StoredAttempt, { status: "graded", graderModel });
    },
    async getResult(attemptId) {
      const r = s.results.get(attemptId);
      return r ? clone(r) : null;
    },
    async hitRateLimit(key, windowStartIso) {
      const k = `${key}|${windowStartIso}`;
      const count = (s.rateLimits.get(k) ?? 0) + 1;
      s.rateLimits.set(k, count);
      return count;
    },
    async addUsage(day, provider, metric, amount) {
      const k = `${day}|${provider}|${metric}`;
      s.usage.set(k, (s.usage.get(k) ?? 0) + amount);
    },
    async getUsage(day) {
      return [...s.usage.entries()]
        .filter(([k]) => k.startsWith(`${day}|`))
        .map(([k, used]) => {
          const [, provider, metric] = k.split("|");
          return { provider, metric, used };
        });
    },
    async getGraderCache(key, sinceIso) {
      const c = s.cache.get(key);
      return c && c.createdAt >= sinceIso ? clone(c.scores) : null;
    },
    async putGraderCache(key, scores) {
      s.cache.set(key, { scores: clone(scores), createdAt: new Date().toISOString() });
    },
    async ping() {
      return true;
    },
    async cleanup() {},
  };
  return db;
}

export type MemoryDb = ReturnType<typeof createMemoryDb>;
