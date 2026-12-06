import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Clinic } from '../clinics/entities/clinic.entity';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { ClinicHoliday } from './entities/clinic-holiday.entity';
import { HolidaysController } from './controllers/holidays.controller';
import { ClinicHolidaysService } from './services/clinic-holidays.service';
import { HolidayCalendarService } from './services/holiday-calendar.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ClinicHoliday, Clinic]),
    SchedulingModule,
  ],
  controllers: [HolidaysController],
  providers: [ClinicHolidaysService, HolidayCalendarService],
  exports: [HolidayCalendarService],
})
export class HolidaysModule {}
