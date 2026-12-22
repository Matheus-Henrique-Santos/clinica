import { ForbiddenException } from '@nestjs/common';
import { EntityManager, Not } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../../appointments/entities/appointment.entity';
import { ClinicalAssessment } from '../../evolution/entities/clinical-assessment.entity';
import { Professional } from '../../professionals/entities/professional.entity';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';

/**
 * Only professionals who care for the patient (an appointment with them,
 * or an assessment they wrote) may talk to that patient's record: the chat
 * reads the whole record, so it is not for the rest of the team.
 *
 * Not used by record-assist and evidence: any professional of the clinic
 * may write an assessment for any patient (see ClinicalRecordsService), so
 * the writing help follows the same rule. There the server checks, in the
 * database, that the patient named is active in this clinic and did not
 * refuse the AI; the text itself is whatever the professional typed.
 */
export async function assertCareRelationship(
  manager: EntityManager,
  clinicId: string,
  user: AuthenticatedUser,
  patientId: string,
): Promise<Professional> {
  const professional = await manager.findOne(Professional, {
    where: { clinicId, userId: user.id, isActive: true },
  });
  const mine = professional && {
    clinicId,
    patientId,
    professionalId: professional.id,
  };
  // A cancelled booking or a discarded assessment is not care.
  const cares =
    mine &&
    ((await manager.exists(Appointment, {
      where: { ...mine, status: Not(AppointmentStatus.CANCELLED) },
    })) ||
      (await manager.exists(ClinicalAssessment, {
        where: { ...mine, isActive: true },
      })));
  if (!professional || !cares) {
    throw new ForbiddenException(
      'O assistente do paciente é para os profissionais que o atendem',
    );
  }
  return professional;
}
