import { describe, expect, it } from "vitest";

import { classifyQueryScope } from "../src/services/chatbot/query-scope-router";

const llmUnavailable = {
  generateStructuredJson: async () => {
    throw new Error("LLM unavailable in test");
  },
};

describe("query scope router fallback dictionary", () => {
  it("routes opin.fi prompts to continuos scope", async () => {
    const result = await classifyQueryScope(
      "What courses are available in opin.fi this spring?",
      llmUnavailable as never,
    );
    expect(result.scope).toBe("continuos");
  });

  it("routes opim.fi alias prompts to continuos scope", async () => {
    const result = await classifyQueryScope(
      "Show me trends from opim.fi engineering courses.",
      llmUnavailable as never,
    );
    expect(result.scope).toBe("continuos");
  });

  it("routes datasource questions about opin/opim to continuos scope", async () => {
    const result = await classifyQueryScope(
      "What is the data source for the opim.fi dataset?",
      llmUnavailable as never,
    );
    expect(result.scope).toBe("continuos");
  });
});
