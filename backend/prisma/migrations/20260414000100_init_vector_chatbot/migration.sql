-- Enable vector support for embedding similarity queries.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE "ChunkType" AS ENUM ('summary', 'detail');
CREATE TYPE "IngestionRunStatus" AS ENUM ('running', 'completed', 'failed');

CREATE TABLE "Course" (
  "id" TEXT NOT NULL,
  "sourceUrl" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "institution" TEXT NOT NULL,
  "category" TEXT,
  "language" TEXT,
  "fieldOfStudy" TEXT,
  "level" TEXT,
  "deliveryMode" TEXT,
  "courseCode" TEXT,
  "ectsText" TEXT,
  "ectsNumeric" DOUBLE PRECISION,
  "contactDetail" TEXT,
  "price" TEXT,
  "dates" JSONB,
  "description" JSONB,
  "childLinks" JSONB,
  "sourceMeta" JSONB,
  "rawPayload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CourseChunk" (
  "id" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "chunkType" "ChunkType" NOT NULL,
  "chunkIndex" INTEGER NOT NULL,
  "chunkKey" TEXT NOT NULL,
  "module" TEXT,
  "difficulty" TEXT,
  "text" TEXT NOT NULL,
  "tokenCount" INTEGER NOT NULL,
  "charCount" INTEGER NOT NULL,
  "embedding" vector(768) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CourseChunk_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationBrief" (
  "id" TEXT NOT NULL,
  "organization" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "keyThemes" JSONB,
  "languageStats" JSONB,
  "categoryStats" JSONB,
  "ectsStats" JSONB,
  "sampleSize" INTEGER NOT NULL,
  "sourceVersion" TEXT,
  "generatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrganizationBrief_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ThemeBrief" (
  "id" TEXT NOT NULL,
  "theme" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "keyPatterns" JSONB,
  "organizationStats" JSONB,
  "languageStats" JSONB,
  "ectsStats" JSONB,
  "sampleSize" INTEGER NOT NULL,
  "sourceVersion" TEXT,
  "generatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ThemeBrief_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IngestionRun" (
  "id" TEXT NOT NULL,
  "status" "IngestionRunStatus" NOT NULL,
  "sourceVersion" TEXT,
  "recordsRead" INTEGER NOT NULL DEFAULT 0,
  "coursesUpserted" INTEGER NOT NULL DEFAULT 0,
  "chunksUpserted" INTEGER NOT NULL DEFAULT 0,
  "orgBriefsUpserted" INTEGER NOT NULL DEFAULT 0,
  "themeBriefsUpserted" INTEGER NOT NULL DEFAULT 0,
  "errors" JSONB,
  "startedAt" TIMESTAMP(3) NOT NULL,
  "endedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IngestionRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Course_sourceUrl_key" ON "Course"("sourceUrl");
CREATE INDEX "Course_institution_idx" ON "Course"("institution");
CREATE INDEX "Course_category_idx" ON "Course"("category");
CREATE INDEX "Course_language_idx" ON "Course"("language");
CREATE INDEX "Course_ectsNumeric_idx" ON "Course"("ectsNumeric");

CREATE UNIQUE INDEX "CourseChunk_courseId_chunkType_chunkIndex_key" ON "CourseChunk"("courseId", "chunkType", "chunkIndex");
CREATE UNIQUE INDEX "CourseChunk_chunkKey_key" ON "CourseChunk"("chunkKey");
CREATE INDEX "CourseChunk_courseId_chunkType_idx" ON "CourseChunk"("courseId", "chunkType");
CREATE INDEX "CourseChunk_module_idx" ON "CourseChunk"("module");
CREATE INDEX "CourseChunk_difficulty_idx" ON "CourseChunk"("difficulty");

-- IVF Flat index for ANN search (lists can be tuned to data volume).
CREATE INDEX "CourseChunk_embedding_idx" ON "CourseChunk" USING ivfflat ("embedding" vector_cosine_ops) WITH (lists = 100);

CREATE UNIQUE INDEX "OrganizationBrief_organization_key" ON "OrganizationBrief"("organization");
CREATE INDEX "OrganizationBrief_organization_idx" ON "OrganizationBrief"("organization");

CREATE UNIQUE INDEX "ThemeBrief_theme_key" ON "ThemeBrief"("theme");
CREATE INDEX "ThemeBrief_theme_idx" ON "ThemeBrief"("theme");

ALTER TABLE "CourseChunk"
ADD CONSTRAINT "CourseChunk_courseId_fkey"
FOREIGN KEY ("courseId") REFERENCES "Course"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
