import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { dateTime, optionsLabel } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { AdjustForm } from './adjust-form';

export const metadata = { title: 'Stock' };

type VariantRow = {
  id: string;
  sku: string;
  options: Record<string, string>;
  stock: number;
  low_stock_threshold: number;
  is_active: boolean;
  products: { id: string; name: string; status: string };
};

export default async function StockPage({ searchParams }: { searchParams: Promise<{ q?: string; product?: string; low?: string; history?: string }> }) {
  const staff = await requirePermission('catalog.read');
  const sp = await searchParams;
  const supabase = await createClient();
  const canAdjust = staff.can('stock.adjust');

  let query = supabase
    .from('product_variants')
    .select('id, sku, options, stock, low_stock_threshold, is_active, products!inner(id, name, status)')
    .order('stock', { ascending: true })
    .limit(200);
  const q = sp.q?.replace(/[%_,()]/g, '').slice(0, 100);
  if (q) query = query.ilike('sku', `%${q}%`);
  if (sp.product && /^[0-9a-f-]{36}$/.test(sp.product)) query = query.eq('product_id', sp.product);
  const { data } = await query;
  let rows = (data ?? []) as unknown as VariantRow[];
  if (sp.low === '1') rows = rows.filter((r) => r.stock <= r.low_stock_threshold);

  const historyId = sp.history && /^[0-9a-f-]{36}$/.test(sp.history) ? sp.history : null;
  const { data: movements } = historyId
    ? await supabase.from('stock_movements').select('id, change, stock_after, reason, note, order_id, created_at').eq('variant_id', historyId).order('created_at', { ascending: false }).limit(100)
    : { data: null };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Stock</h1>
      <form className="flex flex-wrap items-end gap-2 text-sm">
        <div className="min-w-48 flex-1">
          <label htmlFor="q" className="label">
            Search by SKU
          </label>
          <input id="q" name="q" defaultValue={sp.q} maxLength={100} className="input py-2" />
        </div>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" name="low" value="1" defaultChecked={sp.low === '1'} className="accent-brand-700" />
          Low stock only
        </label>
        <button className="btn" type="submit">
          Filter
        </button>
        {(sp.q || sp.product || sp.low) && (
          <Link href="/admin/stock" className="btn">
            Clear
          </Link>
        )}
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th className="text-right">Stock</th>
              {canAdjust && <th>Adjust (e.g. 10 or -2)</th>}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id} className={v.is_active ? '' : 'opacity-60'}>
                <td>
                  <Link href={`/admin/products/${v.products.id}`} className="link">
                    {v.products.name}
                  </Link>
                  <span className="block text-xs text-stone-500">
                    {optionsLabel(v.options) || 'Default'}
                    {!v.is_active && ' · inactive'}
                  </span>
                </td>
                <td className="font-mono text-xs">{v.sku}</td>
                <td className={`text-right tabular-nums ${v.stock === 0 ? 'font-semibold text-rose-700' : v.stock <= v.low_stock_threshold ? 'text-amber-700' : ''}`}>{v.stock}</td>
                {canAdjust && (
                  <td>
                    <AdjustForm variantId={v.id} />
                  </td>
                )}
                <td>
                  <Link href={`/admin/stock?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), history: v.id })}`} className="link text-xs">
                    History
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-stone-500">No variants found.</p>}
      </div>

      {movements && (
        <section className="card">
          <h2 className="font-semibold">Stock history</h2>
          <table className="table mt-2">
            <thead>
              <tr>
                <th>When</th>
                <th>Reason</th>
                <th className="text-right">Change</th>
                <th className="text-right">After</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap">{dateTime(m.created_at)}</td>
                  <td>{m.reason}</td>
                  <td className={`text-right tabular-nums ${m.change > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{m.change > 0 ? `+${m.change}` : m.change}</td>
                  <td className="text-right tabular-nums">{m.stock_after}</td>
                  <td>{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
