import type { Metadata } from 'next';
import { ForgotPasswordForm } from '../auth-forms';

export const metadata: Metadata = { title: 'Reset password', robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <div className="container-page max-w-sm py-12">
      <h1 className="text-2xl font-semibold">Reset your password</h1>
      <p className="mt-2 text-sm text-stone-600">We will email you a link to choose a new password.</p>
      <div className="mt-6">
        <ForgotPasswordForm />
      </div>
    </div>
  );
}
