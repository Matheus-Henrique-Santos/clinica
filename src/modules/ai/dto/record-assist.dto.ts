import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export enum AssistAction {
  /** Fix spelling, grammar and punctuation, keep meaning and terms. */
  CORRECT = 'correct',
  /** Turn free text into the four SOAP fields. */
  SOAP = 'soap',
  /** Point out what is missing or vague; never rewrites. */
  SUGGEST = 'suggest',
}

const FIELD_MAX = 8000;

export class SoapFieldsDto {
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) subjective?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) objective?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) assessment?: string;
  @IsOptional() @IsString() @MaxLength(FIELD_MAX) plan?: string;
}

export class RecordAssistDto {
  @IsEnum(AssistAction)
  action: AssistAction;

  /** Whose record: their name is removed before anything is sent. */
  @IsUUID()
  patientId: string;

  @ValidateIf((dto: RecordAssistDto) => dto.action !== AssistAction.SOAP)
  @ValidateNested()
  @Type(() => SoapFieldsDto)
  fields?: SoapFieldsDto;

  /** Free text to organise (action "soap"). */
  @ValidateIf((dto: RecordAssistDto) => dto.action === AssistAction.SOAP)
  @IsString()
  @MaxLength(FIELD_MAX * 2)
  text?: string;
}

export class AiUsageQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number;
}
