import {
  IsString,
  IsOptional,
  IsArray,
  IsUUID,
  IsEmail,
  IsObject,
  ValidateIf,
} from 'class-validator';

export class CreateProfessionalDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsString()
  firstName: string;

  @IsString()
  lastName: string;

  /** Every professional needs a login: e-mail is required unless `userId` is given. */
  @ValidateIf((dto: CreateProfessionalDto) => !dto.userId || !!dto.email)
  @IsEmail()
  email?: string;

  @IsString()
  specialty: string;

  @IsOptional()
  @IsString()
  licenseNumber?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  crp?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  workDays?: string[];

  @IsOptional()
  @IsString()
  workStartTime?: string;

  @IsOptional()
  @IsString()
  workEndTime?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsObject()
  workSchedule?: Record<string, { start: string; end: string }> | null;
}
