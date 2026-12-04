import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { User } from '../../auth/entities/user.entity';
import { Professional } from '../../professionals/entities/professional.entity';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import {
  ASSESSMENT_FIELDS,
  contentHash,
  RecordContent,
  RecordStatus,
  RecordType,
  SOAP_FIELDS,
} from '../domain/clinical-record';
import { ClinicalAddendum } from '../entities/clinical-addendum.entity';
import { ClinicalAssessment } from '../entities/clinical-assessment.entity';
import {
  ClinicalAccessLog,
  RecordAction,
} from '../entities/clinical-access-log.entity';
import { Evolution } from '../entities/evolution.entity';
import { ClinicalRecordsService } from './clinical-records.service';

/** Size of the access-log page shown to the clinic owner. */
const ACCESS_LOG_LIMIT = 200;

export type Integrity = 'ok' | 'altered' | null;

/**
 * The whole record of one patient, newest first, with addenda attached to
 * their record, the author's name and an integrity check of signed records.
 */
@Injectable()
export class PatientRecordService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly references: ClinicReferences,
    private readonly records: ClinicalRecordsService,
  ) {}

  async timeline(clinicId: string, user: AuthenticatedUser, patientId: string) {
    const patient = await this.references.patient(clinicId, patientId);

    return this.dataSource.transaction(async (manager) => {
      const [evolutions, assessments, addenda] = await Promise.all([
        manager.find(Evolution, {
          where: { clinicId, patientId, isActive: true },
          order: { evolutionDate: 'DESC', createdAt: 'DESC' },
        }),
        manager.find(ClinicalAssessment, {
          where: { clinicId, patientId, isActive: true },
          order: { assessmentDate: 'DESC', createdAt: 'DESC' },
        }),
        manager.find(ClinicalAddendum, {
          where: { clinicId, patientId },
          order: { createdAt: 'ASC' },
        }),
      ]);

      const professionalIds = new Set([
        ...evolutions.map((e) => e.professionalId),
        ...assessments.map((a) => a.professionalId),
        ...addenda.map((a) => a.authorProfessionalId),
      ]);
      const professionals = professionalIds.size
        ? await manager.find(Professional, {
            where: { clinicId, id: In([...professionalIds]) },
            select: { id: true, firstName: true, lastName: true },
          })
        : [];
      const names = new Map(
        professionals.map((p) => [p.id, `${p.firstName} ${p.lastName}`.trim()]),
      );

      const addendaOf = (type: RecordType, id: string) =>
        addenda
          .filter((a) => a.recordType === type && a.recordId === id)
          .map((a) => ({
            ...a,
            authorName: names.get(a.authorProfessionalId) ?? null,
          }));

      await this.records.log(manager, user, {
        clinicId,
        patientId,
        action: RecordAction.VIEW,
      });

      return {
        patient: {
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          dateOfBirth: patient.dateOfBirth,
          diagnosis: patient.diagnosis,
          healthInsurance: patient.healthInsurance,
        },
        assessments: assessments.map((a) => ({
          ...a,
          professionalName: names.get(a.professionalId) ?? null,
          integrity: integrity(ASSESSMENT_FIELDS, a),
          addenda: addendaOf(RecordType.ASSESSMENT, a.id),
        })),
        evolutions: evolutions.map((e) => ({
          ...e,
          professionalName: names.get(e.professionalId) ?? null,
          integrity: integrity(SOAP_FIELDS, e),
          addenda: addendaOf(RecordType.EVOLUTION, e.id),
        })),
      };
    });
  }

  /** Who opened or changed this patient's record (clinic owner only). */
  async accessLog(clinicId: string, patientId: string) {
    await this.references.patient(clinicId, patientId);
    const entries = await this.dataSource.manager.find(ClinicalAccessLog, {
      where: { clinicId, patientId },
      order: { createdAt: 'DESC' },
      take: ACCESS_LOG_LIMIT,
    });
    const userIds = [...new Set(entries.map((e) => e.userId))];
    const users = userIds.length
      ? await this.dataSource.manager.find(User, {
          where: { id: In(userIds) },
          select: { id: true, firstName: true, lastName: true, role: true },
        })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    return entries.map((e) => {
      const who = byId.get(e.userId);
      return {
        ...e,
        userName: who ? `${who.firstName} ${who.lastName}`.trim() : null,
        userRole: who?.role ?? null,
      };
    });
  }
}

/** Recomputes the hash of a signed record; null for drafts. */
function integrity(
  fields: readonly string[],
  record: Evolution | ClinicalAssessment,
): Integrity {
  if (record.status !== RecordStatus.SIGNED || !record.signedByUserId) {
    return null;
  }
  const expected = contentHash(fields, record as unknown as RecordContent, {
    patientId: record.patientId,
    professionalId: record.professionalId,
    signedByUserId: record.signedByUserId,
  });
  return expected === record.contentHash ? 'ok' : 'altered';
}
