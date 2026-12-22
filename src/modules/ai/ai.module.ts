import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { appConfig } from '../../config';
import {
  AiProviderName,
  EmbeddingsProviderName,
  EvidenceSourceName,
} from '../../config/env.validation';
import { EvolutionModule } from '../evolution/evolution.module';
import {
  EMBEDDER,
  Embedder,
  HashingEmbedder,
  OpenAiEmbedder,
} from './chat/embeddings';
import { PatientChatService } from './chat/patient-chat.service';
import { RecordIndexService } from './chat/record-index.service';
import { PatientChatMessage } from './entities/patient-chat-message.entity';
import { PatientRecordChunk } from './entities/patient-record-chunk.entity';
import { EvidenceService } from './evidence/evidence.service';
import { LITERATURE_SOURCE, LiteratureSource } from './evidence/literature';
import { FakeLiteratureSource, PubMedClient } from './evidence/pubmed.client';
import {
  AiController,
  PatientChatController,
} from './controllers/ai.controller';
import { AiUsage } from './entities/ai-usage.entity';
import { AI_PROVIDER, AiProvider } from './providers/ai-provider';
import { AnthropicProvider } from './providers/anthropic.provider';
import { FakeAiProvider } from './providers/fake.provider';
import { OpenAiProvider } from './providers/openai.provider';
import { AiGatewayService } from './services/ai-gateway.service';
import { RecordAssistantService } from './services/record-assistant.service';

/** Builds the provider chosen by AI_PROVIDER (null when disabled). */
export function createAiProvider(): AiProvider | null {
  const { ai } = appConfig();
  const http = {
    timeoutMs: ai.timeoutMs,
    maxRetries: ai.maxRetries,
    totalTimeoutMs: ai.totalTimeoutMs,
  };
  const remote = {
    apiKey: ai.apiKey ?? '',
    model: ai.model ?? '',
    baseUrl: ai.baseUrl,
  };
  switch (ai.provider) {
    case AiProviderName.Anthropic:
      return new AnthropicProvider(remote, http);
    case AiProviderName.OpenAi:
      return new OpenAiProvider(remote, http);
    case AiProviderName.Fake:
      return new FakeAiProvider();
    default:
      return null;
  }
}

/** Builds the literature source chosen by EVIDENCE_SOURCE. */
export function createLiteratureSource(): LiteratureSource | null {
  const { evidence, ai } = appConfig();
  switch (evidence.source) {
    case EvidenceSourceName.PubMed:
      return new PubMedClient({
        apiKey: evidence.pubmedApiKey,
        email: evidence.pubmedEmail,
        timeoutMs: ai.timeoutMs,
      });
    case EvidenceSourceName.Fake:
      return new FakeLiteratureSource();
    default:
      return null;
  }
}

/** Local hashing embeddings unless a semantic provider is configured. */
export function createEmbedder(): Embedder {
  const { embeddings, ai } = appConfig();
  if (embeddings.provider === EmbeddingsProviderName.OpenAi) {
    return new OpenAiEmbedder(
      {
        apiKey: embeddings.apiKey ?? '',
        model: embeddings.model ?? '',
        baseUrl: embeddings.baseUrl,
      },
      {
        timeoutMs: ai.timeoutMs,
        maxRetries: ai.maxRetries,
        totalTimeoutMs: ai.totalTimeoutMs,
      },
    );
  }
  return new HashingEmbedder();
}

@Module({
  imports: [
    TypeOrmModule.forFeature([AiUsage, PatientRecordChunk, PatientChatMessage]),
    EvolutionModule,
  ],
  providers: [
    { provide: AI_PROVIDER, useFactory: createAiProvider },
    { provide: LITERATURE_SOURCE, useFactory: createLiteratureSource },
    { provide: EMBEDDER, useFactory: createEmbedder },
    EvidenceService,
    RecordIndexService,
    PatientChatService,
    AiGatewayService,
    RecordAssistantService,
  ],
  controllers: [AiController, PatientChatController],
  exports: [AiGatewayService, AI_PROVIDER],
})
export class AiModule {}
