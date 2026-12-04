import { IsEnum, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';
import { RecordStatus } from '../domain/signature';

/** Listings return at most this many records, newest first. */
export const MAX_EVOLUTIONS_PER_PAGE = 200;

export class ListEvolutionsQuery {
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @IsOptional()
  @IsUUID()
  professionalId?: string;

  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  @IsOptional()
  @IsEnum(RecordStatus)
  status?: RecordStatus;

  /** Inclusive range of session dates; both or neither. */
  @ValidateIf((q: ListEvolutionsQuery) => q.to !== undefined)
  @IsCalendarDate()
  from?: string;

  @ValidateIf((q: ListEvolutionsQuery) => q.from !== undefined)
  @IsCalendarDate()
  to?: string;
}
