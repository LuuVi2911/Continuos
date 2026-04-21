import type {
  CourseRecord,
  OrganizationBriefDocument,
  ThemeBriefDocument,
} from "../chatbot/types";
import type { GeminiService } from "../llm/gemini-service";

function average(values: number[]) {
  if (values.length === 0) {
    return null;
  }
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2));
}

function min(values: number[]) {
  if (values.length === 0) {
    return null;
  }
  return Math.min(...values);
}

function max(values: number[]) {
  if (values.length === 0) {
    return null;
  }
  return Math.max(...values);
}

function countBy(values: Array<string | null | undefined>) {
  const output: Record<string, number> = {};
  for (const value of values) {
    const key = value?.trim() || "Unknown";
    output[key] = (output[key] ?? 0) + 1;
  }
  return output;
}

function topKeys(map: Record<string, number>, limit = 5) {
  return Object.entries(map)
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([key]) => key);
}

export class BriefGenerationService {
  constructor(private readonly llm: GeminiService) {}

  private async buildSummaryForGroup(label: string, groupType: "organization" | "theme", courses: CourseRecord[]) {
    const categories = countBy(courses.map(course => course.category));
    const languages = countBy(courses.map(course => course.language));
    const ectsValues = courses
      .map(course => course.ects_numeric)
      .filter((value): value is number => typeof value === "number");

    const prompt = [
      `Create a concise analytical summary for ${groupType} "${label}" based on these aggregates:`,
      `Total courses: ${courses.length}`,
      `Top categories: ${JSON.stringify(topKeys(categories, 6))}`,
      `Top languages: ${JSON.stringify(topKeys(languages, 6))}`,
      `ECTS stats: average=${average(ectsValues)}, min=${min(ectsValues)}, max=${max(ectsValues)}`,
      "Give a short strategic interpretation for a user asking broad questions.",
    ].join("\n");

    return this.llm.summarizeAnalyticalContext(prompt);
  }

  async buildOrganizationBriefs(courses: CourseRecord[], sourceVersion: string): Promise<OrganizationBriefDocument[]> {
    const groups = new Map<string, CourseRecord[]>();
    for (const course of courses) {
      const key = course.institution?.trim() || "Unknown";
      const bucket = groups.get(key) ?? [];
      bucket.push(course);
      groups.set(key, bucket);
    }

    const briefs: OrganizationBriefDocument[] = [];
    for (const [organization, orgCourses] of groups.entries()) {
      const summary = await this.buildSummaryForGroup(organization, "organization", orgCourses);
      const categoryStats = countBy(orgCourses.map(course => course.category));
      const languageStats = countBy(orgCourses.map(course => course.language));
      const ectsValues = orgCourses
        .map(course => course.ects_numeric)
        .filter((value): value is number => typeof value === "number");

      briefs.push({
        organization,
        summary,
        keyThemes: topKeys(categoryStats, 6),
        languageStats,
        categoryStats,
        ectsStats: {
          average: average(ectsValues),
          min: min(ectsValues),
          max: max(ectsValues),
        },
        sampleSize: orgCourses.length,
        sourceVersion,
        generatedAt: new Date(),
      });
    }

    return briefs;
  }

  async buildThemeBriefs(courses: CourseRecord[], sourceVersion: string): Promise<ThemeBriefDocument[]> {
    const groups = new Map<string, CourseRecord[]>();
    for (const course of courses) {
      const key = course.category?.trim() || "Unknown";
      const bucket = groups.get(key) ?? [];
      bucket.push(course);
      groups.set(key, bucket);
    }

    const briefs: ThemeBriefDocument[] = [];
    for (const [theme, themeCourses] of groups.entries()) {
      const summary = await this.buildSummaryForGroup(theme, "theme", themeCourses);
      const organizationStats = countBy(themeCourses.map(course => course.institution));
      const languageStats = countBy(themeCourses.map(course => course.language));
      const ectsValues = themeCourses
        .map(course => course.ects_numeric)
        .filter((value): value is number => typeof value === "number");

      briefs.push({
        theme,
        summary,
        keyPatterns: topKeys(organizationStats, 6),
        organizationStats,
        languageStats,
        ectsStats: {
          average: average(ectsValues),
          min: min(ectsValues),
          max: max(ectsValues),
        },
        sampleSize: themeCourses.length,
        sourceVersion,
        generatedAt: new Date(),
      });
    }

    return briefs;
  }
}
