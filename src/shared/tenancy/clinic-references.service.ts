import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Appointment } from '../../modules/appointments/entities/appointment.entity';
import { Patient } from '../../modules/patients/entities/patient.entity';
import { Professional } from '../../modules/professionals/entities/professional.entity';

/**
 * Validates ids that arrive in request bodies. The clinic always comes from
 * the route (already checked by ClinicMembershipGuard); every record the body
 * points to must belong to that same clinic, otherwise the request is
 * rejected with 422 without revealing whether the id exists elsewhere.
 */
@Injectable()
export class ClinicReferences {
  constructor(private readonly dataSource: DataSource) {}

  async patient(clinicId: string, id: string): Promise<Patient> {
    const patient = await this.dataSource
      .getRepository(Patient)
      .findOne({ where: { id, clinicId, isActive: true } });

    if (!patient) {
      throw new UnprocessableEntityException(
        'Paciente não encontrado nesta clínica',
      );
    }

    return patient;
  }

  async professional(clinicId: string, id: string): Promise<Professional> {
    const professional = await this.dataSource
      .getRepository(Professional)
      .findOne({ where: { id, clinicId, isActive: true } });

    if (!professional) {
      throw new UnprocessableEntityException(
        'Profissional não encontrado nesta clínica',
      );
    }

    return professional;
  }

  async appointment(clinicId: string, id: string): Promise<Appointment> {
    const appointment = await this.dataSource
      .getRepository(Appointment)
      .findOne({ where: { id, clinicId } });

    if (!appointment) {
      throw new UnprocessableEntityException(
        'Agendamento não encontrado nesta clínica',
      );
    }

    return appointment;
  }
}
