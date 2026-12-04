import {
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { wallClock } from '../../availability/domain/zoned-time';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { RecordStatus } from '../domain/signature';
import {
  CreateAssessmentDto,
  UpdateAssessmentDto,
} from '../dto/assessment.dto';
import {
  ClinicalAccessAction,
  ClinicalRecordType,
} from '../entities/clinical-access-log.entity';
import { PatientAssessment } from '../entities/patient-assessment.entity';
import { ClinicalRecordWorkflow } from './clinical-record-workflow.service';
import { ASSESSMENT_SPEC } from './record-specs';

@Injectable()
export class AssessmentService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly references: ClinicReferences,
    private readonly workflow: ClinicalRecordWorkflow,
  ) {}

  async create(
    clinicId: string,
    patientId: string,
    dto: CreateAssessmentDto,
    user: AuthenticatedUser,
  ) {
    const author = await this.workflow.authorOf(user, clinicId);
    await this.references.patient(clinicId, patientId);
    const clinic = await this.dataSource
      .getRepository(Clinic)
      .findOneByOrFail({ id: clinicId });

    let assessmentDate =
      dto.assessmentDate ?? wallClock(new Date(), clinic.timeZone).date;

    if (dto.appointmentId) {
      const appointment = await this.references.appointment(
        clinicId,
        dto.appointmentId,
      );
      if (appointment.patientId !== patientId) {
        throw new UnprocessableEntityException(
          'O agendamento informado é de outro paciente',
        );
      }
      if (appointment.professionalId !== author.id) {
        throw new ForbiddenException(
          'Vincule a avaliação apenas aos seus próprios atendimentos',
        );
      }
      assessmentDate = wallClock(appointment.startTime, clinic.timeZone).date;
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      const assessment = manager.create(PatientAssessment, {
        ...dto,
        appointmentId: dto.appointmentId ?? null,
        assessmentDate,
        clinicId,
        patientId,
        professionalId: author.id,
        authorUserId: user.id,
        status: RecordStatus.DRAFT,
      });
      await manager.save(assessment);
      await this.workflow.log(
        user,
        clinicId,
        this.workflow.entry(ASSESSMENT_SPEC, assessment, 'create'),
        manager,
      );
      return assessment;
    });

    return this.findOne(clinicId, saved.id, user, false);
  }

  async findForPatient(
    clinicId: string,
    patientId: string,
    user: AuthenticatedUser,
  ) {
    const assessments = await this.workflow.findVisible(
      ASSESSMENT_SPEC,
      clinicId,
      user,
      (qb) =>
        qb
          .andWhere('record.patientId = :patientId', { patientId })
          .orderBy('record.assessmentDate', 'DESC')
          .addOrderBy('record.createdAt', 'DESC'),
    );
    await this.workflow.log(user, clinicId, {
      patientId,
      recordType: ClinicalRecordType.ASSESSMENT,
      recordId: null,
      action: ClinicalAccessAction.LIST,
    });
    return assessments.map((assessment) =>
      this.workflow.withIntegrity(ASSESSMENT_SPEC, assessment),
    );
  }

  async findOne(
    clinicId: string,
    id: string,
    user: AuthenticatedUser,
    logView = true,
  ) {
    const assessment = await this.workflow.findOneVisible(
      ASSESSMENT_SPEC,
      clinicId,
      id,
      user,
    );
    if (logView) {
      await this.workflow.log(
        user,
        clinicId,
        this.workflow.entry(ASSESSMENT_SPEC, assessment, 'view'),
      );
    }
    return this.workflow.withIntegrity(ASSESSMENT_SPEC, assessment);
  }

  async update(
    clinicId: string,
    id: string,
    dto: UpdateAssessmentDto,
    user: AuthenticatedUser,
  ) {
    const assessment = await this.workflow.update(
      ASSESSMENT_SPEC,
      clinicId,
      id,
      user,
      dto,
    );
    return this.workflow.withIntegrity(ASSESSMENT_SPEC, assessment);
  }

  async sign(clinicId: string, id: string, user: AuthenticatedUser) {
    const assessment = await this.workflow.sign(
      ASSESSMENT_SPEC,
      clinicId,
      id,
      user,
    );
    return this.workflow.withIntegrity(ASSESSMENT_SPEC, assessment);
  }

  discard(clinicId: string, id: string, user: AuthenticatedUser) {
    return this.workflow.discard(ASSESSMENT_SPEC, clinicId, id, user);
  }

  addAddendum(
    clinicId: string,
    id: string,
    text: string,
    user: AuthenticatedUser,
  ) {
    return this.workflow.addAddendum(ASSESSMENT_SPEC, clinicId, id, user, text);
  }
}
