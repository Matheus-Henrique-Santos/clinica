import { OmitType, PartialType } from '@nestjs/mapped-types';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';
import { AssessmentKind } from '../entities/patient-assessment.entity';

const SECTION_MAX = 4000;

export class CreateAssessmentDto {
  @IsEnum(AssessmentKind)
  kind: AssessmentKind;

  /** Session in which it was done; its date then becomes the record date. */
  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  /** Defaults to today in the clinic's time zone. */
  @IsOptional()
  @IsCalendarDate()
  assessmentDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  chiefComplaint?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  historyOfPresentIllness?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  pastHistory?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  medications?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  physicalExam?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  functionalDiagnosis?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  goals?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(SECTION_MAX)
  treatmentPlan?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  painLevel?: number | null;
}

export class UpdateAssessmentDto extends PartialType(
  OmitType(CreateAssessmentDto, ['appointmentId', 'assessmentDate'] as const),
) {}
