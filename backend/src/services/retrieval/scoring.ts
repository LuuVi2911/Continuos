import type { QueryFilters } from "../chatbot/types";

export function cosineSimilarity(left: number[], right: number[]) {
  const length = Math.min(left.length, right.length);
  if (length === 0) {
    return 0;
  }
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] * left[index];
    rightNorm += right[index] * right[index];
  }
  if (leftNorm === 0 || rightNorm === 0) {
    return 0;
  }
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export function computeMetadataPrior(filters: QueryFilters | undefined, metadata: {
  institution?: string | null;
  category?: string | null;
  language?: string | null;
  courseDomainLabel?: string | null;
  ectsNumeric?: number | null;
}) {
  if (!filters) {
    return 0.2;
  }

  let score = 0.2;
  const institutions = Array.isArray(filters.institution)
    ? filters.institution
    : filters.institution
      ? [filters.institution]
      : [];
  if (
    institutions.length > 0
    && institutions.some(institution => metadata.institution?.toLowerCase().includes(institution.toLowerCase()))
  ) {
    score += 0.3;
  }
  if (filters.category && metadata.category?.toLowerCase().includes(filters.category.toLowerCase())) {
    score += 0.2;
  }
  if (filters.language && metadata.language?.toLowerCase().includes(filters.language.toLowerCase())) {
    score += 0.15;
  }
  if (
    filters.courseDomainLabel
    && metadata.courseDomainLabel?.toLowerCase() === filters.courseDomainLabel.toLowerCase()
  ) {
    score += 0.2;
  }

  const ects = metadata.ectsNumeric;
  if (typeof ects === "number") {
    if (typeof filters.minEcts === "number" && ects >= filters.minEcts) {
      score += 0.075;
    }
    if (typeof filters.maxEcts === "number" && ects <= filters.maxEcts) {
      score += 0.075;
    }
  }

  return Math.max(0, Math.min(1, score));
}
