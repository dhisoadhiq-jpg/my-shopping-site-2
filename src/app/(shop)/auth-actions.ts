'use server';

import { redirect } from 'next/navigation';
import { formValues, type ActionState } from '@/lib/errors';
import { clientIp, rateLimit, safeNextPath, verifyTurnstile } from '@/lib/security';
import { createClient } from '@/lib/supabase/server';
import { emailSchema, fieldErrors, passwordSchema, signUpSchema } from '@/lib/validation';

export async function signIn(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const values = formValues(formData);
  const ip = await clientIp();
  const email = emailSchema.safeParse(formData.get('email'));
  const password = String(formData.get('password') ?? '');
  if (!email.success || !password) return { error: 'Enter your email and password.', values };
  if (!(await rateLimit('signIn', ip)) || !(await rateLimit('signInEmail', email.data))) {
    return { error: 'Too many sign-in attempts. Please wait a few minutes.', values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.data, password: password.slice(0, 128) });
  if (error || !data.user) {
    if (error?.code === 'email_not_confirmed') return { error: 'Please confirm your email first. Check your inbox for the link.', values };
    return { error: 'Email or password is incorrect.', values };
  }
  const { data: profile } = await supabase.from('profiles').select('is_disabled').eq('id', data.user.id).maybeSingle();
  if (profile?.is_disabled) {
    await supabase.auth.signOut();
    return { error: 'This account is disabled. Contact us for help.', values };
  }
  redirect(safeNextPath(formData.get('next')));
}

export async function signUp(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const values = formValues(formData);
  const ip = await clientIp();
  if (!(await rateLimit('signUp', ip))) return { error: 'Too many sign-ups from your connection. Try again later.', values };
  if (!(await verifyTurnstile(formData.get('cf-turnstile-response'), ip))) return { error: 'Please complete the security check.', values };

  const parsed = signUpSchema.safeParse({
    fullName: formData.get('fullName'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    password: formData.get('password'),
  });
  if (!parsed.success) return { error: 'Please check the highlighted fields.', fieldErrors: fieldErrors(parsed.error), values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName, phone: parsed.data.phone } },
  });
  if (error) {
    if (error.code === 'weak_password') return { error: 'Choose a stronger password (mix words, numbers and symbols).', values };
    console.error('signUp', error.message);
    return { error: 'We could not create your account. Please try again.', values };
  }
  // Same message whether or not the email already had an account.
  return { ok: true, message: 'Check your email for a link to confirm your account.' };
}

export async function requestPasswordReset(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const ip = await clientIp();
  if (!(await rateLimit('passwordReset', ip))) return { error: 'Too many requests. Try again later.' };
  if (!(await verifyTurnstile(formData.get('cf-turnstile-response'), ip))) return { error: 'Please complete the security check.' };
  const email = emailSchema.safeParse(formData.get('email'));
  if (email.success) {
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(email.data);
  }
  return { ok: true, message: 'If an account exists for that email, we sent a link to reset the password.' };
}

export async function setNewPassword(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Your reset link has expired. Request a new one.' };

  const { data: staffRole } = await supabase.rpc('staff_role');
  const min = staffRole ? 12 : 10;
  const password = passwordSchema(min).safeParse(formData.get('password'));
  if (!password.success) return { error: password.error.issues[0]?.message };
  if (password.data !== formData.get('confirm')) return { error: 'The passwords do not match.' };

  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) {
    if (error.code === 'same_password') return { error: 'Choose a password you have not used here before.' };
    if (error.code === 'reauthentication_needed' || error.code === 'insufficient_aal') {
      return { error: 'Please confirm with your authenticator first: sign in to the admin panel, then change your password.' };
    }
    return { error: 'Could not change the password. Request a new link and try again.' };
  }
  redirect(staffRole ? '/admin/mfa' : '/account?password=changed');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}
