import {
  ConflictException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, EntityManager, FindOptionsWhere } from 'typeorm';
import { Appointment } from '../../modules/appointments/entities/appointment.entity';
import { Clinic } from '../../modules/clinics/entities/clinic.entity';
import { Patient } from '../../modules/patients/entities/patient.entity';
import { Professional } from '../../modules/professionals/entities/professional.entity';

const patientNotFound = () =>
  new UnprocessableEntityException('Paciente não encontrado nesta clínica');

/**
 * Validates ids that arrive in request bodies. The clinic always comes from
 * the route (already checked by ClinicMembershipGuard); every record the body
 * points to must belong to that same clinic, otherwise the request is
 * rejected with 422 without revealing whether the id exists elsewhere.
 */
@Injectable()
export class ClinicReferences {
  constructor(private readonly dataSource: DataSource) {}

  /** An active patient: what new bookings and records may point at. */
  patient(clinicId: string, id: string): Promise<Patient> {
    return this.findPatient({ id, clinicId, isActive: true });
  }

  /**
   * Whoever puts an appointment ahead takes this first, before any other lock:
   * closing the clinic then waits and counts the appointment, or came before
   * and nothing is booked. Editing the clinic's data does not wait for it.
   */
  async holdClinic(manager: EntityManager, clinicId: string): Promise<void> {
    const clinic = await manager.findOne(Clinic, {
      where: { id: clinicId, isActive: true },
      select: { id: true },
      lock: { mode: 'for_key_share' },
    });
    if (!clinic) throw new ConflictException('Esta clínica foi fechada');
  }

  /**
   * Same check inside the transaction that books: until it ends the patient
   * cannot be removed, nor the removal miss the appointment being written.
   */
  async holdPatient(
    manager: EntityManager,
    clinicId: string,
    id: string,
  ): Promise<void> {
    const patient = await manager.findOne(Patient, {
      where: { id, clinicId, isActive: true },
      select: { id: true },
      lock: { mode: 'pessimistic_read' },
    });
    if (!patient) throw patientNotFound();
  }

  /** For reading the past: the record outlives the patient's registration. */
  patientEvenRemoved(clinicId: string, id: string): Promise<Patient> {
    return this.findPatient({ id, clinicId });
  }

  private async findPatient(
    where: FindOptionsWhere<Patient>,
  ): Promise<Patient> {
    const patient = await this.dataSource
      .getRepository(Patient)
      .findOne({ where });

    if (!patient) {
      throw patientNotFound();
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
