import 'server-only';
import { headers } from 'next/headers';
import { env } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';

/** Client IP as Vercel reports it. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0] ?? '0.0.0.0').trim().slice(0, 64);
}

export const LIMITS = {
  signIn: { max: 5, window: 60 },
  signInEmail: { max: 10, window: 900 },
  signUp: { max: 5, window: 3600 },
  passwordReset: { max: 3, window: 3600 },
  checkout: { max: 10, window: 3600 },
  track: { max: 10, window: 3600 },
  slipUpload: { max: 10, window: 3600 },
  search: { max: 60, window: 60 },
  adminUpload: { max: 120, window: 3600 },
} as const;

/**
 * Counts a request against a limit. Returns true when allowed.
 * Fails open only if the database is unreachable, so a database hiccup
 * does not lock customers out.
 */
export async function rateLimit(name: keyof typeof LIMITS, key: string): Promise<boolean> {
  const { max, window } = LIMITS[name];
  try {
    const { data, error } = await createAdminClient().rpc('rate_limit_hit', {
      p_key: `${name}:${key}`,
      p_max: max,
      p_window_seconds: window,
    });
    if (error) {
      console.error('rate limit error', error.message);
      return true;
    }
    return data === true;
  } catch (e) {
    console.error('rate limit error', e);
    return true;
  }
}

/** Verifies a Cloudflare Turnstile token. Skipped only in development without keys. */
export async function verifyTurnstile(token: FormDataEntryValue | null, ip: string): Promise<boolean> {
  const secret = env.turnstileSecret;
  if (!secret) return !env.isProduction;
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({ secret, response: token, remoteip: ip });
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
      cache: 'no-store',
    });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}

/** Only allow redirects to paths on this site. */
export function safeNextPath(next: unknown, fallback = '/account'): string {
  if (typeof next !== 'string') return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || next.includes('\n')) return fallback;
  return next.slice(0, 200);
}
