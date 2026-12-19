import {
  IsBoolean,
  IsString,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsInt,
  Max,
  Min,
  ValidateBy,
} from 'class-validator';
import { MayBeOmitted } from '../../../shared/validation/optional';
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

  @MayBeOmitted()
  @IsInt()
  @Min(1)
  @Max(100_000)
  numberOfRooms?: number;

  @MayBeOmitted()
  @IsInt()
  @Min(1)
  @Max(100_000)
  numberOfProfessionals?: number;

  @MayBeOmitted()
  @IsInt()
  @Min(1)
  @Max(100_000)
  numberOfPatients?: number;

  /** Close on Carnaval and Corpus Christi (national optional days). */
  @MayBeOmitted()
  @IsBoolean()
  observesOptionalHolidays?: boolean;

  /** IANA zone, e.g. America/Sao_Paulo, America/Manaus, America/Rio_Branco. */
  @MayBeOmitted()
  @ValidateBy({
    name: 'isTimeZone',
    validator: {
      validate: isValidTimeZone,
      defaultMessage: () => 'timeZone deve ser um fuso IANA válido',
    },
  })
  timeZone?: string;
}
