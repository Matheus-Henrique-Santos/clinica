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
  if (error.retryable || error.status === undefined || error.status >= 500) {
    return new ServiceUnavailableException(
      `${error.message}. Tente de novo em instantes.`,
    );
  }
  if (error.status === 429) {
    return new ServiceUnavailableException(
      'O provedor de IA está no limite de uso. Tente de novo em alguns minutos.',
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
