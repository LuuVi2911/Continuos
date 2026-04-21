import type { GeminiService } from "../llm/gemini-service";
import type { RetrievalService } from "../retrieval/retrieval-service";
import type { BroadAnswer, ChatRequest, ChatResponse, SpecificAnswer } from "./types";

import { env } from "../../env";
import { detectQueryIntent } from "../retrieval/intent-router";
import { classifyQueryScope } from "./query-scope-router";
import { buildAdaptiveRetrievalPolicy } from "./retrieval-policy";

type StrategicAnswer = BroadAnswer;
type PortfolioPattern = StrategicAnswer["portfolioPatterns"][number];
type DecisionAction = NonNullable<StrategicAnswer["decisionActions"]>[number];

const CHUNK_CONFIDENCE_THRESHOLD = 0.55;

function buildContextSummaryLines(candidates: ChatResponse["context"]["candidates"], sectionLabel: string) {
  return candidates.map((candidate, index) => {
    const score = candidate.cosineScore.toFixed(3);
    const title = asString(candidate.metadata.title);
    const theme = asString(candidate.metadata.theme);
    const institution = asString(candidate.metadata.institution ?? candidate.metadata.organization);
    const category = asString(candidate.metadata.category);
    const language = asString(candidate.metadata.language);
    const courseDomainLabel = asString(candidate.metadata.courseDomainLabel);
    const ectsNumeric = candidate.metadata.ectsNumeric;
    const price = asString(candidate.metadata.price);
    const metadataHint = [
      title ? `title=${title}` : "",
      theme ? `theme=${theme}` : "",
      institution ? `institution=${institution}` : "",
      category ? `category=${category}` : "",
      language ? `language=${language}` : "",
      courseDomainLabel ? `courseDomainLabel=${courseDomainLabel}` : "",
      typeof ectsNumeric === "number" ? `ects=${ectsNumeric}` : "",
      price ? `price=${price}` : "",
    ].filter(Boolean).join(", ");
    return `[${sectionLabel}] #${index + 1} (${candidate.kind}, cosine=${score}) ${candidate.text}${metadataHint ? ` | metadata: ${metadataHint}` : ""}`;
  });
}

async function buildAnalysisMemoryBuffer(
  llm: GeminiService,
  prompt: string,
  candidates: ChatResponse["context"]["candidates"],
  contextLimit: number,
) {
  const selected = candidates.slice(0, contextLimit);
  const evidenceLines = buildContextSummaryLines(selected, "analysis-memory");
  if (evidenceLines.length === 0) {
    return ["No analysis memory available."];
  }
  const aggregateSnapshot = [
    `Memory candidates: ${selected.length}`,
    ...buildEvidenceStats(selected),
    ...buildQuantitativeHighlights(selected),
  ];
  const compactPrompt = [
    "Build a compact analysis memory summary from retrieved evidence.",
    "Reason internally and return plain text only.",
    `User question: ${prompt}`,
    "Evidence:",
    ...evidenceLines,
    "Aggregate snapshot:",
    ...aggregateSnapshot,
    "Output 4-8 concise lines capturing the strongest trends, coverage gaps, and confidence caveats.",
  ].join("\n");

  const compactSummary = await llm.summarizeAnalyticalContext(compactPrompt);
  const compactLines = compactSummary
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, 8);

  return compactLines.length > 0
    ? compactLines
    : [
        ...aggregateSnapshot.slice(0, 4),
      ];
}

function summarizePriceSignals(candidates: ChatResponse["context"]["candidates"]) {
  const prices = candidates
    .map(candidate => asString(candidate.metadata.price))
    .filter(Boolean);
  const total = candidates.length;
  if (total === 0) {
    return {
      known: 0,
      total: 0,
      freeSignals: 0,
      numericSignals: 0,
    };
  }

  const freeSignals = prices.filter((value) => {
    const lower = value.toLowerCase();
    return lower.includes("free") || lower.includes("0 €") || lower === "0" || lower === "0 eur";
  }).length;
  const numericSignals = prices.filter(value => /\d/.test(value)).length;

  return {
    known: prices.length,
    total,
    freeSignals,
    numericSignals,
  };
}

function buildCourseLinks(candidates: ChatResponse["context"]["candidates"]) {
  const seen = new Set<string>();
  const links: Array<{ title: string; url: string }> = [];

  for (const candidate of candidates) {
    if (candidate.kind !== "chunk") {
      continue;
    }

    const title = String(candidate.metadata.title ?? "").trim();
    const url = String(candidate.metadata.courseUrl ?? "").trim();
    if (!title || !url || seen.has(url)) {
      continue;
    }

    seen.add(url);
    links.push({ title, url });
    if (links.length >= 5) {
      break;
    }
  }

  return links;
}

function topChunkCosine(candidates: ChatResponse["context"]["candidates"]) {
  const topChunk = candidates
    .filter(candidate => candidate.kind === "chunk")
    .sort((left, right) => right.cosineScore - left.cosineScore)[0];
  return topChunk?.cosineScore ?? 0;
}

function averageChunkCosine(candidates: ChatResponse["context"]["candidates"]) {
  const chunks = candidates.filter(candidate => candidate.kind === "chunk");
  if (chunks.length === 0) {
    return 0;
  }
  return Number((chunks.reduce((sum, candidate) => sum + candidate.cosineScore, 0) / chunks.length).toFixed(3));
}

function createBasicAnswer(mode: "broad" | "specific", prompt: string): BroadAnswer | SpecificAnswer {
  if (mode === "specific") {
    return {
      schema: "specific",
      summary: "I am the Continuos assistant for course data and analysis.",
      directAnswer: "I answer questions about Continuos/opin.fi course information, trends, and course-level details.",
      matchedCourses: [],
      eligibilityNotes: [],
      prerequisiteNotes: [],
      deadlineNotes: [],
      recommendations: [
        "Ask about course trends, institution comparisons, ECTS ranges, or eligibility/deadline details.",
        `Your current question was interpreted as a basic assistant question: "${prompt}".`,
      ],
      courseLinks: [],
    };
  }

  return {
    schema: "broad",
    summary: "I am the Continuos assistant focused on opin.fi and Continuos learning-course analysis.",
    insights: [
      "I can analyze portfolio trends, institution-level comparisons, and metadata coverage.",
      "I can answer course-specific questions when you ask in specific mode.",
    ],
    patterns: [],
    interpretation: "This request is a basic assistant/capability question, not a retrieval question.",
    implication: "Ask a Continuos learning question to trigger RAG analysis over the course dataset.",
    recommendations: [
      "Try: 'Give me the trend of courses in opin.fi'.",
      "Try: 'Which courses have 5 ECTS and open deadlines at Aalto?'.",
    ],
    evidenceStats: [],
    quantitativeHighlights: [],
    marketStructure: [],
    portfolioPatterns: [],
    decisionActions: [],
    competitivePositioning: [],
    gapsAndRisks: {
      gaps: [],
      risks: [],
    },
    strategicRecommendations: [],
    courseLinks: [],
  };
}

function createRefusalAnswer(mode: "broad" | "specific", prompt: string): BroadAnswer | SpecificAnswer {
  const refusalText = `I can only answer questions related to Continuos learning courses and the opin.fi course dataset. Your question "${prompt}" is outside that scope.`;
  if (mode === "specific") {
    return {
      schema: "specific",
      summary: refusalText,
      directAnswer: refusalText,
      matchedCourses: [],
      eligibilityNotes: [],
      prerequisiteNotes: [],
      deadlineNotes: [],
      recommendations: [
        "Please ask a Continuos-related question (courses, ECTS, institutions, deadlines, eligibility).",
      ],
      courseLinks: [],
    };
  }

  return {
    schema: "broad",
    summary: refusalText,
    insights: [],
    patterns: [],
    interpretation: "The prompt is out of scope for Continuos/opin.fi course assistance.",
    implication: "No retrieval analysis is performed for off-topic prompts.",
    recommendations: [
      "Ask about Continuos course trends, institutions, ECTS ranges, or course requirements.",
    ],
    evidenceStats: [],
    quantitativeHighlights: [],
    marketStructure: [],
    portfolioPatterns: [],
    decisionActions: [],
    competitivePositioning: [],
    gapsAndRisks: {
      gaps: [],
      risks: [],
    },
    strategicRecommendations: [],
    courseLinks: [],
  };
}

function createNotEnoughDataAnswer(mode: "broad" | "specific"): BroadAnswer | SpecificAnswer {
  const summary = "I do not have enough high-confidence data to answer this reliably.";
  if (mode === "specific") {
    return {
      schema: "specific",
      summary,
      directAnswer: summary,
      matchedCourses: [],
      eligibilityNotes: [],
      prerequisiteNotes: [],
      deadlineNotes: [],
      recommendations: [
        "Add institution/theme/ECTS constraints to narrow the question.",
      ],
      courseLinks: [],
    };
  }

  return {
    schema: "broad",
    summary,
    insights: [],
    patterns: [],
    interpretation: "Retrieved chunk evidence did not pass the confidence threshold.",
    implication: "A narrower prompt is needed before reliable synthesis can be produced.",
    recommendations: [
      "Add explicit filters (institution/category/language/ECTS).",
      "Ask a narrower question around one theme.",
    ],
    evidenceStats: [],
    quantitativeHighlights: [],
    marketStructure: [],
    portfolioPatterns: [],
    decisionActions: [],
    competitivePositioning: [],
    gapsAndRisks: {
      gaps: ["High-confidence evidence is insufficient at the current scope."],
      risks: ["Answering now may hallucinate unsupported details."],
    },
    strategicRecommendations: [],
    courseLinks: [],
  };
}

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => {
      if (typeof entry === "string") {
        return entry.trim();
      }
      if (entry && typeof entry === "object") {
        const obj = entry as Record<string, unknown>;
        const text = asString(obj.text ?? obj.value ?? obj.item);
        return text;
      }
      return "";
    })
    .filter(Boolean);
}

function normalizeInstitutionFilter(value: string | string[] | undefined) {
  if (!value) {
    return [];
  }
  const raw = Array.isArray(value) ? value : [value];
  return raw.map(item => item.trim()).filter(Boolean);
}

function isFactualLookupPrompt(prompt: string) {
  const text = prompt.toLowerCase();
  const patterns = [
    /what field of study/,
    /which field of study/,
    /what fields/,
    /which fields/,
    /list .* field/,
    /show .* field/,
    /provide .* field/,
    /how many/,
  ];
  return patterns.some(pattern => pattern.test(text));
}

function asksForRecommendations(prompt: string) {
  const text = prompt.toLowerCase();
  return [
    "recommend",
    "recommendation",
    "strategy",
    "action",
    "what should",
    "next step",
  ].some(token => text.includes(token));
}

function average(values: number[]) {
  if (values.length === 0) {
    return null;
  }
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2));
}

function inferInstitutionType(category: string | null, institution: string | null) {
  const categoryLower = (category ?? "").toLowerCase();
  const institutionLower = (institution ?? "").toLowerCase();

  if (categoryLower === "open uas" || institutionLower.includes("university of applied sciences") || institutionLower.includes("ammattikorkeakoulu")) {
    return "UAS";
  }
  if (categoryLower === "open university" || institutionLower.includes("university") || institutionLower.includes("yliopisto")) {
    return "University";
  }
  return "Other";
}

function extractEctsValues(candidates: ChatResponse["context"]["candidates"]) {
  return candidates
    .map(candidate => candidate.metadata.ectsNumeric)
    .filter((value): value is number => typeof value === "number");
}

function topEntries(values: string[], limit = 3) {
  const counts = new Map<string, number>();
  for (const value of values) {
    const normalized = value.trim();
    if (!normalized) {
      continue;
    }
    counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit);
}

function formatDataPoints(candidates: ChatResponse["context"]["candidates"]) {
  const avgEctsValues = extractEctsValues(candidates);
  const avgEcts = avgEctsValues.length > 0
    ? Number((avgEctsValues.reduce((sum, value) => sum + value, 0) / avgEctsValues.length).toFixed(2))
    : null;

  return {
    avgEcts,
  };
}

function buildMarketStructure(candidates: ChatResponse["context"]["candidates"]) {
  const byKind = candidates.reduce<Record<string, number>>((acc, candidate) => {
    acc[candidate.kind] = (acc[candidate.kind] ?? 0) + 1;
    return acc;
  }, {});
  const langs = topEntries(candidates.map(candidate => asString(candidate.metadata.language)).filter(Boolean), 2);
  const ects = extractEctsValues(candidates);

  return [
    `Evidence mix: ${Object.entries(byKind).map(([key, count]) => `${key}=${count}`).join(", ")}.`,
    ects.length > 0
      ? `ECTS center of gravity in retrieved evidence is ${average(ects)} ECTS.`
      : "ECTS values are sparse in retrieved evidence, indicating metadata inconsistency.",
    langs.length > 0
      ? `Language concentration is led by ${langs.map(([name, count]) => `${name} (${count})`).join(", ")}.`
      : "Language concentration cannot be reliably estimated from the selected evidence.",
  ];
}

function buildInsights(candidates: ChatResponse["context"]["candidates"]) {
  if (candidates.length === 0) {
    return [];
  }

  const institutions = topEntries(
    candidates
      .map(candidate => String(candidate.metadata.institution ?? candidate.metadata.organization ?? ""))
      .filter(Boolean),
  );
  const categories = topEntries(
    candidates
      .map(candidate => String(candidate.metadata.category ?? candidate.metadata.theme ?? ""))
      .filter(Boolean),
  );
  const languages = topEntries(
    candidates
      .map(candidate => String(candidate.metadata.language ?? ""))
      .filter(Boolean),
  );

  const allCosines = candidates.map(candidate => candidate.cosineScore);
  const avgAllCosine = Number((allCosines.reduce((sum, value) => sum + value, 0) / allCosines.length).toFixed(3));

  const chunkCosines = candidates
    .filter(candidate => candidate.kind === "chunk")
    .map(candidate => candidate.cosineScore);
  const avgChunkCosine = chunkCosines.length === 0
    ? null
    : Number((chunkCosines.reduce((sum, value) => sum + value, 0) / chunkCosines.length).toFixed(3));

  const insights: string[] = [
    avgChunkCosine === null
      ? `Average cosine similarity across selected contexts is ${avgAllCosine} (${candidates.length} contexts).`
      : `Average cosine similarity is ${avgAllCosine} across ${candidates.length} contexts (chunk-only average ${avgChunkCosine} over ${chunkCosines.length} embedded chunks).`,
  ];
  if (institutions.length > 0) {
    insights.push(`Top institutions in evidence: ${institutions.map(([name, count]) => `${name} (${count})`).join(", ")}.`);
  }
  if (categories.length > 0) {
    insights.push(`Most represented categories/themes: ${categories.map(([name, count]) => `${name} (${count})`).join(", ")}.`);
  }
  if (languages.length > 0) {
    insights.push(`Language coverage skews toward: ${languages.map(([name, count]) => `${name} (${count})`).join(", ")}.`);
  }

  return insights.slice(0, 4);
}

function buildEvidenceStats(candidates: ChatResponse["context"]["candidates"]) {
  if (candidates.length === 0) {
    return [];
  }

  const total = candidates.length;
  const byKind = candidates.reduce<Record<string, number>>((acc, candidate) => {
    acc[candidate.kind] = (acc[candidate.kind] ?? 0) + 1;
    return acc;
  }, {});
  const englishCount = candidates.filter((candidate) => {
    const language = asString(candidate.metadata.language).toLowerCase();
    return language === "english" || language === "en";
  }).length;
  const ects = extractEctsValues(candidates);
  const ectsKnownRatio = ects.length === 0 ? 0 : Number((ects.length / total).toFixed(2));
  const shortBandShare = ects.length === 0
    ? null
    : Number((ects.filter(value => value <= 10).length / ects.length).toFixed(2));
  const priceSignals = summarizePriceSignals(candidates);

  return [
    `Selected evidence count: ${total}; mix=${Object.entries(byKind).map(([kind, count]) => `${kind}:${count}`).join(", ")}.`,
    `English-signaled share in retrieved evidence: ${englishCount}/${total} (${Math.round((englishCount / total) * 100)}%).`,
    ects.length > 0
      ? `ECTS metadata coverage: ${ects.length}/${total} (${Math.round(ectsKnownRatio * 100)}%); average known ECTS=${average(ects)}.`
      : "ECTS metadata coverage is 0 in the selected evidence window.",
    shortBandShare == null
      ? "No ECTS-based band split available because ECTS metadata is missing."
      : `Short-format (<=10 ECTS) share among known ECTS entries: ${Math.round(shortBandShare * 100)}%.`,
    priceSignals.known > 0
      ? `Price metadata coverage: ${priceSignals.known}/${priceSignals.total}; free-like signals=${priceSignals.freeSignals}; numeric price signals=${priceSignals.numericSignals}.`
      : "Price metadata coverage is 0 in the selected evidence window.",
  ];
}

function buildQuantitativeHighlights(candidates: ChatResponse["context"]["candidates"]) {
  if (candidates.length === 0) {
    return [];
  }

  const institutions = topEntries(
    candidates
      .map(candidate => String(candidate.metadata.institution ?? candidate.metadata.organization ?? ""))
      .filter(Boolean),
  );
  const categories = topEntries(
    candidates
      .map(candidate => String(candidate.metadata.category ?? candidate.metadata.theme ?? ""))
      .filter(Boolean),
  );
  const ects = extractEctsValues(candidates);
  const priceSignals = summarizePriceSignals(candidates);

  const highlights: string[] = [];
  if (institutions.length > 0) {
    highlights.push(`Top institution concentration: ${institutions.map(([name, count]) => `${name} (${count})`).join(", ")}.`);
  }
  if (categories.length > 0) {
    highlights.push(`Theme/category concentration: ${categories.map(([name, count]) => `${name} (${count})`).join(", ")}.`);
  }
  if (ects.length > 0) {
    const midBand = ects.filter(value => value > 10 && value <= 20).length;
    const pathwayBand = ects.filter(value => value >= 25 && value <= 30).length;
    highlights.push(`ECTS band counts (known only): <=10=${ects.filter(value => value <= 10).length}, 11-20=${midBand}, 25-30=${pathwayBand}.`);
  }
  if (priceSignals.known > 0) {
    highlights.push(`Price signal counts: known=${priceSignals.known}, free-like=${priceSignals.freeSignals}, numeric=${priceSignals.numericSignals}.`);
  }

  return highlights.slice(0, 4);
}

function buildPortfolioPatterns(candidates: ChatResponse["context"]["candidates"]): PortfolioPattern[] {
  const ectsValues = extractEctsValues(candidates);
  const shortShare = ectsValues.length > 0
    ? Number((ectsValues.filter(value => value <= 10).length / ectsValues.length).toFixed(2))
    : null;
  const universityCount = candidates.filter(candidate => inferInstitutionType(
    asString(candidate.metadata.category) || null,
    asString(candidate.metadata.institution) || null,
  ) === "University").length;
  const uasCount = candidates.filter(candidate => inferInstitutionType(
    asString(candidate.metadata.category) || null,
    asString(candidate.metadata.institution) || null,
  ) === "UAS").length;
  const unknownEctsCount = candidates.filter(candidate => typeof candidate.metadata.ectsNumeric !== "number").length;

  const patterns: PortfolioPattern[] = [];
  if (shortShare != null) {
    patterns.push({
      observation: `${Math.round(shortShare * 100)}% of scored contexts are <=10 ECTS.`,
      implication: "The portfolio is optimized for short-format conversion rather than long-form progression.",
      riskOrOpportunity: shortShare > 0.7
        ? "Opportunity: package short modules into larger pathways to capture continuation demand."
        : "Risk: mixed size strategy may dilute the signaling of clear study paths.",
    });
  }

  patterns.push({
    observation: `Retrieved evidence split by institution type is University=${universityCount}, UAS=${uasCount}.`,
    implication: "Category-level dominance determines where competitive differentiation is feasible.",
    riskOrOpportunity: universityCount === uasCount
      ? "Risk: parity in evidence may indicate weak positioning distinction."
      : "Opportunity: exploit the underrepresented side with targeted pathway design.",
  });

  if (unknownEctsCount > 0) {
    patterns.push({
      observation: `${unknownEctsCount} selected contexts have missing ECTS metadata.`,
      implication: "Strategic steering on stackability and progression remains partially blind.",
      riskOrOpportunity: "Risk: inconsistent scope metadata reduces recommendation quality and portfolio analytics trust.",
    });
  }

  return patterns.slice(0, 5);
}

function buildCompetitivePositioning(
  candidates: ChatResponse["context"]["candidates"],
  marketCandidates: ChatResponse["context"]["candidates"],
  focalInstitution: string | null,
) {
  const focusEcts = extractEctsValues(candidates);
  const marketEcts = extractEctsValues(marketCandidates);
  const focusTypes = topEntries(candidates.map(candidate => inferInstitutionType(
    asString(candidate.metadata.category) || null,
    asString(candidate.metadata.institution) || null,
  )), 2);
  const marketTypes = topEntries(marketCandidates.map(candidate => inferInstitutionType(
    asString(candidate.metadata.category) || null,
    asString(candidate.metadata.institution) || null,
  )), 2);

  const lines = [
    `Focal average ECTS ${average(focusEcts) ?? "n/a"} vs market baseline ${average(marketEcts) ?? "n/a"}.`,
    `Focal type mix: ${focusTypes.map(([name, count]) => `${name} (${count})`).join(", ") || "n/a"}.`,
    `Market type mix: ${marketTypes.map(([name, count]) => `${name} (${count})`).join(", ") || "n/a"}.`,
  ];
  if (focalInstitution) {
    lines.unshift(`Focal institution in this analysis: ${focalInstitution}.`);
  }
  return lines;
}

function buildInterpretation(candidates: ChatResponse["context"]["candidates"]) {
  if (candidates.length === 0) {
    return "There is not enough high-confidence evidence to interpret a stable trend.";
  }

  const institutions = topEntries(
    candidates
      .map(candidate => String(candidate.metadata.institution ?? candidate.metadata.organization ?? ""))
      .filter(Boolean),
    1,
  );

  const categories = topEntries(
    candidates
      .map(candidate => String(candidate.metadata.category ?? candidate.metadata.theme ?? ""))
      .filter(Boolean),
    2,
  );

  const dominantInstitution = institutions[0]?.[0];
  const dominantCategories = categories.map(([name]) => name).join(" and ");

  if (dominantInstitution && dominantCategories) {
    return `Evidence is concentrated around ${dominantInstitution}, with strongest signals in ${dominantCategories}, suggesting these areas currently drive discoverability in the catalog.`;
  }
  if (dominantCategories) {
    return `Evidence clusters around ${dominantCategories}, suggesting demand and visibility are concentrated in a limited set of themes.`;
  }
  return "Evidence is distributed across mixed themes without one clearly dominant center of gravity.";
}

function buildImplication(candidates: ChatResponse["context"]["candidates"]) {
  const { avgEcts } = formatDataPoints(candidates);
  if (avgEcts == null) {
    return "Implication: strengthen structured pathways and clearer packaging, because many visible offerings do not expose consistent scope signals.";
  }
  if (avgEcts >= 20) {
    return "Implication: expand pathway-oriented offers and connect them to modular entry points to support progression from short study to degree-track intent.";
  }
  if (avgEcts >= 5 && avgEcts <= 10) {
    return "Implication: keep short modular offers as acquisition channels, then bundle them into clearer 25-30 ECTS progression tracks.";
  }
  return "Implication: create a two-tier portfolio with low-friction short courses and explicit pathway stacks for learners who want continuity.";
}

function buildGapsAndRisks(candidates: ChatResponse["context"]["candidates"]) {
  const gaps: string[] = [];
  const risks: string[] = [];
  const ectsValues = extractEctsValues(candidates);
  const hasMidBand = ectsValues.some(value => value > 10 && value <= 20);
  const hasPathBand = ectsValues.some(value => value >= 25 && value <= 30);

  if (!hasMidBand) {
    gaps.push("Mid-size credentials (10-20 ECTS) are weak in the selected evidence.");
  }
  if (!hasPathBand) {
    gaps.push("Pathway-grade 25-30 ECTS structures are underrepresented.");
  }
  if (candidates.filter(candidate => typeof candidate.metadata.ectsNumeric !== "number").length > 0) {
    risks.push("Incomplete ECTS metadata weakens portfolio comparability and stackability analysis.");
  }
  if (candidates.filter(candidate => asString(candidate.metadata.language).toLowerCase() === "english" || asString(candidate.metadata.language).toLowerCase() === "en").length === 0) {
    risks.push("Limited English-signal evidence may constrain international segment growth.");
  }
  if (gaps.length === 0) {
    gaps.push("No obvious structural gaps detected from the selected evidence window.");
  }
  if (risks.length === 0) {
    risks.push("Primary risk is strategic convergence if competitors mirror similar short-course mix.");
  }

  return { gaps: gaps.slice(0, 4), risks: risks.slice(0, 3) };
}

function buildStrategicRecommendations(candidates: ChatResponse["context"]["candidates"]) {
  const recommendations: string[] = [
    "Bundle high-demand short modules into 15-30 ECTS progression tracks with explicit completion pathways.",
    "Standardize language/ECTS metadata to improve retrieval precision and portfolio steering.",
  ];

  const ectsValues = extractEctsValues(candidates);
  if (!ectsValues.some(value => value >= 25 && value <= 30)) {
    recommendations.push("Introduce at least one 25-30 ECTS flagship pathway in top-demand themes to create differentiation.");
  }
  if (!ectsValues.some(value => value > 10 && value <= 20)) {
    recommendations.push("Create 10-20 ECTS bridge credentials to improve conversion from short courses to full pathways.");
  }

  return recommendations.slice(0, 5);
}

function buildDecisionActions(candidates: ChatResponse["context"]["candidates"]): DecisionAction[] {
  const institutions = topEntries(
    candidates
      .map(candidate => String(candidate.metadata.institution ?? candidate.metadata.organization ?? ""))
      .filter(Boolean),
    3,
  );
  const ectsValues = extractEctsValues(candidates);
  const shortShare = ectsValues.length > 0
    ? Number((ectsValues.filter(value => value <= 10).length / ectsValues.length).toFixed(2))
    : null;

  const actions: DecisionAction[] = institutions.map(([institution, count]) => ({
    entity: institution,
    observation: `${count} high-scoring evidence blocks point to concentration around ${institution}.`,
    implication: "Concentration implies portfolio visibility is uneven and decision making should prioritize where evidence density is strongest.",
    action: `For ${institution}, define one explicit stack pathway (short-to-mid ECTS progression) and publish conversion metrics per pathway.`,
    evidenceRef: `institution=${institution};count=${count}`,
  }));

  if (shortShare != null) {
    actions.push({
      entity: "Portfolio structure",
      observation: `${Math.round(shortShare * 100)}% of known ECTS entries are <=10 ECTS.`,
      implication: "A short-format heavy mix supports discovery but can weaken progression without mid-size bridge credentials.",
      action: "Add 10-20 ECTS bridge offers tied to the most represented institutions/themes and measure continuation rate.",
      evidenceRef: `shortShare=${shortShare}`,
    });
  }

  return actions.slice(0, 5);
}

function fallbackResponse(
  prompt: string,
  candidates: ChatResponse["context"]["candidates"],
  marketCandidates: ChatResponse["context"]["candidates"],
  focalInstitution: string | null,
): StrategicAnswer {
  const patterns = candidates.slice(0, 3).map((candidate) => {
    if (candidate.kind === "organizationBrief") {
      return `Organization context: ${String(candidate.metadata.organization ?? "Unknown")}`;
    }
    if (candidate.kind === "themeBrief") {
      return `Theme context: ${String(candidate.metadata.theme ?? "Unknown")}`;
    }
    return `Course signal: ${String(candidate.metadata.title ?? "Unknown title")}`;
  });

  return {
    schema: "broad",
    summary: `Retrieved ${candidates.length} relevant context blocks for prompt: "${prompt}"`,
    insights: buildInsights(candidates),
    patterns,
    interpretation: buildInterpretation(candidates),
    implication: buildImplication(candidates),
    recommendations: [
      "Refine with institution/category filters for tighter results.",
      "Ask a follow-up for deeper detail on one identified theme.",
    ],
    evidenceStats: buildEvidenceStats(candidates),
    quantitativeHighlights: buildQuantitativeHighlights(candidates),
    marketStructure: buildMarketStructure(candidates),
    portfolioPatterns: buildPortfolioPatterns(candidates),
    decisionActions: buildDecisionActions(candidates),
    competitivePositioning: buildCompetitivePositioning(candidates, marketCandidates, focalInstitution),
    gapsAndRisks: buildGapsAndRisks(candidates),
    strategicRecommendations: buildStrategicRecommendations(candidates),
    courseLinks: [],
  };
}

function fallbackSpecificAnswer(
  prompt: string,
  candidates: ChatResponse["context"]["candidates"],
  courseLinks: SpecificAnswer["courseLinks"],
): SpecificAnswer {
  const matchedCourses = candidates
    .filter(candidate => candidate.kind === "chunk")
    .slice(0, 5)
    .map(candidate => ({
      title: asString(candidate.metadata.title) || "Unknown course",
      url: asString(candidate.metadata.courseUrl),
      institution: asString(candidate.metadata.institution) || undefined,
      whyRelevant: `Matched retrieval context (cosine=${candidate.cosineScore.toFixed(3)}).`,
    }))
    .filter(row => row.url);

  return {
    schema: "specific",
    summary: `Retrieved ${matchedCourses.length} course-level matches for "${prompt}".`,
    directAnswer: matchedCourses.length > 0
      ? "Based on retrieved course chunks, these are the most relevant matches."
      : "No direct course-level match was found with sufficient confidence.",
    matchedCourses,
    eligibilityNotes: [],
    prerequisiteNotes: [],
    deadlineNotes: [],
    recommendations: [
      "If this is still too broad, include institution, ECTS, or field constraints.",
    ],
    courseLinks,
  };
}

function parsePortfolioPatterns(value: unknown): PortfolioPattern[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const row = item as Record<string, unknown>;
      const observation = asString(row.observation);
      const implication = asString(row.implication);
      const riskOrOpportunity = asString(row.riskOrOpportunity ?? row.riskOpportunity ?? row.risk_or_opportunity);
      if (!observation || !implication || !riskOrOpportunity) {
        return null;
      }
      return { observation, implication, riskOrOpportunity };
    })
    .filter((item): item is PortfolioPattern => item !== null);
}

function parseDecisionActions(value: unknown): DecisionAction[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item): DecisionAction | null => {
      if (!item || typeof item !== "object") {
        return null;
      }
      const row = item as Record<string, unknown>;
      const entity = asString(row.entity);
      const observation = asString(row.observation);
      const implication = asString(row.implication);
      const action = asString(row.action);
      const evidenceRef = asString(row.evidenceRef) || undefined;
      if (!entity || !observation || !implication || !action) {
        return null;
      }
      if (evidenceRef) {
        return { entity, observation, implication, action, evidenceRef };
      }
      return { entity, observation, implication, action };
    })
    .filter((item): item is DecisionAction => item !== null);
}

function isWeakDecisionAction(item: DecisionAction) {
  const combined = `${item.observation} ${item.implication} ${item.action}`.toLowerCase();
  const weakTerms = ["optimize", "synergy", "holistic", "leverage", "strategic alignment", "best practice"];
  const hasWeakBuzzword = weakTerms.some(term => combined.includes(term));
  return hasWeakBuzzword || item.observation.length < 20 || item.implication.length < 20 || item.action.length < 20;
}

function enforceDecisionActions(answer: StrategicAnswer, fallback: StrategicAnswer) {
  const current = answer.decisionActions ?? [];
  const valid = current.filter(item => !isWeakDecisionAction(item));
  if (valid.length >= 2) {
    return answer;
  }
  return {
    ...answer,
    decisionActions: fallback.decisionActions ?? [],
  };
}

function mergeStrategicAnswer(
  parsed: Record<string, unknown> | null,
  fallback: StrategicAnswer,
  courseLinks: StrategicAnswer["courseLinks"],
): StrategicAnswer {
  if (!parsed) {
    return { ...fallback, courseLinks };
  }

  const summary = asString(parsed.summary) || fallback.summary;
  const insights = toStringArray(parsed.insights);
  const patterns = toStringArray(parsed.patterns);
  const interpretation = asString(parsed.interpretation) || fallback.interpretation;
  const implication = asString(parsed.implication) || fallback.implication;
  const recommendations = toStringArray(parsed.recommendations);
  const evidenceStats = toStringArray(parsed.evidenceStats);
  const quantitativeHighlights = toStringArray(parsed.quantitativeHighlights);
  const marketStructure = toStringArray(parsed.marketStructure);
  const portfolioPatterns = parsePortfolioPatterns(parsed.portfolioPatterns);
  const competitivePositioning = toStringArray(parsed.competitivePositioning);
  const decisionActions = parseDecisionActions(parsed.decisionActions);
  const gapsAndRisksNode = parsed.gapsAndRisks as Record<string, unknown> | undefined;
  const gaps = toStringArray(gapsAndRisksNode?.gaps ?? parsed.gaps);
  const risks = toStringArray(gapsAndRisksNode?.risks ?? parsed.risks);
  const strategicRecommendations = toStringArray(parsed.strategicRecommendations);

  return {
    schema: "broad",
    summary,
    insights: insights.length > 0 ? insights : fallback.insights,
    patterns: patterns.length > 0 ? patterns : fallback.patterns,
    interpretation,
    implication,
    recommendations: recommendations.length > 0 ? recommendations : fallback.recommendations,
    evidenceStats: evidenceStats.length > 0 ? evidenceStats : fallback.evidenceStats,
    quantitativeHighlights: quantitativeHighlights.length > 0 ? quantitativeHighlights : fallback.quantitativeHighlights,
    marketStructure: marketStructure.length > 0 ? marketStructure : fallback.marketStructure,
    portfolioPatterns: portfolioPatterns.length > 0 ? portfolioPatterns : fallback.portfolioPatterns,
    decisionActions: decisionActions.length > 0 ? decisionActions : fallback.decisionActions,
    competitivePositioning: competitivePositioning.length > 0 ? competitivePositioning : fallback.competitivePositioning,
    gapsAndRisks: {
      gaps: gaps.length > 0 ? gaps : fallback.gapsAndRisks.gaps,
      risks: risks.length > 0 ? risks : fallback.gapsAndRisks.risks,
    },
    strategicRecommendations: strategicRecommendations.length > 0 ? strategicRecommendations : fallback.strategicRecommendations,
    courseLinks,
  };
}

function parseSpecificMatchedCourses(value: unknown): SpecificAnswer["matchedCourses"] {
  if (!Array.isArray(value)) {
    return [];
  }
  const rows = value
    .map((item): SpecificAnswer["matchedCourses"][number] | null => {
      if (!item || typeof item !== "object") {
        return null;
      }
      const row = item as Record<string, unknown>;
      const title = asString(row.title);
      const url = asString(row.url);
      const institutionRaw = asString(row.institution);
      const whyRelevant = asString(row.whyRelevant ?? row.reason);
      if (!title || !url || !whyRelevant) {
        return null;
      }
      return {
        title,
        url,
        institution: institutionRaw || undefined,
        whyRelevant,
      };
    })
    .filter((item): item is SpecificAnswer["matchedCourses"][number] => item !== null);
  return rows;
}

function mergeSpecificAnswer(
  parsed: Record<string, unknown> | null,
  fallback: SpecificAnswer,
  courseLinks: SpecificAnswer["courseLinks"],
): SpecificAnswer {
  if (!parsed) {
    return { ...fallback, courseLinks };
  }

  const summary = asString(parsed.summary) || fallback.summary;
  const directAnswer = asString(parsed.directAnswer ?? parsed.answer) || fallback.directAnswer;
  const matchedCourses = parseSpecificMatchedCourses(parsed.matchedCourses);
  const eligibilityNotes = toStringArray(parsed.eligibilityNotes);
  const prerequisiteNotes = toStringArray(parsed.prerequisiteNotes);
  const deadlineNotes = toStringArray(parsed.deadlineNotes);
  const recommendations = toStringArray(parsed.recommendations);

  return {
    schema: "specific",
    summary,
    directAnswer,
    matchedCourses: matchedCourses.length > 0 ? matchedCourses : fallback.matchedCourses,
    eligibilityNotes: eligibilityNotes.length > 0 ? eligibilityNotes : fallback.eligibilityNotes,
    prerequisiteNotes: prerequisiteNotes.length > 0 ? prerequisiteNotes : fallback.prerequisiteNotes,
    deadlineNotes: deadlineNotes.length > 0 ? deadlineNotes : fallback.deadlineNotes,
    recommendations: recommendations.length > 0 ? recommendations : fallback.recommendations,
    courseLinks,
  };
}

export class ChatOrchestrator {
  constructor(
    private readonly retrievalService: RetrievalService,
    private readonly llm: GeminiService,
  ) {}

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const mode = request.mode ?? detectQueryIntent(request.prompt);
    const scopeResult = await classifyQueryScope(request.prompt, this.llm);
    if (scopeResult.scope === "basic") {
      return {
        mode,
        confidence: 0,
        context: {
          selectedCount: 0,
          candidates: [],
        },
        answer: createBasicAnswer(mode, request.prompt),
      };
    }

    if (scopeResult.scope === "offtopic") {
      return {
        mode,
        confidence: 0,
        context: {
          selectedCount: 0,
          candidates: [],
        },
        answer: createRefusalAnswer(mode, request.prompt),
      };
    }

    const retrievalPolicy = buildAdaptiveRetrievalPolicy({
      prompt: request.prompt,
      mode,
      requestedTopK: request.topK,
      defaultTopK: env.DEFAULT_TOP_K,
    });

    const factualLookup = isFactualLookupPrompt(request.prompt);
    const includeRecommendations = asksForRecommendations(request.prompt);
    const institutionFilters = normalizeInstitutionFilter(request.filters?.institution);
    const focalInstitution = institutionFilters.length > 0 ? institutionFilters.join(", ") : null;
    let candidates = await this.retrievalService.retrieve({
      prompt: request.prompt,
      filters: request.filters,
      intent: mode,
      topK: retrievalPolicy.initialTopK,
    });

    if (topChunkCosine(candidates) < CHUNK_CONFIDENCE_THRESHOLD || candidates.length === 0) {
      return {
        mode,
        confidence: candidates.length === 0
          ? 0
          : averageChunkCosine(candidates),
        clarifyingQuestion: "Could you narrow the scope (institution, category, language, or ECTS range)?",
        context: {
          selectedCount: candidates.length,
          candidates,
        },
        answer: createNotEnoughDataAnswer(mode),
      };
    }

    if (retrievalPolicy.shouldEscalateToFullData) {
      const expandedCandidates = await this.retrievalService.retrieve({
        prompt: request.prompt,
        filters: undefined,
        intent: mode,
        topK: retrievalPolicy.expandedTopK,
      });
      if (expandedCandidates.length > 0) {
        candidates = expandedCandidates;
      }
    }

    if (topChunkCosine(candidates) < CHUNK_CONFIDENCE_THRESHOLD || candidates.length === 0) {
      return {
        mode,
        confidence: candidates.length === 0
          ? 0
          : averageChunkCosine(candidates),
        clarifyingQuestion: "Could you narrow the scope (institution, category, language, or ECTS range)?",
        context: {
          selectedCount: candidates.length,
          candidates,
        },
        answer: createNotEnoughDataAnswer(mode),
      };
    }

    const marketCandidates = focalInstitution && mode === "broad"
      ? await this.retrievalService.retrieve({
          prompt: request.prompt,
          filters: {
            ...(request.filters ?? {}),
            institution: undefined,
          },
          intent: mode,
          topK: retrievalPolicy.initialTopK,
        })
      : candidates;

    const confidence = candidates.length === 0
      ? 0
      : averageChunkCosine(candidates);

    if (confidence < env.MIN_RELEVANCE_SCORE || candidates.length === 0) {
      return {
        mode,
        confidence,
        clarifyingQuestion: "Could you narrow the scope (institution, category, language, or ECTS range)?",
        context: {
          selectedCount: candidates.length,
          candidates,
        },
        answer: createNotEnoughDataAnswer(mode),
      };
    }

    const analysisMemoryLines = await buildAnalysisMemoryBuffer(
      this.llm,
      request.prompt,
      candidates,
      retrievalPolicy.analysisContextSize,
    );

    if (mode === "specific") {
      const courseLinks = buildCourseLinks(candidates);
      const contextLines = buildContextSummaryLines(candidates, "specific-context");
      const specificPrompt = [
        "You are a precise higher-education course assistant for Continuos/opin.fi.",
        "Use internal ReACT-style reasoning privately: gather evidence -> validate relevance -> compose answer.",
        "Use internal chain-of-thought privately. Never reveal reasoning steps.",
        "Answer with course-level details only.",
        "Return only JSON with keys:",
        "{\"summary\":string,\"directAnswer\":string,\"matchedCourses\":[{\"title\":string,\"url\":string,\"institution\":string,\"whyRelevant\":string}],\"eligibilityNotes\":string[],\"prerequisiteNotes\":string[],\"deadlineNotes\":string[],\"recommendations\":string[]}",
        "Rules:",
        "- Keep directAnswer concrete and evidence-bound.",
        "- If evidence is weak, state uncertainty explicitly.",
        "- Do not include markdown or prose outside JSON.",
        `Question: ${request.prompt}`,
        "Analysis memory:",
        ...analysisMemoryLines,
        "Retrieved context:",
        ...contextLines,
      ].join("\n");

      const parsedSpecific = await this.llm.generateStructuredJson(specificPrompt);
      const fallbackSpecific = fallbackSpecificAnswer(request.prompt, candidates, courseLinks);
      const specificAnswer = mergeSpecificAnswer(parsedSpecific, fallbackSpecific, courseLinks);
      return {
        mode,
        confidence,
        context: {
          selectedCount: candidates.length,
          candidates,
        },
        answer: specificAnswer,
      };
    }

    const contextLines = buildContextSummaryLines(candidates, "focal");
    const baselineLines = (!factualLookup && focalInstitution)
      ? buildContextSummaryLines(marketCandidates, "market-baseline")
      : [];
    const llmPrompt = [
      "You are an expert analyst and editor for higher-education portfolio evidence.",
      "Use internal ReACT-style reasoning privately: inspect evidence -> test hypothesis -> synthesize output.",
      "Use internal chain-of-thought privately. Do not output hidden reasoning.",
      "Avoid marketing language, generic advice, obvious statements, and consulting buzzwords.",
      factualLookup
        ? "This is a factual lookup request. Answer directly and concretely first."
        : "Audience: portfolio decision makers at a specific university or UAS.",
      factualLookup
        ? "For factual lookup requests, prioritize precise entity-level facts over strategic narrative."
        : "Use reasoning chain: data -> pattern -> interpretation -> implication.",
      factualLookup
        ? "If asked about field of study, list each requested institution with observed fields and counts from evidence."
        : "Prioritize portfolio-level and ecosystem-level statistics over course-vs-course comparisons.",
      factualLookup
        ? "When metadata is incomplete, explicitly report coverage limits per institution."
        : "Ground claims in aggregate evidence signals (counts, shares, concentration, distribution, metadata coverage).",
      factualLookup
        ? "For factual lookup requests, keep statements evidence-bound and avoid generic strategic claims."
        : "Each insight, pattern, and recommendation MUST include: (1) Data: quantified signal from evidence, (2) Pattern: what changes or concentrates, (3) Why it matters: explicit decision relevance.",
      factualLookup
        ? "If evidence is missing for an institution, state that gap explicitly."
        : "If any of Data, Pattern, or Why-it-matters is missing, the output is invalid.",
      factualLookup
        ? "Do not infer institutional strategy from weak evidence; keep to observable facts."
        : "Do NOT infer institutional strategy unless supported by at least two independent signals (for example ECTS distribution + volume + category/language mix).",
      factualLookup
        ? "When evidence is weak, state uncertainty explicitly."
        : "If evidence is weak, downgrade claims using explicit uncertainty language such as 'suggests', 'indicates', or 'limited evidence'.",
      factualLookup
        ? "Keep section boundaries strict and avoid repeating the same number in multiple sections unless required for clarity."
        : "Avoid repeating the same statistic across multiple sections.",
      factualLookup
        ? "For factual output, keep findings compact and non-duplicative."
        : "Section roles are strict: insights = key findings with meaning; quantitativeHighlights = raw numbers only (no interpretation); patterns = system-level structural behavior (not single isolated stats).",
      factualLookup
        ? "Every major claim must be tied to at least one explicit signal in evidence."
        : "Every major claim must be traceable to at least one signal: ECTS values, course counts, language distribution, or category/type.",
      factualLookup
        ? "Include price evidence when available and explicitly state when price coverage is limited."
        : "Include price metadata as a first-class signal when available; if sparse, explicitly state coverage limits.",
      factualLookup
        ? "If support is missing, remove the claim."
        : "If no supporting signal exists, remove the claim.",
      factualLookup
        ? "Before finalizing, drop unsupported or duplicated lines and keep explicit data references."
        : "Before finalizing: remove any sentence that does not reference data or comparison; remove duplicated insight across sections; ensure at least two insights include numeric comparison; ensure no banned generic phrases remain.",
      factualLookup
        ? "Prefer specificity and directness."
        : "Quality criteria: specificity (numbers/ranges/comparisons), actionability (decision-maker can act), non-generic (cannot apply to a random institution). If any section fails, rewrite it.",
      "Do not rank individual courses as best/worst and do not write pairwise course comparisons.",
      "If you infer course content from title or theme, keep it brief and hedged as a hypothesis, not as a confirmed fact.",
      factualLookup
        ? "Do not include broad strategy language unless the user explicitly requests strategy."
        : "Disallow generic statements that could apply to any university system. Invalid examples: 'focus on accessibility', 'important for internationalization', 'enhance flexibility', 'improve competitiveness'.",
      factualLookup
        ? "Keep wording concrete and tied to institutions and counts."
        : "If a statement could apply to any institution without provided data, remove it.",
      factualLookup
        ? "When comparing institutions, use explicit directional wording."
        : "All comparisons must be explicit and directional: use 'higher/lower than', 'more/less concentrated than', or 'over/under baseline'. Avoid isolated statistics without comparison.",
      factualLookup
        ? "For institution lookup, compare entities directly when evidence allows."
        : "At least 2 insights must include cross-institution comparison when more than one institution appears in evidence.",
      factualLookup
        ? "If implication language is used, keep it decision-relevant and concise."
        : "Implications must describe a trade-off or strategic consequence: what capability is gained, what is sacrificed, and what decision this forces.",
      factualLookup
        ? "Do not add implications when not asked; prioritize direct factual answers."
        : "Avoid descriptive implications. Only decision-relevant consequences are valid.",
      "Force explicit flow in each decision action: Observation -> Implication -> Action.",
      "Each decision action must target one specific entity (institution or portfolio segment), include a measurable change (ECTS range, share, or module count), and be implementable in portfolio design context.",
      "Avoid vague action verbs like 'improve', 'enhance', or 'leverage'.",
      "Every recommendation must mention a concrete entity (institution, theme, or portfolio segment) and reference prior evidence.",
      "After each key statistic, include why it matters for decisions.",
      factualLookup
        ? "For factual lookup requests, set recommendations/strategicRecommendations/decisionActions to empty arrays unless the user explicitly asks for actions or recommendations."
        : "Provide actionable outputs where relevant.",
      "Return only JSON object with these keys:",
      "{\"summary\":string,\"insights\":string[],\"patterns\":string[],\"interpretation\":string,\"implication\":string,\"recommendations\":string[],\"evidenceStats\":string[],\"quantitativeHighlights\":string[],\"marketStructure\":string[],\"portfolioPatterns\":[{\"observation\":string,\"implication\":string,\"riskOrOpportunity\":string}],\"decisionActions\":[{\"entity\":string,\"observation\":string,\"implication\":string,\"action\":string,\"evidenceRef\":string}],\"competitivePositioning\":string[],\"gapsAndRisks\":{\"gaps\":string[],\"risks\":string[]},\"strategicRecommendations\":string[]}.",
      focalInstitution
        ? (factualLookup
            ? `Requested institutions: ${focalInstitution}. Keep response scoped to these institutions unless needed for explicit data-quality context.`
            : `Focal institution: ${focalInstitution}. Compare focal evidence to market baseline distributions, concentration, and coverage.`)
        : (factualLookup
            ? "No focal institution set. Still answer concretely from retrieved evidence."
            : "No focal institution set. Provide ecosystem-level strategic diagnosis."),
      `Question: ${request.prompt}`,
      "Analysis memory:",
      ...analysisMemoryLines,
      "Focal context:",
      ...contextLines,
      ...(baselineLines.length > 0 ? ["Market baseline context:", ...baselineLines] : []),
    ].join("\n");

    const parsed = await this.llm.generateStructuredStrategicBrief(llmPrompt);
    const fallback = fallbackResponse(request.prompt, candidates, marketCandidates, focalInstitution);
    const merged = mergeStrategicAnswer(parsed, fallback, []);
    const answer = enforceDecisionActions(merged, fallback);
    const normalizedAnswer = (factualLookup && !includeRecommendations)
      ? {
          ...answer,
          recommendations: [],
          strategicRecommendations: [],
          decisionActions: [],
        }
      : answer;

    return {
      mode,
      confidence,
      context: {
        selectedCount: candidates.length,
        candidates,
      },
      answer: {
        ...normalizedAnswer,
        schema: "broad",
        courseLinks: [],
      },
    };
  }
}
