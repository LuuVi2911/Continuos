import type { GeminiService } from "../llm/gemini-service";

export type QueryScope = "basic" | "continuos" | "offtopic";

type ScopeClassification = {
  scope: QueryScope;
  confidence: number;
  rationale: string;
  source: "agentic" | "fallback";
};

const BASIC_PATTERNS = [
  /\bwho are you\b/i,
  /\bwhat can you do\b/i,
  /\byour capabilities\b/i,
  /\bhelp me\b/i,
];

const CONTINUOS_PATTERNS = [
  /\bcontinuos\b/i,
  /\bcontinuous learning\b/i,
  /\bcourse(s)?\b/i,
  /\bects\b/i,
  /\bopin\.fi\b/i,
  /\bopim\.fi\b/i,
  /\b(data source|dataset source|source data|data origin|origin of data)\b/i,
  /\b(where does|where is)\s+.*\b(data|dataset)\b.*\b(come from|sourced from|source)\b/i,
  /\b(opin\.fi|opim\.fi)\b.*\b(dataset|data source|source)\b/i,
  /\buniversity\b/i,
  /\buas\b/i,
  /\bstudy\b/i,
  /\bportfolio\b/i,
];

function clampConfidence(value: unknown) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return 0;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return Number(value.toFixed(2));
}

function fallbackScope(prompt: string): ScopeClassification {
  if (BASIC_PATTERNS.some(pattern => pattern.test(prompt))) {
    return {
      scope: "basic",
      confidence: 0.85,
      rationale: "Matched built-in assistant identity/capability intent.",
      source: "fallback",
    };
  }

  if (CONTINUOS_PATTERNS.some(pattern => pattern.test(prompt))) {
    return {
      scope: "continuos",
      confidence: 0.8,
      rationale: "Matched built-in Continuos/course domain keywords.",
      source: "fallback",
    };
  }

  return {
    scope: "offtopic",
    confidence: 0.75,
    rationale: "No reliable Continuos domain signal was detected.",
    source: "fallback",
  };
}

function parseAgenticScope(raw: Record<string, unknown> | null): ScopeClassification | null {
  if (!raw) {
    return null;
  }

  const scopeNode = String(raw.scope ?? "").trim().toLowerCase();
  const scope = scopeNode === "basic" || scopeNode === "continuos" || scopeNode === "offtopic"
    ? scopeNode
    : null;
  if (!scope) {
    return null;
  }

  const rationaleNode = String(raw.rationale ?? "").trim();
  return {
    scope,
    confidence: clampConfidence(raw.confidence),
    rationale: rationaleNode || "No rationale provided by scope classifier.",
    source: "agentic",
  };
}

export async function classifyQueryScope(prompt: string, llm: GeminiService): Promise<ScopeClassification> {
  const llmPrompt = [
    "You are a strict request classifier for a Continuos-learning course assistant.",
    "Use internal ReACT-style reasoning privately: observe prompt -> infer intent -> verify domain scope -> decide class.",
    "Use internal chain-of-thought privately and do not reveal reasoning.",
    "Classify the user prompt into exactly one scope:",
    "- basic: assistant identity/capability/meta questions (for example: who are you, what can you do)",
    "- continuos: asks about courses, trends, institutions, ECTS, eligibility, deadlines, data source, dataset origin, or study portfolio in Continuos/opin.fi/opim.fi context",
    "- offtopic: everything else",
    "Return ONLY JSON with this schema:",
    "{\"scope\":\"basic|continuos|offtopic\",\"confidence\":number,\"rationale\":string}",
    "If uncertain, choose offtopic.",
    `Prompt: ${prompt}`,
  ].join("\n");

  try {
    const parsed = await llm.generateStructuredJson(llmPrompt);
    const agentic = parseAgenticScope(parsed);
    if (agentic) {
      return agentic;
    }
  }
  catch {
    // Fail closed via deterministic fallback logic.
  }

  return fallbackScope(prompt);
}
