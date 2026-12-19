import { OmitType } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';
import { AssessmentKind } from '../entities/clinical-assessment.entity';
import { Changes } from '../../../shared/validation/optional';

const FIELD_MAX = 8000;

export class CreateAssessmentDto {
  @IsUUID()
  patientId: string;

  @IsEnum(AssessmentKind)
  kind: AssessmentKind;

  @IsCalendarDate()
  assessmentDate: string;

  @IsOptional() @IsString() @MaxLength(FIELD_MAX) chiefComplaint?: string;
  @IsOptional()
  @IsString()
  @MaxLength(FIELD_MAX)
  historyOfPresentIllness?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) pastHistory?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) medications?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) allergies?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) physicalExam?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) functionalTests?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) physioDiagnosis?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) goals?: string;
}

/** The patient of an assessment never changes. */
export class UpdateAssessmentDto extends Changes(
  OmitType(CreateAssessmentDto, ['patientId'] as const),
) {}

export class CreateAddendumDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(FIELD_MAX)
  text: string;
}
