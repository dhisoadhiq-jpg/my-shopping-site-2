import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { dateTime, money, optionsLabel, REJECT_REASONS, STATUS_LABELS } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { RevenueChart } from './revenue-chart';

export const metadata = { title: 'Dashboard' };

type Stats = {
  revenue: number;
  paid_orders: number;
  aov: number;
  orders_by_status: Record<string, number>;
  orders_total: number;
  awaiting_review: number;
  oldest_review_at: string | null;
  awaiting_payment: number;
  expiring_soon: number;
  awaiting_delivery: number;
  revenue_by_day: { day: string; revenue: number }[];
  top_products: { product_name: string; sku: string; options: Record<string, string>; units: number; revenue: number }[];
  low_stock: { id: string; product_id: string; name: string; sku: string; options: Record<string, string>; stock: number; low_stock_threshold: number }[];
  rejected: number;
  closed: number;
  reject_reasons: Record<string, number>;
  new_customers: number;
};

const RANGES = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  month: 'This month',
} as const;

// Range boundaries in Maldives time (UTC+5, no daylight saving).
function rangeFor(key: string, from?: string, to?: string): { from: Date; to: Date; label: string } {
  const offset = 5 * 3600e3;
  const nowLocal = new Date(Date.now() + offset);
  const startOfToday = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), nowLocal.getUTCDate()) - offset);
  const end = new Date(startOfToday.getTime() + 864e5);
  if (key === 'custom' && from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    const f = new Date(Date.parse(`${from}T00:00:00+05:00`));
    const t = new Date(Date.parse(`${to}T00:00:00+05:00`) + 864e5);
    if (f < t && t.getTime() - f.getTime() <= 366 * 864e5) return { from: f, to: t, label: `${from} to ${to}` };
  }
  switch (key) {
    case 'today':
      return { from: startOfToday, to: end, label: RANGES.today };
    case '7d':
      return { from: new Date(end.getTime() - 7 * 864e5), to: end, label: RANGES['7d'] };
    case 'month':
      return { from: new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), 1) - offset), to: end, label: RANGES.month };
    default:
      return { from: new Date(end.getTime() - 30 * 864e5), to: end, label: RANGES['30d'] };
  }
}

function Tile({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const body = (
    <>
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-stone-500">{sub}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="card block hover:border-brand-600">
      {body}
    </Link>
  ) : (
    <div className="card">{body}</div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; error?: string }> }) {
  const staff = await requirePermission('dashboard.view');
  const sp = await searchParams;
  const range = rangeFor(sp.range ?? '30d', sp.from, sp.to);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('dashboard_stats', { p_from: range.from.toISOString(), p_to: range.to.toISOString() });
  if (error || !data) return <p className="card">Could not load the dashboard. {error?.message}</p>;
  const s = data as Stats;
  const rejectionRate = s.closed > 0 ? Math.round((s.rejected / s.closed) * 100) : 0;
  const canOrders = staff.can('orders.view');

  return (
    <div className="space-y-6">
      {sp.error === 'forbidden' && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">You do not have access to that page.</p>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="text-sm text-stone-500">{range.label}</p>
        </div>
        <form className="flex flex-wrap items-end gap-2 text-sm">
          <div>
            <label htmlFor="range" className="label">
              Period
            </label>
            <select id="range" name="range" defaultValue={sp.range ?? '30d'} className="input py-2">
              {Object.entries(RANGES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
              <option value="custom">Custom</option>
            </select>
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
          <button className="btn" type="submit">
            Apply
          </button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile label="Total revenue" value={money(s.revenue)} sub={`${s.paid_orders} paid orders`} />
        <Tile label="Average order value" value={money(s.aov)} />
        <Tile label="Orders placed" value={String(s.orders_total)} sub={`${s.new_customers} new customers`} />
        <Tile label="Rejection rate" value={`${rejectionRate}%`} sub={`${s.rejected} rejected`} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Tile
          label="Slips to review"
          value={String(s.awaiting_review)}
          sub={s.oldest_review_at ? `Oldest since ${dateTime(s.oldest_review_at)}` : 'All caught up'}
          href={canOrders ? '/admin/orders?status=slip_uploaded' : undefined}
        />
        <Tile
          label="Awaiting payment"
          value={String(s.awaiting_payment)}
          sub={`${s.expiring_soon} expire in the next 12 hours`}
          href={canOrders ? '/admin/orders?status=pending' : undefined}
        />
        <Tile label="To deliver" value={String(s.awaiting_delivery)} href={canOrders ? '/admin/orders?status=approved' : undefined} />
      </div>

      <section className="card">
        <h2 className="font-semibold">Revenue by day</h2>
        <p className="text-xs text-stone-500">Approved and delivered orders, MVR</p>
        <RevenueChart data={s.revenue_by_day.map((d) => ({ day: d.day.slice(0, 10), revenue: d.revenue }))} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-semibold">Top products</h2>
          {s.top_products.length === 0 ? (
            <p className="mt-2 text-sm text-stone-500">No paid orders in this period.</p>
          ) : (
            <table className="table mt-2">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="text-right">Units</th>
                  <th className="text-right">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {s.top_products.map((p) => (
                  <tr key={p.sku}>
                    <td>
                      {p.product_name}
                      <span className="block text-xs text-stone-500">{optionsLabel(p.options) || p.sku}</span>
                    </td>
                    <td className="text-right tabular-nums">{p.units}</td>
                    <td className="text-right tabular-nums">{money(p.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="card">
          <h2 className="font-semibold">Low stock</h2>
          {s.low_stock.length === 0 ? (
            <p className="mt-2 text-sm text-stone-500">Nothing is running low.</p>
          ) : (
            <table className="table mt-2">
              <thead>
                <tr>
                  <th>Variant</th>
                  <th className="text-right">Stock</th>
                </tr>
              </thead>
              <tbody>
                {s.low_stock.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <Link href={`/admin/stock?q=${encodeURIComponent(v.sku)}`} className="link">
                        {v.name}
                      </Link>
                      <span className="block text-xs text-stone-500">{optionsLabel(v.options) || v.sku}</span>
                    </td>
                    <td className={`text-right tabular-nums ${v.stock === 0 ? 'font-semibold text-rose-700' : 'text-amber-700'}`}>{v.stock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-semibold">Orders by status</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {Object.entries(STATUS_LABELS).map(([k, label]) => (
              <li key={k} className="flex justify-between">
                <span>{label}</span>
                <span className="tabular-nums">{s.orders_by_status[k] ?? 0}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2 className="font-semibold">Rejection reasons</h2>
          {Object.keys(s.reject_reasons).length === 0 ? (
            <p className="mt-2 text-sm text-stone-500">No rejected orders in this period.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {Object.entries(s.reject_reasons)
                .sort((a, b) => b[1] - a[1])
                .map(([k, n]) => (
                  <li key={k} className="flex justify-between">
                    <span>{REJECT_REASONS[k] ?? k}</span>
                    <span className="tabular-nums">{n}</span>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
