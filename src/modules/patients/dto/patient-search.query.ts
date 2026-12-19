import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { QueryBoolean } from './patient-list.query';

/** `?q=texto`: a single string, so `?q=a&q=b` is a 400 instead of a 500. */
export class PatientSearchQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  /** Among the removed patients instead of the active ones. */
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  removed?: boolean;
}
