import { RULE_VERSIONS } from "@/lib/attempts";
import { db } from "@/lib/db";
import { env, isConfigured } from "@/lib/env";
import { handler } from "@/lib/http";
import { breakerRetryAfterSec } from "@/lib/providers/call";
import { graderProvider } from "@/lib/providers/groq";
import { computeMode, LIMITS, loadUsage, type Usage } from "@/lib/quota";

const usageOf = (usage: Usage, provider: string, limits: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(limits).map(([metric, limit]) => {
      const used = usage.get(`${provider}|${metric}`) ?? 0;
      return [metric, { used: Math.round(used * 100) / 100, limit, pct: Math.round((used / limit) * 1000) / 10 }];
    }),
  );

const provider = (usage: Usage, configured: boolean, model: string, key: string, limits: Record<string, number>) => ({
  configured,
  model,
  breaker: breakerRetryAfterSec(key) > 0 ? "open" : "closed",
  usage: usageOf(usage, key, limits),
});

/** FR-15: provider status and remaining quota. Reports whether keys exist, never their values. */
export const GET = handler("health", async () => {
  const dbReachable = await db.ping().catch(() => false);
  const usage: Usage = dbReachable ? await loadUsage().catch(() => new Map()) : new Map();
  const groq = isConfigured("GROQ_API_KEY");
  const providers = {
    database: { configured: isConfigured("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"), reachable: dbReachable },
    engine_a: provider(usage, groq, env.engineAModel(), "groq_whisper", LIMITS.groq_whisper),
    engine_b: provider(
      usage,
      isConfigured("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"),
      env.engineBModel(),
      "cloudflare_whisper",
      LIMITS.cloudflare_whisper,
    ),
    grader_primary: provider(usage, groq, env.graderModel(), graderProvider(env.graderModel()), LIMITS.grader),
    grader_fallback: provider(usage, groq, env.graderFallbackModel(), graderProvider(env.graderFallbackModel()), LIMITS.grader),
  };
  const healthy = dbReachable && groq && providers.engine_b.configured;
  return Response.json(
    {
      status: healthy ? "ok" : "degraded",
      mode: computeMode(usage).mode,
      providers,
      ruleVersions: RULE_VERSIONS,
      time: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" } },
  );
});
