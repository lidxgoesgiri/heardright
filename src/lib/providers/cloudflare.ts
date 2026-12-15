import { z } from "zod";
import { env } from "../env";
import type { TimedWord } from "../tips";
import { callProvider, ProviderError } from "./call";

const timedWord = z.object({ word: z.string(), start: z.number(), end: z.number() });
const response = z.object({ result: z.object({ text: z.string(), words: z.array(timedWord).optional() }) });

/** The older model takes the raw WAV body and has no language option. */
const LEGACY_MODEL = "@cf/openai/whisper";

/**
 * Engine B: Cloudflare Workers AI whisper over REST.
 * whisper-large-v3-turbo gets base64 audio plus an English hint, voice-activity filtering and no
 * conditioning on earlier text: without them, real answers drifted into Indonesian and looped on one word.
 */
export async function transcribeCloudflare(audio: ArrayBuffer, signal: AbortSignal): Promise<{ text: string; words: TimedWord[] }> {
  const account = env.cloudflareAccountId();
  const token = env.cloudflareToken();
  const model = env.engineBModel();
  const legacy = model === LEGACY_MODEL;
  const body = legacy
    ? audio
    : JSON.stringify({ audio: Buffer.from(audio).toString("base64"), language: "en", vad_filter: true, condition_on_previous_text: false });
  const res = await callProvider(
    "cloudflare_whisper",
    (s) =>
      fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${model}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": legacy ? "application/octet-stream" : "application/json" },
        body,
        signal: s,
      }),
    signal,
  );
  const parsed = response.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new ProviderError("cloudflare_whisper", res.status, "bad_response");
  return { text: parsed.data.result.text.trim(), words: parsed.data.result.words ?? [] };
}
