import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ChatQuestionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  question: string;
}
