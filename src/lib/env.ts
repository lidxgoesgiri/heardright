import { ApiError } from "./http";

const required = (name: string) => () => {
  const value = process.env[name];
  if (!value) throw new ApiError(503, "not_configured", `Server is missing ${name}.`);
  return value;
};
const optional = (name: string, fallback: string) => () => process.env[name] || fallback;

// Read lazily so a missing key fails the one request that needs it, not the build.
export const env = {
  groqKey: required("GROQ_API_KEY"),
  cloudflareAccountId: required("CLOUDFLARE_ACCOUNT_ID"),
  cloudflareToken: required("CLOUDFLARE_API_TOKEN"),
  supabaseUrl: required("SUPABASE_URL"),
  supabaseKey: required("SUPABASE_SERVICE_ROLE_KEY"),
  ipHashSalt: required("IP_HASH_SALT"),
  cronSecret: required("CRON_SECRET"),
  engineAModel: optional("ENGINE_A_MODEL", "whisper-large-v3-turbo"),
  engineBModel: optional("ENGINE_B_MODEL", "@cf/openai/whisper"),
  graderModel: optional("GRADER_MODEL", "openai/gpt-oss-120b"),
  graderFallbackModel: optional("GRADER_FALLBACK_MODEL", "qwen/qwen3.8-27b"),
};

export const isConfigured = (...names: string[]) => names.every((n) => Boolean(process.env[n]));
