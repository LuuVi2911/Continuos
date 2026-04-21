export type CourseRecord = {
  url: string;
  title: string;
  institution: string;
  category?: string | null;
  language?: string | null;
  dates?: Record<string, string | null> | null;
  field_of_study?: string | null;
  contact_detail?: string | null;
  price?: string | null;
  ects?: string | null;
  ects_numeric?: number | null;
  level?: string | null;
  delivery_mode?: string | null;
  course_code?: string | null;
  child_links?: string[] | null;
  course_domain_label?: CourseDomainLabel | null;
};

export type CourseDomainLabel
  = | "engineering"
    | "business"
    | "healthcare"
    | "it_digital"
    | "education"
    | "arts_design"
    | "social_services"
    | "language_communication"
    | "natural_science"
    | "other";

export type ChunkType = "summary" | "detail";

export type CourseChunkDocument = {
  chunkKey: string;
  courseUrl: string;
  chunkType: ChunkType;
  chunkIndex: number;
  module: string | null;
  difficulty: string | null;
  text: string;
  tokenCount: number;
  charCount: number;
  embedding: number[];
  metadata: {
    title: string;
    institution: string;
    category: string | null;
    language: string | null;
    ectsNumeric: number | null;
    courseDomainLabel: CourseDomainLabel | null;
  };
};

export type OrganizationBriefDocument = {
  organization: string;
  summary: string;
  keyThemes: string[];
  languageStats: Record<string, number>;
  categoryStats: Record<string, number>;
  ectsStats: {
    average: number | null;
    min: number | null;
    max: number | null;
  };
  sampleSize: number;
  sourceVersion: string;
  generatedAt: Date;
};

export type ThemeBriefDocument = {
  theme: string;
  summary: string;
  keyPatterns: string[];
  organizationStats: Record<string, number>;
  languageStats: Record<string, number>;
  ectsStats: {
    average: number | null;
    min: number | null;
    max: number | null;
  };
  sampleSize: number;
  sourceVersion: string;
  generatedAt: Date;
};

export type IngestionStats = {
  recordsRead: number;
  coursesUpserted: number;
  chunksUpserted: number;
  orgBriefsUpserted: number;
  themeBriefsUpserted: number;
};

export type QueryIntent = "broad" | "specific";

export type QueryFilters = {
  institution?: string | string[];
  category?: string;
  language?: string;
  courseDomainLabel?: CourseDomainLabel;
  minEcts?: number;
  maxEcts?: number;
};

export type CandidateDocument = {
  kind: "chunk" | "organizationBrief" | "themeBrief";
  id: string;
  text: string;
  metadata: Record<string, unknown>;
  cosineScore: number;
  metadataPrior: number;
  finalScore: number;
};

export type ChatRequest = {
  prompt: string;
  filters?: QueryFilters;
  topK?: number;
  mode?: QueryIntent;
};

export type ChatResponse = {
  mode: QueryIntent;
  confidence: number;
  clarifyingQuestion?: string;
  context: {
    selectedCount: number;
    candidates: CandidateDocument[];
  };
  answer: BroadAnswer | SpecificAnswer;
};

export type CourseLink = {
  title: string;
  url: string;
};

export type BroadAnswer = {
  schema: "broad";
  summary: string;
  insights: string[];
  patterns: string[];
  interpretation: string;
  implication: string;
  recommendations: string[];
  evidenceStats?: string[];
  quantitativeHighlights?: string[];
  marketStructure: string[];
  portfolioPatterns: Array<{
    observation: string;
    implication: string;
    riskOrOpportunity: string;
  }>;
  decisionActions?: Array<{
    entity: string;
    observation: string;
    implication: string;
    action: string;
    evidenceRef?: string;
  }>;
  competitivePositioning: string[];
  gapsAndRisks: {
    gaps: string[];
    risks: string[];
  };
  strategicRecommendations: string[];
  courseLinks: CourseLink[];
};

export type SpecificAnswer = {
  schema: "specific";
  summary: string;
  directAnswer: string;
  matchedCourses: Array<{
    title: string;
    url: string;
    institution?: string;
    whyRelevant: string;
  }>;
  eligibilityNotes: string[];
  prerequisiteNotes: string[];
  deadlineNotes: string[];
  recommendations: string[];
  courseLinks: CourseLink[];
};
