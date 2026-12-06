import { IsOptional, IsString, MaxLength } from 'class-validator';

/** `?q=texto`: a single string, so `?q=a&q=b` is a 400 instead of a 500. */
export class PatientSearchQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
