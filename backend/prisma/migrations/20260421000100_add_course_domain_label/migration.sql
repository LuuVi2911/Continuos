CREATE TYPE "CourseDomainLabel" AS ENUM (
  'ENGINEERING',
  'BUSINESS',
  'HEALTHCARE',
  'IT_DIGITAL',
  'EDUCATION',
  'ARTS_DESIGN',
  'SOCIAL_SERVICES',
  'LANGUAGE_COMMUNICATION',
  'NATURAL_SCIENCE',
  'OTHER'
);

ALTER TABLE "Course"
ADD COLUMN "domainLabel" "CourseDomainLabel";

CREATE INDEX "Course_domainLabel_idx" ON "Course"("domainLabel");
