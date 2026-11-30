import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { safeNextPath } from '@/lib/security';
import { createClient } from '@/lib/supabase/server';

// Links in Supabase Auth emails (confirm signup, invite, reset password,
// magic link) point here. The one-time token is exchanged for a session.
const TYPES: EmailOtpType[] = ['email', 'signup', 'invite', 'recovery', 'magiclink', 'email_change'];

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const base = url.origin;

  if (!tokenHash || !type || !TYPES.includes(type) || tokenHash.length > 200) {
    return NextResponse.redirect(`${base}/login?error=link`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return NextResponse.redirect(`${base}/forgot-password?error=expired`);

  let next = safeNextPath(url.searchParams.get('next'), '/account');
  if (type === 'recovery') next = '/reset-password';
  if (type === 'invite') next = '/reset-password?invite=1';

  const res = NextResponse.redirect(`${base}${next}`);
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
