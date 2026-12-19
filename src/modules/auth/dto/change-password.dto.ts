import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsNewPassword, MAX_PASSWORD_LENGTH } from './new-password';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe a senha atual' })
  @MaxLength(MAX_PASSWORD_LENGTH)
  currentPassword: string;

  @IsNewPassword()
  newPassword: string;
}
