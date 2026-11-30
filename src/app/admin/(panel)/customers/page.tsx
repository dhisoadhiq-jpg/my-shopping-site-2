import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { z } from 'zod';
import { SubmitButton } from '@/components/ui';
import { assertPermission, requirePermission } from '@/lib/auth';
import { date, money } from '@/lib/format';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Customers' };

type Customer = { id: string; email: string; full_name: string | null; phone: string | null; is_disabled: boolean; created_at: string; order_count: number; total_spent: number; total_count: number };

async function toggleCustomer(formData: FormData) {
  'use server';
  await assertPermission('customers.manage');
  const id = z.uuid().parse(formData.get('id'));
  const disable = formData.get('disable') === '1';
  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_set_customer_disabled', { p_user_id: id, p_disabled: disable });
  if (!error) await createAdminClient().auth.admin.updateUserById(id, { ban_duration: disable ? '876000h' : 'none' });
  revalidatePath('/admin/customers');
}

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requirePermission('customers.manage');
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const supabase = await createClient();
  const { data } = await supabase.rpc('admin_list_customers', { p_search: sp.q ?? null, p_limit: 50, p_offset: (page - 1) * 50 });
  const rows = (data ?? []) as Customer[];
  const total = Number(rows[0]?.total_count ?? 0);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Customers</h1>
      <form className="flex max-w-lg gap-2">
        <label htmlFor="q" className="sr-only">
          Search
        </label>
        <input id="q" name="q" defaultValue={sp.q} maxLength={100} placeholder="Name, email or phone" className="input py-2" />
        <button className="btn" type="submit">
          Search
        </button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Phone</th>
              <th>Joined</th>
              <th className="text-right">Orders</th>
              <th className="text-right">Paid total</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>
                  <span className="font-medium">{c.full_name || '—'}</span>
                  <span className="block text-xs text-stone-500">{c.email}</span>
                  {c.is_disabled && <span className="badge bg-rose-100 text-rose-900">Disabled</span>}
                </td>
                <td>{c.phone}</td>
                <td>{date(c.created_at)}</td>
                <td className="text-right tabular-nums">
                  <Link href={`/admin/orders?q=${encodeURIComponent(c.email)}`} className="link">
                    {c.order_count}
                  </Link>
                </td>
                <td className="text-right tabular-nums">{money(c.total_spent)}</td>
                <td>
                  <form action={toggleCustomer}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="disable" value={c.is_disabled ? '0' : '1'} />
                    <SubmitButton className="btn btn-sm" confirm={c.is_disabled ? 'Enable this account?' : 'Disable this account? They will not be able to sign in. Their orders are kept.'}>
                      {c.is_disabled ? 'Enable' : 'Disable'}
                    </SubmitButton>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-stone-500">No customers found.</p>}
      </div>
      {total > 50 && (
        <div className="flex gap-2">
          {page > 1 && (
            <Link className="btn btn-sm" href={`?q=${encodeURIComponent(sp.q ?? '')}&page=${page - 1}`}>
              Previous
            </Link>
          )}
          {page * 50 < total && (
            <Link className="btn btn-sm" href={`?q=${encodeURIComponent(sp.q ?? '')}&page=${page + 1}`}>
              Next
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
