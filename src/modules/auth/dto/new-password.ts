import { applyDecorators } from '@nestjs/common';
import { IsString, MinLength, ValidateBy } from 'class-validator';

export const MIN_PASSWORD_LENGTH = 8;
/** In bytes: bcrypt ignores what comes after, and an accented letter takes two. */
export const MAX_PASSWORD_BYTES = 72;

const FitsBcrypt = () =>
  ValidateBy(
    {
      name: 'fitsBcrypt',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES,
      },
    },
    {
      message: `A senha é longa demais: use até ${MAX_PASSWORD_BYTES} letras sem acento`,
    },
  );

/** Rules of a password being chosen; signing in only needs one to be present. */
export const IsNewPassword = () =>
  applyDecorators(
    IsString(),
    MinLength(MIN_PASSWORD_LENGTH, {
      message: `A senha deve ter no mínimo ${MIN_PASSWORD_LENGTH} caracteres`,
    }),
    FitsBcrypt(),
  );
