import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { AuthenticatedRequest } from '../../../shared/types/authenticated-user';

/**
 * Limits sign-in attempts per address *and* per account name: guessing one
 * password after another for "matheus" from the same IP is throttled, while
 * a reception desk with several people behind one NAT signing in to their own
 * accounts is not. The account name is lowercased so "Matheus" and
 * "matheus" share the same bucket.
 */
@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, any>): Promise<string> {
    const body = (req.body ?? {}) as { login?: unknown; email?: unknown };
    const raw = body.login ?? body.email;
    const account =
      typeof raw === 'string' ? raw.trim().toLowerCase().slice(0, 254) : '';
    const ip = (req.ip as string | undefined) ?? 'unknown';
    return Promise.resolve(`${ip}|${account}`);
  }

  protected getErrorMessage(): Promise<string> {
    return Promise.resolve(
      'Muitas tentativas de entrar. Aguarde um minuto e tente de novo.',
    );
  }
}

/**
 * Same limit for the current password, asked from who is already signed in: the
 * account is known, so a stolen token gets no more guesses from other addresses.
 */
@Injectable()
export class PasswordThrottlerGuard extends LoginThrottlerGuard {
  protected getTracker(req: Record<string, any>): Promise<string> {
    const { user } = req as AuthenticatedRequest;
    return Promise.resolve(`password:${user?.id}`);
  }

  protected getErrorMessage(): Promise<string> {
    return Promise.resolve(
      'Muitas tentativas de trocar a senha. Aguarde um minuto e tente de novo.',
    );
  }
}

/** Closing the clinic asks for the password too: same limit, its own message. */
@Injectable()
export class ClinicCloseThrottlerGuard extends PasswordThrottlerGuard {
  protected getTracker(req: Record<string, any>): Promise<string> {
    const { user } = req as AuthenticatedRequest;
    return Promise.resolve(`close-clinic:${user?.id}`);
  }

  protected getErrorMessage(): Promise<string> {
    return Promise.resolve(
      'Muitas tentativas de encerrar a clínica. Aguarde um minuto e tente de novo.',
    );
  }
}
