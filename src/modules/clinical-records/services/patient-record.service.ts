import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { User } from '../../auth/entities/user.entity';
import { Patient } from '../../patients/entities/patient.entity';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import {
  ClinicalAccessAction,
  ClinicalAccessLog,
  ClinicalRecordType,
} from '../entities/clinical-access-log.entity';
import { ClinicalRecordWorkflow } from './clinical-record-workflow.service';
import { ASSESSMENT_SPEC, EVOLUTION_SPEC } from './record-specs';

/** Most recent trail entries returned for one patient. */
export const ACCESS_LOG_LIMIT = 200;

export interface AccessLogEntry {
  id: string;
  action: ClinicalAccessAction;
  recordType: ClinicalRecordType;
  recordId: string | null;
  createdAt: Date;
  userId: string;
  userName: string;
}

/** The whole chart of a patient in one read: assessments and evolutions. */
@Injectable()
export class PatientRecordService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly workflow: ClinicalRecordWorkflow,
  ) {}

  async chart(clinicId: string, patientId: string, user: AuthenticatedUser) {
    const patient = await this.patientOf(clinicId, patientId);

    const [assessments, evolutions] = await Promise.all([
      this.workflow.findVisible(ASSESSMENT_SPEC, clinicId, user, (qb) =>
        qb
          .andWhere('record.patientId = :patientId', { patientId })
          .orderBy('record.assessmentDate', 'DESC')
          .addOrderBy('record.createdAt', 'DESC'),
      ),
      this.workflow.findVisible(EVOLUTION_SPEC, clinicId, user, (qb) =>
        qb
          .andWhere('record.patientId = :patientId', { patientId })
          .orderBy('record.evolutionDate', 'DESC')
          .addOrderBy('record.createdAt', 'DESC'),
      ),
    ]);

    await this.workflow.log(user, clinicId, {
      patientId,
      recordType: ClinicalRecordType.PATIENT_RECORD,
      recordId: null,
      action: ClinicalAccessAction.VIEW,
    });

    return {
      patient: {
        id: patient.id,
        firstName: patient.firstName,
        lastName: patient.lastName,
        dateOfBirth: patient.dateOfBirth ?? null,
      },
      assessments: assessments.map((a) =>
        this.workflow.withIntegrity(ASSESSMENT_SPEC, a),
      ),
      evolutions: evolutions.map((e) =>
        this.workflow.withIntegrity(EVOLUTION_SPEC, e),
      ),
    };
  }

  /** Who opened or changed this patient's chart, newest first. */
  async accessLog(
    clinicId: string,
    patientId: string,
  ): Promise<AccessLogEntry[]> {
    await this.patientOf(clinicId, patientId);

    const rows = await this.dataSource
      .getRepository(ClinicalAccessLog)
      .createQueryBuilder('log')
      .leftJoin(User, 'actor', '"actor"."id" = "log"."userId"')
      .select([
        '"log"."id" AS "id"',
        '"log"."action" AS "action"',
        '"log"."recordType" AS "recordType"',
        '"log"."recordId" AS "recordId"',
        '"log"."createdAt" AS "createdAt"',
        '"log"."userId" AS "userId"',
        `TRIM(CONCAT("actor"."firstName", ' ', "actor"."lastName")) AS "userName"`,
      ])
      .where('log.clinicId = :clinicId', { clinicId })
      .andWhere('log.patientId = :patientId', { patientId })
      .orderBy('log.createdAt', 'DESC')
      .limit(ACCESS_LOG_LIMIT)
      .getRawMany<AccessLogEntry>();

    return rows;
  }

  private async patientOf(clinicId: string, patientId: string) {
    const patient = await this.dataSource
      .getRepository(Patient)
      .findOne({ where: { id: patientId, clinicId } });
    if (!patient) {
      throw new NotFoundException('Paciente não encontrado');
    }
    return patient;
  }
}
