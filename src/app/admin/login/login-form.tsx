'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui';
import { adminSignIn } from '../auth-actions';

export function AdminLoginForm() {
  const [state, action] = useActionState(adminSignIn, null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="email" className="label">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required className="input" />
      </div>
      <div>
        <label htmlFor="password" className="label">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={128} className="input" />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn btn-primary w-full" pendingText="Signing in…">
        Continue
      </SubmitButton>
      <Link href="/forgot-password" className="link block text-center text-sm">
        Forgot password?
      </Link>
    </form>
  );
}
