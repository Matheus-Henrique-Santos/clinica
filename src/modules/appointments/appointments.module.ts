import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from './entities/appointment.entity';
import { Patient } from '../patients/entities/patient.entity';
import {
  APPOINTMENTS_CLOCK,
  AppointmentsService,
} from './services/appointments/appointments.service';
import { AppointmentsController } from './controllers/appointments/appointments.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { AvailabilityModule } from '../availability/availability.module';
import { AppointmentType } from '../availability/entities/appointment-type.entity';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { AppointmentSeries } from './entities/appointment-series.entity';
import { AppointmentSeriesService } from './services/series/appointment-series.service';
import { AppointmentSeriesController } from './controllers/series/appointment-series.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Appointment,
      AppointmentSeries,
      Patient,
      AppointmentType,
    ]),
    NotificationsModule,
    AvailabilityModule,
    SchedulingModule,
  ],
  providers: [
    AppointmentsService,
    AppointmentSeriesService,
    { provide: APPOINTMENTS_CLOCK, useValue: () => new Date() },
  ],
  controllers: [AppointmentsController, AppointmentSeriesController],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
