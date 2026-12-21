import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../../shared/validation/trim';

export class ChatQuestionDto {
  // "   " is not a question: trimmed before IsNotEmpty, so it is a 400 and
  // never reaches the model (or the clinic's daily quota).
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  question: string;
}
