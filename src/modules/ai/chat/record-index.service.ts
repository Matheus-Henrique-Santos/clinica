import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../../appointments/entities/appointment.entity';
import { formatTimeOfDay } from '../../availability/domain/time-of-day';
import { wallClock } from '../../availability/domain/zoned-time';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { RecordType } from '../../evolution/domain/clinical-record';
import { ClinicalAddendum } from '../../evolution/entities/clinical-addendum.entity';
import {
  AssessmentKind,
  ClinicalAssessment,
} from '../../evolution/entities/clinical-assessment.entity';
import { Evolution } from '../../evolution/entities/evolution.entity';
import { Professional } from '../../professionals/entities/professional.entity';
import { Redactor } from '../domain/redaction';
import {
  ChunkSource,
  PatientRecordChunk,
} from '../entities/patient-record-chunk.entity';
import { EMBEDDER, EMBEDDING_DIMENSIONS } from './embeddings';
import { AiProviderError } from '../providers/ai-provider';
import { AiGatewayService } from '../services/ai-gateway.service';

const EMBED_BATCH = 64;

/** One vector of the stored size per text sent, or the provider's error. */
function checkedBatch(vectors: unknown, slice: string[]): number[][] {
  // It answered: another attempt gets the same vectors (not retryable).
  if (!Array.isArray(vectors) || vectors.length !== slice.length) {
    throw new AiProviderError(
      `O modelo de embeddings devolveu ${Array.isArray(vectors) ? vectors.length : 0} vetores para ${slice.length} textos`,
      false,
      200,
    );
  }
  if (
    vectors.some(
      (v) =>
        !Array.isArray(v) ||
        v.length !== EMBEDDING_DIMENSIONS ||
        // pgvector refuses NaN and Infinity: the provider's fault, not a 500.
        !v.every((x) => typeof x === 'number' && Number.isFinite(x)),
    )
  ) {
    throw new AiProviderError(
      `O modelo de embeddings não devolveu vetores de ${EMBEDDING_DIMENSIONS} dimensões`,
      false,
      200,
    );
  }
  return vectors as number[][];
}

/** Everything but the embedding, which callers never need back. */
const EXCERPT_COLUMNS = [
  'id',
  'sourceType',
  'sourceId',
  'sourceDate',
  'content',
] as const;
import type { Embedder } from './embeddings';

/** Who pays for the vectors of a remote model (logged in ai_usage). */
export interface EmbeddingUsage {
  clinicId: string;
  userId: string;
}

export interface SourceDocument {
  sourceType: ChunkSource;
  sourceId: string;
  sourceDate: string;
  content: string;
}

export function brDate(date: string): string {
  const [y, m, d] = date.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

const STATUS_PT: Partial<Record<AppointmentStatus, string>> = {
  [AppointmentStatus.COMPLETED]: 'realizadas',
  [AppointmentStatus.NO_SHOW]: 'faltas',
  [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: 'faltas sem aviso',
  [AppointmentStatus.CANCELLED]: 'canceladas',
};

/**
 * Keeps `patient_record_chunks` in step with the record: one excerpt per
 * evolution, assessment and addendum plus a schedule summary. Only sources
 * whose text changed are re-embedded, and excerpts of discarded drafts are
 * removed. With a remote embedder the text is redacted before it leaves.
 */
@Injectable()
export class RecordIndexService {
  private readonly logger = new Logger(RecordIndexService.name);

  constructor(
    @Inject(EMBEDDER) private readonly embedder: Embedder,
    private readonly gateway: AiGatewayService,
  ) {}

  get local(): boolean {
    return this.embedder.name.startsWith('local');
  }

  async embedQuery(
    text: string,
    redactor: Redactor,
    usage: EmbeddingUsage,
    now = new Date(),
  ): Promise<number[]> {
    const { vectors, error } = await this.embedAll(
      [this.local ? text : redactor.redact(text)],
      usage,
      now,
    );
    // Rethrown as received: callers tell provider and database errors apart.
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    if (error !== undefined) throw error;
    return vectors[0];
  }

  /**
   * Batches of 64, each checked for count and size (a server may ignore
   * `dimensions`). Before every remote batch the clinic's daily spend cap
   * is checked again: a large record indexed on its first question must
   * not run past it batch after batch (429, and no further call). On the
   * first failure it stops and returns the vectors already paid for, in
   * order, with the error.
   */
  private async embedAll(
    texts: string[],
    usage: EmbeddingUsage,
    now: Date,
  ): Promise<{ vectors: number[][]; error?: unknown }> {
    const vectors: number[][] = [];
    try {
      for (let i = 0; i < texts.length; i += EMBED_BATCH) {
        const slice = texts.slice(i, i + EMBED_BATCH);
        if (!this.local) {
          await this.gateway.assertSpendWithinCap(usage.clinicId, now);
        }
        vectors.push(...(await this.embedBatch(slice, usage)));
      }
    } catch (error) {
      return { vectors, error };
    }
    return { vectors };
  }

  /**
   * One call to the model. A remote one is logged in ai_usage with its real
   * outcome: a batch of the wrong count or size is a failure (the provider
   * still charged its tokens). A server that reports no usage is charged by
   * an estimate (about 4 characters per token), so the spend cap still sees
   * it.
   */
  private async embedBatch(
    slice: string[],
    usage: EmbeddingUsage,
  ): Promise<number[][]> {
    if (this.local) {
      return checkedBatch((await this.embedder.embed(slice)).vectors, slice);
    }
    const started = Date.now();
    let error: unknown;
    let tokens = 0;
    let vectors: number[][] = [];
    try {
      const batch = await this.embedder.embed(slice);
      tokens =
        batch.inputTokens ||
        Math.ceil(slice.reduce((sum, t) => sum + t.length, 0) / 4);
      vectors = checkedBatch(batch.vectors, slice);
    } catch (failure) {
      // Whatever went wrong here went wrong talking to the model (a body
      // that is not what the API documents included): the provider's, so
      // callers never mistake it for a failure of our database. The
      // original is logged (name and stack, never the texts sent).
      if (!(failure instanceof AiProviderError)) {
        this.logger.warn(
          `Resposta inesperada do modelo de embeddings ${this.embedder.name}: ${failure instanceof Error ? (failure.stack ?? failure.name) : typeof failure}`,
        );
      }
      error =
        failure instanceof AiProviderError
          ? failure
          : new AiProviderError(
              'O modelo de embeddings devolveu uma resposta inesperada',
              false,
              200,
            );
    }
    try {
      await this.gateway.recordEmbeddings(usage, {
        model: this.embedder.name,
        inputTokens: tokens,
        latencyMs: Date.now() - started,
        error: error instanceof AiProviderError ? error.message : undefined,
      });
    } catch (logFailure) {
      // Never silent: the spend cap does not see this batch. Only ids and
      // the database message are logged, never the patient's text.
      this.logger.error(
        `Uso de embeddings não registrado (clínica ${usage.clinicId}, modelo ${this.embedder.name}, ${tokens} tokens): ${logFailure instanceof Error ? logFailure.message : String(logFailure)}`,
      );
      // With a provider error that one matters to the clinician; otherwise
      // the failure is ours (500), as for any other write.
      if (error === undefined) throw logFailure;
    }
    // Rethrown as received: callers tell provider and database errors apart.
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    if (error !== undefined) throw error;
    return vectors;
  }

  /**
   * The embeddings are computed before any lock or transaction (a remote
   * model may take seconds and must not hold a database connection), then
   * written in a short transaction serialised per patient
   * (transaction-scoped advisory lock). Only documents whose text is still
   * the text that was embedded are written, so a slow request never puts an
   * older version over a newer one; what changed meanwhile waits for the
   * next sync, which runs before every question.
   */
  async sync(
    dataSource: DataSource,
    clinicId: string,
    patientId: string,
    redactor: Redactor,
    usage: EmbeddingUsage,
    now = new Date(),
  ): Promise<void> {
    const pending = await this.changedDocuments(
      dataSource.manager,
      clinicId,
      patientId,
      now,
    );
    const { vectors, error } = await this.embedAll(
      pending.map((d) => (this.local ? d.content : redactor.redact(d.content))),
      usage,
      now,
    );
    // Batches already paid for are written even when a later one failed
    // (spend cap, provider error): the next question does not pay for them
    // again, and a large record gets indexed over several days of cap.
    const embedded = new Map(
      pending
        .slice(0, vectors.length)
        .map((d, i) => [this.hash(d.content), vectors[i]]),
    );
    if (error === undefined || embedded.size > 0) {
      await dataSource.transaction(async (manager) => {
        await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          `record-index:${patientId}`,
        ]);
        await this.syncLocked(manager, clinicId, patientId, embedded, now);
      });
    }
    // Rethrown as received: callers tell provider and database errors apart.
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    if (error !== undefined) throw error;
  }

  private hash(content: string): string {
    return createHash('sha256')
      .update(`${this.embedder.name}\n${content}`)
      .digest('hex');
  }

  private async changedDocuments(
    manager: EntityManager,
    clinicId: string,
    patientId: string,
    now: Date,
  ) {
    const documents = await this.documents(manager, clinicId, patientId, now);
    const existing = await manager.find(PatientRecordChunk, {
      where: { clinicId, patientId },
      select: { sourceType: true, sourceId: true, contentHash: true },
    });
    const byKey = new Map(
      existing.map((c) => [`${c.sourceType}:${c.sourceId}`, c.contentHash]),
    );
    return documents.filter(
      (d) =>
        byKey.get(`${d.sourceType}:${d.sourceId}`) !== this.hash(d.content),
    );
  }

  private async syncLocked(
    manager: EntityManager,
    clinicId: string,
    patientId: string,
    embedded: Map<string, number[]>,
    now: Date,
  ): Promise<void> {
    const documents = await this.documents(manager, clinicId, patientId, now);
    const existing = await manager.find(PatientRecordChunk, {
      where: { clinicId, patientId },
      select: { id: true, sourceType: true, sourceId: true, contentHash: true },
    });
    const byKey = new Map(
      existing.map((c) => [`${c.sourceType}:${c.sourceId}`, c]),
    );

    const ready = documents
      .map((d) => ({ d, hash: this.hash(d.content) }))
      .filter(
        ({ d, hash }) =>
          byKey.get(`${d.sourceType}:${d.sourceId}`)?.contentHash !== hash &&
          embedded.has(hash),
      );
    if (ready.length > 0) {
      await manager.upsert(
        PatientRecordChunk,
        ready.map(({ d, hash }) => ({
          clinicId,
          patientId,
          ...d,
          contentHash: hash,
          embedder: this.embedder.name,
          embedding: embedded.get(hash),
        })),
        ['sourceType', 'sourceId'],
      );
    }

    const current = new Set(
      documents.map((d) => `${d.sourceType}:${d.sourceId}`),
    );
    const stale = existing.filter(
      (c) => !current.has(`${c.sourceType}:${c.sourceId}`),
    );
    if (stale.length > 0) {
      await manager.delete(PatientRecordChunk, {
        id: In(stale.map((c) => c.id)),
      });
    }
  }

  /** The record as plain-text documents, newest information first. */
  async documents(
    manager: EntityManager,
    clinicId: string,
    patientId: string,
    now: Date,
  ): Promise<SourceDocument[]> {
    const [evolutions, assessments, addenda, appointments, clinic] =
      await Promise.all([
        manager.find(Evolution, {
          where: { clinicId, patientId, isActive: true },
        }),
        manager.find(ClinicalAssessment, {
          where: { clinicId, patientId, isActive: true },
        }),
        manager.find(ClinicalAddendum, { where: { clinicId, patientId } }),
        manager.find(Appointment, {
          where: { clinicId, patientId },
          order: { startTime: 'ASC' },
        }),
        manager.findOneByOrFail(Clinic, { id: clinicId }),
      ]);
    const professionalIds = [
      ...new Set([
        ...evolutions.map((e) => e.professionalId),
        ...assessments.map((a) => a.professionalId),
        ...appointments.map((a) => a.professionalId),
      ]),
    ];
    const professionals = professionalIds.length
      ? await manager.find(Professional, {
          where: { clinicId, id: In(professionalIds) },
        })
      : [];
    const name = (id: string) => {
      const p = professionals.find((x) => x.id === id);
      return p ? `${p.firstName} ${p.lastName}`.trim() : 'profissional';
    };
    const signed = (status: string) =>
      status === 'signed' ? 'assinada' : 'rascunho';

    const docs: SourceDocument[] = [];
    for (const e of evolutions) {
      docs.push({
        sourceType: ChunkSource.EVOLUTION,
        sourceId: e.id,
        sourceDate: e.evolutionDate,
        content: [
          `Evolução de ${brDate(e.evolutionDate)} (${signed(e.status)}), por ${name(e.professionalId)}.`,
          e.subjective && `S: ${e.subjective}`,
          e.objective && `O: ${e.objective}`,
          e.assessment && `A: ${e.assessment}`,
          e.plan && `P: ${e.plan}`,
        ]
          .filter(Boolean)
          .join('\n'),
      });
    }
    for (const a of assessments) {
      const kind =
        a.kind === AssessmentKind.INITIAL ? 'Avaliação inicial' : 'Reavaliação';
      const fields: Array<[string, string | null]> = [
        ['Queixa principal', a.chiefComplaint],
        ['História da doença atual', a.historyOfPresentIllness],
        ['Antecedentes', a.pastHistory],
        ['Medicamentos', a.medications],
        ['Alergias', a.allergies],
        ['Exame físico', a.physicalExam],
        ['Testes funcionais', a.functionalTests],
        ['Diagnóstico fisioterapêutico', a.physioDiagnosis],
        ['Objetivos', a.goals],
      ];
      docs.push({
        sourceType: ChunkSource.ASSESSMENT,
        sourceId: a.id,
        sourceDate: a.assessmentDate,
        content: [
          `${kind} de ${brDate(a.assessmentDate)} (${signed(a.status)}), por ${name(a.professionalId)}.`,
          ...fields.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
        ].join('\n'),
      });
    }
    const recordDate = new Map<string, string>([
      ...evolutions.map((e) => [e.id, e.evolutionDate] as [string, string]),
      ...assessments.map((a) => [a.id, a.assessmentDate] as [string, string]),
    ]);
    for (const ad of addenda) {
      const date = wallClock(ad.createdAt, clinic.timeZone).date;
      const target = recordDate.get(ad.recordId);
      const what =
        ad.recordType === RecordType.EVOLUTION ? 'à evolução' : 'à avaliação';
      docs.push({
        sourceType: ChunkSource.ADDENDUM,
        sourceId: ad.id,
        sourceDate: date,
        content: `Adendo de ${brDate(date)} ${what}${target ? ` de ${brDate(target)}` : ''}: ${ad.text}`,
      });
    }

    const counts = new Map<string, number>();
    for (const a of appointments) {
      const label = STATUS_PT[a.status];
      if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const upcoming = appointments
      .filter(
        (a) =>
          a.startTime >= now &&
          [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED].includes(
            a.status,
          ),
      )
      .slice(0, 5)
      .map((a) => {
        const local = wallClock(a.startTime, clinic.timeZone);
        return `${brDate(local.date)} ${formatTimeOfDay(local.minutes)} com ${name(a.professionalId)}`;
      });
    const past = appointments.filter((a) => a.startTime < now);
    if (appointments.length > 0) {
      // Dated by the last session, not by today: the text only changes when
      // the agenda does, so it is not re-embedded every day.
      const anchor = past[past.length - 1] ?? appointments[0];
      docs.push({
        sourceType: ChunkSource.SCHEDULE,
        sourceId: patientId,
        sourceDate: wallClock(anchor.startTime, clinic.timeZone).date,
        content: [
          `Agenda do paciente: ${appointments.length} agendamentos no total.`,
          counts.size
            ? `Sessões: ${[...counts].map(([k, v]) => `${v} ${k}`).join(', ')}.`
            : '',
          upcoming.length
            ? `Próximas sessões: ${upcoming.join('; ')}.`
            : 'Nenhuma sessão futura marcada.',
        ]
          .filter(Boolean)
          .join('\n'),
      });
    }
    return docs;
  }

  /** Nearest excerpts to the question by cosine distance (pgvector). */
  async nearest(
    manager: EntityManager,
    clinicId: string,
    patientId: string,
    vector: number[],
    limit: number,
  ): Promise<PatientRecordChunk[]> {
    return manager
      .createQueryBuilder(PatientRecordChunk, 'c')
      .select(EXCERPT_COLUMNS.map((column) => `c.${column}`))
      .where('c.clinicId = :clinicId', { clinicId })
      .andWhere('c.patientId = :patientId', { patientId })
      .orderBy('c.embedding <=> CAST(:vector AS vector)')
      .setParameter('vector', `[${vector.join(',')}]`)
      .limit(limit)
      .getMany();
  }

  /** The most recent excerpts, so "how is the patient now" always has them. */
  recent(manager: EntityManager, clinicId: string, patientId: string) {
    return manager.find(PatientRecordChunk, {
      select: Object.fromEntries(EXCERPT_COLUMNS.map((c) => [c, true])),
      where: {
        clinicId,
        patientId,
        sourceType: Not(ChunkSource.SCHEDULE),
      },
      order: { sourceDate: 'DESC', updatedAt: 'DESC' },
      take: 3,
    });
  }
}
