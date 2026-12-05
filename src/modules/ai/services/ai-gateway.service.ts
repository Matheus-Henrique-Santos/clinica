import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, MoreThanOrEqual } from 'typeorm';
import { appConfig } from '../../../config';
import {
  AI_PROVIDER,
  AiProvider,
  AiProviderError,
  AiRequest,
  AiResponse,
} from '../providers/ai-provider';
import { AiUsage } from '../entities/ai-usage.entity';

export interface AiCallContext {
  clinicId: string;
  userId: string;
  feature: string;
}

/** Cost in micro-dollars from token counts and per-million prices. */
export function costMicros(
  inputTokens: number,
  outputTokens: number,
  price: { input: number; output: number },
): number {
  return Math.round(inputTokens * price.input + outputTokens * price.output);
}

/**
 * Single door to the model: enforces the per-clinic daily cap, calls the
 * configured provider and records usage (tokens, cost, latency, outcome)
 * for every attempt, successful or not.
 */
@Injectable()
export class AiGatewayService {
  constructor(
    @Inject(AI_PROVIDER) private readonly provider: AiProvider | null,
    private readonly dataSource: DataSource,
  ) {}

  get enabled(): boolean {
    return this.provider !== null;
  }

  /** Refuses (503/429) when the AI is off or the clinic used its quota. */
  async assertAvailable(clinicId: string, now = new Date()): Promise<void> {
    if (!this.provider) {
      throw new ServiceUnavailableException(
        'Assistente de IA desativado nesta instalação',
      );
    }
    const { ai } = appConfig();
    // Soft cap (rolling 24 h): concurrent requests may pass it by a few.
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const used = await this.dataSource.manager.count(AiUsage, {
      where: { clinicId, createdAt: MoreThanOrEqual(since) },
    });
    if (used >= ai.dailyRequestsPerClinic) {
      throw new HttpException(
        'Limite diário de uso da IA atingido para esta clínica',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async complete(
    context: AiCallContext,
    request: AiRequest,
    now = new Date(),
  ): Promise<AiResponse> {
    await this.assertAvailable(context.clinicId, now);
    const { ai } = appConfig();
    if (!this.provider) {
      throw new ServiceUnavailableException(
        'Assistente de IA desativado nesta instalação',
      );
    }

    const started = Date.now();
    let response: AiResponse;
    try {
      response = await this.provider.complete(request);
    } catch (error) {
      const message =
        error instanceof AiProviderError
          ? error.message
          : 'Erro inesperado do provedor de IA';
      await this.record(context, {
        model: null,
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        latencyMs: Date.now() - started,
        success: false,
        error: message.slice(0, 120),
      });
      throw new ServiceUnavailableException(
        `${message}. Tente de novo em instantes.`,
      );
    }
    await this.record(context, {
      model: response.model,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
      costMicros: costMicros(
        response.inputTokens,
        response.outputTokens,
        ai.pricePerMTok,
      ),
      latencyMs: Date.now() - started,
      success: true,
      error: null,
    });
    return response;
  }

  private async record(
    context: AiCallContext,
    outcome: Omit<
      AiUsage,
      | 'id'
      | 'clinicId'
      | 'userId'
      | 'feature'
      | 'provider'
      | 'createdAt'
      | 'costMicros'
    > & { costMicros: number },
  ) {
    await this.dataSource.manager.insert(AiUsage, {
      ...context,
      ...outcome,
      provider: this.provider?.name ?? 'disabled',
      costMicros: String(outcome.costMicros),
    });
  }

  /** Requests, tokens and cost per feature over the last `days` days. */
  async usage(clinicId: string, days: number, now = new Date()) {
    const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const rows = await this.dataSource.manager
      .createQueryBuilder(AiUsage, 'u')
      .select('u.feature', 'feature')
      .addSelect('COUNT(*)::int', 'requests')
      .addSelect('COUNT(*) FILTER (WHERE NOT u.success)::int', 'failures')
      .addSelect('COALESCE(SUM(u.inputTokens), 0)::int', 'inputTokens')
      .addSelect('COALESCE(SUM(u.outputTokens), 0)::int', 'outputTokens')
      .addSelect('COALESCE(SUM(u.costMicros), 0)::bigint', 'costMicros')
      .where('u.clinicId = :clinicId', { clinicId })
      .andWhere('u.createdAt >= :since', { since })
      .groupBy('u.feature')
      .orderBy('u.feature')
      .getRawMany<{
        feature: string;
        requests: number;
        failures: number;
        inputTokens: number;
        outputTokens: number;
        costMicros: string;
      }>();
    return {
      days,
      dailyLimit: appConfig().ai.dailyRequestsPerClinic,
      features: rows.map((r) => ({
        ...r,
        costUsd: Number(r.costMicros) / 1_000_000,
      })),
    };
  }
}
