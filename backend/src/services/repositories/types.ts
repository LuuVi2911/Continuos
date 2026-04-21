import type {
  CourseChunkDocument,
  CourseRecord,
  OrganizationBriefDocument,
  ThemeBriefDocument,
} from "../chatbot/types";

export type RepositoryIngestionCompletion = {
  sourceVersion: string;
  recordsRead: number;
  coursesUpserted: number;
  chunksUpserted: number;
  orgBriefsUpserted: number;
  themeBriefsUpserted: number;
  endedAt: Date;
};

export type RetrievalFilters = {
  institution?: string | string[];
  category?: string;
  language?: string;
  courseDomainLabel?: string;
  minEcts?: number;
  maxEcts?: number;
};

export type SimilaritySearchRow = {
  id: string;
  chunkKey: string;
  chunkType: "summary" | "detail";
  text: string;
  module: string | null;
  difficulty: string | null;
  courseId: string;
  courseUrl: string;
  title: string;
  institution: string;
  category: string | null;
  language: string | null;
  courseDomainLabel: string | null;
  ectsNumeric: number | null;
  price: string | null;
  cosineScore: number;
};

export type OrganizationBriefRow = {
  id: string;
  organization: string;
  summary: string;
  sampleSize: number;
  categoryStats: unknown;
  languageStats: unknown;
};

export type ThemeBriefRow = {
  id: string;
  theme: string;
  summary: string;
  sampleSize: number;
  organizationStats: unknown;
  languageStats: unknown;
};

export type ChatbotRepositoryContract = {
  runIngestionRecord: (startedAt: Date) => Promise<{ id: string }>;
  completeIngestionRecord: (id: string, payload: RepositoryIngestionCompletion) => Promise<unknown>;
  failIngestionRecord: (id: string, errorMessage: string, endedAt: Date) => Promise<unknown>;
  upsertCourse: (course: CourseRecord) => Promise<string>;
  replaceCourseChunks: (courseId: string, docs: CourseChunkDocument[]) => Promise<number>;
  replaceOrganizationBriefs: (briefs: OrganizationBriefDocument[]) => Promise<number>;
  replaceThemeBriefs: (briefs: ThemeBriefDocument[]) => Promise<number>;
  listOrganizationBriefs: () => Promise<OrganizationBriefRow[]>;
  listThemeBriefs: () => Promise<ThemeBriefRow[]>;
  similaritySearch: (options: {
    queryVector: number[];
    intent: "broad" | "specific";
    filters?: RetrievalFilters;
    limit: number;
  }) => Promise<SimilaritySearchRow[]>;
  retrievalHealth: () => Promise<{
    courseCount: number;
    chunkCount: number;
    orgBriefCount: number;
    themeBriefCount: number;
  }>;
};
