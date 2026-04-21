import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

function ensureTestEnv() {
  process.env.PORT = process.env.PORT ?? "3001";
  process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://localhost:5432/test";
  process.env.GEMINI_EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL ?? "text-embedding-004";
  process.env.GEMINI_CHAT_MODEL = process.env.GEMINI_CHAT_MODEL ?? "gemini-2.5-flash";
  process.env.INGEST_DATA_PATH = process.env.INGEST_DATA_PATH ?? "./data/opin_data.csv";
  process.env.DEFAULT_TOP_K = process.env.DEFAULT_TOP_K ?? "12";
  process.env.MIN_RELEVANCE_SCORE = process.env.MIN_RELEVANCE_SCORE ?? "0.2";
}

describe("IngestionService redesign", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("drops records above 60% emptiness and embeds rich payload fields", async () => {
    ensureTestEnv();
    const [{ IngestionService }] = await Promise.all([
      import("../src/services/ingestion/ingestion-service"),
    ]);

    const sparseCourse = {
      url: "https://opin.fi/sparse-course",
      title: "Sparse course",
      institution: "Metropolia",
      category: null,
      language: null,
      dates: null,
      field_of_study: null,
      contact_detail: null,
      price: null,
      ects: null,
      ects_numeric: null,
      level: null,
      delivery_mode: null,
      course_code: null,
      child_links: [],
    };

    const richCourse = {
      url: "https://opin.fi/engineering-course",
      title: "Engineering fundamentals",
      institution: "Metropolia",
      category: "Engineering",
      language: "English",
      dates: {
        start: "2026-09-01",
        end: "2026-12-15",
        registration_open: "2026-05-01",
        registration_deadline: "2026-08-25",
      },
      field_of_study: "Mechanical engineering",
      contact_detail: "contact@metropolia.fi",
      price: "Free",
      ects: "5",
      ects_numeric: 5,
      level: "Bachelor",
      delivery_mode: "Onsite",
      course_code: "ENG-101",
      child_links: ["https://opin.fi/engineering-course/details"],
    };

    const tempDir = await mkdtemp(join(tmpdir(), "continuos-ingest-test-"));
    const sourcePath = join(tempDir, "courses.json");
    await writeFile(sourcePath, JSON.stringify([sparseCourse, richCourse]), "utf-8");

    const repository = {
      runIngestionRecord: vi.fn(async () => ({ id: "run-1" })),
      completeIngestionRecord: vi.fn(async () => undefined),
      failIngestionRecord: vi.fn(async () => undefined),
      upsertCourse: vi.fn(async () => "course-1"),
      replaceCourseChunks: vi.fn(async (_courseId: string, docs: Array<{ text: string }>) => docs.length),
      replaceOrganizationBriefs: vi.fn(async () => 0),
      replaceThemeBriefs: vi.fn(async () => 0),
      listOrganizationBriefs: vi.fn(async () => []),
      listThemeBriefs: vi.fn(async () => []),
      similaritySearch: vi.fn(async () => []),
      retrievalHealth: vi.fn(async () => ({ courseCount: 0, chunkCount: 0, orgBriefCount: 0, themeBriefCount: 0 })),
    };
    const embeddingService = {
      embedTexts: vi.fn(async (texts: string[]) => texts.map(() => [0.1, 0.2, 0.3])),
    };
    const briefService = {
      buildOrganizationBriefs: vi.fn(async () => []),
      buildThemeBriefs: vi.fn(async () => []),
    };
    const llm = {
      classifyCourseDomain: vi.fn(async () => "engineering"),
    };

    const service = new IngestionService(
      repository as never,
      embeddingService as never,
      briefService as never,
      llm as never,
    );

    const stats = await service.ingest({
      sourcePath,
      regenerateBriefs: false,
    });

    expect(stats.recordsRead).toBe(2);
    expect(stats.coursesUpserted).toBe(1);
    expect(repository.upsertCourse).toHaveBeenCalledTimes(1);
    expect(repository.upsertCourse).toHaveBeenCalledWith(expect.objectContaining({
      title: "Engineering fundamentals",
      course_domain_label: "engineering",
    }));
    expect(embeddingService.embedTexts).toHaveBeenCalledTimes(1);
    const embeddedPayload = embeddingService.embedTexts.mock.calls[0][0].join("\n");
    expect(embeddedPayload).toContain("Course domain label: engineering");
    expect(embeddedPayload).toContain("Contact detail:");
    expect(embeddedPayload).toContain("Dates:");
  });
});
