import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";
import type { GraderScores } from "./grader";
import { ApiError, log } from "./http";
import type { AttemptSummary, Report } from "./schemas";
import type { Verdict } from "./scoring";
import type { Tip, TimedWord } from "./tips";
import type { AlignOp } from "./text/align";
import type { MissedTerm, UserTerm } from "./text/keywords";

export type Session = { id: string; consentResearch: boolean; lastSeenAt: string };
export type AttemptStatus = "transcribed" | "corrected" | "grading" | "graded";
export type MachineSource = "engine_a" | "engine_b" | "web_speech";
export type TranscriptSource = MachineSource | "corrected";

export type Attempt = {
  id: string;
  sessionId: string;
  questionId: string;
  parentAttemptId: string | null;
  status: AttemptStatus;
  audioSeconds: number;
  flags: string[];
  userTerms: UserTerm[];
  graderModel: string | null;
  createdAt: string;
};
export type NewAttempt = {
  sessionId: string;
  questionId: string;
  parentAttemptId: string | null;
  audioSeconds: number;
  flags: string[];
  userTerms: UserTerm[];
  idempotencyKey: string | null;
  transcribeMs: number;
};
export type Transcript = { source: TranscriptSource; text: string; words: TimedWord[]; latencyMs: number | null };
export type Alignment = {
  source: MachineSource;
  wer: number;
  s: number;
  d: number;
  i: number;
  n: number;
  ops: AlignOp[];
  missedTerms: MissedTerm[];
  ruleVersion: string;
};
export type Grade = {
  version: "true" | "heard";
  run: number;
  seed: number;
  model: string;
  scores: GraderScores;
  total: number;
  promptVersion: string;
};
export type Result = {
  medianTrue: number;
  medianHeard: number;
  gap: number;
  verdict: Verdict;
  tips: Tip[];
  ruleVersions: Record<string, string>;
  report: Report;
  gradeMs: number;
};
export type UsageRow = { provider: string; metric: string; used: number };

/** Everything the API needs from storage. Contract tests swap in an in-memory version. */
export type Db = {
  createSession(input: { tokenHash: string; consentResearch: boolean; ipHash: string }): Promise<Session>;
  findSessionByTokenHash(tokenHash: string): Promise<Session | null>;
  touchSession(id: string): Promise<void>;
  updateSessionConsent(id: string, consentResearch: boolean): Promise<void>;
  deleteSession(id: string): Promise<boolean>;
  createAttempt(input: NewAttempt, transcripts: Transcript[]): Promise<Attempt>;
  findAttemptByIdempotencyKey(sessionId: string, key: string, sinceIso: string): Promise<Attempt | null>;
  getAttempt(sessionId: string, id: string): Promise<Attempt | null>;
  /** Newest first, with verdict and gap once graded. */
  listAttempts(sessionId: string, limit?: number): Promise<AttemptSummary[]>;
  updateAttempt(id: string, patch: { status?: AttemptStatus; flags?: string[] }): Promise<void>;
  claimGrading(id: string, staleBeforeIso: string): Promise<boolean>;
  getTranscripts(attemptId: string): Promise<Transcript[]>;
  saveCorrection(attemptId: string, corrected: Transcript, alignments: Alignment[], flags: string[]): Promise<void>;
  getAlignments(attemptId: string): Promise<Alignment[]>;
  saveGrading(attemptId: string, grades: Grade[], result: Result, graderModel: string): Promise<void>;
  getResult(attemptId: string): Promise<Result | null>;
  hitRateLimit(key: string, windowStartIso: string): Promise<number>;
  addUsage(day: string, provider: string, metric: string, amount: number): Promise<void>;
  getUsage(day: string): Promise<UsageRow[]>;
  getGraderCache(key: string, sinceIso: string): Promise<GraderScores | null>;
  putGraderCache(key: string, scores: GraderScores): Promise<void>;
  ping(): Promise<boolean>;
  cleanup(): Promise<void>;
};

type AttemptDbRow = {
  id: string;
  session_id: string;
  question_id: string;
  parent_attempt_id: string | null;
  status: AttemptStatus;
  audio_seconds: number;
  flags: string[];
  user_terms: UserTerm[];
  grader_model: string | null;
  created_at: string;
};
type SessionDbRow = { id: string; consent_research: boolean; last_seen_at: string };
type TranscriptDbRow = { source: TranscriptSource; text: string; words: TimedWord[]; latency_ms: number | null };
type AlignmentDbRow = Omit<Alignment, "missedTerms" | "ruleVersion"> & { missed_terms: MissedTerm[]; rule_version: string };
type ResultDbRow = {
  median_true: number;
  median_heard: number;
  gap: number;
  verdict: Verdict;
  tips: Tip[];
  rule_versions: Record<string, string>;
  report: Report;
  grade_ms: number;
};

const ATTEMPT_COLS =
  "id, session_id, question_id, parent_attempt_id, status, audio_seconds, flags, user_terms, grader_model, created_at";

const toSession = (r: SessionDbRow): Session => ({ id: r.id, consentResearch: r.consent_research, lastSeenAt: r.last_seen_at });
const toAttempt = (r: AttemptDbRow): Attempt => ({
  id: r.id,
  sessionId: r.session_id,
  questionId: r.question_id,
  parentAttemptId: r.parent_attempt_id,
  status: r.status,
  audioSeconds: Number(r.audio_seconds),
  flags: r.flags,
  userTerms: r.user_terms,
  graderModel: r.grader_model,
  createdAt: r.created_at,
});

let client: SupabaseClient | null = null;
const sb = () =>
  (client ??= createClient(env.supabaseUrl(), env.supabaseKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  }));

type PgError = { message: string; code?: string } | null;
function ok<T>(res: { data: T; error: PgError }, what: string): T {
  if (res.error) {
    log("error", "db_error", { what, code: res.error.code, message: res.error.message.slice(0, 200) });
    throw new ApiError(503, "database_unavailable", "Database request failed. Try again shortly.");
  }
  return res.data;
}

export const db: Db = {
  async createSession({ tokenHash, consentResearch, ipHash }) {
    const res = await sb()
      .from("sessions")
      .insert({ token_hash: tokenHash, consent_research: consentResearch, ip_hash: ipHash })
      .select("id, consent_research, last_seen_at")
      .single();
    return toSession(ok(res, "sessions.insert") as SessionDbRow);
  },

  async findSessionByTokenHash(tokenHash) {
    const res = await sb().from("sessions").select("id, consent_research, last_seen_at").eq("token_hash", tokenHash).maybeSingle();
    const row = ok(res, "sessions.find") as SessionDbRow | null;
    return row && toSession(row);
  },

  async touchSession(id) {
    ok(await sb().from("sessions").update({ last_seen_at: new Date().toISOString() }).eq("id", id), "sessions.touch");
  },

  async updateSessionConsent(id, consentResearch) {
    ok(await sb().from("sessions").update({ consent_research: consentResearch }).eq("id", id), "sessions.consent");
  },

  async deleteSession(id) {
    const rows = ok(await sb().from("sessions").delete().eq("id", id).select("id"), "sessions.delete") as { id: string }[];
    return rows.length > 0;
  },

  async createAttempt(a, transcripts) {
    const res = await sb()
      .from("attempts")
      .insert({
        session_id: a.sessionId,
        question_id: a.questionId,
        parent_attempt_id: a.parentAttemptId,
        status: "transcribed",
        audio_seconds: a.audioSeconds,
        flags: a.flags,
        user_terms: a.userTerms,
        idempotency_key: a.idempotencyKey,
        transcribe_ms: a.transcribeMs,
      })
      .select(ATTEMPT_COLS)
      .single();
    if (res.error?.code === "23505") {
      throw new ApiError(409, "duplicate_request", "A request with this Idempotency-Key is already being processed.");
    }
    const attempt = toAttempt(ok(res, "attempts.insert") as AttemptDbRow);
    const tRes = await sb()
      .from("transcripts")
      .insert(transcripts.map((t) => ({ attempt_id: attempt.id, source: t.source, text: t.text, words: t.words, latency_ms: t.latencyMs })));
    if (tRes.error) {
      await sb().from("attempts").delete().eq("id", attempt.id);
      ok(tRes, "transcripts.insert");
    }
    return attempt;
  },

  async findAttemptByIdempotencyKey(sessionId, key, sinceIso) {
    const res = await sb()
      .from("attempts")
      .select(ATTEMPT_COLS)
      .eq("session_id", sessionId)
      .eq("idempotency_key", key)
      .gte("created_at", sinceIso)
      .maybeSingle();
    const row = ok(res, "attempts.idempotency") as AttemptDbRow | null;
    return row && toAttempt(row);
  },

  async getAttempt(sessionId, id) {
    const res = await sb().from("attempts").select(ATTEMPT_COLS).eq("id", id).eq("session_id", sessionId).maybeSingle();
    const row = ok(res, "attempts.get") as AttemptDbRow | null;
    return row && toAttempt(row);
  },

  async listAttempts(sessionId, limit = 20) {
    const res = await sb()
      .from("attempts")
      .select("id, question_id, parent_attempt_id, status, created_at, results(gap, verdict)")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false })
      .limit(limit);
    type Row = Pick<AttemptDbRow, "id" | "question_id" | "parent_attempt_id" | "status" | "created_at"> & {
      results: Pick<ResultDbRow, "gap" | "verdict"> | Pick<ResultDbRow, "gap" | "verdict">[] | null;
    };
    return (ok(res, "attempts.list") as unknown as Row[]).map((r) => {
      // PostgREST embeds the one-to-one results row as an object; older versions return a one-item array.
      const result = Array.isArray(r.results) ? r.results[0] : r.results;
      return {
        attemptId: r.id,
        questionId: r.question_id,
        parentAttemptId: r.parent_attempt_id,
        status: r.status,
        createdAt: r.created_at,
        ...(result ? { verdict: result.verdict, gap: Number(result.gap) } : {}),
      };
    });
  },

  async updateAttempt(id, patch) {
    ok(await sb().from("attempts").update(patch).eq("id", id), "attempts.update");
  },

  async claimGrading(id, staleBeforeIso) {
    // Only one request may grade an attempt; a claim older than the stale window can be taken over.
    const res = await sb()
      .from("attempts")
      .update({ status: "grading", grading_started_at: new Date().toISOString() })
      .eq("id", id)
      .or(`status.eq.corrected,and(status.eq.grading,grading_started_at.lt."${staleBeforeIso}")`)
      .select("id");
    return (ok(res, "attempts.claim") as { id: string }[]).length > 0;
  },

  async getTranscripts(attemptId) {
    const res = await sb().from("transcripts").select("source, text, words, latency_ms").eq("attempt_id", attemptId).order("source");
    return (ok(res, "transcripts.get") as TranscriptDbRow[]).map((r) => ({
      source: r.source,
      text: r.text,
      words: r.words,
      latencyMs: r.latency_ms,
    }));
  },

  async saveCorrection(attemptId, corrected, alignments, flags) {
    ok(
      await sb()
        .from("transcripts")
        .upsert(
          { attempt_id: attemptId, source: "corrected", text: corrected.text, words: corrected.words, latency_ms: null },
          { onConflict: "attempt_id,source" },
        ),
      "transcripts.upsert",
    );
    ok(await sb().from("alignments").delete().eq("attempt_id", attemptId), "alignments.clear");
    ok(
      await sb()
        .from("alignments")
        .insert(
          alignments.map((a) => ({
            attempt_id: attemptId,
            source: a.source,
            wer: a.wer,
            s: a.s,
            d: a.d,
            i: a.i,
            n: a.n,
            ops: a.ops,
            missed_terms: a.missedTerms,
            rule_version: a.ruleVersion,
          })),
        ),
      "alignments.insert",
    );
    // Status last: if anything above failed, the attempt stays correctable.
    ok(await sb().from("attempts").update({ status: "corrected", flags }).eq("id", attemptId), "attempts.corrected");
  },

  async getAlignments(attemptId) {
    const res = await sb()
      .from("alignments")
      .select("source, wer, s, d, i, n, ops, missed_terms, rule_version")
      .eq("attempt_id", attemptId)
      .order("source");
    return (ok(res, "alignments.get") as AlignmentDbRow[]).map(({ missed_terms, rule_version, ...rest }) => ({
      ...rest,
      missedTerms: missed_terms,
      ruleVersion: rule_version,
    }));
  },

  async saveGrading(attemptId, grades, result, graderModel) {
    ok(
      await sb()
        .from("grades")
        .upsert(
          grades.map((g) => ({
            attempt_id: attemptId,
            version: g.version,
            run: g.run,
            seed: g.seed,
            model: g.model,
            scores: g.scores,
            total: g.total,
            prompt_version: g.promptVersion,
          })),
          { onConflict: "attempt_id,version,run" },
        ),
      "grades.upsert",
    );
    ok(
      await sb()
        .from("results")
        .upsert(
          {
            attempt_id: attemptId,
            median_true: result.medianTrue,
            median_heard: result.medianHeard,
            gap: result.gap,
            verdict: result.verdict,
            tips: result.tips,
            rule_versions: result.ruleVersions,
            report: result.report,
            grade_ms: result.gradeMs,
          },
          { onConflict: "attempt_id" },
        ),
      "results.upsert",
    );
    ok(await sb().from("attempts").update({ status: "graded", grader_model: graderModel }).eq("id", attemptId), "attempts.graded");
  },

  async getResult(attemptId) {
    const res = await sb()
      .from("results")
      .select("median_true, median_heard, gap, verdict, tips, rule_versions, report, grade_ms")
      .eq("attempt_id", attemptId)
      .maybeSingle();
    const r = ok(res, "results.get") as ResultDbRow | null;
    return (
      r && {
        medianTrue: r.median_true,
        medianHeard: r.median_heard,
        gap: r.gap,
        verdict: r.verdict,
        tips: r.tips,
        ruleVersions: r.rule_versions,
        report: r.report,
        gradeMs: r.grade_ms,
      }
    );
  },

  async hitRateLimit(key, windowStartIso) {
    const res = await sb().rpc("hr_hit_rate_limit", { p_key: key, p_window_start: windowStartIso });
    return Number(ok(res, "rate_limits.hit"));
  },

  async addUsage(day, provider, metric, amount) {
    ok(await sb().rpc("hr_add_usage", { p_day: day, p_provider: provider, p_metric: metric, p_amount: amount }), "usage.add");
  },

  async getUsage(day) {
    const res = await sb().from("usage_daily").select("provider, metric, used").eq("day", day);
    return (ok(res, "usage.get") as UsageRow[]).map((r) => ({ ...r, used: Number(r.used) }));
  },

  async getGraderCache(key, sinceIso) {
    const res = await sb().from("grader_cache").select("scores").eq("key", key).gte("created_at", sinceIso).maybeSingle();
    return (ok(res, "grader_cache.get") as { scores: GraderScores } | null)?.scores ?? null;
  },

  async putGraderCache(key, scores) {
    ok(
      await sb().from("grader_cache").upsert({ key, scores, created_at: new Date().toISOString() }, { onConflict: "key" }),
      "grader_cache.put",
    );
  },

  async ping() {
    const res = await sb().from("questions").select("id").limit(1);
    return !res.error;
  },

  async cleanup() {
    ok(await sb().rpc("hr_cleanup"), "cleanup");
  },
};
