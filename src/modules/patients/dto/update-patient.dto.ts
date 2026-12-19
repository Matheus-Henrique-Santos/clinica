import { OmitType, PartialType } from '@nestjs/mapped-types';
import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { CreatePatientDto } from './create-patient.dto';

/**
 * Every field is optional on update and the nullable ones can be cleared with
 * null.
 */
export class UpdatePatientDto extends PartialType(
  OmitType(CreatePatientDto, ['firstName'] as const),
) {
  /** May be left out, but never cleared: the patient always has a name. */
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  firstName?: string;
}
