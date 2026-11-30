import type { Metadata } from 'next';
import Link from 'next/link';
import { SignUpForm } from '../auth-forms';

export const metadata: Metadata = { title: 'Create account', robots: { index: false } };

export default function SignUpPage() {
  return (
    <div className="container-page max-w-sm py-12">
      <h1 className="text-2xl font-semibold">Create an account</h1>
      <p className="mt-2 text-sm text-stone-600">See all your orders in one place. Past guest orders with the same email are added automatically.</p>
      <div className="mt-6">
        <SignUpForm />
      </div>
      <p className="mt-6 text-sm text-stone-600">
        Already have an account?{' '}
        <Link href="/login" className="link">
          Sign in
        </Link>
      </p>
    </div>
  );
}
