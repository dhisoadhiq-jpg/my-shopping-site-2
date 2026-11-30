import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SubmitButton } from '@/components/ui';
import { date, money, STATUS_LABELS, STATUS_STYLES } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { signOut } from '../auth-actions';
import { deleteAddress } from './actions';
import { ProfileForm } from './profile-form';

export const metadata: Metadata = { title: 'Your account', robots: { index: false } };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  const { password } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/account');

  // Attach any guest orders placed with this (verified) email.
  await supabase.rpc('claim_guest_orders');

  const [{ data: profile }, { data: orders }, { data: addresses }, { data: staffRole }] = await Promise.all([
    supabase.from('profiles').select('full_name, phone').eq('id', user.id).maybeSingle(),
    supabase.from('orders').select('id, order_number, total, status, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
    supabase.from('addresses').select('id, label, recipient_name, island, address_line, is_default').order('created_at'),
    supabase.rpc('staff_role'),
  ]);

  return (
    <div className="container-page space-y-10 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Your account</h1>
          <p className="text-sm text-stone-500">{user.email}</p>
        </div>
        <div className="flex gap-2">
          {staffRole && (
            <Link href="/admin" className="btn">
              Admin panel
            </Link>
          )}
          <form action={signOut}>
            <SubmitButton className="btn">Sign out</SubmitButton>
          </form>
        </div>
      </div>
      {password === 'changed' && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Your password was changed.</p>}

      <section aria-labelledby="orders">
        <h2 id="orders" className="text-lg font-semibold">
          Orders
        </h2>
        {!orders?.length ? (
          <p className="mt-2 text-stone-600">
            No orders yet.{' '}
            <Link href="/search" className="link">
              Start shopping
            </Link>
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th className="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/order/${encodeURIComponent(o.order_number)}`} className="link">
                        {o.order_number}
                      </Link>
                    </td>
                    <td>{date(o.created_at)}</td>
                    <td>
                      <span className={`badge ${STATUS_STYLES[o.status]}`}>{STATUS_LABELS[o.status]}</span>
                    </td>
                    <td className="text-right">{money(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-8 md:grid-cols-2">
        <section className="card" aria-labelledby="profile">
          <h2 id="profile" className="mb-4 text-lg font-semibold">
            Profile
          </h2>
          <ProfileForm fullName={profile?.full_name ?? ''} phone={profile?.phone ?? ''} />
          <Link href="/forgot-password" className="link mt-4 inline-block text-sm">
            Change password
          </Link>
        </section>
        <section className="card" aria-labelledby="addresses">
          <h2 id="addresses" className="mb-4 text-lg font-semibold">
            Saved addresses
          </h2>
          {!addresses?.length ? (
            <p className="text-sm text-stone-600">Your address is saved when you place your first order.</p>
          ) : (
            <ul className="space-y-3">
              {addresses.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 text-sm">
                  <p>
                    <span className="font-medium">{a.recipient_name}</span>
                    {a.is_default && <span className="badge ml-2 bg-stone-100">Default</span>}
                    <br />
                    {a.address_line}, {a.island}
                  </p>
                  <form action={deleteAddress}>
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton className="btn btn-sm text-rose-700" confirm="Delete this address?">
                      Delete
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
