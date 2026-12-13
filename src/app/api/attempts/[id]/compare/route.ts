import { compareAttempt } from "@/lib/attempts";
import { requireSession } from "@/lib/auth";
import { handler, parseId } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler("attempts.compare", async (req, { params }: Ctx) => {
  const session = await requireSession(req);
  return Response.json(await compareAttempt(session, parseId((await params).id)));
});
