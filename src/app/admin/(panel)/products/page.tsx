import Link from 'next/link';
import { ProductImage } from '@/components/product-card';
import { requirePermission } from '@/lib/auth';
import { money } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Products' };

const PAGE = 50;

type Row = {
  id: string;
  name: string;
  slug: string;
  status: string;
  is_featured: boolean;
  updated_at: string;
  categories: { name: string } | null;
  product_variants: { price: number; stock: number; is_active: boolean; low_stock_threshold: number }[];
  product_images: { path: string; position: number }[];
};

const STATUS_STYLE: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-900',
  draft: 'bg-stone-200 text-stone-700',
  archived: 'bg-stone-100 text-stone-500',
};

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; category?: string; stock?: string; page?: string }>;
}) {
  const staff = await requirePermission('catalog.read');
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const supabase = await createClient();

  let query = supabase
    .from('products')
    .select('id, name, slug, status, is_featured, updated_at, categories(name), product_variants(price, stock, is_active, low_stock_threshold), product_images(path, position)', {
      count: 'exact',
    })
    .order('updated_at', { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.q) query = query.ilike('name', `%${sp.q.replace(/[%_,()]/g, '').slice(0, 100)}%`);
  if (sp.status && ['draft', 'active', 'archived'].includes(sp.status)) query = query.eq('status', sp.status as 'draft');
  if (sp.category && /^[0-9a-f-]{36}$/.test(sp.category)) query = query.eq('category_id', sp.category);

  const [{ data, count }, { data: categories }] = await Promise.all([query, supabase.from('categories').select('id, name').order('name')]);
  let rows = (data ?? []) as unknown as Row[];
  if (sp.stock === 'low') rows = rows.filter((r) => r.product_variants.some((v) => v.is_active && v.stock <= v.low_stock_threshold));
  if (sp.stock === 'out') rows = rows.filter((r) => r.product_variants.filter((v) => v.is_active).every((v) => v.stock === 0));

  const pageLink = (n: number) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)), page: String(n) } as Record<string, string>)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Products</h1>
        {staff.can('products.manage') && (
          <Link href="/admin/products/new" className="btn btn-primary">
            New product
          </Link>
        )}
      </div>

      <form className="flex flex-wrap items-end gap-2 text-sm">
        <div className="min-w-48 flex-1">
          <label htmlFor="q" className="label">
            Search
          </label>
          <input id="q" name="q" defaultValue={sp.q} maxLength={100} className="input py-2" placeholder="Product name" />
        </div>
        <div>
          <label htmlFor="status" className="label">
            Status
          </label>
          <select id="status" name="status" defaultValue={sp.status ?? ''} className="input py-2">
            <option value="">Any</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
        </div>
        <div>
          <label htmlFor="category" className="label">
            Category
          </label>
          <select id="category" name="category" defaultValue={sp.category ?? ''} className="input py-2">
            <option value="">Any</option>
            {(categories ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="stock" className="label">
            Stock
          </label>
          <select id="stock" name="stock" defaultValue={sp.stock ?? ''} className="input py-2">
            <option value="">Any</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
          </select>
        </div>
        <button className="btn" type="submit">
          Filter
        </button>
      </form>

      {rows.length === 0 ? (
        <p className="card text-stone-600">No products found.</p>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th className="w-16"></th>
                <th>Product</th>
                <th>Category</th>
                <th>Status</th>
                <th className="text-right">Price</th>
                <th className="text-right">Stock</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const active = p.product_variants.filter((v) => v.is_active);
                const prices = active.map((v) => v.price);
                const stock = active.reduce((s, v) => s + v.stock, 0);
                const low = active.some((v) => v.stock <= v.low_stock_threshold);
                const image = [...p.product_images].sort((a, b) => a.position - b.position)[0];
                return (
                  <tr key={p.id} className="hover:bg-stone-50">
                    <td>
                      <ProductImage path={image?.path ?? null} alt="" sizes="48px" className="aspect-square w-12 rounded" />
                    </td>
                    <td>
                      <Link href={`/admin/products/${p.id}`} className="link font-medium">
                        {p.name}
                      </Link>
                      {p.is_featured && <span className="badge ml-2 bg-amber-100 text-amber-900">Featured</span>}
                      <span className="block text-xs text-stone-500">{active.length} variants</span>
                    </td>
                    <td>{p.categories?.name}</td>
                    <td>
                      <span className={`badge ${STATUS_STYLE[p.status]}`}>{p.status}</span>
                    </td>
                    <td className="text-right whitespace-nowrap tabular-nums">
                      {prices.length ? (Math.min(...prices) === Math.max(...prices) ? money(prices[0]) : `${money(Math.min(...prices))}+`) : '—'}
                    </td>
                    <td className={`text-right tabular-nums ${stock === 0 ? 'font-semibold text-rose-700' : low ? 'text-amber-700' : ''}`}>{stock}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {(count ?? 0) > PAGE && (
        <div className="flex gap-2 text-sm">
          {page > 1 && (
            <Link className="btn btn-sm" href={pageLink(page - 1)}>
              Previous
            </Link>
          )}
          {page * PAGE < (count ?? 0) && (
            <Link className="btn btn-sm" href={pageLink(page + 1)}>
              Next
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
