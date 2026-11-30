import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';

function b64url(input: Buffer | string) {
  return Buffer.from(input).toString('base64url');
}

function hmac(data: string, purpose: string) {
  return createHmac('sha256', env.orderAccessSecret).update(`${purpose}:${data}`).digest('base64url');
}

/** Signs a JSON payload: <payload>.<signature>. The purpose keeps tokens for one use from working for another. */
export function sign(payload: unknown, purpose: string): string {
  const data = b64url(JSON.stringify(payload));
  return `${data}.${hmac(data, purpose)}`;
}

export function verify<T>(token: string | undefined | null, purpose: string): T | null {
  if (!token || token.length > 4096) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = Buffer.from(hmac(data, purpose));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}
