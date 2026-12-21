import { IsBoolean, IsOptional } from 'class-validator';
import { CreateClinicDto } from './create-clinic.dto';
import { Changes } from '../../../shared/validation/optional';

export class UpdateClinicDto extends Changes(CreateClinicDto) {
  /**
   * Consent to send (redacted) record text to the AI provider of this
   * installation. Only the owner changes it; turning it on records when and
   * by whom.
   */
  @IsOptional()
  @IsBoolean()
  aiEnabled?: boolean;
}
