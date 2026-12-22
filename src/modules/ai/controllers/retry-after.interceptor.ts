import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { Observable, catchError, throwError } from 'rxjs';

/**
 * When the provider said how long to wait, the answer carries it in the
 * standard Retry-After header too, not only in the body.
 */
@Injectable()
export class RetryAfterInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof HttpException) {
          const body = error.getResponse();
          const seconds =
            typeof body === 'object' && body !== null
              ? (body as { retryAfterSeconds?: unknown }).retryAfterSeconds
              : undefined;
          if (typeof seconds === 'number' && seconds > 0) {
            context
              .switchToHttp()
              .getResponse<Response>()
              .setHeader('Retry-After', String(seconds));
          }
        }
        return throwError(() => error);
      }),
    );
  }
}
