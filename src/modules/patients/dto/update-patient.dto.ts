import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreatePatientDto } from './create-patient.dto';

/** The linked login is fixed at creation; it cannot be swapped by update. */
export class UpdatePatientDto extends PartialType(
  OmitType(CreatePatientDto, ['userId'] as const),
) {}
