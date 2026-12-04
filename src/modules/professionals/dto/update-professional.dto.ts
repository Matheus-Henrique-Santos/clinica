import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateProfessionalDto } from './create-professional.dto';

/** The linked login is fixed at creation; it cannot be swapped by update. */
export class UpdateProfessionalDto extends PartialType(
  OmitType(CreateProfessionalDto, ['userId'] as const),
) {}
