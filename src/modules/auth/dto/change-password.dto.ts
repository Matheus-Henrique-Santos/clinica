import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsNewPassword } from './new-password';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe a senha atual' })
  @MaxLength(72)
  currentPassword: string;

  @IsNewPassword()
  newPassword: string;
}
