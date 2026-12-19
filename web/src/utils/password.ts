import { z } from 'zod';

/** The API's rules for a password being chosen (src/modules/auth/dto/new-password.ts). */
export const newPassword = z
  .string()
  .min(8, 'A senha deve ter no mínimo 8 caracteres')
  .max(72, 'A senha deve ter no máximo 72 caracteres');
