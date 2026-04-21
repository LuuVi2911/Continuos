import { z } from "zod/v4";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number(),
  DATABASE_URL: z.string(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_EMBEDDING_MODEL: z.string(),
  GEMINI_CHAT_MODEL: z.string(),
  GEMINI_EMBED_MAX_RETRIES: z.coerce.number().int().min(0).default(5),
  GEMINI_EMBED_BASE_BACKOFF_MS: z.coerce.number().int().min(50).default(500),
  GEMINI_EMBED_MAX_BACKOFF_MS: z.coerce.number().int().min(200).default(10000),
  GEMINI_EMBED_MIN_INTERVAL_MS: z.coerce.number().int().min(0).default(120),
  INGEST_DATA_PATH: z.string(),
  DEFAULT_TOP_K: z.coerce.number(),
  MIN_RELEVANCE_SCORE: z.coerce.number(),
});

try {
  // eslint-disable-next-line node/no-process-env
  envSchema.parse(process.env);
}
catch (error) {
  if (error instanceof z.ZodError) {
    console.error(
      "Missing environment variables:",
      error.issues.flatMap(issue => issue.path),
    );
  }
  else {
    console.error(error);
  }
  process.exit(1);
}

// eslint-disable-next-line node/no-process-env
export const env = envSchema.parse(process.env);
