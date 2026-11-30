'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Turnstile } from '@/components/turnstile';
import { FieldError, FormMessage, SubmitButton } from '@/components/ui';
import { requestPasswordReset, setNewPassword, signIn, signUp } from './auth-actions';

export function SignInForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="email" className="label">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.values?.email} className="input" />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="password" className="label">
            Password
          </label>
          <Link href="/forgot-password" className="link text-sm">
            Forgot?
          </Link>
        </div>
        <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={128} className="input" />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn btn-primary w-full" pendingText="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}

export function SignUpForm() {
  const [state, action] = useActionState(signUp, null);
  if (state?.ok) return <FormMessage state={state} />;
  const errors = state?.fieldErrors;
  return (
    <form action={action} className="space-y-4" noValidate>
      <div>
        <label htmlFor="fullName" className="label">
          Full name
        </label>
        <input id="fullName" name="fullName" autoComplete="name" required maxLength={120} defaultValue={state?.values?.fullName} className="input" />
        <FieldError errors={errors} name="fullName" />
      </div>
      <div>
        <label htmlFor="email" className="label">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.values?.email} className="input" />
        <FieldError errors={errors} name="email" />
      </div>
      <div>
        <label htmlFor="phone" className="label">
          Mobile number
        </label>
        <input id="phone" name="phone" type="tel" autoComplete="tel" required placeholder="+960 777 1234" defaultValue={state?.values?.phone} className="input" />
        <FieldError errors={errors} name="phone" />
      </div>
      <div>
        <label htmlFor="password" className="label">
          Password (at least 10 characters)
        </label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} className="input" />
        <FieldError errors={errors} name="password" />
      </div>
      <Turnstile resetSignal={state} />
      <FormMessage state={state} />
      <SubmitButton className="btn btn-primary w-full" pendingText="Creating account…">
        Create account
      </SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, null);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="email" className="label">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="email" required className="input" />
      </div>
      <Turnstile resetSignal={state} />
      <FormMessage state={state} />
      <SubmitButton className="btn btn-primary w-full">Send reset link</SubmitButton>
    </form>
  );
}

export function NewPasswordForm({ min }: { min: number }) {
  const [state, action] = useActionState(setNewPassword, null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="password" className="label">
          New password (at least {min} characters)
        </label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={min} maxLength={128} className="input" />
      </div>
      <div>
        <label htmlFor="confirm" className="label">
          Repeat new password
        </label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={min} maxLength={128} className="input" />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn btn-primary w-full">Save password</SubmitButton>
    </form>
  );
}
