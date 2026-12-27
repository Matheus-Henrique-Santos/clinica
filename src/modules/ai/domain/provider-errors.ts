import {
  BadGatewayException,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AiProviderError } from '../providers/ai-provider';

/**
 * What the clinician sees when the AI (or the embeddings model) fails.
 * Only a temporary failure says "try again"; a refused key, a request the
 * provider rejects or a broken answer is a configuration problem that
 * another attempt will not fix. The provider body never reaches the user.
 */
export function providerFailure(error: unknown): HttpException {
  if (error instanceof HttpException) return error;
  if (!(error instanceof AiProviderError)) {
    return new BadGatewayException(
      'O provedor de IA devolveu uma resposta inesperada. Avise o administrador da clínica.',
    );
  }
  if (error.retryAfterMs !== undefined && error.retryable) {
    // The provider said when: pass it on (body and Retry-After header).
    const retryAfterSeconds = Math.min(
      86_400,
      Math.max(1, Math.ceil(error.retryAfterMs / 1000)),
    );
    return new ServiceUnavailableException({
      statusCode: 503,
      error: 'Service Unavailable',
      message: `${error.status === 429 ? 'O provedor de IA está no limite de uso' : 'O provedor de IA está indisponível'}. Tente de novo em ${waitText(retryAfterSeconds)}.`,
      retryAfterSeconds,
    });
  }
  if (error.status === 429) {
    return new ServiceUnavailableException(
      'O provedor de IA está no limite de uso. Tente de novo em alguns minutos.',
    );
  }
  if (error.retryable || error.status === undefined || error.status >= 500) {
    return new ServiceUnavailableException(
      `${error.message}. Tente de novo em instantes.`,
    );
  }
  if (error.status >= 200 && error.status < 300) {
    return new BadGatewayException(
      `${error.message}. Avise o administrador da clínica.`,
    );
  }
  return new BadGatewayException(
    `${error.message}: confira a chave e o modelo configurados para a IA.`,
  );
}

/**
 * A failure while indexing the record or embedding the question: the
 * provider's (its error, or a cap/consent refusal already in HTTP terms)
 * becomes what the clinician sees; anything else (the database, a lost
 * connection, a bug of ours) is rethrown as is and answered 500.
 */
export function embeddingFailure(error: unknown): unknown {
  if (error instanceof AiProviderError || error instanceof HttpException) {
    return providerFailure(error);
  }
  return error;
}

function waitText(seconds: number): string {
  if (seconds < 60) return `${seconds} segundo${seconds === 1 ? '' : 's'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minuto${minutes === 1 ? '' : 's'}`;
}
