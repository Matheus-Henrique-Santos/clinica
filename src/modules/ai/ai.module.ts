import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { appConfig } from '../../config';
import { AiProviderName } from '../../config/env.validation';
import { AiController } from './controllers/ai.controller';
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
  const http = { timeoutMs: ai.timeoutMs, maxRetries: ai.maxRetries };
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

@Module({
  imports: [TypeOrmModule.forFeature([AiUsage])],
  providers: [
    { provide: AI_PROVIDER, useFactory: createAiProvider },
    AiGatewayService,
    RecordAssistantService,
  ],
  controllers: [AiController],
  exports: [AiGatewayService, AI_PROVIDER],
})
export class AiModule {}
