import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import type {
  CourseChunkDocument,
  CourseRecord,
  OrganizationBriefDocument,
  ThemeBriefDocument,
} from "../chatbot/types";
import type { ChatbotRepositoryContract, RetrievalFilters } from "./types";

import { prisma } from "../db/prisma-client";

type CourseLookup = {
  [courseUrl: string]: string;
};

function toPgVector(values: number[]) {
  return `[${values.join(",")}]`;
}

type DbCourseDomainLabel
  = | "ENGINEERING"
    | "BUSINESS"
    | "HEALTHCARE"
    | "IT_DIGITAL"
    | "EDUCATION"
    | "ARTS_DESIGN"
    | "SOCIAL_SERVICES"
    | "LANGUAGE_COMMUNICATION"
    | "NATURAL_SCIENCE"
    | "OTHER";

function toPrismaDomainLabel(label: CourseRecord["course_domain_label"]): DbCourseDomainLabel | null {
  if (!label) {
    return null;
  }
  switch (label) {
    case "engineering":
      return "ENGINEERING";
    case "business":
      return "BUSINESS";
    case "healthcare":
      return "HEALTHCARE";
    case "it_digital":
      return "IT_DIGITAL";
    case "education":
      return "EDUCATION";
    case "arts_design":
      return "ARTS_DESIGN";
    case "social_services":
      return "SOCIAL_SERVICES";
    case "language_communication":
      return "LANGUAGE_COMMUNICATION";
    case "natural_science":
      return "NATURAL_SCIENCE";
    default:
      return "OTHER";
  }
}

export class ChatbotRepository implements ChatbotRepositoryContract {
  async upsertCourse(course: CourseRecord) {
    const saved = await prisma.course.upsert({
      where: { sourceUrl: course.url },
      create: {
        sourceUrl: course.url,
        title: course.title,
        institution: course.institution,
        category: course.category ?? null,
        domainLabel: toPrismaDomainLabel(course.course_domain_label),
        language: course.language ?? null,
        fieldOfStudy: course.field_of_study ?? null,
        level: course.level ?? null,
        deliveryMode: course.delivery_mode ?? null,
        courseCode: course.course_code ?? null,
        ectsText: course.ects ?? null,
        ectsNumeric: course.ects_numeric ?? null,
        contactDetail: course.contact_detail ?? null,
        price: course.price ?? null,
        dates: course.dates ? (course.dates as Prisma.InputJsonValue) : Prisma.JsonNull,
        description: Prisma.JsonNull,
        childLinks: course.child_links ? (course.child_links as Prisma.InputJsonValue) : Prisma.JsonNull,
        sourceMeta: Prisma.JsonNull,
        rawPayload: course as unknown as Prisma.InputJsonValue,
      },
      update: {
        title: course.title,
        institution: course.institution,
        category: course.category ?? null,
        domainLabel: toPrismaDomainLabel(course.course_domain_label),
        language: course.language ?? null,
        fieldOfStudy: course.field_of_study ?? null,
        level: course.level ?? null,
        deliveryMode: course.delivery_mode ?? null,
        courseCode: course.course_code ?? null,
        ectsText: course.ects ?? null,
        ectsNumeric: course.ects_numeric ?? null,
        contactDetail: course.contact_detail ?? null,
        price: course.price ?? null,
        dates: course.dates ? (course.dates as Prisma.InputJsonValue) : Prisma.JsonNull,
        description: Prisma.JsonNull,
        childLinks: course.child_links ? (course.child_links as Prisma.InputJsonValue) : Prisma.JsonNull,
        sourceMeta: Prisma.JsonNull,
        rawPayload: course as unknown as Prisma.InputJsonValue,
      },
      select: {
        id: true,
      },
    });
    return saved.id;
  }

  async replaceCourseChunks(courseId: string, docs: CourseChunkDocument[]) {
    await prisma.courseChunk.deleteMany({
      where: { courseId },
    });

    for (const doc of docs) {
      await prisma.$executeRawUnsafe(
        `
        INSERT INTO "CourseChunk" (
          "id",
          "courseId",
          "chunkType",
          "chunkIndex",
          "chunkKey",
          "module",
          "difficulty",
          "text",
          "tokenCount",
          "charCount",
          "embedding",
          "createdAt",
          "updatedAt"
        )
        VALUES (
          $1,
          $2,
          $3::"ChunkType",
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          $10,
          $11::vector,
          NOW(),
          NOW()
        )
        `,
        randomUUID(),
        courseId,
        doc.chunkType,
        doc.chunkIndex,
        doc.chunkKey,
        doc.module,
        doc.difficulty,
        doc.text,
        doc.tokenCount,
        doc.charCount,
        toPgVector(doc.embedding),
      );
    }

    return docs.length;
  }

  async replaceOrganizationBriefs(briefs: OrganizationBriefDocument[]) {
    await prisma.organizationBrief.deleteMany({});
    for (const brief of briefs) {
      await prisma.organizationBrief.create({
        data: {
          organization: brief.organization,
          summary: brief.summary,
          keyThemes: brief.keyThemes as unknown as Prisma.InputJsonValue,
          languageStats: brief.languageStats as unknown as Prisma.InputJsonValue,
          categoryStats: brief.categoryStats as unknown as Prisma.InputJsonValue,
          ectsStats: brief.ectsStats as unknown as Prisma.InputJsonValue,
          sampleSize: brief.sampleSize,
          sourceVersion: brief.sourceVersion,
          generatedAt: brief.generatedAt,
        },
      });
    }
    return briefs.length;
  }

  async replaceThemeBriefs(briefs: ThemeBriefDocument[]) {
    await prisma.themeBrief.deleteMany({});
    for (const brief of briefs) {
      await prisma.themeBrief.create({
        data: {
          theme: brief.theme,
          summary: brief.summary,
          keyPatterns: brief.keyPatterns as unknown as Prisma.InputJsonValue,
          organizationStats: brief.organizationStats as unknown as Prisma.InputJsonValue,
          languageStats: brief.languageStats as unknown as Prisma.InputJsonValue,
          ectsStats: brief.ectsStats as unknown as Prisma.InputJsonValue,
          sampleSize: brief.sampleSize,
          sourceVersion: brief.sourceVersion,
          generatedAt: brief.generatedAt,
        },
      });
    }
    return briefs.length;
  }

  async fetchCourseLookup() {
    const courses = await prisma.course.findMany({
      select: {
        id: true,
        sourceUrl: true,
      },
    });

    const lookup: CourseLookup = {};
    for (const row of courses) {
      lookup[row.sourceUrl] = row.id;
    }
    return lookup;
  }

  async listChunks() {
    return prisma.$queryRaw<Array<{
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
    }>>(Prisma.sql`
      SELECT
        cc."id",
        cc."chunkKey",
        cc."chunkType",
        cc."text",
        cc."module",
        cc."difficulty",
        cc."courseId",
        c."sourceUrl" as "courseUrl",
        c."title",
        c."institution",
        c."category",
        c."language",
        c."domainLabel" as "courseDomainLabel",
        c."ectsNumeric",
        c."price",
        0::double precision as "cosineScore"
      FROM "CourseChunk" cc
      INNER JOIN "Course" c ON c."id" = cc."courseId"
    `);
  }

  async similaritySearch(options: {
    queryVector: number[];
    intent: "broad" | "specific";
    filters?: RetrievalFilters;
    limit: number;
  }) {
    const queryVector = toPgVector(options.queryVector);
    const chunkType = options.intent === "broad" ? "summary" : "detail";
    const institutionFilters = Array.isArray(options.filters?.institution)
      ? options.filters?.institution
      : options.filters?.institution
        ? [options.filters.institution]
        : [];
    const institutionPatterns = institutionFilters.map(item => `%${item}%`);

    return prisma.$queryRawUnsafe<Array<{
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
    }>>(
      `
      SELECT
        cc."id",
        cc."chunkKey",
        cc."chunkType",
        cc."text",
        cc."module",
        cc."difficulty",
        cc."courseId",
        c."sourceUrl" as "courseUrl",
        c."title",
        c."institution",
        c."category",
        c."language",
        c."domainLabel" as "courseDomainLabel",
        c."ectsNumeric",
        c."price",
        (1 - (cc."embedding" <=> $1::vector))::double precision as "cosineScore"
      FROM "CourseChunk" cc
      INNER JOIN "Course" c ON c."id" = cc."courseId"
      WHERE cc."chunkType" = $2::"ChunkType"
        AND ($3::text[] IS NULL OR c."institution" ILIKE ANY($3))
        AND ($4::text IS NULL OR c."category" ILIKE $4)
        AND ($5::text IS NULL OR c."language" ILIKE $5)
        AND ($6::text IS NULL OR c."domainLabel"::text = $6)
        AND ($7::double precision IS NULL OR c."ectsNumeric" >= $7)
        AND ($8::double precision IS NULL OR c."ectsNumeric" <= $8)
      ORDER BY cc."embedding" <=> $1::vector
      LIMIT $9
      `,
      queryVector,
      chunkType,
      institutionPatterns.length > 0 ? institutionPatterns : null,
      options.filters?.category ? `%${options.filters.category}%` : null,
      options.filters?.language ? `%${options.filters.language}%` : null,
      options.filters?.courseDomainLabel?.toUpperCase() ?? null,
      options.filters?.minEcts ?? null,
      options.filters?.maxEcts ?? null,
      options.limit,
    );
  }

  async listOrganizationBriefs() {
    return prisma.organizationBrief.findMany();
  }

  async listThemeBriefs() {
    return prisma.themeBrief.findMany();
  }

  async runIngestionRecord(startedAt: Date) {
    return prisma.ingestionRun.create({
      data: {
        status: "running",
        startedAt,
      },
      select: {
        id: true,
      },
    });
  }

  async completeIngestionRecord(id: string, payload: {
    sourceVersion: string;
    recordsRead: number;
    coursesUpserted: number;
    chunksUpserted: number;
    orgBriefsUpserted: number;
    themeBriefsUpserted: number;
    endedAt: Date;
  }) {
    return prisma.ingestionRun.update({
      where: { id },
      data: {
        status: "completed",
        sourceVersion: payload.sourceVersion,
        recordsRead: payload.recordsRead,
        coursesUpserted: payload.coursesUpserted,
        chunksUpserted: payload.chunksUpserted,
        orgBriefsUpserted: payload.orgBriefsUpserted,
        themeBriefsUpserted: payload.themeBriefsUpserted,
        endedAt: payload.endedAt,
      },
    });
  }

  async failIngestionRecord(id: string, errorMessage: string, endedAt: Date) {
    return prisma.ingestionRun.update({
      where: { id },
      data: {
        status: "failed",
        errors: { message: errorMessage } as unknown as Prisma.InputJsonValue,
        endedAt,
      },
    });
  }

  async retrievalHealth() {
    const [courseCount, chunkCount, orgBriefCount, themeBriefCount] = await Promise.all([
      prisma.course.count(),
      prisma.courseChunk.count(),
      prisma.organizationBrief.count(),
      prisma.themeBrief.count(),
    ]);

    return {
      courseCount,
      chunkCount,
      orgBriefCount,
      themeBriefCount,
    };
  }
}
