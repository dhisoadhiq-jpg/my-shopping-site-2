'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ActionState } from '@/lib/errors';
import { clientIp, rateLimit } from '@/lib/security';
import { createClient } from '@/lib/supabase/server';
import { emailSchema } from '@/lib/validation';

export async function adminSignIn(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const ip = await clientIp();
  const email = emailSchema.safeParse(formData.get('email'));
  const password = String(formData.get('password') ?? '').slice(0, 128);
  if (!email.success || !password) return { error: 'Enter your email and password.' };
  // Stricter than the shop: per IP and per account.
  if (!(await rateLimit('signIn', `admin:${ip}`)) || !(await rateLimit('signInEmail', `admin:${email.data}`))) {
    return { error: 'Too many attempts. Please wait 15 minutes.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: email.data, password });
  if (error) return { error: 'Email or password is incorrect.' };

  const { data: role } = await supabase.rpc('staff_role');
  if (!role) {
    await supabase.auth.signOut();
    return { error: 'This account does not have admin access.' };
  }
  redirect('/admin/mfa');
}

export type EnrollState = ActionState & { factorId?: string; qr?: string; secret?: string };

export async function startTotpEnroll(): Promise<EnrollState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Please sign in again.' };

  // Remove half-finished setups first, so they do not pile up.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Fihaara admin ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) return { error: 'Could not start setup. Make sure TOTP MFA is enabled in Supabase.' };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

const verifySchema = z.object({ factorId: z.uuid(), code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });

export async function verifyTotp(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = verifySchema.safeParse({ factorId: formData.get('factorId'), code: formData.get('code') });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const ip = await clientIp();
  if (!(await rateLimit('signIn', `mfa:${ip}`))) return { error: 'Too many attempts. Please wait a minute.' };

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: parsed.data.factorId, code: parsed.data.code });
  if (error) return { error: 'That code is not correct. Check the time on your phone and try again.' };
  redirect('/admin');
}

export async function adminSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/admin/login');
}
