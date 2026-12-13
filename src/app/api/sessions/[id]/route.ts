import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ApiError, handler, parseId } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** Deletes the session and, by cascade, every attempt, transcript, alignment, grade and result. */
export const DELETE = handler("sessions.delete", async (req, { params }: Ctx) => {
  const session = await requireSession(req);
  const id = parseId((await params).id);
  if (id !== session.id || !(await db.deleteSession(id))) throw new ApiError(404, "not_found", "Not found.");
  return new Response(null, { status: 204 });
});
