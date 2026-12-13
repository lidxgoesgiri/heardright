import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
    public retryAfterSec?: number,
  ) {
    super(message);
  }
}

type LogValue = string | number | boolean | null | undefined;
type RequestStore = { requestId: string; attemptId?: string };
const requestStore = new AsyncLocalStorage<RequestStore>();

/** Structured log line. Values are primitives only, so transcripts, audio or keys cannot slip in as objects. */
export function log(level: "info" | "warn" | "error", event: string, fields: Record<string, LogValue> = {}) {
  const store = requestStore.getStore();
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    request_id: store?.requestId,
    attemptId: store?.attemptId,
    ...fields,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function setLogAttempt(attemptId: string) {
  const store = requestStore.getStore();
  if (store) store.attemptId = attemptId;
}

export function errorResponse(e: ApiError, requestId: string) {
  const headers: Record<string, string> = { "x-request-id": requestId };
  if (e.retryAfterSec !== undefined) headers["Retry-After"] = String(Math.max(1, Math.ceil(e.retryAfterSec)));
  return Response.json(
    {
      error: {
        code: e.code,
        message: e.message,
        details: e.details,
        ...(e.retryAfterSec !== undefined ? { retryAfterSec: Math.max(1, Math.ceil(e.retryAfterSec)) } : {}),
      },
    },
    { status: e.status, headers },
  );
}

/** Wraps a route handler: request id, one log line per request, and the single error shape. */
export function handler<C>(route: string, fn: (req: Request, ctx: C) => Promise<Response>) {
  return (req: Request, ctx: C) => {
    const requestId = crypto.randomUUID();
    return requestStore.run({ requestId }, async () => {
      const started = Date.now();
      try {
        const res = await fn(req, ctx);
        res.headers.set("x-request-id", requestId);
        log("info", "request", { route, status: res.status, latency_ms: Date.now() - started });
        return res;
      } catch (e) {
        if (e instanceof ApiError) {
          log(e.status >= 500 ? "error" : "warn", "request", { route, status: e.status, code: e.code, latency_ms: Date.now() - started });
          return errorResponse(e, requestId);
        }
        log("error", "unhandled", { route, message: e instanceof Error ? e.message.slice(0, 200) : "unknown", latency_ms: Date.now() - started });
        return errorResponse(new ApiError(500, "internal_error", "Unexpected server error."), requestId);
      }
    });
  };
}

/** Reads and validates a JSON body. With `optional`, an empty body parses as {}. */
export async function readJson<T>(req: Request, schema: z.ZodType<T>, opts: { optional?: boolean } = {}): Promise<T> {
  const text = await req.text();
  let body: unknown = {};
  if (text.trim() || !opts.optional) {
    if (!req.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      throw new ApiError(415, "unsupported_media_type", "Send the body as JSON with Content-Type: application/json.");
    }
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError(400, "invalid_json", "Request body is not valid JSON.");
    }
  }
  return parseOr400(schema, body);
}

export function parseOr400<T>(schema: z.ZodType<T>, value: unknown, message = "Request failed validation."): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, "invalid_request", message, { issues: z.flattenError(parsed.error) });
  return parsed.data;
}

const uuid = z.uuid();
/** Unknown or malformed ids are simply "not found", never a database error. */
export function parseId(id: string): string {
  if (!uuid.safeParse(id).success) throw new ApiError(404, "not_found", "Not found.");
  return id;
}

export const secondsUntilUtcMidnight = (now = Date.now()) => {
  const d = new Date(now);
  return Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now) / 1000);
};
