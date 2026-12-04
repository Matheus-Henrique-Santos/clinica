import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { wallClock } from '../../availability/domain/zoned-time';
import { AppointmentStatus } from '../../appointments/entities/appointment.entity';
import { UserRole } from '../../auth/entities/user.entity';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { Professional } from '../../professionals/entities/professional.entity';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import {
  ASSESSMENT_FIELDS,
  isBlank,
  recordHash,
  RecordContent,
  RecordStatus,
  RecordType,
  SOAP_FIELDS,
} from '../domain/clinical-record';
import {
  CreateAddendumDto,
  CreateAssessmentDto,
  UpdateAssessmentDto,
} from '../dto/assessment.dto';
import {
  CreateEvolutionDto,
  UpdateEvolutionDto,
} from '../dto/create-evolution.dto';
import { ClinicalAddendum } from '../entities/clinical-addendum.entity';
import { ClinicalAssessment } from '../entities/clinical-assessment.entity';
import {
  ClinicalAccessLog,
  RecordAction,
} from '../entities/clinical-access-log.entity';
import { Evolution } from '../entities/evolution.entity';

const UNIQUE_VIOLATION = '23505';

type ClinicalRecord = Evolution | ClinicalAssessment;

const RECORDS = {
  [RecordType.EVOLUTION]: {
    entity: Evolution,
    fields: SOAP_FIELDS,
    label: 'Evolução',
  },
  [RecordType.ASSESSMENT]: {
    entity: ClinicalAssessment,
    fields: ASSESSMENT_FIELDS,
    label: 'Avaliação',
  },
} as const;

/**
 * Patient record (prontuário): SOAP evolutions and assessments.
 *
 * - Only professionals of the clinic write, and only as themselves: the
 *   author comes from the token, never from the body.
 * - A draft is edited or discarded by its author; signing freezes it (a
 *   database trigger refuses any later UPDATE/DELETE) and stores a content
 *   hash. Corrections are addenda, which are append-only too.
 * - Every read and write is written to the access log (LGPD).
 */
@Injectable()
export class ClinicalRecordsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly references: ClinicReferences,
  ) {}

  async createEvolution(
    clinicId: string,
    user: AuthenticatedUser,
    dto: CreateEvolutionDto,
  ) {
    const author = await this.author(clinicId, user);
    const appointment = await this.references.appointment(
      clinicId,
      dto.appointmentId,
    );
    if (appointment.professionalId !== author.id) {
      throw new ForbiddenException(
        'Só o profissional do atendimento registra a evolução dele',
      );
    }
    if (!appointment.patientId) {
      throw new UnprocessableEntityException(
        'Atendimento sem paciente cadastrado: vincule o paciente antes de evoluir',
      );
    }
    if (appointment.status === AppointmentStatus.CANCELLED) {
      throw new UnprocessableEntityException(
        'Atendimento cancelado não recebe evolução',
      );
    }
    const timeZone = await this.timeZone(clinicId);
    const patientId = appointment.patientId;

    try {
      return await this.dataSource.transaction(async (manager) => {
        const evolution = await manager.save(
          manager.create(Evolution, {
            clinicId,
            appointmentId: appointment.id,
            patientId,
            professionalId: author.id,
            evolutionDate: wallClock(appointment.startTime, timeZone).date,
            ...pick(dto, SOAP_FIELDS),
            authorUserId: user.id,
          }),
        );
        await this.log(manager, user, {
          clinicId,
          patientId,
          action: RecordAction.CREATE,
          recordType: RecordType.EVOLUTION,
          recordId: evolution.id,
        });
        return evolution;
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException(
          'Este atendimento já tem evolução. Edite o rascunho ou registre um adendo.',
        );
      }
      throw error;
    }
  }

  async createAssessment(
    clinicId: string,
    user: AuthenticatedUser,
    dto: CreateAssessmentDto,
  ) {
    const author = await this.author(clinicId, user);
    await this.references.patient(clinicId, dto.patientId);

    return this.dataSource.transaction(async (manager) => {
      const assessment = await manager.save(
        manager.create(ClinicalAssessment, {
          clinicId,
          patientId: dto.patientId,
          professionalId: author.id,
          kind: dto.kind,
          assessmentDate: dto.assessmentDate,
          ...pick(dto, ASSESSMENT_FIELDS),
          authorUserId: user.id,
        }),
      );
      await this.log(manager, user, {
        clinicId,
        patientId: dto.patientId,
        action: RecordAction.CREATE,
        recordType: RecordType.ASSESSMENT,
        recordId: assessment.id,
      });
      return assessment;
    });
  }

  async findOne(
    type: RecordType,
    clinicId: string,
    user: AuthenticatedUser,
    id: string,
  ) {
    assertMayReadHealthData(user);
    return this.dataSource.transaction(async (manager) => {
      const record = await this.load(manager, type, clinicId, id);
      await this.log(manager, user, {
        clinicId,
        patientId: record.patientId,
        action: RecordAction.VIEW,
        recordType: type,
        recordId: id,
      });
      return record;
    });
  }

  async update(
    type: RecordType,
    clinicId: string,
    user: AuthenticatedUser,
    id: string,
    dto: UpdateEvolutionDto | UpdateAssessmentDto,
  ) {
    const author = await this.author(clinicId, user);
    return this.dataSource.transaction(async (manager) => {
      const record = await this.load(manager, type, clinicId, id, true);
      this.assertDraftOfAuthor(type, record, author);

      Object.assign(record, pick(dto as RecordContent, RECORDS[type].fields));
      if (type === RecordType.ASSESSMENT) {
        const { kind, assessmentDate } = dto as UpdateAssessmentDto;
        Object.assign(record, {
          ...(kind && { kind }),
          ...(assessmentDate && { assessmentDate }),
        });
      }
      const saved = await manager.save(record);
      await this.log(manager, user, {
        clinicId,
        patientId: record.patientId,
        action: RecordAction.UPDATE,
        recordType: type,
        recordId: id,
      });
      return saved;
    });
  }

  /** Discards a draft. Signed records are never deleted. */
  async remove(
    type: RecordType,
    clinicId: string,
    user: AuthenticatedUser,
    id: string,
  ) {
    const author = await this.author(clinicId, user);
    await this.dataSource.transaction(async (manager) => {
      const record = await this.load(manager, type, clinicId, id, true);
      this.assertDraftOfAuthor(type, record, author);
      record.isActive = false;
      await manager.save(record);
      await this.log(manager, user, {
        clinicId,
        patientId: record.patientId,
        action: RecordAction.DELETE,
        recordType: type,
        recordId: id,
      });
    });
  }

  async sign(
    type: RecordType,
    clinicId: string,
    user: AuthenticatedUser,
    id: string,
    now = new Date(),
  ) {
    const author = await this.author(clinicId, user);
    return this.dataSource.transaction(async (manager) => {
      const record = await this.load(manager, type, clinicId, id, true);
      this.assertDraftOfAuthor(type, record, author);
      const { fields } = RECORDS[type];
      if (isBlank(record as unknown as RecordContent, fields)) {
        throw new UnprocessableEntityException(
          'Preencha ao menos um campo antes de assinar',
        );
      }

      record.status = RecordStatus.SIGNED;
      record.signedAt = now;
      record.signedByUserId = user.id;
      record.contentHash = recordHash(type, record, user.id);
      const saved = await manager.save(record);
      await this.log(manager, user, {
        clinicId,
        patientId: record.patientId,
        action: RecordAction.SIGN,
        recordType: type,
        recordId: id,
      });
      return saved;
    });
  }

  /**
   * Appends a correction or complement to a signed record. Any professional
   * of the clinic may add one (shared care); the addendum is attributed to
   * whoever wrote it.
   */
  async addAddendum(
    type: RecordType,
    clinicId: string,
    user: AuthenticatedUser,
    id: string,
    dto: CreateAddendumDto,
  ) {
    const author = await this.author(clinicId, user);
    return this.dataSource.transaction(async (manager) => {
      const record = await this.load(manager, type, clinicId, id);
      if (record.status !== RecordStatus.SIGNED) {
        throw new UnprocessableEntityException(
          'Rascunhos são editados diretamente; adendos são para registros assinados',
        );
      }
      const addendum = await manager.save(
        manager.create(ClinicalAddendum, {
          clinicId,
          patientId: record.patientId,
          recordType: type,
          recordId: id,
          text: dto.text.trim(),
          authorUserId: user.id,
          authorProfessionalId: author.id,
        }),
      );
      await this.log(manager, user, {
        clinicId,
        patientId: record.patientId,
        action: RecordAction.ADDENDUM,
        recordType: type,
        recordId: id,
      });
      return addendum;
    });
  }

  /**
   * The professional linked to the logged-in user. Owners and admins
   * without a professional profile can read but not write.
   */
  private async author(
    clinicId: string,
    user: AuthenticatedUser,
  ): Promise<Professional> {
    const professional = await this.dataSource.manager.findOne(Professional, {
      where: { clinicId, userId: user.id, isActive: true },
    });
    if (!professional) {
      throw new ForbiddenException(
        'Só profissionais da clínica escrevem no prontuário',
      );
    }
    return professional;
  }

  private assertDraftOfAuthor(
    type: RecordType,
    record: ClinicalRecord,
    author: Professional,
  ) {
    if (record.status === RecordStatus.SIGNED) {
      throw new ConflictException(
        `${RECORDS[type].label} assinada não pode ser alterada; registre um adendo`,
      );
    }
    if (record.professionalId !== author.id) {
      throw new ForbiddenException(
        'Só o autor altera ou assina um rascunho do prontuário',
      );
    }
  }

  private async load(
    manager: EntityManager,
    type: RecordType,
    clinicId: string,
    id: string,
    forUpdate = false,
  ): Promise<ClinicalRecord> {
    const { entity, label } = RECORDS[type];
    const record = await manager.findOne<ClinicalRecord>(entity, {
      where: { id, clinicId, isActive: true },
      ...(forUpdate && { lock: { mode: 'pessimistic_write' as const } }),
    });
    if (!record) {
      throw new NotFoundException(`${label} não encontrada`);
    }
    return record;
  }

  async log(
    manager: EntityManager,
    user: AuthenticatedUser,
    entry: {
      clinicId: string;
      patientId: string;
      action: RecordAction;
      recordType?: RecordType;
      recordId?: string;
    },
  ) {
    await manager.insert(ClinicalAccessLog, {
      clinicId: entry.clinicId,
      patientId: entry.patientId,
      userId: user.id,
      action: entry.action,
      recordType: entry.recordType ?? null,
      recordId: entry.recordId ?? null,
    });
  }

  private async timeZone(clinicId: string) {
    const clinic = await this.dataSource.manager.findOneOrFail(Clinic, {
      where: { id: clinicId },
      select: { id: true, timeZone: true },
    });
    return clinic.timeZone;
  }
}

/**
 * Platform admins pass the role and membership guards for operations, but
 * health data is for the clinic's own staff only.
 */
export function assertMayReadHealthData(user: AuthenticatedUser) {
  if (user.role === UserRole.ADMIN) {
    throw new ForbiddenException(
      'Administradores da plataforma não acessam dados de saúde',
    );
  }
}

/** Only the clinical fields, with blanks stored as null. */
function pick(
  source: RecordContent | object,
  fields: readonly string[],
): RecordContent {
  const content = source as RecordContent;
  return Object.fromEntries(
    fields
      .filter((f) => content[f] !== undefined)
      .map((f) => [f, content[f]?.trim() ? content[f] : null]),
  );
}
