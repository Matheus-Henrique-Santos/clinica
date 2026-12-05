import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Signs in with a username or an e-mail in `login`. `email` is still accepted
 * for older clients. Password strength is a registration rule, not a login
 * one: here it only has to be present.
 */
export class LoginDto {
  @ApiProperty({ required: false, description: 'Usuário ou e-mail' })
  @ValidateIf((dto: LoginDto) => dto.email === undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Informe o usuário ou e-mail' })
  @MaxLength(254)
  login?: string;

  @ApiProperty({ required: false, deprecated: true })
  @ValidateIf((dto: LoginDto) => dto.login === undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Informe o usuário ou e-mail' })
  @MaxLength(254)
  email?: string;

  @IsString()
  @IsNotEmpty({ message: 'Informe a senha' })
  @MaxLength(72)
  password: string;
}
