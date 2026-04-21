import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod/v4";

import type { BriefGenerationService } from "../analytics/brief-generation-service";
import type { IngestionStats } from "../chatbot/types";
import type { EmbeddingService } from "../embedding/embedding-service";
import type { GeminiService } from "../llm/gemini-service";
import type { ChatbotRepositoryContract } from "../repositories/types";

import { env } from "../../env";
import { buildChunkDocuments, buildChunkSeeds } from "./chunking";

const emptinessPaths = [
  ["url"],
  ["title"],
  ["institution"],
  ["category"],
  ["language"],
  ["dates", "start"],
  ["dates", "end"],
  ["dates", "registration_open"],
  ["dates", "registration_deadline"],
  ["field_of_study"],
  ["contact_detail"],
  ["price"],
  ["ects"],
  ["ects_numeric"],
  ["level"],
  ["delivery_mode"],
  ["course_code"],
  ["child_links"],
] as const;

const SPARSE_RECORD_THRESHOLD = 0.6;

function normalizePriceValue(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const price = value as { raw?: unknown; amount?: unknown; currency?: unknown };

  if (typeof price.raw === "string") {
    return price.raw;
  }

  if (typeof price.amount === "number" && Number.isFinite(price.amount)) {
    if (typeof price.currency === "string" && price.currency.trim().length > 0) {
      return `${price.amount} ${price.currency}`;
    }
    return String(price.amount);
  }

  return null;
}

function readAtPath(source: Record<string, unknown>, path: readonly string[]) {
  let current: unknown = source;
  for (const key of path) {
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return undefined;
    }

    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function isEmptyValue(value: unknown): boolean {
  if (value == null) {
    return true;
  }

  if (typeof value === "string") {
    return value.trim().length === 0;
  }

  if (typeof value === "number") {
    return !Number.isFinite(value);
  }

  if (Array.isArray(value)) {
    return value.length === 0;
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if ("raw" in obj) {
      return isEmptyValue(obj.raw);
    }
    const values = Object.values(obj);
    return values.length === 0 || values.every(isEmptyValue);
  }

  return false;
}

function isSparseCourseRecord(course: Record<string, unknown>, threshold: number) {
  const emptyCount = emptinessPaths
    .map(path => readAtPath(course, path))
    .filter(value => isEmptyValue(value))
    .length;
  return emptyCount / emptinessPaths.length > threshold;
}

const courseSchema = z.object({
  url: z.string(),
  title: z.string(),
  institution: z.string(),
  category: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  dates: z.record(z.string(), z.string().nullable()).nullable().optional(),
  field_of_study: z.string().nullable().optional(),
  contact_detail: z.string().nullable().optional(),
  price: z.preprocess(normalizePriceValue, z.string().nullable().optional()),
  ects: z.string().nullable().optional(),
  ects_numeric: z.number().nullable().optional(),
  level: z.string().nullable().optional(),
  delivery_mode: z.string().nullable().optional(),
  course_code: z.string().nullable().optional(),
  child_links: z.array(z.string()).nullable().optional(),
});

const courseArraySchema = z.array(courseSchema);

function readSourceVersion(payload: string) {
  return createHash("sha256").update(payload).digest("hex");
}

export class IngestionService {
  constructor(
    private readonly repository: ChatbotRepositoryContract,
    private readonly embeddingService: EmbeddingService,
    private readonly briefService: BriefGenerationService,
    private readonly llm: GeminiService,
  ) {}

  async ingest(options?: { regenerateBriefs?: boolean; sourcePath?: string }) {
    const startedAt = new Date();
    const run = await this.repository.runIngestionRecord(startedAt);
    try {
      const sourcePath = resolve(process.cwd(), options?.sourcePath ?? env.INGEST_DATA_PATH);
      const payload = await readFile(sourcePath, "utf-8");
      const sourceVersion = readSourceVersion(payload);
      const rawRows = JSON.parse(payload) as unknown;
      const parsed = courseArraySchema.parse(rawRows);
      const filtered = parsed.filter(course => !isSparseCourseRecord(course, SPARSE_RECORD_THRESHOLD));
      const labeled = await Promise.all(filtered.map(async (course) => {
        const courseDomainLabel = await this.llm.classifyCourseDomain({
          title: course.title,
          category: course.category,
          fieldOfStudy: course.field_of_study,
          description: course.contact_detail,
        });
        return {
          ...course,
          course_domain_label: courseDomainLabel,
        };
      }));

      let coursesUpserted = 0;
      let chunksUpserted = 0;
      for (const course of labeled) {
        const courseId = await this.repository.upsertCourse(course);
        coursesUpserted += 1;

        const seeds = buildChunkSeeds(course);
        const seedTexts = seeds.map(seed => seed.text);
        const embeddings = await this.embeddingService.embedTexts(seedTexts);
        const docs = buildChunkDocuments(course, embeddings);
        chunksUpserted += await this.repository.replaceCourseChunks(courseId, docs);
      }

      let orgBriefsUpserted = 0;
      let themeBriefsUpserted = 0;
      if (options?.regenerateBriefs ?? true) {
        const organizationBriefs = await this.briefService.buildOrganizationBriefs(labeled, sourceVersion);
        const themeBriefs = await this.briefService.buildThemeBriefs(labeled, sourceVersion);
        orgBriefsUpserted = await this.repository.replaceOrganizationBriefs(organizationBriefs);
        themeBriefsUpserted = await this.repository.replaceThemeBriefs(themeBriefs);
      }

      const endedAt = new Date();
      await this.repository.completeIngestionRecord(run.id, {
        sourceVersion,
        recordsRead: parsed.length,
        coursesUpserted,
        chunksUpserted,
        orgBriefsUpserted,
        themeBriefsUpserted,
        endedAt,
      });

      const stats: IngestionStats = {
        recordsRead: parsed.length,
        coursesUpserted,
        chunksUpserted,
        orgBriefsUpserted,
        themeBriefsUpserted,
      };
      return stats;
    }
    catch (error) {
      const message = error instanceof Error ? error.message : "Unknown ingestion failure";
      await this.repository.failIngestionRecord(run.id, message, new Date());
      throw error;
    }
  }
}
