import { Type } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { SoapFieldsDto } from './record-assist.dto';

export class EvidenceDto {
  @IsUUID()
  patientId: string;

  /** Clinical question typed by the professional (preferred when given). */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  question?: string;

  /** Current note, used to build the search when there is no question. */
  @IsOptional()
  @ValidateNested()
  @Type(() => SoapFieldsDto)
  fields?: SoapFieldsDto;
}
