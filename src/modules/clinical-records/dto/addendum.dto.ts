import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateAddendumDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  text: string;
}
