import { z } from "zod";
import fixture from "@/data/demo-attempt.json";
import { assembleReport, measure, pickHeard } from "./attempts";
import type { Grade, MachineSource } from "./db";
import { GRADER_SEEDS, GRADER_VERSION, graderOutputSchema, totalOf } from "./grader";
import { questionById, type Question } from "./questions";
import type { Report } from "./schemas";
import { normalize } from "./text/normalize";

// The fixture is swapped by hand for a real team recording, so it is validated, not trusted.
const fixtureSchema = z.object({
  label: z.string(),
  note: z.string(),
  attemptId: z.string(),
  questionId: z.string(),
  audioSeconds: z.number(),
  userTerms: z.array(z.object({ term: z.string(), kind: z.enum(["term", "name"]) })),
  corrected: z.string(),
  transcripts: z.partialRecord(z.enum(["engine_a", "engine_b", "web_speech"]), z.string()),
  graderModel: z.string(),
  grades: z.object({ true: z.array(graderOutputSchema).min(2).max(3), heard: z.array(graderOutputSchema).min(2).max(3) }),
});

/** FR-14: the labelled sample report, built with the same rules as a real one. No quota is used. */
export function buildSampleReport(): Report {
  const d = fixtureSchema.parse(fixture);
  const question = questionById(d.questionId) as Question;
  const transcripts = Object.entries(d.transcripts).map(([source, text]) => ({
    source: source as MachineSource,
    text,
    words: [],
    latencyMs: null,
  }));
  const alignments = measure(normalize(d.corrected), transcripts, question, d.userTerms);
  const grade = (version: "true" | "heard") =>
    d.grades[version].map(
      (scores, k): Grade => ({
        version,
        run: k + 1,
        seed: GRADER_SEEDS[k],
        model: d.graderModel,
        scores,
        total: totalOf(scores),
        promptVersion: GRADER_VERSION,
      }),
    );
  const report = assembleReport({
    attempt: { id: d.attemptId, questionId: d.questionId, audioSeconds: d.audioSeconds, flags: ["sample"] },
    transcripts,
    alignments,
    heardSource: pickHeard(alignments).source,
    runs: { true: grade("true"), heard: grade("heard") },
    graderModel: d.graderModel,
    mode: "normal",
    email: {},
  });
  return { ...report, sample: { label: d.label, note: d.note } };
}
