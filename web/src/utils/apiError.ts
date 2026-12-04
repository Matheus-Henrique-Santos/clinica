/** Message sent by the API (string or validation list), or a fallback. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const message = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  if (Array.isArray(message) && message.length > 0) {
    return message.join('. ');
  }
  if (typeof message === 'string' && message.trim()) {
    return message;
  }
  return fallback;
}
