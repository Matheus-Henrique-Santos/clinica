import { PickType } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Changes } from '../../../shared/validation/optional';

const FIELD_MAX = 8000;

/**
 * SOAP note of a session. Patient, professional and date come from the
 * appointment, never from the body.
 */
export class CreateEvolutionDto {
  @IsUUID()
  appointmentId: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_MAX)
  subjective?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_MAX)
  objective?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_MAX)
  assessment?: string;

  @IsOptional()
  @IsString()
  @MaxLength(FIELD_MAX)
  plan?: string;
}

export class UpdateEvolutionDto extends Changes(
  PickType(CreateEvolutionDto, [
    'subjective',
    'objective',
    'assessment',
    'plan',
  ] as const),
) {}
