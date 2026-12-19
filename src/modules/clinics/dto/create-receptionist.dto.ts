import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../../shared/validation/trim';

export class CreateReceptionistDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName: string;

  @Trim()
  @IsEmail()
  email: string;
}
