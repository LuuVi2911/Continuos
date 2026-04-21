import type { CandidateDocument, QueryFilters, QueryIntent } from "../chatbot/types";
import type { EmbeddingService } from "../embedding/embedding-service";
import type { ChatbotRepositoryContract } from "../repositories/types";

import { env } from "../../env";
import { computeMetadataPrior } from "./scoring";

type RetrieveOptions = {
  prompt: string;
  filters?: QueryFilters;
  intent: QueryIntent;
  topK?: number;
};

export class RetrievalService {
  constructor(
    private readonly repository: ChatbotRepositoryContract,
    private readonly embeddingService: EmbeddingService,
  ) {}

  private async fetchChunksByIntent(options: RetrieveOptions, queryVector: number[]) {
    const topK = options.topK ?? env.DEFAULT_TOP_K;
    if (options.intent === "broad") {
      const summaryCandidates = await this.repository.similaritySearch({
        queryVector,
        intent: "broad",
        filters: options.filters,
        limit: Math.max(topK * 2, 16),
      });

      const chosenCourseIds = summaryCandidates
        .slice(0, Math.max(3, Math.floor(topK / 2)))
        .map(item => item.courseId);

      const detailCandidates = await this.repository.similaritySearch({
        queryVector,
        intent: "specific",
        filters: options.filters,
        limit: Math.max(topK, 8),
      });

      const expandedDetails = detailCandidates.filter(item => chosenCourseIds.includes(item.courseId));
      return [...summaryCandidates, ...expandedDetails];
    }

    return this.repository.similaritySearch({
      queryVector,
      intent: "specific",
      filters: options.filters,
      limit: Math.max(topK * 2, 16),
    });
  }

  async retrieve(options: RetrieveOptions) {
    const [queryVector] = await this.embeddingService.embedTexts([options.prompt]);
    const rawCandidates = await this.fetchChunksByIntent(options, queryVector);
    const [orgBriefs, themeBriefs] = await Promise.all([
      this.repository.listOrganizationBriefs(),
      this.repository.listThemeBriefs(),
    ]);

    const chunkCandidates: CandidateDocument[] = rawCandidates.map((candidate) => {
      const metadataPrior = computeMetadataPrior(options.filters, {
        institution: candidate.institution,
        category: candidate.category,
        language: candidate.language,
        courseDomainLabel: candidate.courseDomainLabel,
        ectsNumeric: candidate.ectsNumeric,
      });
      return {
        kind: "chunk",
        id: candidate.id,
        text: candidate.text,
        metadata: {
          chunkKey: candidate.chunkKey,
          chunkType: candidate.chunkType,
          courseId: candidate.courseId,
          courseUrl: candidate.courseUrl,
          title: candidate.title,
          institution: candidate.institution,
          category: candidate.category,
          language: candidate.language,
          courseDomainLabel: candidate.courseDomainLabel,
          ectsNumeric: candidate.ectsNumeric,
          price: candidate.price,
        },
        cosineScore: candidate.cosineScore,
        metadataPrior,
        finalScore: candidate.cosineScore,
      };
    });

    const orgCandidates: CandidateDocument[] = options.intent === "broad"
      ? orgBriefs.map((brief) => {
          const text = `${brief.organization}: ${brief.summary}`;
          const metadataPrior = computeMetadataPrior(options.filters, {
            institution: brief.organization,
          });
          return {
            kind: "organizationBrief",
            id: brief.id,
            text,
            metadata: {
              organization: brief.organization,
              sampleSize: brief.sampleSize,
              categoryStats: brief.categoryStats,
              languageStats: brief.languageStats,
            },
            cosineScore: 0.6,
            metadataPrior,
            finalScore: 0.6,
          };
        })
      : [];

    const themeCandidates: CandidateDocument[] = options.intent === "broad"
      ? themeBriefs.map((brief) => {
          const text = `${brief.theme}: ${brief.summary}`;
          const metadataPrior = computeMetadataPrior(options.filters, {
            category: brief.theme,
          });
          return {
            kind: "themeBrief",
            id: brief.id,
            text,
            metadata: {
              theme: brief.theme,
              sampleSize: brief.sampleSize,
              organizationStats: brief.organizationStats,
              languageStats: brief.languageStats,
            },
            cosineScore: 0.58,
            metadataPrior,
            finalScore: 0.58,
          };
        })
      : [];

    const ranked = [...chunkCandidates, ...orgCandidates, ...themeCandidates]
      .sort((left, right) => right.cosineScore - left.cosineScore);

    const deduped = new Map<string, CandidateDocument>();
    for (const candidate of ranked) {
      const dedupeKey = candidate.kind === "chunk"
        ? String(candidate.metadata.courseId ?? candidate.id)
        : `${candidate.kind}:${candidate.id}`;
      if (!deduped.has(dedupeKey)) {
        deduped.set(dedupeKey, candidate);
      }
    }

    return [...deduped.values()]
      .filter(candidate => candidate.kind !== "chunk" || candidate.cosineScore >= env.MIN_RELEVANCE_SCORE)
      .slice(0, options.topK ?? env.DEFAULT_TOP_K);
  }
}
