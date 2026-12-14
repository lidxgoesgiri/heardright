import { createAttempt, listSessionAttempts } from "@/lib/attempts";
import { clientIpHash, requireSession } from "@/lib/auth";
import { ApiError, handler, parseOr400 } from "@/lib/http";
import { attemptFields, userTermsSchema } from "@/lib/schemas";
import { MAX_AUDIO_BYTES } from "@/lib/wav";

export const maxDuration = 60;

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" && value.trim() ? value : undefined;
};

function parseUserTerms(raw: string | undefined) {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new ApiError(400, "invalid_request", "userTerms must be a JSON array.");
  }
  return parseOr400(userTermsSchema, value, "userTerms must hold at most 10 terms of up to 40 characters.");
}

export const POST = handler("attempts.create", async (req) => {
  const session = await requireSession(req);
  // Reject oversized uploads before buffering them (multipart overhead allowance on top of the 4 MB cap).
  if (Number(req.headers.get("content-length") ?? 0) > MAX_AUDIO_BYTES + 64 * 1024) {
    throw new ApiError(413, "audio_too_large", "Audio must be 4 MB or smaller.");
  }
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    throw new ApiError(415, "unsupported_media_type", "Send the recording as multipart/form-data.");
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, "invalid_request", "Could not read the multipart form.");
  }
  const audio = form.get("audio");
  if (!(audio instanceof File)) throw new ApiError(400, "invalid_request", "Field 'audio' must be a WAV file.");
  if (audio.size > MAX_AUDIO_BYTES) throw new ApiError(413, "audio_too_large", "Audio must be 4 MB or smaller.");

  const fields = parseOr400(attemptFields, {
    questionId: field(form, "questionId"),
    parentAttemptId: field(form, "parentAttemptId"),
    webSpeechText: field(form, "webSpeechText"),
  });
  const idempotencyKey = req.headers.get("idempotency-key")?.trim() || undefined;
  if (idempotencyKey && !/^[\w-]{8,64}$/.test(idempotencyKey)) {
    throw new ApiError(400, "invalid_request", "Idempotency-Key must be 8-64 letters, digits, '-' or '_'.");
  }

  const created = await createAttempt({
    session,
    ipHash: clientIpHash(req),
    ...fields,
    userTerms: parseUserTerms(field(form, "userTerms")),
    idempotencyKey,
    audio: await audio.arrayBuffer(),
  });
  return Response.json(created, { status: 201 });
});

/** The caller's own recent attempts, newest first (history list). Never cached: it changes with every new attempt. */
export const GET = handler("attempts.list", async (req) => {
  const session = await requireSession(req);
  return Response.json({ attempts: await listSessionAttempts(session) }, { headers: { "Cache-Control": "no-store" } });
});
