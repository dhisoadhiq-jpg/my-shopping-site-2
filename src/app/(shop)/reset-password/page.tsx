import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { NewPasswordForm } from '../auth-forms';

export const metadata: Metadata = { title: 'Choose a password', robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const { invite } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <div className="container-page max-w-sm py-12">
        <h1 className="text-2xl font-semibold">Link expired</h1>
        <p className="mt-2 text-stone-600">This link is no longer valid.</p>
        <Link href="/forgot-password" className="btn btn-primary mt-6">
          Request a new link
        </Link>
      </div>
    );
  }
  const { data: staffRole } = await supabase.rpc('staff_role');

  return (
    <div className="container-page max-w-sm py-12">
      <h1 className="text-2xl font-semibold">{invite ? 'Welcome! Choose your password' : 'Choose a new password'}</h1>
      <p className="mt-2 text-sm text-stone-600">For {user.email}</p>
      {staffRole && <p className="mt-2 text-sm text-stone-600">Next you will set up an authenticator app for two-step sign-in.</p>}
      <div className="mt-6">
        <NewPasswordForm min={staffRole ? 12 : 10} />
      </div>
    </div>
  );
}
