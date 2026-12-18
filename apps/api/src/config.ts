import { z } from 'zod';
const schema = z.object({
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  // Off by default because model calls are billed. Credentials are read by the
  // Anthropic SDK from ANTHROPIC_API_KEY or an `ant auth login` sign-in.
  AI_ENABLED: z.enum(['true', 'false']).default('false'),
  AI_MODEL: z.string().min(1).default('claude-opus-5-5'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(45000),
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).default(500),
  // Free open-source models that run on this server: moods, search by meaning
  // and translation. Downloaded to MODEL_DIR on first use.
  LOCAL_MODELS: z.enum(['true', 'false']).default('true'),
  MODEL_DIR: z.string().min(1).default('.models'),
});
export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const config = schema.parse(env);
  if (
    config.NODE_ENV === 'production' &&
    new URL(config.APP_ORIGIN).protocol !== 'https:'
  )
    throw new Error('Production APP_ORIGIN must use HTTPS');
  return config;
}
export type Config = ReturnType<typeof readConfig>;
