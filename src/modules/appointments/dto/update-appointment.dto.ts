import { CreateAppointmentDto } from './create-appointment.dto';
import { Changes } from '../../../shared/validation/optional';

export class UpdateAppointmentDto extends Changes(CreateAppointmentDto) {}
