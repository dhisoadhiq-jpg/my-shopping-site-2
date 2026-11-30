import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { MfaSetup, MfaVerify } from './mfa-forms';

export const metadata: Metadata = { title: 'Two-step sign in', robots: { index: false, follow: false } };

export default async function MfaPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');
  const { data: role } = await supabase.rpc('staff_role');
  if (!role) redirect('/admin/login?error=not_staff');

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === 'aal2') redirect('/admin');

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp.find((f) => f.status === 'verified');

  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-100 px-4">
      <div className="card w-full max-w-sm">
        <h1 className="text-xl font-semibold">{totp ? 'Enter your code' : 'Set up two-step sign in'}</h1>
        <p className="mt-1 text-sm text-stone-500">{user.email}</p>
        <div className="mt-6">{totp ? <MfaVerify factorId={totp.id} /> : <MfaSetup />}</div>
      </div>
    </div>
  );
}
