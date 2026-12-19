import { OmitType } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { CreatePatientDto } from './create-patient.dto';
import { Changes, MayBeOmitted } from '../../../shared/validation/optional';

/**
 * Every field is optional on update and the nullable ones can be cleared with
 * null.
 */
export class UpdatePatientDto extends Changes(
  OmitType(CreatePatientDto, ['firstName'] as const),
) {
  /** May be left out, but never cleared: the patient always has a name. */
  @MayBeOmitted()
  @IsString()
  @IsNotEmpty()
  firstName?: string;
}
