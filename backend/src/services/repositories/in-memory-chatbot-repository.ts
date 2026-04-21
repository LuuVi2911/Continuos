import { randomUUID } from "node:crypto";

import type {
  CourseChunkDocument,
  CourseRecord,
  OrganizationBriefDocument,
  ThemeBriefDocument,
} from "../chatbot/types";
import type { ChatbotRepositoryContract, RepositoryIngestionCompletion, RetrievalFilters } from "./types";

import { cosineSimilarity } from "../retrieval/scoring";

type StoredCourse = {
  id: string;
  record: CourseRecord;
};

type StoredChunk = CourseChunkDocument & {
  id: string;
  courseId: string;
};

export class InMemoryChatbotRepository implements ChatbotRepositoryContract {
  private readonly courses = new Map<string, StoredCourse>();
  private readonly chunks = new Map<string, StoredChunk[]>();
  private organizationBriefs: OrganizationBriefDocument[] = [];
  private themeBriefs: ThemeBriefDocument[] = [];
  private readonly ingestionRuns = new Map<string, { id: string; status: "running" | "completed" | "failed" }>();

  async runIngestionRecord(_startedAt: Date) {
    const id = randomUUID();
    this.ingestionRuns.set(id, { id, status: "running" });
    return { id };
  }

  async completeIngestionRecord(id: string, _payload: RepositoryIngestionCompletion) {
    const run = this.ingestionRuns.get(id);
    if (run) {
      run.status = "completed";
    }
  }

  async failIngestionRecord(id: string, _errorMessage: string, _endedAt: Date) {
    const run = this.ingestionRuns.get(id);
    if (run) {
      run.status = "failed";
    }
  }

  async upsertCourse(course: CourseRecord) {
    const existing = this.courses.get(course.url);
    if (existing) {
      existing.record = course;
      return existing.id;
    }
    const id = randomUUID();
    this.courses.set(course.url, { id, record: course });
    return id;
  }

  async replaceCourseChunks(courseId: string, docs: CourseChunkDocument[]) {
    const rows: StoredChunk[] = docs.map(doc => ({
      ...doc,
      id: randomUUID(),
      courseId,
    }));
    this.chunks.set(courseId, rows);
    return rows.length;
  }

  async replaceOrganizationBriefs(briefs: OrganizationBriefDocument[]) {
    this.organizationBriefs = briefs;
    return briefs.length;
  }

  async replaceThemeBriefs(briefs: ThemeBriefDocument[]) {
    this.themeBriefs = briefs;
    return briefs.length;
  }

  async listOrganizationBriefs() {
    return this.organizationBriefs.map((brief) => {
      return {
        ...brief,
        id: randomUUID(),
      };
    });
  }

  async listThemeBriefs() {
    return this.themeBriefs.map((brief) => {
      return {
        ...brief,
        id: randomUUID(),
      };
    });
  }

  async similaritySearch(options: {
    queryVector: number[];
    intent: "broad" | "specific";
    filters?: RetrievalFilters;
    limit: number;
  }) {
    const rows: Array<{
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
    }> = [];

    const targetChunkType = options.intent === "broad" ? "summary" : "detail";
    for (const course of this.courses.values()) {
      const chunkRows = this.chunks.get(course.id) ?? [];
      for (const chunk of chunkRows) {
        if (chunk.chunkType !== targetChunkType) {
          continue;
        }
        if (options.filters?.institution) {
          const filterInstitutions = Array.isArray(options.filters.institution)
            ? options.filters.institution
            : [options.filters.institution];
          const matchesInstitution = filterInstitutions.some(filterInstitution =>
            course.record.institution.toLowerCase().includes(filterInstitution.toLowerCase()),
          );
          if (!matchesInstitution) {
            continue;
          }
        }
        if (options.filters?.category && !(course.record.category ?? "").toLowerCase().includes(options.filters.category.toLowerCase())) {
          continue;
        }
        if (options.filters?.language && !(course.record.language ?? "").toLowerCase().includes(options.filters.language.toLowerCase())) {
          continue;
        }
        if (
          options.filters?.courseDomainLabel
          && (course.record.course_domain_label ?? "other").toLowerCase() !== options.filters.courseDomainLabel.toLowerCase()
        ) {
          continue;
        }
        const ects = course.record.ects_numeric ?? null;
        if (typeof options.filters?.minEcts === "number" && (typeof ects !== "number" || ects < options.filters.minEcts)) {
          continue;
        }
        if (typeof options.filters?.maxEcts === "number" && (typeof ects !== "number" || ects > options.filters.maxEcts)) {
          continue;
        }

        rows.push({
          id: chunk.id,
          chunkKey: chunk.chunkKey,
          chunkType: chunk.chunkType,
          text: chunk.text,
          module: chunk.module,
          difficulty: chunk.difficulty,
          courseId: course.id,
          courseUrl: course.record.url,
          title: course.record.title,
          institution: course.record.institution,
          category: course.record.category ?? null,
          language: course.record.language ?? null,
          courseDomainLabel: course.record.course_domain_label ?? null,
          ectsNumeric: course.record.ects_numeric ?? null,
          price: course.record.price ?? null,
          cosineScore: cosineSimilarity(options.queryVector, chunk.embedding),
        });
      }
    }

    return rows
      .sort((left, right) => right.cosineScore - left.cosineScore)
      .slice(0, options.limit);
  }

  async retrievalHealth() {
    let chunkCount = 0;
    for (const chunks of this.chunks.values()) {
      chunkCount += chunks.length;
    }

    return {
      courseCount: this.courses.size,
      chunkCount,
      orgBriefCount: this.organizationBriefs.length,
      themeBriefCount: this.themeBriefs.length,
    };
  }
}
