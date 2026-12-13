import { safeEqual } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError, handler } from "@/lib/http";

/**
 * Daily Vercel Cron job: deletes sessions idle for 30 days (attempts and text cascade), usage older
 * than 90 days, rate-limit windows older than 2 days and grader cache older than 7 days.
 * The daily database hit also keeps the free Supabase project from pausing during judging.
 */
export const GET = handler("cron.cleanup", async (req) => {
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${env.cronSecret()}`)) {
    throw new ApiError(401, "unauthorized", "Unauthorized.");
  }
  await db.cleanup();
  return Response.json({ ok: true });
});
