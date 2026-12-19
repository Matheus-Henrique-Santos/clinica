import { applyDecorators } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';

export const MIN_PASSWORD_LENGTH = 8;
/** bcrypt ignores what comes after, and the sign-in refuses it. */
export const MAX_PASSWORD_LENGTH = 72;

/** Rules of a password being chosen; signing in only needs one to be present. */
export const IsNewPassword = () =>
  applyDecorators(
    IsString(),
    MinLength(MIN_PASSWORD_LENGTH, {
      message: `A senha deve ter no mínimo ${MIN_PASSWORD_LENGTH} caracteres`,
    }),
    MaxLength(MAX_PASSWORD_LENGTH, {
      message: `A senha deve ter no máximo ${MAX_PASSWORD_LENGTH} caracteres`,
    }),
  );
