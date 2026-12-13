import { attemptView } from "@/lib/attempts";
import { requireSession } from "@/lib/auth";
import { handler, parseId } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** Full report once graded; before that, the transcripts and (after correction) the alignments. */
export const GET = handler("attempts.get", async (req, { params }: Ctx) => {
  const session = await requireSession(req);
  return Response.json(await attemptView(session, parseId((await params).id)));
});
