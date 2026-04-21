import type { QueryIntent } from "./types";

export type PromptBreadth = "narrow" | "medium" | "general";

export type AdaptiveRetrievalPolicy = {
  requestedTopK?: number;
  initialTopK: number;
  expandedTopK: number;
  analysisContextSize: number;
  promptBreadth: PromptBreadth;
  shouldEscalateToFullData: boolean;
};

const GENERAL_SIGNALS = [
  "trend",
  "overview",
  "overall",
  "all courses",
  "market",
  "landscape",
  "distribution",
  "big picture",
  "overall trend",
  "overall trends",
];

const NARROW_SIGNALS = [
  "course code",
  "deadline",
  "prerequisite",
  "who can apply",
  "registration",
  "specific",
  "exact",
];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function detectPromptBreadth(prompt: string): PromptBreadth {
  const normalized = prompt.trim().toLowerCase();
  if (!normalized) {
    return "medium";
  }

  if (GENERAL_SIGNALS.some(signal => normalized.includes(signal))) {
    return "general";
  }

  if (NARROW_SIGNALS.some(signal => normalized.includes(signal))) {
    return "narrow";
  }

  const tokenCount = normalized.split(/\s+/).length;
  if (tokenCount <= 6) {
    return "narrow";
  }
  if (tokenCount >= 18) {
    return "general";
  }

  return "medium";
}

export function buildAdaptiveRetrievalPolicy(options: {
  prompt: string;
  mode: QueryIntent;
  requestedTopK?: number;
  defaultTopK: number;
}) {
  const promptBreadth = detectPromptBreadth(options.prompt);
  if (typeof options.requestedTopK === "number") {
    const clamped = clamp(options.requestedTopK, 1, 50);
    return {
      requestedTopK: clamped,
      initialTopK: clamped,
      expandedTopK: Math.max(clamped, 30),
      analysisContextSize: Math.max(8, Math.min(24, clamped * 2)),
      promptBreadth,
      shouldEscalateToFullData: options.mode === "broad" && promptBreadth === "general",
    } satisfies AdaptiveRetrievalPolicy;
  }

  const base = clamp(options.defaultTopK, 1, 50);
  const adjusted = promptBreadth === "narrow"
    ? clamp(base - 3, 4, 20)
    : promptBreadth === "general"
      ? clamp(base + 8, 12, 40)
      : base;

  return {
    initialTopK: adjusted,
    expandedTopK: promptBreadth === "general" ? clamp(Math.max(adjusted * 2, 24), 20, 50) : adjusted,
    analysisContextSize: promptBreadth === "general" ? 28 : promptBreadth === "narrow" ? 12 : 18,
    promptBreadth,
    shouldEscalateToFullData: options.mode === "broad" && promptBreadth === "general",
  } satisfies AdaptiveRetrievalPolicy;
}
