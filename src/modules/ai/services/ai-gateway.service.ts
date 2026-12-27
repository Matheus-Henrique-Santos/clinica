import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, MoreThanOrEqual, Not } from 'typeorm';
import { appConfig } from '../../../config';
import {
  AI_PROVIDER,
  AiProvider,
  AiProviderError,
  AiRequest,
  AiResponse,
} from '../providers/ai-provider';
import { AiUsage } from '../entities/ai-usage.entity';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { providerFailure } from '../domain/provider-errors';

export interface AiCallContext {
  clinicId: string;
  userId: string;
  feature: string;
  /** The patient whose record goes in the request, when there is one. */
  patient?: { aiOptOut: boolean };
}

/**
 * Rows of ai_usage for the vectors of the patient chat: they count in the
 * spend cap but not in the request cap (one question makes one or two).
 */
export const EMBEDDINGS_FEATURE = 'chat.embeddings';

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
  private readonly logger = new Logger(AiGatewayService.name);

  constructor(
    @Inject(AI_PROVIDER) private readonly provider: AiProvider | null,
    private readonly dataSource: DataSource,
  ) {}

  get enabled(): boolean {
    return this.provider !== null;
  }

  async status(clinicId: string) {
    const clinic = await this.dataSource.manager.findOne(Clinic, {
      where: { id: clinicId },
      select: { id: true, aiEnabled: true },
    });
    const clinicConsent = clinic?.aiEnabled ?? false;
    return {
      enabled: this.enabled && clinicConsent,
      installed: this.enabled,
      clinicConsent,
    };
  }

  /**
   * Refuses when the AI is off in this installation (503), the clinic owner
   * has not consented or the patient refused (403), or the clinic used its
   * quota (429). Nothing leaves the server before this passes.
   */
  async assertAvailable(
    clinicId: string,
    now = new Date(),
    patient?: { aiOptOut: boolean },
  ): Promise<void> {
    if (!this.provider) {
      throw new ServiceUnavailableException(
        'Assistente de IA desativado nesta instalação',
      );
    }
    const clinic = await this.dataSource.manager.findOne(Clinic, {
      where: { id: clinicId },
      select: { id: true, aiEnabled: true },
    });
    if (!clinic?.aiEnabled) {
      throw new ForbiddenException(
        'O assistente de IA está desligado nesta clínica. O dono da clínica pode ligá-lo em Configurações.',
      );
    }
    if (patient?.aiOptOut) {
      throw new ForbiddenException(
        'O paciente não autorizou o uso de IA. Para mudar, edite a ficha do paciente.',
      );
    }
    const { ai } = appConfig();
    // Soft caps (rolling 24 h): concurrent requests may pass them by a few.
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const used = await this.dataSource.manager.count(AiUsage, {
      where: {
        clinicId,
        createdAt: MoreThanOrEqual(since),
        feature: Not(EMBEDDINGS_FEATURE),
      },
    });
    if (used >= ai.dailyRequestsPerClinic) {
      throw new HttpException(
        'Limite diário de uso da IA atingido para esta clínica',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    await this.assertSpendWithinCap(clinicId, now);
  }

  /**
   * The daily spend cap alone (rolling 24 h, embeddings included). Called
   * before each further batch of a long indexing too, so one large record
   * cannot run past the cap batch after batch.
   */
  async assertSpendWithinCap(clinicId: string, now = new Date()) {
    const cap = appConfig().ai.dailyCostMicrosPerClinic;
    if (!(cap > 0)) return;
    if ((await this.spentMicros(clinicId, now)) >= cap) {
      throw new HttpException(
        'Limite diário de gasto com a IA atingido para esta clínica',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Micro-dollars spent by the clinic over the last 24 hours. */
  private async spentMicros(clinicId: string, now: Date): Promise<number> {
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const spent = await this.dataSource.manager
      .createQueryBuilder(AiUsage, 'u')
      .select('COALESCE(SUM(u.costMicros), 0)::bigint', 'total')
      .where('u.clinicId = :clinicId', { clinicId })
      .andWhere('u.createdAt >= :since', { since })
      .getRawOne<{ total: string }>();
    return Number(spent?.total ?? 0);
  }

  /**
   * Usage of a remote embeddings model (the local one costs nothing and is
   * not logged). Like every row here, it holds no text.
   */
  async recordEmbeddings(
    context: Omit<AiCallContext, 'feature' | 'patient'>,
    outcome: {
      model: string;
      inputTokens: number;
      latencyMs: number;
      error?: string;
    },
  ): Promise<void> {
    await this.dataSource.manager.insert(AiUsage, {
      clinicId: context.clinicId,
      userId: context.userId,
      feature: EMBEDDINGS_FEATURE,
      provider: 'embeddings',
      model: outcome.model.slice(0, 80),
      inputTokens: outcome.inputTokens,
      outputTokens: 0,
      costMicros: String(
        Math.round(outcome.inputTokens * appConfig().embeddings.pricePerMTok),
      ),
      latencyMs: outcome.latencyMs,
      success: !outcome.error,
      error: outcome.error?.slice(0, 120) ?? null,
    });
  }

  async complete(
    context: AiCallContext,
    request: AiRequest,
    now = new Date(),
  ): Promise<AiResponse> {
    await this.assertAvailable(context.clinicId, now, context.patient);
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
      try {
        await this.record(context, {
          model: null,
          inputTokens: 0,
          outputTokens: 0,
          costMicros: 0,
          latencyMs: Date.now() - started,
          success: false,
          error: message.slice(0, 120),
        });
      } catch (logFailure) {
        // The provider's error is the one the clinician must see; the lost
        // row is logged, never silent.
        this.unrecorded(context, null, logFailure);
      }
      throw providerFailure(error);
    }
    await this.recordOrLog(context, {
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

  /**
   * After a successful call: the row is what the spend cap counts, so a
   * failure to write it is logged and answered as ours (500), as for the
   * embeddings.
   */
  private async recordOrLog(
    context: AiCallContext,
    outcome: Parameters<AiGatewayService['record']>[1],
  ) {
    try {
      await this.record(context, outcome);
    } catch (logFailure) {
      this.unrecorded(context, outcome.model, logFailure);
      throw logFailure;
    }
  }

  /** Ids, feature and the database message only: never the request text. */
  private unrecorded(
    context: AiCallContext,
    model: string | null,
    failure: unknown,
  ) {
    this.logger.error(
      `Uso da IA não registrado (clínica ${context.clinicId}, recurso ${context.feature}, modelo ${model ?? 'desconhecido'}): ${failure instanceof Error ? failure.message : String(failure)}`,
    );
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
    const cap = appConfig().ai.dailyCostMicrosPerClinic;
    return {
      days,
      dailyLimit: appConfig().ai.dailyRequestsPerClinic,
      // Spend cap in US$ over the last 24 h (null: no cap) and what that
      // window already holds, embeddings included.
      dailyCostLimitUsd: cap > 0 ? cap / 1_000_000 : null,
      spentLast24hUsd: (await this.spentMicros(clinicId, now)) / 1_000_000,
      features: rows.map((r) => ({
        ...r,
        costUsd: Number(r.costMicros) / 1_000_000,
      })),
    };
  }
}
