import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { dateTime, money, STATUS_LABELS, STATUS_STYLES } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Orders' };

const PAGE = 50;

type Row = {
  id: string;
  order_number: string;
  customer_name: string;
  phone: string;
  delivery_area_name: string;
  total: number;
  status: string;
  payment_due_at: string;
  created_at: string;
  item_count: number;
  total_count: number;
};

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; from?: string; to?: string; overdue?: string; page?: string }>;
}) {
  const staff = await requirePermission('orders.view');
  const sp = await searchParams;
  const status = sp.status && sp.status in STATUS_LABELS ? sp.status : null;
  const page = Math.max(1, Number(sp.page) || 1);
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? `${sp.from}T00:00:00+05:00` : null;
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? new Date(Date.parse(`${sp.to}T00:00:00+05:00`) + 864e5).toISOString() : null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_orders_list', {
    p_status: status,
    p_search: sp.q ?? null,
    p_from: from,
    p_to: to,
    p_overdue: sp.overdue === '1',
    p_limit: PAGE,
    p_offset: (page - 1) * PAGE,
  });
  const rows = (data ?? []) as Row[];
  const total = Number(rows[0]?.total_count ?? 0);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== 'page') as [string, string][]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Orders</h1>
        {staff.can('orders.export') && (
          <a href={`/admin/orders/export?${qs.toString()}`} className="btn btn-sm">
            Export CSV
          </a>
        )}
      </div>

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filter by status">
        <Link href="/admin/orders" className={`badge border px-3 py-1 ${!status ? 'border-brand-700 bg-brand-50' : 'border-stone-200 bg-white'}`}>
          All
        </Link>
        {Object.entries(STATUS_LABELS).map(([k, v]) => (
          <Link key={k} href={`/admin/orders?status=${k}`} className={`badge border px-3 py-1 ${status === k ? 'border-brand-700 bg-brand-50' : 'border-stone-200 bg-white'}`}>
            {v}
          </Link>
        ))}
      </nav>

      <form className="flex flex-wrap items-end gap-2 text-sm">
        {status && <input type="hidden" name="status" value={status} />}
        <div className="min-w-48 flex-1">
          <label htmlFor="q" className="label">
            Search
          </label>
          <input
            id="q"
            name="q"
            defaultValue={sp.q}
            maxLength={100}
            placeholder={staff.can('orders.contact') ? 'Order number, name, phone, email' : 'Order number'}
            className="input py-2"
          />
        </div>
        <div>
          <label htmlFor="from" className="label">
            From
          </label>
          <input id="from" name="from" type="date" defaultValue={sp.from} className="input py-2" />
        </div>
        <div>
          <label htmlFor="to" className="label">
            To
          </label>
          <input id="to" name="to" type="date" defaultValue={sp.to} className="input py-2" />
        </div>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" name="overdue" value="1" defaultChecked={sp.overdue === '1'} className="accent-brand-700" />
          Payment due within 12 h
        </label>
        <button className="btn" type="submit">
          Filter
        </button>
      </form>

      {error ? (
        <p className="card text-rose-700">Could not load orders.</p>
      ) : rows.length === 0 ? (
        <p className="card text-stone-600">No orders found.</p>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Placed</th>
                <th>Customer</th>
                <th>Area</th>
                <th>Status</th>
                <th className="text-right">Items</th>
                <th className="text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const overdue = o.status === 'pending' && new Date(o.payment_due_at).getTime() < Date.now() + 12 * 3600e3;
                return (
                  <tr key={o.id} className="hover:bg-stone-50">
                    <td>
                      <Link href={`/admin/orders/${o.id}`} className="link font-medium">
                        {o.order_number}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap">{dateTime(o.created_at)}</td>
                    <td>
                      {o.customer_name}
                      <span className="block text-xs text-stone-500">{o.phone}</span>
                    </td>
                    <td>{o.delivery_area_name}</td>
                    <td>
                      <span className={`badge ${STATUS_STYLES[o.status]}`}>{STATUS_LABELS[o.status]}</span>
                      {overdue && <span className="block text-xs text-amber-700">Due {dateTime(o.payment_due_at)}</span>}
                    </td>
                    <td className="text-right tabular-nums">{o.item_count}</td>
                    <td className="text-right tabular-nums">{money(o.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE && (
        <div className="flex items-center justify-between text-sm">
          <span>
            Page {page} of {Math.ceil(total / PAGE)} · {total} orders
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link className="btn btn-sm" href={`/admin/orders?${qs.toString()}&page=${page - 1}`}>
                Previous
              </Link>
            )}
            {page * PAGE < total && (
              <Link className="btn btn-sm" href={`/admin/orders?${qs.toString()}&page=${page + 1}`}>
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
