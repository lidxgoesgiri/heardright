import { z } from "zod";
import { env } from "../env";
import type { TimedWord } from "../tips";
import { callProvider, parseDurationSec, ProviderError } from "./call";

const GROQ_API = "https://api.groq.com/openai/v1";
const timedWord = z.object({ word: z.string(), start: z.number(), end: z.number() });
const transcription = z.object({ text: z.string(), words: z.array(timedWord).optional() });
const chatCompletion = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({ total_tokens: z.number() }).optional(),
});

export const graderProvider = (model: string) => `groq_llm:${model}`;

/** Engine A: Groq whisper with word timestamps. */
export async function transcribeGroq(audio: ArrayBuffer, signal: AbortSignal): Promise<{ text: string; words: TimedWord[] }> {
  const key = env.groqKey();
  const model = env.engineAModel();
  const res = await callProvider(
    "groq_whisper",
    (s) => {
      const form = new FormData();
      form.set("file", new Blob([audio], { type: "audio/wav" }), "answer.wav");
      form.set("model", model);
      form.set("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      form.set("language", "en");
      form.set("temperature", "0");
      return fetch(`${GROQ_API}/audio/transcriptions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: form,
        signal: s,
      });
    },
    signal,
  );
  const parsed = transcription.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new ProviderError("groq_whisper", res.status, "bad_response");
  return { text: parsed.data.text.trim(), words: parsed.data.words ?? [] };
}

export type ChatResult = { content: string; totalTokens: number; remainingTokens?: number; resetTokensSec?: number };

/** One grader call. Reasoning stays out of the content so only the JSON answer comes back. */
export async function chatGroq(
  input: {
    model: string;
    messages: { role: "system" | "user"; content: string }[];
    seed: number;
    temperature: number;
    jsonSchema: Record<string, unknown>;
  },
  signal: AbortSignal,
): Promise<ChatResult> {
  const key = env.groqKey();
  const gptOss = input.model.startsWith("openai/gpt-oss");
  const res = await callProvider(
    graderProvider(input.model),
    (s) =>
      fetch(`${GROQ_API}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: input.model,
          messages: input.messages,
          temperature: input.temperature,
          seed: input.seed,
          max_completion_tokens: 1200,
          reasoning_effort: "low",
          ...(gptOss ? { include_reasoning: false } : { reasoning_format: "hidden" }),
          response_format: { type: "json_schema", json_schema: { name: "interview_grade", schema: input.jsonSchema } },
        }),
        signal: s,
      }),
    signal,
    { maxRetryWaitSec: 12, maxRetries: 2 },
  );
  const remaining = res.headers.get("x-ratelimit-remaining-tokens");
  const parsed = chatCompletion.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new ProviderError(graderProvider(input.model), res.status, "bad_response");
  return {
    content: parsed.data.choices[0].message.content ?? "",
    totalTokens: parsed.data.usage?.total_tokens ?? 0,
    remainingTokens: remaining === null || remaining === "" ? undefined : Number(remaining),
    resetTokensSec: parseDurationSec(res.headers.get("x-ratelimit-reset-tokens")),
  };
}
