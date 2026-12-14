import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ApiError, handler, parseId, readJson } from "@/lib/http";
import { createSessionBody } from "@/lib/schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Changes research consent for the whole session, so earlier attempts follow the new choice too. */
export const PATCH = handler("sessions.consent", async (req, { params }: Ctx) => {
  const session = await requireSession(req);
  const id = parseId((await params).id);
  if (id !== session.id) throw new ApiError(404, "not_found", "Not found.");
  const { consentResearch } = await readJson(req, createSessionBody);
  await db.updateSessionConsent(id, consentResearch);
  return Response.json({ sessionId: id, consentResearch }, { headers: { "Cache-Control": "no-store" } });
});

/** Deletes the session and, by cascade, every attempt, transcript, alignment, grade and result. */
export const DELETE = handler("sessions.delete", async (req, { params }: Ctx) => {
  const session = await requireSession(req);
  const id = parseId((await params).id);
  if (id !== session.id || !(await db.deleteSession(id))) throw new ApiError(404, "not_found", "Not found.");
  return new Response(null, { status: 204 });
});
