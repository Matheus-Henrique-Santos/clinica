import {
  IsString,
  IsOptional,
  IsUUID,
  IsDateString,
  MaxLength,
} from 'class-validator';

export class CreateEvolutionDto {
  @IsUUID()
  appointmentId: string;

  @IsUUID()
  patientId: string;

  @IsUUID()
  professionalId: string;

  @IsDateString()
  evolutionDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  findings?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  diagnosis?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  treatment?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}
