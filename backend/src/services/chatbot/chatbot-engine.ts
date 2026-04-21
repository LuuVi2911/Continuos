import type { ChatRequest } from "./types";

import { BriefGenerationService } from "../analytics/brief-generation-service";
import { EmbeddingService } from "../embedding/embedding-service";
import { IngestionService } from "../ingestion/ingestion-service";
import { GeminiService } from "../llm/gemini-service";
import { ChatbotRepository } from "../repositories/chatbot-repository";
import { RetrievalService } from "../retrieval/retrieval-service";
import { ChatOrchestrator } from "./chat-orchestrator";

export class ChatbotEngine {
  private readonly repository: ChatbotRepository;
  private readonly ingestionService: IngestionService;
  private readonly chatOrchestrator: ChatOrchestrator;

  constructor() {
    const repository = new ChatbotRepository();
    const embeddingService = new EmbeddingService();
    const llmService = new GeminiService();
    const briefService = new BriefGenerationService(llmService);
    const retrievalService = new RetrievalService(repository, embeddingService);

    this.repository = repository;
    this.ingestionService = new IngestionService(repository, embeddingService, briefService, llmService);
    this.chatOrchestrator = new ChatOrchestrator(retrievalService, llmService);
  }

  async ingest(options?: { regenerateBriefs?: boolean; sourcePath?: string }) {
    return this.ingestionService.ingest(options);
  }

  async chat(payload: ChatRequest) {
    return this.chatOrchestrator.chat(payload);
  }

  async retrievalHealth() {
    return this.repository.retrievalHealth();
  }
}
