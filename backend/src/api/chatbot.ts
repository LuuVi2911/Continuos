import express from "express";
import { z } from "zod/v4";

import { ChatbotEngine } from "../services/chatbot/chatbot-engine";

const router = express.Router();
const engine = new ChatbotEngine();

const ingestSchema = z.object({
  regenerateBriefs: z.boolean().optional(),
  sourcePath: z.string().optional(),
});

const chatSchema = z.object({
  prompt: z.string().min(1),
  topK: z.number().int().min(1).max(50).optional(),
  mode: z.enum(["broad", "specific"]).optional(),
  filters: z.object({
    institution: z.union([z.string(), z.array(z.string().min(1)).min(1)]).optional(),
    category: z.string().optional(),
    language: z.string().optional(),
    courseDomainLabel: z.enum([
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
    ]).optional(),
    minEcts: z.number().optional(),
    maxEcts: z.number().optional(),
  }).optional(),
});

router.post("/ingest", async (req, res, next) => {
  try {
    const payload = ingestSchema.parse(req.body ?? {});
    const result = await engine.ingest(payload);
    res.status(200).json({
      status: "ok",
      stats: result,
    });
  }
  catch (error) {
    next(error);
  }
});

router.post("/chat", async (req, res, next) => {
  try {
    const payload = chatSchema.parse(req.body ?? {});
    const result = await engine.chat(payload);
    res.status(200).json(result);
  }
  catch (error) {
    next(error);
  }
});

router.get("/health/retrieval", async (req, res, next) => {
  try {
    const health = await engine.retrievalHealth();
    res.status(200).json({
      status: "ok",
      ...health,
    });
  }
  catch (error) {
    next(error);
  }
});

export default router;
