import { z } from "zod";
import { env } from "../env";
import type { TimedWord } from "../tips";
import { callProvider, ProviderError } from "./call";

const timedWord = z.object({ word: z.string(), start: z.number(), end: z.number() });
const response = z.object({ result: z.object({ text: z.string(), words: z.array(timedWord).optional() }) });

/**
 * Engine B: Cloudflare Workers AI whisper over REST.
 * shortcut: raw WAV body fits @cf/openai/whisper only; @cf/openai/whisper-large-v3-turbo wants JSON
 * with base64 audio, so switching ENGINE_B_MODEL to it needs a body change here.
 */
export async function transcribeCloudflare(audio: ArrayBuffer, signal: AbortSignal): Promise<{ text: string; words: TimedWord[] }> {
  const account = env.cloudflareAccountId();
  const token = env.cloudflareToken();
  const model = env.engineBModel();
  const res = await callProvider(
    "cloudflare_whisper",
    (s) =>
      fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${model}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" },
        body: audio,
        signal: s,
      }),
    signal,
  );
  const parsed = response.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new ProviderError("cloudflare_whisper", res.status, "bad_response");
  return { text: parsed.data.result.text.trim(), words: parsed.data.result.words ?? [] };
}
