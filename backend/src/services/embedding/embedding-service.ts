import { GoogleGenAI } from "@google/genai";

import { env } from "../../env";

const VECTOR_DIMENSION = 768;

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

function normalizeVector(input: number[]) {
  if (input.length === 0) {
    return Array.from({ length: VECTOR_DIMENSION }, () => 0);
  }
  if (input.length >= VECTOR_DIMENSION) {
    return input.slice(0, VECTOR_DIMENSION);
  }
  return [...input, ...Array.from({ length: VECTOR_DIMENSION - input.length }, () => 0)];
}

function deterministicEmbedding(text: string) {
  const vector = Array.from({ length: VECTOR_DIMENSION }, () => 0);
  for (let index = 0; index < text.length; index += 1) {
    const slot = index % VECTOR_DIMENSION;
    const code = text.charCodeAt(index);
    vector[slot] += ((code % 31) - 15) / 31;
  }
  return normalizeVector(vector);
}

function readStatusCode(error: unknown): number | null {
  if (!error || typeof error !== "object") {
    return null;
  }

  const candidate = error as { status?: unknown; code?: unknown };
  if (typeof candidate.status === "number") {
    return candidate.status;
  }
  if (typeof candidate.code === "number") {
    return candidate.code;
  }

  return null;
}

function isRetryableEmbeddingError(error: unknown) {
  const status = readStatusCode(error);
  if (status === 429 || status === 408 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }

  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    return message.includes("429")
      || message.includes("rate limit")
      || message.includes("too many requests")
      || message.includes("resource exhausted")
      || message.includes("unavailable")
      || message.includes("timeout");
  }

  return false;
}

export class EmbeddingService {
  private readonly client: GoogleGenAI | null;
  private queue: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;

  constructor() {
    this.client = env.GEMINI_API_KEY
      ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })
      : null;
  }

  private async withRequestThrottle<T>(task: () => Promise<T>) {
    const previous = this.queue;
    let releaseQueue: () => void = () => {};
    this.queue = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });

    await previous;
    try {
      const elapsed = Date.now() - this.lastRequestAt;
      const waitMs = Math.max(0, env.GEMINI_EMBED_MIN_INTERVAL_MS - elapsed);
      if (waitMs > 0) {
        await sleep(waitMs);
      }

      const result = await task();
      this.lastRequestAt = Date.now();
      return result;
    }
    finally {
      releaseQueue();
    }
  }

  private async fetchEmbeddings(contents: string[]) {
    const maxRetries = env.GEMINI_EMBED_MAX_RETRIES;
    const baseBackoffMs = env.GEMINI_EMBED_BASE_BACKOFF_MS;
    const maxBackoffMs = env.GEMINI_EMBED_MAX_BACKOFF_MS;

    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.withRequestThrottle(async () => {
          return this.client!.models.embedContent({
            model: env.GEMINI_EMBEDDING_MODEL,
            contents,
            config: {
              outputDimensionality: VECTOR_DIMENSION,
            },
          });
        });
      }
      catch (error) {
        const canRetry = attempt < maxRetries && isRetryableEmbeddingError(error);
        if (!canRetry) {
          throw error;
        }

        const jitter = Math.floor(Math.random() * 250);
        const backoffMs = Math.min(maxBackoffMs, baseBackoffMs * 2 ** attempt) + jitter;
        await sleep(backoffMs);
      }
    }
  }

  async embedTexts(contents: string[]): Promise<number[][]> {
    if (contents.length === 0) {
      return [];
    }

    if (!this.client) {
      return contents.map(deterministicEmbedding);
    }

    const response = await this.fetchEmbeddings(contents);

    const vectors = response.embeddings?.map((item) => {
      const values = (item.values ?? [])
        .filter((value): value is number => typeof value === "number");
      return normalizeVector(values);
    }) ?? [];
    if (vectors.length === contents.length) {
      return vectors;
    }

    return contents.map((content, index) => vectors[index] ?? deterministicEmbedding(content));
  }
}
