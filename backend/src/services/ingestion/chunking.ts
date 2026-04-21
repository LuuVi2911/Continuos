import { createHash } from "node:crypto";

import type { ChunkType, CourseChunkDocument, CourseRecord } from "../chatbot/types";

type ChunkSeed = {
  chunkType: ChunkType;
  module: string | null;
  text: string;
};

function normalizeWhitespace(value: string | null | undefined) {
  return (value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function wordCount(text: string) {
  if (!text) {
    return 0;
  }
  return text.split(/\s+/).length;
}

function buildSummaryChunk(record: CourseRecord): ChunkSeed {
  const dates = record.dates
    ? Object.entries(record.dates)
        .map(([key, value]) => `${key}: ${normalizeWhitespace(value) || "Unknown"}`)
        .join(", ")
    : "Unknown";
  const childLinks = (record.child_links ?? [])
    .map(link => normalizeWhitespace(link))
    .filter(Boolean)
    .join(", ");
  const segments = [
    `Source URL: ${normalizeWhitespace(record.url)}`,
    `Title: ${normalizeWhitespace(record.title)}`,
    `Institution: ${normalizeWhitespace(record.institution)}`,
    `Category: ${normalizeWhitespace(record.category ?? null) || "Unknown"}`,
    `Course domain label: ${normalizeWhitespace(record.course_domain_label ?? null) || "Unknown"}`,
    `Language: ${normalizeWhitespace(record.language ?? null) || "Unknown"}`,
    `Course code: ${normalizeWhitespace(record.course_code ?? null) || "Unknown"}`,
    `ECTS: ${record.ects_numeric ?? "Unknown"}`,
    `ECTS text: ${normalizeWhitespace(record.ects ?? null) || "Unknown"}`,
    `Field of study: ${normalizeWhitespace(record.field_of_study ?? null) || "Unknown"}`,
    `Level: ${normalizeWhitespace(record.level ?? null) || "Unknown"}`,
    `Delivery mode: ${normalizeWhitespace(record.delivery_mode ?? null) || "Unknown"}`,
    `Price: ${normalizeWhitespace(record.price ?? null) || "Unknown"}`,
    `Dates: ${dates}`,
    `Contact detail: ${normalizeWhitespace(record.contact_detail ?? null) || "Unknown"}`,
    `Child links: ${childLinks || "Unknown"}`,
  ];

  return {
    chunkType: "summary",
    module: "course-summary",
    text: segments.join("\n"),
  };
}

function buildDetailChunks(record: CourseRecord): ChunkSeed[] {
  const detailSections: Array<[string, string | null | undefined]> = [
    ["title", record.title],
    ["institution", record.institution],
    ["category", record.category],
    ["course-domain-label", record.course_domain_label],
    ["language", record.language],
    ["field-of-study", record.field_of_study],
    ["level", record.level],
    ["delivery-mode", record.delivery_mode],
    ["price", record.price],
    ["ects", record.ects],
    ["ects-numeric", record.ects_numeric == null ? null : String(record.ects_numeric)],
    ["contact-detail", record.contact_detail],
    ["date-start", record.dates?.start],
    ["date-end", record.dates?.end],
    ["registration-open", record.dates?.registration_open],
    ["registration-deadline", record.dates?.registration_deadline],
    ["course-code", record.course_code],
    ["child-links", record.child_links?.join(", ") ?? null],
    ["source-url", record.url],
  ];

  const chunks: ChunkSeed[] = [];
  for (const [module, value] of detailSections) {
    const normalized = normalizeWhitespace(value);
    if (!normalized) {
      continue;
    }

    const maxChars = 1200;
    if (normalized.length <= maxChars) {
      chunks.push({
        chunkType: "detail",
        module,
        text: normalized,
      });
      continue;
    }

    let cursor = 0;
    while (cursor < normalized.length) {
      const slice = normalized.slice(cursor, cursor + maxChars);
      chunks.push({
        chunkType: "detail",
        module,
        text: slice,
      });
      cursor += maxChars - 150;
    }
  }

  if (chunks.length === 0) {
    chunks.push({
      chunkType: "detail",
      module: "fallback",
      text: `Course ${record.title} has limited detailed content. Refer to source URL for latest details.`,
    });
  }

  return chunks;
}

function buildChunkKey(courseUrl: string, chunkType: ChunkType, chunkIndex: number, text: string) {
  return createHash("sha256")
    .update(`${courseUrl}|${chunkType}|${chunkIndex}|${text}`)
    .digest("hex");
}

export function buildChunkSeeds(record: CourseRecord): ChunkSeed[] {
  const seeds: ChunkSeed[] = [buildSummaryChunk(record), ...buildDetailChunks(record)];
  return seeds;
}

export function buildChunkDocuments(record: CourseRecord, embeddings: number[][]): CourseChunkDocument[] {
  const seeds = buildChunkSeeds(record);
  return seeds.map((seed, index) => {
    const embedding = embeddings[index] ?? [];
    const text = seed.text;
    return {
      chunkKey: buildChunkKey(record.url, seed.chunkType, index, text),
      courseUrl: record.url,
      chunkType: seed.chunkType,
      chunkIndex: index,
      module: seed.module,
      difficulty: record.level ?? null,
      text,
      tokenCount: wordCount(text),
      charCount: text.length,
      embedding,
      metadata: {
        title: record.title,
        institution: record.institution,
        category: record.category ?? null,
        language: record.language ?? null,
        ectsNumeric: record.ects_numeric ?? null,
        courseDomainLabel: record.course_domain_label ?? null,
      },
    };
  });
}
