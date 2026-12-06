import { signAgendaWebhook, verifyAgendaWebhook } from './webhook-signature';

const secret = 'whsec_test_0123456789';
const body = '{"type":"booking.cancelled","data":{"id":"bk-1"}}';
const now = 1_800_000_000;

describe('agenda webhook signature', () => {
  it('accepts its own signature within the replay window', () => {
    const header = signAgendaWebhook(body, secret, now - 60);
    expect(verifyAgendaWebhook(header, body, secret, now)).toBe(true);
    expect(verifyAgendaWebhook(header, Buffer.from(body), secret, now)).toBe(
      true,
    );
  });

  it('refuses a changed body, another secret or an old timestamp', () => {
    const header = signAgendaWebhook(body, secret, now);
    expect(verifyAgendaWebhook(header, body + ' ', secret, now)).toBe(false);
    expect(verifyAgendaWebhook(header, body, 'whsec_other_secret', now)).toBe(
      false,
    );
    expect(verifyAgendaWebhook(header, body, secret, now + 301)).toBe(false);
  });

  it('refuses missing or malformed headers and an unset secret', () => {
    expect(verifyAgendaWebhook(undefined, body, secret, now)).toBe(false);
    expect(verifyAgendaWebhook('v1=abc', body, secret, now)).toBe(false);
    expect(verifyAgendaWebhook(`t=${now},v1=zz`, body, secret, now)).toBe(
      false,
    );
    const header = signAgendaWebhook(body, secret, now);
    expect(verifyAgendaWebhook(header, body, undefined, now)).toBe(false);
  });

  it('accepts any of several signatures while the secret rotates', () => {
    const fresh = signAgendaWebhook(body, secret, now).split(',v1=')[1];
    const header = `t=${now},v1=${'0'.repeat(64)},v1=${fresh}`;
    expect(verifyAgendaWebhook(header, body, secret, now)).toBe(true);
  });
});
