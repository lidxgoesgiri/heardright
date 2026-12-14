import { z } from "zod";

// Request bodies

export const createSessionBody = z.strictObject({ consentResearch: z.boolean() });

export const correctionBody = z.strictObject({
  correctedText: z.string().trim().min(1).max(2000),
  confirmRewrite: z.boolean().optional(),
});

export const gradeBody = z.strictObject({
  company: z.string().max(80).optional(),
  position: z.string().max(80).optional(),
  interviewDate: z.string().max(40).optional(),
});

export const attemptFields = z.object({
  questionId: z.string().min(1).max(20),
  parentAttemptId: z.uuid().optional(),
  webSpeechText: z.string().trim().max(2000).optional(),
});

const termText = z.string().trim().min(1).max(40);
export const userTermsSchema = z
  .array(
    z.union([
      termText.transform((term) => ({ term, kind: "term" as const })),
      z.strictObject({ term: termText, kind: z.enum(["term", "name"]) }),
    ]),
  )
  .max(10);

// Responses (contract tests and the demo fixture are checked against these)

export const machineSource = z.enum(["engine_a", "engine_b", "web_speech"]);
export const modeSchema = z.enum(["normal", "saver", "closed"]);
const timedWord = z.object({ word: z.string(), start: z.number(), end: z.number() });
const alignOp = z.object({
  op: z.enum(["match", "sub", "del", "ins"]),
  ref: z.string().optional(),
  hyp: z.string().optional(),
  refIndex: z.number().int().optional(),
  hypIndex: z.number().int().optional(),
});
const missedTerm = z.object({
  term: z.string(),
  kind: z.enum(["term", "name", "number"]),
  heardAs: z.string(),
  source: machineSource,
});
const alignmentView = z.object({
  wer: z.number().min(0),
  s: z.number().int(),
  d: z.number().int(),
  i: z.number().int(),
  n: z.number().int(),
  ops: z.array(alignOp),
});
const transcriptView = z.object({ text: z.string(), words: z.array(timedWord), latencyMs: z.number().int().nullable() });
const guardView = z.object({
  reasons: z.array(z.enum(["edit_ratio", "insert_run", "length_change"])),
  editRatio: z.number(),
  maxInsertRun: z.number().int(),
  lengthChange: z.number(),
});
const tip = z.object({
  id: z.enum(["T1", "T2", "T3", "T4", "T5", "T6"]),
  id_ID: z.string(),
  en: z.string(),
  terms: z.array(z.string()).optional(),
});
const gradeRun = z.object({
  run: z.number().int().min(1),
  seed: z.number().int(),
  total: z.number().int().min(0).max(10),
  scores: z.object({
    relevance: z.number().int().min(0).max(3),
    structure: z.number().int().min(0).max(3),
    specificity: z.number().int().min(0).max(2),
    clarity: z.number().int().min(0).max(2),
  }),
  reason: z.string().max(160),
});

export const sessionCreatedSchema = z.object({ sessionId: z.uuid(), token: z.string().length(43) });

export const questionsSchema = z.array(z.object({ id: z.string(), text: z.string(), category: z.string() }));

export const attemptCreatedSchema = z.object({
  attemptId: z.uuid(),
  questionId: z.string(),
  audioSeconds: z.number(),
  transcripts: z.partialRecord(machineSource, transcriptView),
  displaySource: machineSource,
  flags: z.array(z.string()),
  mode: modeSchema,
});

export const correctionResultSchema = z.object({
  alignments: z.partialRecord(machineSource, alignmentView),
  missedTerms: z.array(missedTerm),
  flags: z.array(z.string()),
  guard: guardView,
});

const verdictSchema = z.enum(["meaningful", "not_meaningful", "reversed"]);

export const reportSchema = z.object({
  attemptId: z.string(),
  questionId: z.string(),
  status: z.literal("graded"),
  audioSeconds: z.number(),
  wer: z.partialRecord(machineSource, z.number().min(0)),
  heardSource: machineSource,
  scores: z.object({ true: z.array(z.number().int()), heard: z.array(z.number().int()) }),
  median: z.object({ true: z.number(), heard: z.number() }),
  range: z.object({ true: z.tuple([z.number(), z.number()]), heard: z.tuple([z.number(), z.number()]) }),
  gap: z.number(),
  verdict: verdictSchema,
  missedTerms: z.array(missedTerm),
  alignments: z.partialRecord(machineSource, alignmentView),
  runs: z.object({ true: z.array(gradeRun), heard: z.array(gradeRun) }),
  tips: z.array(tip).max(3),
  emailTemplate: z.object({ subject: z.string(), body: z.string() }),
  graderModel: z.string(),
  runsPerVersion: z.union([z.literal(2), z.literal(3)]),
  flags: z.array(z.string()),
  mode: modeSchema,
  ruleVersions: z.object({
    norm: z.string(),
    align: z.string(),
    guard: z.string(),
    grader: z.string(),
    gap: z.string(),
    tips: z.string(),
    email: z.string(),
  }),
  sample: z.object({ label: z.string(), note: z.string() }).optional(),
  // The attempt this one re-records; a reloaded or shared report can still offer the comparison.
  parentAttemptId: z.uuid().nullable().optional(),
});
export type Report = z.infer<typeof reportSchema>;

export const attemptPendingSchema = z.object({
  attemptId: z.uuid(),
  questionId: z.string(),
  status: z.enum(["transcribed", "corrected", "grading"]),
  audioSeconds: z.number(),
  flags: z.array(z.string()),
  displaySource: machineSource,
  transcripts: z.partialRecord(z.enum(["engine_a", "engine_b", "web_speech", "corrected"]), transcriptView),
  alignments: z.partialRecord(machineSource, alignmentView).optional(),
  missedTerms: z.array(missedTerm).optional(),
  parentAttemptId: z.uuid().nullable().optional(),
});

export const attemptSummarySchema = z.object({
  attemptId: z.uuid(),
  questionId: z.string(),
  parentAttemptId: z.uuid().nullable(),
  status: z.enum(["transcribed", "corrected", "grading", "graded"]),
  verdict: verdictSchema.optional(),
  gap: z.number().optional(),
  createdAt: z.string(),
});
export type AttemptSummary = z.infer<typeof attemptSummarySchema>;

export const sessionAttemptsSchema = z.object({ attempts: z.array(attemptSummarySchema) });

export const compareSchema = z.object({
  parentId: z.uuid(),
  deltaWer: z.partialRecord(machineSource, z.number()),
  deltaGap: z.number(),
  newlyCaughtTerms: z.array(z.string()),
});

export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()),
    retryAfterSec: z.number().int().positive().optional(),
  }),
});
