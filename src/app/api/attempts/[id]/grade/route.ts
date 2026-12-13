import { gradeAttempt } from "@/lib/attempts";
import { requireSession } from "@/lib/auth";
import { handler, parseId, readJson } from "@/lib/http";
import { gradeBody } from "@/lib/schemas";

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

/** Body is optional: company, position and interviewDate only fill the email template. Repeats return the stored report. */
export const POST = handler("attempts.grade", async (req, { params }: Ctx) => {
  const session = await requireSession(req);
  const id = parseId((await params).id);
  const opts = await readJson(req, gradeBody, { optional: true });
  return Response.json(await gradeAttempt(session, id, opts));
});
