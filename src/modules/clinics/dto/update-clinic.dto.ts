import { CreateClinicDto } from './create-clinic.dto';
import { Changes } from '../../../shared/validation/optional';

export class UpdateClinicDto extends Changes(CreateClinicDto) {}
