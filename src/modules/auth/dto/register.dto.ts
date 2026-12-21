import { IsEmail, IsString } from 'class-validator';
import { IsNewPassword } from './new-password';

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsNewPassword()
  password: string;

  @IsString()
  firstName: string;

  @IsString()
  lastName: string;
}
