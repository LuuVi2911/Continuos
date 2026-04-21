import { describe, expect, it, vi } from "vitest";

function ensureTestEnv() {
  process.env.PORT = process.env.PORT ?? "3001";
  process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://localhost:5432/test";
  process.env.GEMINI_EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL ?? "text-embedding-004";
  process.env.GEMINI_CHAT_MODEL = process.env.GEMINI_CHAT_MODEL ?? "gemini-2.5-flash";
  process.env.INGEST_DATA_PATH = process.env.INGEST_DATA_PATH ?? "./data/opin_data.csv";
  process.env.DEFAULT_TOP_K = process.env.DEFAULT_TOP_K ?? "12";
  process.env.MIN_RELEVANCE_SCORE = process.env.MIN_RELEVANCE_SCORE ?? "0.2";
}

describe("ChatOrchestrator analysis memory and hidden reasoning", () => {
  it("injects analysis memory into broad prompt synthesis", async () => {
    ensureTestEnv();
    const { ChatOrchestrator } = await import("../src/services/chatbot/chat-orchestrator");

    const retrievalService = {
      retrieve: vi.fn(async () => [
        {
          kind: "chunk",
          id: "chunk-1",
          text: "Engineering courses trend evidence at Metropolia",
          metadata: {
            title: "Engineering trends",
            institution: "Metropolia",
            category: "Engineering",
            language: "English",
            courseDomainLabel: "engineering",
            courseUrl: "https://opin.fi/eng-trend",
            ectsNumeric: 5,
            price: "Free",
          },
          cosineScore: 0.92,
          metadataPrior: 0.4,
          finalScore: 0.92,
        },
      ]),
    };

    const llm = {
      generateStructuredJson: vi.fn(async (prompt: string) => {
        if (prompt.includes("strict request classifier")) {
          return { scope: "continuos", confidence: 0.95, rationale: "in domain" };
        }
        return null;
      }),
      summarizeAnalyticalContext: vi.fn(async () => "memory-line: engineering trend concentration"),
      generateStructuredStrategicBrief: vi.fn(async () => ({
        summary: "Broad summary",
        insights: ["Insight"],
        patterns: ["Pattern"],
        interpretation: "Interpretation",
        implication: "Implication",
        recommendations: ["Recommendation"],
        evidenceStats: ["Evidence stat"],
        quantitativeHighlights: ["Highlight"],
        marketStructure: ["Market"],
        portfolioPatterns: [{ observation: "Obs", implication: "Imp", riskOrOpportunity: "Risk" }],
        decisionActions: [
          {
            entity: "Metropolia",
            observation: "Detailed observation for testing memory integration.",
            implication: "Detailed implication for testing memory integration.",
            action: "Detailed action for testing memory integration.",
          },
          {
            entity: "Portfolio",
            observation: "Second detailed observation to satisfy validation.",
            implication: "Second detailed implication to satisfy validation.",
            action: "Second detailed action to satisfy validation.",
          },
        ],
        competitivePositioning: ["Positioning"],
        gapsAndRisks: { gaps: ["Gap"], risks: ["Risk"] },
        strategicRecommendations: ["Strategic recommendation"],
      })),
    };

    const orchestrator = new ChatOrchestrator(retrievalService as never, llm as never);
    const response = await orchestrator.chat({
      mode: "broad",
      prompt: "Give me the overall trend of engineering courses in Metropolia.",
    });

    expect(response.answer.schema).toBe("broad");
    expect(llm.summarizeAnalyticalContext).toHaveBeenCalledTimes(1);
    const firstCall = llm.generateStructuredStrategicBrief.mock.calls.at(0) as unknown[] | undefined;
    expect(firstCall).toBeDefined();
    const synthesisPrompt = String(firstCall?.[0] ?? "");
    expect(synthesisPrompt).toContain("Analysis memory:");
    expect(synthesisPrompt).toContain("memory-line: engineering trend concentration");
    expect(synthesisPrompt).toContain("Use internal ReACT-style reasoning privately");
  });
});
