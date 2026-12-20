import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Professional } from '../../professionals/entities/professional.entity';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { extractJson } from '../domain/json-answer';
import { Redactor } from '../domain/redaction';
import { PROMPTS, SOAP_KEYS, SoapFields } from '../domain/record-prompts';
import { AssistAction, RecordAssistDto } from '../dto/record-assist.dto';
import { AiGatewayService } from './ai-gateway.service';

export interface AssistResult {
  action: AssistAction;
  /** Proposed field values; nothing is saved until the clinician accepts. */
  fields?: SoapFields;
  suggestions?: string[];
  model: string;
}

/**
 * Writing help for the SOAP editor: correct, organise into SOAP or suggest.
 * Only the clinical text goes out, with the patient's name and identifiers
 * replaced; the answer is a proposal the clinician reviews as a diff.
 */
@Injectable()
export class RecordAssistantService {
  constructor(
    private readonly gateway: AiGatewayService,
    private readonly references: ClinicReferences,
    private readonly dataSource: DataSource,
  ) {}

  async assist(
    clinicId: string,
    user: AuthenticatedUser,
    dto: RecordAssistDto,
  ): Promise<AssistResult> {
    const professional = await this.dataSource.manager.findOne(Professional, {
      where: { clinicId, userId: user.id, isActive: true },
    });
    if (!professional) {
      throw new ForbiddenException(
        'O assistente de prontuário é para profissionais da clínica',
      );
    }
    const patient = await this.references.patient(clinicId, dto.patientId);
    const redactor = new Redactor(patient);

    const sent = this.payload(dto, redactor);
    const prompt = PROMPTS[dto.action];
    const response = await this.gateway.complete(
      { clinicId, userId: user.id, feature: prompt.task, patient },
      {
        task: prompt.task,
        system: prompt.system,
        messages: [{ role: 'user', content: JSON.stringify(sent) }],
        maxTokens: 1500,
        temperature: 0.2,
      },
    );

    const answer = extractJson(response.text);
    if (!answer) {
      throw new BadGatewayException(
        'A IA respondeu em um formato inesperado. Tente de novo.',
      );
    }
    if (dto.action === AssistAction.SUGGEST) {
      const suggestions = Array.isArray(answer.suggestions)
        ? answer.suggestions
            .filter((s): s is string => typeof s === 'string' && !!s.trim())
            .slice(0, 5)
            .map((s) => redactor.restore(s.trim()))
        : [];
      return { action: dto.action, suggestions, model: response.model };
    }
    return {
      action: dto.action,
      fields: this.fields(answer.fields, redactor, dto),
      model: response.model,
    };
  }

  private payload(dto: RecordAssistDto, redactor: Redactor) {
    if (dto.action === AssistAction.SOAP) {
      const text = dto.text?.trim() ?? '';
      if (!text) {
        throw new UnprocessableEntityException('Escreva o texto da sessão');
      }
      return { text: redactor.redact(text) };
    }
    const fields = Object.fromEntries(
      SOAP_KEYS.filter((k) => dto.fields?.[k]?.trim()).map((k) => [
        k,
        redactor.redact(dto.fields![k]!),
      ]),
    );
    if (dto.action === AssistAction.CORRECT && !Object.keys(fields).length) {
      throw new UnprocessableEntityException('Não há texto para corrigir');
    }
    return { fields };
  }

  /** Keeps only SOAP keys with text; "correct" may not add new fields. */
  private fields(
    raw: unknown,
    redactor: Redactor,
    dto: RecordAssistDto,
  ): SoapFields {
    if (!raw || typeof raw !== 'object') {
      throw new BadGatewayException(
        'A IA respondeu em um formato inesperado. Tente de novo.',
      );
    }
    const source = raw as Record<string, unknown>;
    if (dto.action === AssistAction.CORRECT) {
      // A correction may only touch the fields that were sent.
      return Object.fromEntries(
        SOAP_KEYS.filter(
          (k) => dto.fields?.[k]?.trim() && typeof source[k] === 'string',
        ).map((k) => [k, redactor.restore((source[k] as string).trim())]),
      );
    }
    // SOAP replaces the whole note: a key the model left out becomes empty,
    // so applying all never keeps the old text next to the reorganised one.
    return Object.fromEntries(
      SOAP_KEYS.map((k) => [
        k,
        typeof source[k] === 'string' ? redactor.restore(source[k].trim()) : '',
      ]),
    );
  }
}
