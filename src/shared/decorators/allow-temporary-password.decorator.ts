import { SetMetadata } from '@nestjs/common';

export const ALLOW_TEMPORARY_PASSWORD = 'allowTemporaryPassword';

/** Opens a route to who still signs in with the password the owner handed out. */
export const AllowTemporaryPassword = () =>
  SetMetadata(ALLOW_TEMPORARY_PASSWORD, true);
