import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Typing the clinic's name and the owner's password: closing is not one click. */
export class CloseClinicDto {
  @IsString()
  @IsNotEmpty({ message: 'Digite o nome da clínica para confirmar' })
  @MaxLength(255)
  name: string;

  @IsString()
  @IsNotEmpty({ message: 'Informe sua senha' })
  @MaxLength(72)
  password: string;
}
