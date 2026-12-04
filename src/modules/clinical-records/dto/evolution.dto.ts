import { OmitType, PartialType } from '@nestjs/mapped-types';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const SECTION_MAX = 4000;

/**
 * Patient, professional and date are taken from the appointment, never
 * from the body.
 */
export class CreateEvolutionDto {
  @IsUUID()
  appointmentId: string;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  subjective?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  objective?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  assessment?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  plan?: string | null;

  /** Escala visual analógica, 0–10. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  painLevel?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  notes?: string | null;
}

/** The appointment of a draft cannot be swapped; discard and start again. */
export class UpdateEvolutionDto extends PartialType(
  OmitType(CreateEvolutionDto, ['appointmentId'] as const),
) {}
