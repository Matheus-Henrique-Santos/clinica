import { PartialType } from '@nestjs/mapped-types';
import { CreateClinicHolidayDto } from './create-clinic-holiday.dto';

export class UpdateClinicHolidayDto extends PartialType(
  CreateClinicHolidayDto,
) {}
