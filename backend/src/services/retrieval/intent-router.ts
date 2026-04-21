import type { QueryIntent } from "../chatbot/types";

const broadSignals = [
  "all",
  "overall",
  "overview",
  "trend",
  "distribution",
  "compare",
  "comparison",
  "general",
  "big picture",
  "organization",
  "institution",
  "theme",
];

const specificSignals = [
  "course code",
  "deadline",
  "prerequisite",
  "who can apply",
  "registration",
  "learning outcomes",
];

export function detectQueryIntent(prompt: string): QueryIntent {
  const normalized = prompt.trim().toLowerCase();
  if (!normalized) {
    return "broad";
  }

  if (specificSignals.some(signal => normalized.includes(signal))) {
    return "specific";
  }

  if (broadSignals.some(signal => normalized.includes(signal))) {
    return "broad";
  }

  const tokenCount = normalized.split(/\s+/).length;
  if (tokenCount <= 6) {
    return "specific";
  }

  return "broad";
}
