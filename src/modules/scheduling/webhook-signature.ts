import { createHmac, timingSafeEqual } from 'node:crypto';

/** Seconds a signed delivery stays valid (replay window). */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * Signature of the agenda service's webhooks, header
 * `X-Agenda-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">`.
 * The timestamp is signed too, so an old delivery cannot be replayed with a
 * fresh one; several `v1` entries are accepted while a secret rotates.
 */
export function signAgendaWebhook(
  body: string | Buffer,
  secret: string,
  timestamp: number,
): string {
  return `t=${timestamp},v1=${digest(body, secret, timestamp)}`;
}

export function verifyAgendaWebhook(
  header: string | undefined,
  body: string | Buffer,
  secret: string | undefined,
  now: number = Math.floor(Date.now() / 1000),
  tolerance: number = SIGNATURE_TOLERANCE_SECONDS,
): boolean {
  if (!header || !secret) return false;

  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [name, value = ''] = part.trim().split('=', 2);
    if (name === 't' && /^\d+$/.test(value)) {
      timestamp = Number(value);
    } else if (name === 'v1' && /^[0-9a-f]{64}$/i.test(value)) {
      signatures.push(value.toLowerCase());
    }
  }
  if (timestamp === null || signatures.length === 0) return false;
  if (Math.abs(now - timestamp) > tolerance) return false;

  const expected = Buffer.from(digest(body, secret, timestamp), 'hex');
  return signatures.some((signature) =>
    timingSafeEqual(expected, Buffer.from(signature, 'hex')),
  );
}

function digest(
  body: string | Buffer,
  secret: string,
  timestamp: number,
): string {
  return createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(body)
    .digest('hex');
}
