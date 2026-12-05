import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { AppointmentStatus } from '../../appointments/entities/appointment.entity';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { wallClock } from '../../availability/domain/zoned-time';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { RecordStatus } from '../domain/signature';
import { CreateEvolutionDto, UpdateEvolutionDto } from '../dto/evolution.dto';
import {
  ListEvolutionsQuery,
  MAX_EVOLUTIONS_PER_PAGE,
} from '../dto/list-evolutions.query';
import {
  ClinicalAccessAction,
  ClinicalRecordType,
} from '../entities/clinical-access-log.entity';
import { Evolution } from '../entities/evolution.entity';
import { ClinicalRecordWorkflow } from './clinical-record-workflow.service';
import { EVOLUTION_SPEC } from './record-specs';

/** Sessions that did not happen have nothing to document. */
const UNDOCUMENTABLE: readonly AppointmentStatus[] = [
  AppointmentStatus.CANCELLED,
  AppointmentStatus.NO_SHOW,
  AppointmentStatus.NO_SHOW_WITHOUT_WARNING,
  AppointmentStatus.RESCHEDULED,
];

const UNIQUE_VIOLATION = '23505';

@Injectable()
export class EvolutionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly references: ClinicReferences,
    private readonly workflow: ClinicalRecordWorkflow,
  ) {}

  async create(
    clinicId: string,
    dto: CreateEvolutionDto,
    user: AuthenticatedUser,
  ) {
    const author = await this.workflow.authorOf(user, clinicId);
    const appointment = await this.references.appointment(
      clinicId,
      dto.appointmentId,
    );

    if (appointment.professionalId !== author.id) {
      throw new ForbiddenException(
        'Registre evoluções apenas dos seus próprios atendimentos',
      );
    }
    if (!appointment.patientId) {
      throw new UnprocessableEntityException(
        'O agendamento não tem paciente vinculado',
      );
    }
    if (UNDOCUMENTABLE.includes(appointment.status)) {
      throw new UnprocessableEntityException(
        'Atendimento cancelado, remarcado ou com falta não recebe evolução',
      );
    }

    const clinic = await this.dataSource
      .getRepository(Clinic)
      .findOneByOrFail({ id: clinicId });

    try {
      const saved = await this.dataSource.transaction(async (manager) => {
        const evolution = manager.create(Evolution, {
          ...dto,
          clinicId,
          patientId: appointment.patientId,
          professionalId: author.id,
          authorUserId: user.id,
          status: RecordStatus.DRAFT,
          evolutionDate: wallClock(appointment.startTime, clinic.timeZone).date,
        });
        await manager.save(evolution);
        await this.workflow.log(
          user,
          clinicId,
          this.workflow.entry(EVOLUTION_SPEC, evolution, 'create'),
          manager,
        );
        return evolution;
      });
      return this.findOne(clinicId, saved.id, user, false);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException('Este atendimento já tem uma evolução');
      }
      throw error;
    }
  }

  async findAll(
    clinicId: string,
    query: ListEvolutionsQuery,
    user: AuthenticatedUser,
  ) {
    const evolutions = await this.workflow.findVisible(
      EVOLUTION_SPEC,
      clinicId,
      user,
      (qb) => {
        if (query.patientId) {
          qb.andWhere('record.patientId = :patientId', {
            patientId: query.patientId,
          });
        }
        if (query.professionalId) {
          qb.andWhere('record.professionalId = :professionalId', {
            professionalId: query.professionalId,
          });
        }
        if (query.appointmentId) {
          qb.andWhere('record.appointmentId = :appointmentId', {
            appointmentId: query.appointmentId,
          });
        }
        if (query.status) {
          // Legacy rows are neither drafts to finish nor signed notes.
          qb.andWhere('record.status = :status AND NOT record.legacy', {
            status: query.status,
          });
        }
        if (query.from && query.to) {
          qb.andWhere('record.evolutionDate BETWEEN :from AND :to', {
            from: query.from,
            to: query.to,
          });
        }
        qb.orderBy('record.evolutionDate', 'DESC').addOrderBy(
          'record.createdAt',
          'DESC',
        );
      },
      MAX_EVOLUTIONS_PER_PAGE,
    );

    // One trail row per patient whose notes were returned, so each
    // patient's trail shows clinic-wide listings too.
    const patientIds = query.patientId
      ? [query.patientId]
      : [...new Set(evolutions.map((evolution) => evolution.patientId))];
    await this.workflow.logMany(
      user,
      clinicId,
      patientIds.map((patientId) => ({
        patientId,
        recordType: ClinicalRecordType.EVOLUTION,
        recordId: null,
        action: ClinicalAccessAction.LIST,
      })),
    );

    return evolutions.map((evolution) =>
      this.workflow.withIntegrity(EVOLUTION_SPEC, evolution),
    );
  }

  async findOne(
    clinicId: string,
    id: string,
    user: AuthenticatedUser,
    logView = true,
  ) {
    const evolution = await this.workflow.findOneVisible(
      EVOLUTION_SPEC,
      clinicId,
      id,
      user,
    );
    if (logView) {
      await this.workflow.log(
        user,
        clinicId,
        this.workflow.entry(EVOLUTION_SPEC, evolution, 'view'),
      );
    }
    return this.workflow.withIntegrity(EVOLUTION_SPEC, evolution);
  }

  async update(
    clinicId: string,
    id: string,
    dto: UpdateEvolutionDto,
    user: AuthenticatedUser,
  ) {
    const evolution = await this.workflow.update(
      EVOLUTION_SPEC,
      clinicId,
      id,
      user,
      dto,
    );
    return this.workflow.withIntegrity(EVOLUTION_SPEC, evolution);
  }

  async sign(clinicId: string, id: string, user: AuthenticatedUser) {
    const evolution = await this.workflow.sign(
      EVOLUTION_SPEC,
      clinicId,
      id,
      user,
    );
    return this.workflow.withIntegrity(EVOLUTION_SPEC, evolution);
  }

  discard(clinicId: string, id: string, user: AuthenticatedUser) {
    return this.workflow.discard(EVOLUTION_SPEC, clinicId, id, user);
  }

  addAddendum(
    clinicId: string,
    id: string,
    text: string,
    user: AuthenticatedUser,
  ) {
    return this.workflow.addAddendum(EVOLUTION_SPEC, clinicId, id, user, text);
  }
}
