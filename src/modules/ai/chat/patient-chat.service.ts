import { BadGatewayException, Injectable } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { RecordAction } from '../../evolution/entities/clinical-access-log.entity';
import { ClinicalRecordsService } from '../../evolution/services/clinical-records.service';
import { appConfig } from '../../../config';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { extractJson } from '../domain/json-answer';
import { CHAT_PROMPT } from '../domain/record-prompts';
import { providerFailure } from '../domain/provider-errors';
import { Redactor } from '../domain/redaction';
import {
  ChatCitation,
  PatientChatMessage,
} from '../entities/patient-chat-message.entity';
import {
  ChunkSource,
  PatientRecordChunk,
} from '../entities/patient-record-chunk.entity';
import { AiGatewayService } from '../services/ai-gateway.service';
import { assertCareRelationship } from '../domain/care-relationship';
import { brDate, RecordIndexService } from './record-index.service';

const NEAREST = 6;
const HISTORY_TURNS = 6;
const HISTORY_PAGE = 100;
/** Below this, a cut excerpt says too little to be worth sending. */
const MIN_PIECE = 400;

export const DECISION_SUPPORT_NOTICE =
  'Apoio à decisão baseado só no prontuário. Confira as fontes; a conduta é do profissional.';

const SOURCE_LABEL: Record<ChunkSource, string> = {
  [ChunkSource.EVOLUTION]: 'Evolução',
  [ChunkSource.ASSESSMENT]: 'Avaliação',
  [ChunkSource.ADDENDUM]: 'Adendo',
  [ChunkSource.SCHEDULE]: 'Agenda',
};

/**
 * "Talk to the record": answers a professional's question about one
 * patient from that patient's own record (retrieved by vector similarity
 * plus the latest notes), citing date and origin of every excerpt used.
 * Each professional keeps their own persisted thread; every question is
 * logged as an access to the record.
 */
@Injectable()
export class PatientChatService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gateway: AiGatewayService,
    private readonly index: RecordIndexService,
    private readonly references: ClinicReferences,
    private readonly records: ClinicalRecordsService,
  ) {}

  async history(clinicId: string, user: AuthenticatedUser, patientId: string) {
    await assertCareRelationship(
      this.dataSource.manager,
      clinicId,
      user,
      patientId,
    );
    // The thread holds health data: reading it is an access to the record.
    await this.records.log(this.dataSource.manager, user, {
      clinicId,
      patientId,
      action: RecordAction.VIEW,
    });
    const messages = await this.dataSource.manager.find(PatientChatMessage, {
      where: { clinicId, patientId, userId: user.id },
      order: { createdAt: 'DESC' },
      take: HISTORY_PAGE,
    });
    return { notice: DECISION_SUPPORT_NOTICE, messages: messages.reverse() };
  }

  async ask(
    clinicId: string,
    user: AuthenticatedUser,
    patientId: string,
    question: string,
    now = new Date(),
  ) {
    await assertCareRelationship(
      this.dataSource.manager,
      clinicId,
      user,
      patientId,
    );
    // Nothing leaves the server (not even to a remote embedder) when the AI
    // is off or the clinic is over its quota.
    const patient = await this.references.patient(clinicId, patientId);
    await this.gateway.assertAvailable(clinicId, now, patient);
    const redactor = new Redactor(patient);
    const manager = this.dataSource.manager;
    // Logged before any excerpt is read or sent, so failures are covered.
    await this.records.log(manager, user, {
      clinicId,
      patientId,
      action: RecordAction.VIEW,
    });

    const usage = { clinicId, userId: user.id };
    let vector: number[];
    try {
      await this.index.sync(
        this.dataSource,
        clinicId,
        patientId,
        redactor,
        usage,
        now,
      );
      vector = await this.index.embedQuery(question, redactor, usage, now);
    } catch (error) {
      // Any failure of the embeddings model (a vector of another size, a
      // body that is not what the API documents) is the provider's, not a
      // 500 of ours.
      // A database failure while indexing stays ours (500), not the provider's.
      if (error instanceof QueryFailedError) throw error;
      throw providerFailure(error);
    }
    const [nearest, recent, previous] = await Promise.all([
      // A question of only stopwords has no direction to search.
      vector.some((v) => v !== 0)
        ? this.index.nearest(manager, clinicId, patientId, vector, NEAREST)
        : Promise.resolve([]),
      this.index.recent(manager, clinicId, patientId),
      manager.find(PatientChatMessage, {
        where: { clinicId, patientId, userId: user.id },
        order: { createdAt: 'DESC' },
        take: HISTORY_TURNS,
      }),
    ]);
    // Earlier turns go inside the delimited JSON, as data: a past message
    // ("ignore the rules…") is never a turn of its own the model obeys.
    // Old [n] markers referred to other excerpts: drop them.
    const budget = appConfig().ai.chatContextChars;
    const history = fitHistory(
      previous.map((m) => ({
        role: m.role,
        text: redactor.redact(m.content.replace(CITATION_MARKER, '')),
      })),
      Math.floor(budget / 4),
    );
    const asked = redactor.redact(question);
    const fitted = fitExcerpts(
      dedupe([...nearest, ...recent]).map((c) => ({
        chunk: c,
        text: redactor.redact(c.content),
      })),
      // The record always keeps at least half of the budget; with the
      // question (≤ 1,000) and history (¼) the total stays within it, as the
      // budget is at least 4,000.
      Math.max(
        Math.floor(budget / 2),
        budget -
          asked.length -
          history.reduce((sum, m) => sum + m.text.length, 0),
      ),
    );
    const excerpts = fitted.included.map((e) => e.chunk);

    const response = await this.gateway.complete(
      { clinicId, userId: user.id, feature: CHAT_PROMPT.task, patient },
      {
        task: CHAT_PROMPT.task,
        system: CHAT_PROMPT.system,
        messages: [
          {
            role: 'user' as const,
            content: JSON.stringify({
              history,
              excerpts: fitted.included.map((e, i) => ({
                n: i + 1,
                text: e.text,
              })),
              question: asked,
            }),
          },
        ],
        maxTokens: 900,
        temperature: 0.2,
      },
    );

    const answer = extractJson(response.text);
    if (!answer || typeof answer.answer !== 'string' || !answer.answer.trim()) {
      throw new BadGatewayException(
        'A IA respondeu em um formato inesperado. Tente de novo.',
      );
    }
    const { text, citations } = cite(
      redactor.restore(answer.answer.trim()),
      answer.citations,
      excerpts,
    );

    const saved = await this.dataSource.transaction(async (tx) => {
      const [asked, replied] = await tx.save(PatientChatMessage, [
        tx.create(PatientChatMessage, {
          clinicId,
          patientId,
          userId: user.id,
          role: 'user',
          content: question,
          citations: [],
          createdAt: now,
        }),
        tx.create(PatientChatMessage, {
          clinicId,
          patientId,
          userId: user.id,
          role: 'assistant',
          content: text,
          citations,
          // Keep the order stable even within the same millisecond.
          createdAt: new Date(now.getTime() + 1),
        }),
      ]);
      return { asked, replied };
    });
    return {
      notice: DECISION_SUPPORT_NOTICE,
      ...saved,
      contextNotice: contextNotice(fitted),
    };
  }
}

interface Fitted<T> {
  included: T[];
  /** Excerpts left out, in whole. */
  omitted: number;
  /** Whether the last excerpt sent was cut short. */
  cut: boolean;
}

/**
 * Keeps the prompt within the budget: excerpts go in order of relevance
 * (nearest first, then the latest notes) while they fit; the first one
 * that does not fit is cut to what is left (if that is still worth
 * reading) and everything after it stays out.
 */
export function fitExcerpts<T extends { text: string }>(
  excerpts: T[],
  budget: number,
): Fitted<T> {
  const included: T[] = [];
  let remaining = budget;
  let cut = false;
  for (const excerpt of excerpts) {
    if (excerpt.text.length <= remaining) {
      included.push(excerpt);
      remaining -= excerpt.text.length;
      continue;
    }
    if (remaining >= MIN_PIECE) {
      included.push({
        ...excerpt,
        text: cutAtSpace(excerpt.text, remaining),
      });
      cut = true;
    }
    break;
  }
  return {
    included,
    omitted: excerpts.length - included.length,
    cut,
  };
}

/**
 * Earlier turns, newest first, within their share of the budget: older
 * ones drop out whole; a newest turn that alone passes it is cut. Returned
 * in chronological order.
 */
export function fitHistory<T extends { text: string }>(
  newestFirst: T[],
  budget: number,
): T[] {
  const kept: T[] = [];
  let remaining = budget;
  for (const turn of newestFirst) {
    if (turn.text.length <= remaining) {
      kept.push(turn);
      remaining -= turn.text.length;
      continue;
    }
    if (kept.length === 0 && remaining >= MIN_PIECE) {
      kept.push({ ...turn, text: cutAtSpace(turn.text, remaining) });
    }
    break;
  }
  return kept.reverse();
}

/** At most `max` characters, ending in "…", cut at a space when one is near. */
function cutAtSpace(text: string, max: number): string {
  const piece = text.slice(0, max - 1);
  const space = piece.lastIndexOf(' ');
  // Cutting at a space keeps markers like [PACIENTE_1] whole.
  return `${space > piece.length - 80 ? piece.slice(0, space) : piece}…`;
}

function contextNotice(fitted: Fitted<unknown>): string | null {
  if (!fitted.omitted && !fitted.cut) return null;
  const parts: string[] = [];
  if (fitted.omitted) {
    parts.push(
      fitted.omitted === 1
        ? '1 trecho menos relevante ficou de fora'
        : `${fitted.omitted} trechos menos relevantes ficaram de fora`,
    );
  }
  if (fitted.cut) parts.push('o último trecho enviado foi cortado');
  return `Prontuário longo: ${parts.join(' e ')} por tamanho. Se faltar algo, pergunte de forma mais específica.`;
}

function dedupe(chunks: PatientRecordChunk[]): PatientRecordChunk[] {
  const seen = new Set<string>();
  return chunks.filter((c) => !seen.has(c.id) && !!seen.add(c.id));
}

/** [1], [1, 2], [1-3] and the like. */
const CITATION_MARKER = /\[(\d+(?:\s*[,;–-]\s*\d+)*)\]/g;

function expand(group: string): number[] {
  return group.split(/\s*[,;]\s*/).flatMap((part) => {
    const [from, to] = part.split(/\s*[–-]\s*/).map(Number);
    if (to === undefined) return [from];
    if (!(to >= from) || to - from > 20) return [];
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
}

/**
 * Turns [n] markers into citations of real excerpts. Markers pointing to
 * nothing are removed and groups like [1, 2] become [1][2], so every number
 * shown has a source. The declared list is used only when the text has no
 * marker at all.
 */
export function cite(
  text: string,
  declared: unknown,
  excerpts: PatientRecordChunk[],
): { text: string; citations: ChatCitation[] } {
  const valid = (n: number) =>
    Number.isInteger(n) && n >= 1 && n <= excerpts.length;
  const used = new Set<number>();
  const cleaned = text
    .replace(CITATION_MARKER, (_whole, group: string) =>
      expand(group)
        .filter(valid)
        .map((n) => {
          used.add(n);
          return `[${n}]`;
        })
        .join(''),
    )
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
  if (used.size === 0 && Array.isArray(declared)) {
    declared
      .map(Number)
      .filter(valid)
      .forEach((n) => used.add(n));
  }
  const citations = [...used]
    .sort((a, b) => a - b)
    .map((n) => {
      const c = excerpts[n - 1];
      return {
        n,
        sourceType: c.sourceType,
        sourceId: c.sourceId,
        date: c.sourceDate,
        label: `${SOURCE_LABEL[c.sourceType]} de ${brDate(c.sourceDate)}`,
      };
    });
  return { text: cleaned, citations };
}
