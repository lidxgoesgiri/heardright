import { applyCorrection } from "@/lib/attempts";
import { requireSession } from "@/lib/auth";
import { handler, parseId, readJson } from "@/lib/http";
import { correctionBody } from "@/lib/schemas";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handler("attempts.correct", async (req, { params }: Ctx) => {
  const session = await requireSession(req);
  const id = parseId((await params).id);
  const body = await readJson(req, correctionBody);
  return Response.json(await applyCorrection(session, id, body));
});
