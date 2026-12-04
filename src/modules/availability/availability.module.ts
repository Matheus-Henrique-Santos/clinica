import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { Clinic } from '../clinics/entities/clinic.entity';
import { HolidaysModule } from '../holidays/holidays.module';
import {
  AppointmentTypesController,
  AvailabilityController,
  TimeOffController,
} from './controllers/availability.controller';
import { AppointmentType } from './entities/appointment-type.entity';
import { ProfessionalTimeOff } from './entities/professional-time-off.entity';
import { AppointmentTypesService } from './services/appointment-types.service';
import { AvailabilityService } from './services/availability.service';
import { TimeOffService } from './services/time-off.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AppointmentType,
      ProfessionalTimeOff,
      Appointment,
      Clinic,
    ]),
    HolidaysModule,
  ],
  controllers: [
    AvailabilityController,
    AppointmentTypesController,
    TimeOffController,
  ],
  providers: [AvailabilityService, AppointmentTypesService, TimeOffService],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
