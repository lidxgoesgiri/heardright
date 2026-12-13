import { clientIpHash, enforceRateLimit, newToken, sha256Hex } from "@/lib/auth";
import { db } from "@/lib/db";
import { handler, readJson } from "@/lib/http";
import { createSessionBody } from "@/lib/schemas";

const SESSIONS_PER_IP_PER_HOUR = 20;

export const POST = handler("sessions.create", async (req) => {
  const { consentResearch } = await readJson(req, createSessionBody);
  const ipHash = clientIpHash(req);
  await enforceRateLimit(`session-ip:${ipHash}`, "hour", SESSIONS_PER_IP_PER_HOUR);
  const token = newToken();
  const session = await db.createSession({ tokenHash: sha256Hex(token), consentResearch, ipHash });
  return Response.json({ sessionId: session.id, token }, { status: 201, headers: { "Cache-Control": "no-store" } });
});
