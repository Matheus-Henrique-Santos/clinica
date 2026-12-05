import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { RecordAction } from '../../evolution/entities/clinical-access-log.entity';
import { ClinicalAssessment } from '../../evolution/entities/clinical-assessment.entity';
import { ClinicalRecordsService } from '../../evolution/services/clinical-records.service';
import { Professional } from '../../professionals/entities/professional.entity';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { extractJson } from '../domain/json-answer';
import { CHAT_PROMPT } from '../domain/record-prompts';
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
import { brDate, RecordIndexService } from './record-index.service';

const NEAREST = 6;
const HISTORY_TURNS = 6;
const HISTORY_PAGE = 100;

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
    await this.assertCareRelationship(clinicId, user, patientId);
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
    await this.assertCareRelationship(clinicId, user, patientId);
    const patient = await this.references.patient(clinicId, patientId);
    const redactor = new Redactor(patient);
    const manager = this.dataSource.manager;

    await this.index.sync(manager, clinicId, patientId, redactor, now);
    const vector = await this.index.embedQuery(question, redactor);
    const [nearest, recent, previous] = await Promise.all([
      this.index.nearest(manager, clinicId, patientId, vector, NEAREST),
      this.index.recent(manager, clinicId, patientId),
      manager.find(PatientChatMessage, {
        where: { clinicId, patientId, userId: user.id },
        order: { createdAt: 'DESC' },
        take: HISTORY_TURNS,
      }),
    ]);
    const excerpts = dedupe([...nearest, ...recent]);

    const response = await this.gateway.complete(
      { clinicId, userId: user.id, feature: CHAT_PROMPT.task },
      {
        task: CHAT_PROMPT.task,
        system: CHAT_PROMPT.system,
        messages: [
          ...previous.reverse().map((m) => ({
            role: m.role,
            content: redactor.redact(m.content),
          })),
          {
            role: 'user' as const,
            content: JSON.stringify({
              excerpts: excerpts.map((c, i) => ({
                n: i + 1,
                text: redactor.redact(c.content),
              })),
              question: redactor.redact(question),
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
      await this.records.log(tx, user, {
        clinicId,
        patientId,
        action: RecordAction.VIEW,
      });
      return { asked, replied };
    });
    return { notice: DECISION_SUPPORT_NOTICE, ...saved };
  }

  /**
   * Only professionals who care for the patient (an appointment with them
   * or a record they wrote) may talk to that patient's record.
   */
  private async assertCareRelationship(
    clinicId: string,
    user: AuthenticatedUser,
    patientId: string,
  ) {
    const manager = this.dataSource.manager;
    const professional = await manager.findOne(Professional, {
      where: { clinicId, userId: user.id, isActive: true },
    });
    const mine = professional && {
      where: { clinicId, patientId, professionalId: professional.id },
    };
    const cares =
      mine &&
      ((await manager.exists(Appointment, mine)) ||
        (await manager.exists(ClinicalAssessment, mine)));
    if (!cares) {
      throw new ForbiddenException(
        'O assistente do paciente é para os profissionais que o atendem',
      );
    }
  }
}

function dedupe(chunks: PatientRecordChunk[]): PatientRecordChunk[] {
  const seen = new Set<string>();
  return chunks.filter((c) => !seen.has(c.id) && !!seen.add(c.id));
}

/**
 * Turns [n] markers into citations of real excerpts. Markers pointing to
 * nothing are removed from the text, so every number shown has a source.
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
    .replace(/\[(\d+)\]/g, (whole, n: string) => {
      const index = Number(n);
      if (!valid(index)) return '';
      used.add(index);
      return whole;
    })
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
  if (Array.isArray(declared)) {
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
