import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Appointment } from '../../appointments/entities/appointment.entity';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { Patient } from '../../patients/entities/patient.entity';
import { NotificationService } from './notification.service';

type Booking = Pick<Appointment, 'id' | 'clinicId' | 'patientId' | 'startTime'>;

/**
 * Tells the patient about a change, whatever the way it came in: the agenda,
 * a package, the API or the shared agenda service. Call after the commit. A
 * failure to queue is logged and never undoes the change.
 */
@Injectable()
export class PatientNotices {
  private readonly logger = new Logger(PatientNotices.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly queue: NotificationService,
  ) {}

  confirmed(booking: Booking): Promise<void> {
    return this.notify(booking, (data) =>
      this.queue.scheduleConfirmation(data),
    );
  }

  /** `sessions`: how many were cancelled at once, the first being `booking`. */
  async cancelled(booking: Booking, sessions = 1): Promise<void> {
    // Tidying up the past is no news to the patient.
    if (booking.startTime <= new Date()) return;
    await this.notify(booking, (data) =>
      this.queue.scheduleCancellation({ ...data, sessions }),
    );
  }

  private async notify(
    { id, clinicId, patientId, startTime }: Booking,
    send: (data: {
      appointmentId: string;
      patientName: string;
      patientEmail: string;
      appointmentDate: string;
      timeZone?: string;
    }) => Promise<unknown>,
  ) {
    if (!patientId) return;
    try {
      const { manager } = this.dataSource;
      const patient = await manager.findOne(Patient, {
        where: { id: patientId, clinicId },
      });
      if (!patient?.email) return;
      const clinic = await manager.findOne(Clinic, {
        where: { id: clinicId },
        select: { id: true, timeZone: true },
      });
      await send({
        appointmentId: id,
        patientName: patient.firstName,
        patientEmail: patient.email,
        appointmentDate: startTime.toISOString(),
        timeZone: clinic?.timeZone,
      });
    } catch (error) {
      this.logger.error(`Notice of ${id} not queued: ${String(error)}`);
    }
  }
}
