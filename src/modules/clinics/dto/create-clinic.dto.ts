import {
  IsBoolean,
  IsString,
  IsEmail,
  IsOptional,
  IsNumber,
  Min,
} from 'class-validator';

export class CreateClinicDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  numberOfRooms?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  numberOfProfessionals?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  numberOfPatients?: number;

  /** Close on Carnaval and Corpus Christi (national optional days). */
  @IsOptional()
  @IsBoolean()
  observesOptionalHolidays?: boolean;
}
