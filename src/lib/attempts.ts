import { enforceRateLimit, sha256Hex } from "./auth";
import { db, type Alignment, type Attempt, type Grade, type MachineSource, type Session, type Transcript } from "./db";
import { buildEmail, EMAIL_VERSION } from "./email";
import { env } from "./env";
import {
  buildGraderMessages,
  GRADER_JSON_SCHEMA,
  GRADER_MAX_PARALLEL,
  GRADER_SEEDS,
  GRADER_TEMPERATURE,
  GRADER_VERSION,
  parseGraderOutput,
  totalOf,
  type GraderScores,
} from "./grader";
import { ApiError, log, secondsUntilUtcMidnight, setLogAttempt } from "./http";
import { ProviderError, sleep } from "./providers/call";
import { transcribeCloudflare } from "./providers/cloudflare";
import { chatGroq, graderProvider, transcribeGroq } from "./providers/groq";
import { questionById, type Question } from "./questions";
import {
  computeMode,
  GROQ_MIN_BILLED_SEC,
  loadUsage,
  NEURONS_PER_AUDIO_MINUTE,
  noteGraderCooldown,
  pickGraderModel,
  recordUsage,
  type Mode,
} from "./quota";
import type { Report } from "./schemas";
import { GAP_VERSION, judgeGap } from "./scoring";
import { errorsClusterInFastSpeech, selectTips, TIPS_VERSION, type TimedWord } from "./tips";
import { align, ALIGN_VERSION, werStats } from "./text/align";
import { checkCorrection, GUARD_VERSION, type GuardResult } from "./text/guard";
import { collectKeywords, findMissedTerms, occurrences, type UserTerm } from "./text/keywords";
import { normalize, NORM_VERSION } from "./text/normalize";
import { validateWav } from "./wav";

export const RULE_VERSIONS = {
  norm: NORM_VERSION,
  align: ALIGN_VERSION,
  guard: GUARD_VERSION,
  grader: GRADER_VERSION,
  gap: GAP_VERSION,
  tips: TIPS_VERSION,
  email: EMAIL_VERSION,
};

const ENGINE_TIMEOUT_MS = 25_000;
const IDEMPOTENCY_WINDOW_MS = 10 * 60_000;
const GRADING_BUDGET_MS = 50_000;
// Every rate-limit wait leaves at least this much of the budget for the calls themselves or a fallback run.
const MIN_GRADING_MS = 15_000;
const GRADER_CALL_TIMEOUT_MS = 20_000;
const GRADING_STALE_MS = 90_000;
const GRADER_CACHE_MS = 7 * 86_400_000;

const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

const transcriptsView = (transcripts: Transcript[]) =>
  Object.fromEntries(transcripts.map((t) => [t.source, { text: t.text, words: t.words, latencyMs: t.latencyMs }]));

const alignmentsView = (alignments: Alignment[]) =>
  Object.fromEntries(alignments.map((a) => [a.source, { wer: round4(a.wer), s: a.s, d: a.d, i: a.i, n: a.n, ops: a.ops }]));

const missedView = (alignments: Alignment[]) => alignments.flatMap((a) => a.missedTerms.map((m) => ({ ...m, source: a.source })));

/** The transcript the user corrects: engine A, or engine B when A failed. */
const displaySource = (transcripts: Transcript[]): MachineSource =>
  transcripts.some((t) => t.source === "engine_a") ? "engine_a" : "engine_b";

const invalidState = (status: string, needed: string) =>
  new ApiError(409, "invalid_state", `Attempt is ${status}; this step needs it to be ${needed}.`, { status });

async function loadAttempt(session: Session, id: string): Promise<Attempt> {
  const attempt = await db.getAttempt(session.id, id);
  if (!attempt) throw new ApiError(404, "not_found", "Attempt not found.");
  setLogAttempt(attempt.id);
  return attempt;
}

async function storedReport(attempt: Pick<Attempt, "id" | "parentAttemptId">): Promise<Report> {
  const result = await db.getResult(attempt.id);
  if (!result) throw new ApiError(500, "internal_error", "Graded attempt has no stored report.");
  // Reports stored before parentAttemptId existed take it from the attempt row.
  return { ...result.report, parentAttemptId: attempt.parentAttemptId };
}

// ---------------------------------------------------------------- step 2: transcribe

type EngineDone = { source: MachineSource; ok: true; text: string; words: TimedWord[]; latencyMs: number };
type EngineOutcome = EngineDone | { source: MachineSource; ok: false; reason: string };

async function runEngine(
  source: MachineSource,
  enabled: boolean,
  call: (signal: AbortSignal) => Promise<{ text: string; words: TimedWord[] }>,
): Promise<EngineOutcome> {
  if (!enabled) return { source, ok: false, reason: "skipped" };
  const started = Date.now();
  try {
    const result = await call(AbortSignal.timeout(ENGINE_TIMEOUT_MS));
    return { source, ok: true, ...result, latencyMs: Date.now() - started };
  } catch (e) {
    const reason = e instanceof ProviderError ? e.reason : e instanceof ApiError ? e.code : "error";
    log("warn", "engine_failed", { provider: source, reason });
    return { source, ok: false, reason };
  }
}

const createdView = (attempt: Attempt, transcripts: Transcript[], mode: Mode) => ({
  attemptId: attempt.id,
  questionId: attempt.questionId,
  audioSeconds: attempt.audioSeconds,
  transcripts: transcriptsView(transcripts.filter((t) => t.source !== "corrected")),
  displaySource: displaySource(transcripts),
  flags: attempt.flags,
  mode,
});

export type CreateAttemptInput = {
  session: Session;
  ipHash: string;
  questionId: string;
  parentAttemptId?: string;
  userTerms: UserTerm[];
  webSpeechText?: string;
  idempotencyKey?: string;
  audio: ArrayBuffer;
};

/** Validates the WAV, runs both engines in parallel, stores text only. The audio is never persisted. */
export async function createAttempt(input: CreateAttemptInput) {
  const { session } = input;
  if (input.idempotencyKey) {
    const since = new Date(Date.now() - IDEMPOTENCY_WINDOW_MS).toISOString();
    const existing = await db.findAttemptByIdempotencyKey(session.id, input.idempotencyKey, since);
    if (existing) {
      setLogAttempt(existing.id);
      return createdView(existing, await db.getTranscripts(existing.id), computeMode(await loadUsage()).mode);
    }
  }

  const question = questionById(input.questionId);
  if (!question) throw new ApiError(400, "invalid_question", "Unknown questionId.");
  if (input.parentAttemptId) {
    const parent = await db.getAttempt(session.id, input.parentAttemptId);
    if (!parent) throw new ApiError(400, "invalid_parent", "parentAttemptId does not belong to this session.");
    if (parent.questionId !== question.id) {
      throw new ApiError(400, "invalid_parent", "A re-recording must answer the same question as its parent.");
    }
  }
  const { durationSec } = validateWav(input.audio);

  const mode = computeMode(await loadUsage());
  if (mode.mode === "closed") {
    throw new ApiError(429, "budget_exhausted", "Today's free quota is used up. The sample report is still available.", {}, secondsUntilUtcMidnight());
  }
  await enforceRateLimit(`attempt-ip:${input.ipHash}`, "hour", env.attemptsPerHour());
  await enforceRateLimit(`attempt-ip:${input.ipHash}`, "day", env.attemptsPerDay());

  const started = Date.now();
  const outcomes = await Promise.all([
    runEngine("engine_a", mode.engineA, (s) => transcribeGroq(input.audio, s)),
    runEngine("engine_b", mode.engineB, (s) => transcribeCloudflare(input.audio, s)),
  ]);
  const transcribeMs = Date.now() - started;
  const done = outcomes.filter((o): o is EngineDone => o.ok);

  await Promise.all([
    ...(outcomes[0].ok
      ? [recordUsage("groq_whisper", "requests", 1), recordUsage("groq_whisper", "audio_seconds", Math.max(GROQ_MIN_BILLED_SEC, durationSec))]
      : []),
    ...(outcomes[1].ok ? [recordUsage("cloudflare_whisper", "neurons", (durationSec / 60) * NEURONS_PER_AUDIO_MINUTE)] : []),
  ]);

  if (done.length === 0) {
    const details = Object.fromEntries(outcomes.map((o) => [o.source, o.ok ? "ok" : o.reason]));
    throw new ApiError(502, "transcription_failed", "Both speech-to-text engines failed. Please try again.", details);
  }
  if (done.every((o) => !o.text)) throw new ApiError(422, "no_speech_detected", "No speech was detected in the recording.");

  // An engine that returned nothing while the other heard speech has failed; grading "" would invent a gap.
  const usable = outcomes.map((o): EngineOutcome => (o.ok && !o.text ? { source: o.source, ok: false, reason: "empty" } : o));
  const heardBy = usable.filter((o): o is EngineDone => o.ok);
  const flags = usable.flatMap((o) => (o.ok ? [] : [`${o.source}_${o.reason === "skipped" ? "skipped" : "failed"}`]));
  if (heardBy.length === 1) flags.push("degraded");
  const transcripts: Transcript[] = heardBy.map((o) => ({ source: o.source, text: o.text, words: o.words, latencyMs: o.latencyMs }));
  if (input.webSpeechText) transcripts.push({ source: "web_speech", text: input.webSpeechText, words: [], latencyMs: null });

  const attempt = await db.createAttempt(
    {
      sessionId: session.id,
      questionId: question.id,
      parentAttemptId: input.parentAttemptId ?? null,
      audioSeconds: Math.round(durationSec * 100) / 100,
      flags,
      userTerms: input.userTerms,
      idempotencyKey: input.idempotencyKey ?? null,
      transcribeMs,
    },
    transcripts,
  );
  setLogAttempt(attempt.id);
  log("info", "attempt_transcribed", { audio_seconds: durationSec, engines: done.length, latency_ms: transcribeMs });
  return createdView(attempt, transcripts, mode.mode);
}

// ---------------------------------------------------------------- steps 3-4: correct and measure

const guardView = (g: GuardResult) => ({
  reasons: g.reasons,
  editRatio: round4(g.editRatio),
  maxInsertRun: g.maxInsertRun,
  lengthChange: round4(g.lengthChange),
});

export async function applyCorrection(session: Session, attemptId: string, body: { correctedText: string; confirmRewrite?: boolean }) {
  const attempt = await loadAttempt(session, attemptId);
  if (attempt.status !== "transcribed" && attempt.status !== "corrected") throw invalidState(attempt.status, "transcribed or corrected");

  const refTokens = normalize(body.correctedText);
  if (refTokens.length === 0) throw new ApiError(400, "invalid_request", "correctedText has no words.");
  const transcripts = (await db.getTranscripts(attempt.id)).filter((t) => t.source !== "corrected");
  const shown = transcripts.find((t) => t.source === displaySource(transcripts));
  const guard = checkCorrection(normalize(shown?.text ?? ""), refTokens);

  // Each correction is judged afresh: an honest edit after a 422 warning must not keep the rewrite flag,
  // and a rejected 422 must not write a flag onto an earlier saved correction if the user backs out and reloads.
  const flags = new Set(attempt.flags.filter((f) => f !== "rewrite_confirmed" && f !== "rewrite_suspected"));
  if (guard.suspected) {
    flags.add("rewrite_suspected");
    if (!body.confirmRewrite) {
      throw new ApiError(
        422,
        "rewrite_suspected",
        "This looks like a rewritten answer, not fixed mishearings. Correct only misheard words, or confirm that you said this text.",
        guardView(guard),
      );
    }
    flags.add("rewrite_confirmed");
  }

  const question = questionById(attempt.questionId) as Question;
  const alignments = measure(refTokens, transcripts, question, attempt.userTerms);
  await db.saveCorrection(attempt.id, { source: "corrected", text: body.correctedText, words: [], latencyMs: null }, alignments, [...flags]);
  return { alignments: alignmentsView(alignments), missedTerms: missedView(alignments), flags: [...flags], guard: guardView(guard) };
}

/** WER, per-word ops and missed keywords for every machine transcript against the corrected text. */
export function measure(refTokens: string[], transcripts: Transcript[], question: Question, userTerms: UserTerm[]): Alignment[] {
  const keywords = collectKeywords(question.keyTerms, userTerms, refTokens);
  // Database rows come back in any order; sorting keeps reports identical for identical input.
  return transcripts
    .filter((t) => t.source !== "corrected")
    .sort((a, b) => a.source.localeCompare(b.source))
    .map((t) => {
      const ops = align(refTokens, normalize(t.text));
      return {
        source: t.source as MachineSource,
        ...werStats(ops, refTokens.length),
        ops,
        missedTerms: findMissedTerms(keywords, refTokens, ops),
        ruleVersion: ALIGN_VERSION,
      };
    });
}

// ---------------------------------------------------------------- steps 5-6: grade and report

/** Runs `fn` over `items`, `limit` at a time. The first failure stops new work and signals `stop` to running items. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T, stop: AbortSignal) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  const stop = new AbortController();
  let next = 0;
  const worker = async () => {
    while (!stop.signal.aborted && next < items.length) {
      const k = next++;
      try {
        out[k] = await fn(items[k], stop.signal);
      } catch (e) {
        stop.abort();
        throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

type GradeRun = { budget: AbortSignal; deadline: number; stop: AbortSignal };

/** One grader call. A 429 is waited out on the same model while the wait leaves enough of the grading budget. */
async function callGrader(input: Parameters<typeof chatGroq>[0], run: GradeRun) {
  for (;;) {
    try {
      return await chatGroq(input, AbortSignal.any([run.budget, AbortSignal.timeout(GRADER_CALL_TIMEOUT_MS)]));
    } catch (e) {
      const waitMs = e instanceof ProviderError && e.status === 429 && e.retryAfterSec ? e.retryAfterSec * 1000 : Infinity;
      if (Date.now() + waitMs + MIN_GRADING_MS > run.deadline) throw e;
      log("info", "grader_wait", { provider: graderProvider(input.model), seed: input.seed, wait_ms: waitMs });
      const cut = AbortSignal.any([run.budget, run.stop]);
      await sleep(waitMs, cut);
      if (cut.aborted) throw e;
    }
  }
}

async function gradeOnce(model: string, question: Question, text: string, seed: number, run: GradeRun): Promise<GraderScores> {
  const cacheKey = sha256Hex(JSON.stringify([model, GRADER_VERSION, question.id, text, seed]));
  const cached = await db.getGraderCache(cacheKey, new Date(Date.now() - GRADER_CACHE_MS).toISOString());
  if (cached) return cached;

  for (let tryNo = 1; tryNo <= 2; tryNo++) {
    let content: string | null = null;
    try {
      const res = await callGrader(
        { model, messages: buildGraderMessages(question, text), seed, temperature: GRADER_TEMPERATURE, jsonSchema: GRADER_JSON_SCHEMA },
        run,
      );
      await Promise.all([recordUsage(graderProvider(model), "requests", 1), recordUsage(graderProvider(model), "tokens", res.totalTokens)]);
      log("info", "grader_call", { provider: graderProvider(model), seed, tokens: res.totalTokens });
      content = res.content;
    } catch (e) {
      // A 400 here is the provider rejecting malformed JSON output; it gets the same single retry as a bad parse.
      if (!(e instanceof ProviderError)) throw e;
      if (e.status !== 400) {
        const limited = e.status === 429;
        if (limited) noteGraderCooldown(model, e.retryAfterSec ?? 15);
        throw new ApiError(
          limited ? 429 : 502,
          limited ? "rate_limited" : "grader_unavailable",
          limited ? "The grader is busy. Try again shortly." : "The grader is unavailable right now. Try again shortly.",
          { reason: e.reason },
          limited ? (e.retryAfterSec ?? 30) : undefined,
        );
      }
    }
    const scores = content === null ? null : parseGraderOutput(content);
    if (scores) {
      await db.putGraderCache(cacheKey, scores);
      return scores;
    }
    log("warn", "grader_invalid_output", { seed, try: tryNo });
  }
  throw new ApiError(502, "grader_invalid_output", "The grader returned an invalid result twice. Please try again.");
}

const runView = (g: Grade) => ({
  run: g.run,
  seed: g.seed,
  total: g.total,
  scores: { relevance: g.scores.relevance, structure: g.scores.structure, specificity: g.scores.specificity, clarity: g.scores.clarity },
  reason: g.scores.reason,
});

export type GradeOptions = { company?: string; position?: string; interviewDate?: string };

/** Pure report assembly (gap-v1, tips-v2, email-v2). Used by grading and by the sample report. */
export function assembleReport(input: {
  attempt: Pick<Attempt, "id" | "questionId" | "audioSeconds" | "flags"> & { parentAttemptId?: string | null };
  transcripts: Transcript[];
  alignments: Alignment[];
  heardSource: MachineSource;
  runs: Record<"true" | "heard", Grade[]>;
  graderModel: string;
  mode: Mode;
  email: GradeOptions;
}): Report {
  const { attempt, alignments, runs } = input;
  const heard = alignments.find((a) => a.source === input.heardSource) as Alignment;
  const trueTotals = runs.true.map((g) => g.total);
  const heardTotals = runs.heard.map((g) => g.total);
  const gap = judgeGap(trueTotals, heardTotals);
  const missed = missedView(alignments);
  const serverMissed = missed.filter((m) => m.source !== "web_speech");
  const engineA = alignments.find((a) => a.source === "engine_a");
  const wordsA = input.transcripts.find((t) => t.source === "engine_a")?.words ?? [];

  return {
    attemptId: attempt.id,
    questionId: attempt.questionId,
    status: "graded",
    audioSeconds: attempt.audioSeconds,
    wer: Object.fromEntries(alignments.map((a) => [a.source, round4(a.wer)])),
    heardSource: heard.source,
    scores: { true: trueTotals, heard: heardTotals },
    median: { true: gap.medianTrue, heard: gap.medianHeard },
    range: gap.range,
    gap: gap.gap,
    verdict: gap.verdict,
    missedTerms: missed,
    alignments: alignmentsView(alignments),
    runs: { true: runs.true.map(runView), heard: runs.heard.map(runView) },
    tips: selectTips({
      missed: serverMissed,
      verdict: gap.verdict,
      heardWer: heard.wer,
      fastErrorCluster: engineA ? errorsClusterInFastSpeech(heard.n, heard.ops, engineA.ops, wordsA) : false,
    }),
    emailTemplate: buildEmail({
      ...input.email,
      heardWer: heard.wer,
      missedTerms: [...new Set(serverMissed.filter((m) => m.source === heard.source).map((m) => m.term))],
    }),
    graderModel: input.graderModel,
    runsPerVersion: runs.true.length === 2 ? 2 : 3,
    flags: attempt.flags,
    mode: input.mode,
    ruleVersions: RULE_VERSIONS,
    parentAttemptId: attempt.parentAttemptId ?? null,
  };
}

/** Worst server engine by WER; it becomes the "heard" version that gets graded. Ties go to engine_a. */
export const pickHeard = (alignments: Alignment[]) =>
  alignments
    .filter((a) => a.source !== "web_speech")
    .sort((a, b) => a.source.localeCompare(b.source))
    .reduce((worst, a) => (a.wer > worst.wer ? a : worst));

/** Grades the corrected text and the worst engine transcript with one model, same rubric and seeds. */
export async function gradeAttempt(session: Session, attemptId: string, opts: GradeOptions): Promise<Report> {
  const attempt = await loadAttempt(session, attemptId);
  if (attempt.status === "graded") return storedReport(attempt);
  if (attempt.status !== "corrected" && attempt.status !== "grading") throw invalidState(attempt.status, "corrected");

  const started = Date.now();
  const deadline = started + GRADING_BUDGET_MS;
  const usage = await loadUsage();
  const mode = computeMode(usage);
  let pick = pickGraderModel(usage);
  // A cooldown that ends soon is waited out here instead of answering 429; the wait counts against the budget.
  if (!("model" in pick) && !pick.exhausted && Date.now() + pick.retryAfterSec * 1000 + MIN_GRADING_MS <= deadline) {
    log("info", "grader_wait", { wait_ms: pick.retryAfterSec * 1000 });
    await sleep(pick.retryAfterSec * 1000);
    pick = pickGraderModel(usage);
  }
  if (!("model" in pick)) {
    throw pick.exhausted
      ? new ApiError(429, "budget_exhausted", "Today's grading budget is used up. The sample report is still available.", {}, pick.retryAfterSec)
      : new ApiError(429, "rate_limited", "The grader is busy. Try again shortly.", {}, pick.retryAfterSec);
  }
  if (!(await db.claimGrading(attempt.id, new Date(Date.now() - GRADING_STALE_MS).toISOString()))) {
    throw new ApiError(409, "grading_in_progress", "This attempt is already being graded.");
  }

  try {
    const [transcripts, alignments] = await Promise.all([db.getTranscripts(attempt.id), db.getAlignments(attempt.id)]);
    const corrected = transcripts.find((t) => t.source === "corrected");
    if (!corrected || !alignments.some((a) => a.source !== "web_speech")) throw invalidState(attempt.status, "corrected");

    const heard = pickHeard(alignments);
    const heardText = transcripts.find((t) => t.source === heard.source)?.text ?? "";
    const question = questionById(attempt.questionId) as Question;
    const seeds = GRADER_SEEDS.slice(0, mode.runsPerVersion);
    // With a perfect transcript the two versions are the same text, so the heard runs reuse the true runs.
    const sameText = heard.wer === 0;
    const jobs = seeds.flatMap((seed) => [
      { version: "true" as const, seed, text: corrected.text },
      ...(sameText ? [] : [{ version: "heard" as const, seed, text: heardText }]),
    ]);
    const budget = AbortSignal.timeout(Math.max(0, deadline - Date.now()));
    let activeModel = pick.model;
    const runOn = (model: string) =>
      pool(jobs, GRADER_MAX_PARALLEL, (j, stop) => gradeOnce(model, question, j.text, j.seed, { budget, deadline, stop }));
    let scores: GraderScores[];
    try {
      scores = await runOn(activeModel);
    } catch (e) {
      // A rate limit the budget cannot wait out restarts the whole attempt cleanly on the fallback model
      // (strictly one model per attempt, never mixed) while enough budget remains.
      const isRateLimited = e instanceof ApiError && e.code === "rate_limited";
      if (isRateLimited && deadline - Date.now() > MIN_GRADING_MS) {
        const nextPick = pickGraderModel(usage);
        if ("model" in nextPick && nextPick.model !== activeModel) {
          log("warn", "grader_fallback_on_429", { from: activeModel, to: nextPick.model });
          activeModel = nextPick.model;
          scores = await runOn(activeModel);
        } else {
          throw e;
        }
      } else {
        throw e;
      }
    }

    const runs: Record<"true" | "heard", Grade[]> = { true: [], heard: [] };
    jobs.forEach((j, k) =>
      runs[j.version].push({
        version: j.version,
        run: runs[j.version].length + 1,
        seed: j.seed,
        model: activeModel,
        scores: scores[k],
        total: totalOf(scores[k]),
        promptVersion: GRADER_VERSION,
      }),
    );
    if (sameText) runs.heard = runs.true.map((g) => ({ ...g, version: "heard" }));

    const report = assembleReport({
      attempt: { ...attempt, flags: sameText ? [...attempt.flags, "heard_matches_corrected"] : attempt.flags },
      transcripts,
      alignments,
      heardSource: heard.source,
      runs,
      graderModel: activeModel,
      mode: mode.mode,
      email: opts,
    });
    const gradeMs = Date.now() - started;
    await db.saveGrading(
      attempt.id,
      [...runs.true, ...runs.heard],
      {
        medianTrue: report.median.true,
        medianHeard: report.median.heard,
        gap: report.gap,
        verdict: report.verdict,
        tips: report.tips,
        ruleVersions: RULE_VERSIONS,
        report,
        gradeMs,
      },
      activeModel,
    );
    log("info", "attempt_graded", { model: activeModel, verdict: report.verdict, latency_ms: gradeMs });
    return report;
  } catch (e) {
    await db.updateAttempt(attempt.id, { status: "corrected" }).catch(() => {});
    throw e;
  }
}

// ---------------------------------------------------------------- read and compare

export async function attemptView(session: Session, attemptId: string) {
  const attempt = await loadAttempt(session, attemptId);
  if (attempt.status === "graded") return storedReport(attempt);
  const [transcripts, alignments] = await Promise.all([db.getTranscripts(attempt.id), db.getAlignments(attempt.id)]);
  return {
    attemptId: attempt.id,
    questionId: attempt.questionId,
    status: attempt.status,
    audioSeconds: attempt.audioSeconds,
    flags: attempt.flags,
    displaySource: displaySource(transcripts),
    transcripts: transcriptsView(transcripts),
    ...(alignments.length ? { alignments: alignmentsView(alignments), missedTerms: missedView(alignments) } : {}),
    parentAttemptId: attempt.parentAttemptId,
  };
}

/** The session's recent attempts, newest first, for the history list. */
export const listSessionAttempts = (session: Session) => db.listAttempts(session.id, 20);

const refTokensOf = (r: Report) => (Object.values(r.alignments)[0]?.ops ?? []).flatMap((o) => (o.ref === undefined ? [] : [o.ref]));
const serverMissedTerms = (r: Report) => new Set(r.missedTerms.filter((m) => m.source !== "web_speech").map((m) => m.term));

/** Re-recording vs its parent: WER change per engine, gap change, and terms that are now heard correctly. */
export async function compareAttempt(session: Session, attemptId: string) {
  const attempt = await loadAttempt(session, attemptId);
  if (!attempt.parentAttemptId) throw new ApiError(409, "no_parent", "This attempt is not a re-recording.");
  const parent = await db.getAttempt(session.id, attempt.parentAttemptId);
  if (!parent) throw new ApiError(404, "not_found", "Parent attempt not found.");
  if (attempt.status !== "graded" || parent.status !== "graded") {
    throw new ApiError(409, "not_graded", "Both attempts must be graded before they can be compared.");
  }
  const [now, before] = await Promise.all([storedReport(attempt), storedReport(parent)]);
  const deltaWer: Partial<Record<MachineSource, number>> = {};
  for (const source of Object.keys(now.wer) as MachineSource[]) {
    const prev = before.wer[source];
    const cur = now.wer[source];
    if (prev !== undefined && cur !== undefined) deltaWer[source] = round4(cur - prev);
  }
  const nowRef = refTokensOf(now);
  const nowMissed = serverMissedTerms(now);
  const newlyCaughtTerms = [...serverMissedTerms(before)].filter(
    (term) => !nowMissed.has(term) && occurrences(nowRef, term.split(" ")).length > 0,
  );
  return { parentId: parent.id, deltaWer, deltaGap: now.gap - before.gap, newlyCaughtTerms };
}
