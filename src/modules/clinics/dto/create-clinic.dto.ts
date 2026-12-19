import {
  IsBoolean,
  IsString,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  Min,
  ValidateBy,
} from 'class-validator';
import { Trim } from '../../../shared/validation/trim';
import { isValidTimeZone } from '../../availability/domain/zoned-time';

export class CreateClinicDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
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

  /** IANA zone, e.g. America/Sao_Paulo, America/Manaus, America/Rio_Branco. */
  @IsOptional()
  @ValidateBy({
    name: 'isTimeZone',
    validator: {
      validate: isValidTimeZone,
      defaultMessage: () => 'timeZone deve ser um fuso IANA válido',
    },
  })
  timeZone?: string;
}
