import { describe, expect, it } from "vitest";

function ensureTestEnv() {
  process.env.PORT = process.env.PORT ?? "3001";
  process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://localhost:5432/test";
  process.env.GEMINI_EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL ?? "text-embedding-004";
  process.env.GEMINI_CHAT_MODEL = process.env.GEMINI_CHAT_MODEL ?? "gemini-2.5-flash";
  process.env.INGEST_DATA_PATH = process.env.INGEST_DATA_PATH ?? "./data/opin_data.csv";
  process.env.DEFAULT_TOP_K = process.env.DEFAULT_TOP_K ?? "12";
  process.env.MIN_RELEVANCE_SCORE = process.env.MIN_RELEVANCE_SCORE ?? "0.2";
}

describe("retrieval scoring without BM25", () => {
  it("uses courseDomainLabel in metadata prior when provided", async () => {
    ensureTestEnv();
    const { computeMetadataPrior } = await import("../src/services/retrieval/scoring");

    const withLabelMatch = computeMetadataPrior(
      { courseDomainLabel: "engineering" },
      { courseDomainLabel: "engineering" },
    );
    const withoutLabelMatch = computeMetadataPrior(
      { courseDomainLabel: "engineering" },
      { courseDomainLabel: "business" },
    );

    expect(withLabelMatch).toBeGreaterThan(withoutLabelMatch);
  });
});
