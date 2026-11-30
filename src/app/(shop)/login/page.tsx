import type { Metadata } from 'next';
import Link from 'next/link';
import { safeNextPath } from '@/lib/security';
import { SignInForm } from '../auth-forms';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="container-page max-w-sm py-12">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <div className="mt-6">
        <SignInForm next={safeNextPath(next)} />
      </div>
      <p className="mt-6 text-sm text-stone-600">
        New here?{' '}
        <Link href="/signup" className="link">
          Create an account
        </Link>
        . You can also check out as a guest.
      </p>
    </div>
  );
}
