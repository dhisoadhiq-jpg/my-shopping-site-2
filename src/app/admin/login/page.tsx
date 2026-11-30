import type { Metadata } from 'next';
import { AdminLoginForm } from './login-form';

export const metadata: Metadata = { title: 'Admin sign in', robots: { index: false, follow: false } };

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-100 px-4">
      <div className="card w-full max-w-sm">
        <h1 className="text-xl font-semibold">Fihaara admin</h1>
        <p className="mt-1 text-sm text-stone-500">Staff sign in</p>
        {error === 'not_staff' && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Your account does not have admin access.</p>}
        <div className="mt-6">
          <AdminLoginForm />
        </div>
      </div>
    </div>
  );
}
