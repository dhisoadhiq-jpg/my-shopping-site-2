import type { Metadata } from 'next';
import { TrackForm } from './track-form';

export const metadata: Metadata = { title: 'Track an order' };

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="container-page max-w-md py-12">
      <h1 className="text-2xl font-semibold">Track an order</h1>
      <p className="mt-2 text-stone-600">Enter the order number from your email and the mobile number you used at checkout.</p>
      {error === 'link' && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">That link has expired or is not valid. Look up your order below instead.</p>}
      <div className="mt-6">
        <TrackForm />
      </div>
    </div>
  );
}
