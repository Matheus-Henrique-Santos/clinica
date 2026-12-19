import { OmitType } from '@nestjs/swagger';
import { CreateProfessionalDto } from './create-professional.dto';
import { Changes } from '../../../shared/validation/optional';

/** The linked login is fixed at creation; it cannot be swapped by update. */
export class UpdateProfessionalDto extends Changes(
  OmitType(CreateProfessionalDto, ['userId'] as const),
) {}
