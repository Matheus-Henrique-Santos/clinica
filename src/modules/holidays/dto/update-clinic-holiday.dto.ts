import { CreateClinicHolidayDto } from './create-clinic-holiday.dto';
import { Changes } from '../../../shared/validation/optional';

export class UpdateClinicHolidayDto extends Changes(CreateClinicHolidayDto) {}
