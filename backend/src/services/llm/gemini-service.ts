import { GoogleGenAI } from "@google/genai";

import { env } from "../../env";

export class GeminiService {
  private readonly client: GoogleGenAI | null;

  constructor() {
    this.client = env.GEMINI_API_KEY
      ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })
      : null;
  }

  async generateStructuredJson(prompt: string) {
    if (!this.client) {
      return null;
    }

    const response = await this.client.models.generateContent({
      model: env.GEMINI_CHAT_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const rawText = response.text?.trim() ?? "";
    if (!rawText) {
      return null;
    }

    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      return parsed;
    }
    catch {
      return null;
    }
  }

  async summarizeAnalyticalContext(prompt: string) {
    if (!this.client) {
      return `No Gemini API key configured. Derived summary: ${prompt.slice(0, 320)}...`;
    }

    const response = await this.client.models.generateContent({
      model: env.GEMINI_CHAT_MODEL,
      contents: prompt,
    });

    const text = response.text;
    if (!text) {
      return "No summary generated.";
    }
    return text.trim();
  }

  async generateStructuredStrategicBrief(prompt: string) {
    return this.generateStructuredJson(prompt);
  }

  async classifyCourseDomain(payload: {
    title: string;
    category?: string | null;
    fieldOfStudy?: string | null;
    description?: string | null;
  }) {
    const category = payload.category?.trim() ?? "";
    const fieldOfStudy = payload.fieldOfStudy?.trim() ?? "";
    const description = payload.description?.trim() ?? "";
    const fallbackText = `${payload.title} ${category} ${fieldOfStudy} ${description}`.toLowerCase();
    const fallback = () => {
      if (/(engineer|mechanic|electri|construct|automation|industrial|civil|energy|manufactur)/.test(fallbackText)) {
        return "engineering";
      }
      if (/(business|management|econom|market|finance|account|entrepreneur|sales)/.test(fallbackText)) {
        return "business";
      }
      if (/(nurs|health|medical|rehab|care|wellbeing|therapy|clinic)/.test(fallbackText)) {
        return "healthcare";
      }
      if (/(software|program|data|ai|machine learning|cloud|cyber|digital|it|information system)/.test(fallbackText)) {
        return "it_digital";
      }
      if (/(teach|pedagog|education|didactic|learning)/.test(fallbackText)) {
        return "education";
      }
      if (/(design|art|media|visual|creative|music|culture)/.test(fallbackText)) {
        return "arts_design";
      }
      if (/(social|community|welfare|counsel|public service)/.test(fallbackText)) {
        return "social_services";
      }
      if (/(language|communication|linguistic|intercultural)/.test(fallbackText)) {
        return "language_communication";
      }
      if (/(physics|chemistry|biology|math|mathematics|science|laboratory)/.test(fallbackText)) {
        return "natural_science";
      }
      return "other";
    };

    const prompt = [
      "Classify the following course into exactly one domain label.",
      "Think step-by-step privately, but return only JSON.",
      "Allowed labels: engineering, business, healthcare, it_digital, education, arts_design, social_services, language_communication, natural_science, other",
      "Return JSON: {\"label\":\"<allowed_label>\",\"confidence\":number}",
      `Title: ${payload.title}`,
      `Category: ${category || "Unknown"}`,
      `Field of study: ${fieldOfStudy || "Unknown"}`,
      `Description: ${description || "Unknown"}`,
    ].join("\n");

    try {
      const parsed = await this.generateStructuredJson(prompt);
      const label = String(parsed?.label ?? "").trim().toLowerCase();
      const allowed = new Set([
        "engineering",
        "business",
        "healthcare",
        "it_digital",
        "education",
        "arts_design",
        "social_services",
        "language_communication",
        "natural_science",
        "other",
      ]);
      if (allowed.has(label)) {
        return label as
          | "engineering"
          | "business"
          | "healthcare"
          | "it_digital"
          | "education"
          | "arts_design"
          | "social_services"
          | "language_communication"
          | "natural_science"
          | "other";
      }
    }
    catch {
      // Fall through to deterministic fallback mapping.
    }

    return fallback();
  }
}
