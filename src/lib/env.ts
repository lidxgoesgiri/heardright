import { ApiError } from "./http";

/** First non-empty variable among `names`; a 503 naming them when none is set. */
const required = (...names: string[]) => () => {
  const value = names.map((n) => process.env[n]).find(Boolean);
  if (!value) throw new ApiError(503, "not_configured", `Server is missing ${names.join(" or ")}.`);
  return value;
};
const optional = (name: string, fallback: string) => () => process.env[name] || fallback;
const optionalCount = (name: string, fallback: number) => () => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

// Read lazily so a missing key fails the one request that needs it, not the build.
export const env = {
  groqKey: required("GROQ_API_KEY"),
  cloudflareAccountId: required("CLOUDFLARE_ACCOUNT_ID"),
  cloudflareToken: required("CLOUDFLARE_API_TOKEN"),
  supabaseUrl: required("SUPABASE_URL"),
  // The Vercel Marketplace integration sets SUPABASE_SECRET_KEY; the legacy service_role key still works.
  supabaseKey: required("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"),
  ipHashSalt: required("IP_HASH_SALT"),
  cronSecret: required("CRON_SECRET"),
  engineAModel: optional("ENGINE_A_MODEL", "whisper-large-v3-turbo"),
  engineBModel: optional("ENGINE_B_MODEL", "@cf/openai/whisper-large-v3-turbo"),
  graderModel: optional("GRADER_MODEL", "openai/gpt-oss-120b"),
  graderFallbackModel: optional("GRADER_FALLBACK_MODEL", "qwen/qwen3.8-27b"),
  // Per-IP attempt limits; the defaults are the PRD values.
  attemptsPerHour: optionalCount("HEARDRIGHT_ATTEMPTS_PER_HOUR", 5),
  attemptsPerDay: optionalCount("HEARDRIGHT_ATTEMPTS_PER_DAY", 15),
};

export const isConfigured = (...names: string[]) => names.every((n) => Boolean(process.env[n]));
export const supabaseConfigured = () =>
  isConfigured("SUPABASE_URL") && (isConfigured("SUPABASE_SECRET_KEY") || isConfigured("SUPABASE_SERVICE_ROLE_KEY"));
