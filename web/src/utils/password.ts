import { z } from 'zod';

/** The API's rules for a password being chosen (src/modules/auth/dto/new-password.ts). */
export const newPassword = z
  .string()
  .min(8, 'A senha deve ter no mínimo 8 caracteres')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'A senha é longa demais: use até 72 letras sem acento');
