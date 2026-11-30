import Link from 'next/link';
import { ProductCard } from '@/components/product-card';
import { getFacets, PAGE_SIZE, searchProducts, type SearchParams } from '@/lib/shop';

type Props = {
  basePath: string;
  params: SearchParams;
  category?: string;
  rawQuery: Record<string, string | string[] | undefined>;
};

function buildQuery(raw: Props['rawQuery'], patch: Record<string, string | null>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) {
    if (v == null || k in patch) continue;
    for (const item of Array.isArray(v) ? v : [v]) q.append(k, item);
  }
  for (const [k, v] of Object.entries(patch)) if (v != null) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Product grid with filters and sort. Filters are a plain GET form, so they work without JavaScript and live in the URL. */
export async function CatalogView({ basePath, params, category, rawQuery }: Props) {
  const [{ products, total }, facets] = await Promise.all([searchProducts({ ...params, category }), getFacets(category)]);
  const page = params.page ?? 1;
  const selected = params.options ?? {};

  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <aside aria-label="Filters">
        <form method="get" action={basePath} className="space-y-5 text-sm">
          {params.q && <input type="hidden" name="q" value={params.q} />}
          <div>
            <label htmlFor="sort" className="label">
              Sort by
            </label>
            <select id="sort" name="sort" defaultValue={params.sort ?? (params.q ? 'relevance' : 'newest')} className="input">
              {params.q && <option value="relevance">Best match</option>}
              <option value="newest">Newest</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </div>
          <fieldset>
            <legend className="label">Price (MVR)</legend>
            <div className="flex items-center gap-2">
              <input
                name="min"
                type="number"
                min={0}
                step="1"
                inputMode="numeric"
                placeholder={facets.min_price != null ? String(Math.floor(facets.min_price / 100)) : 'Min'}
                defaultValue={params.min != null ? params.min / 100 : ''}
                className="input"
                aria-label="Minimum price"
              />
              <span aria-hidden>–</span>
              <input
                name="max"
                type="number"
                min={0}
                step="1"
                inputMode="numeric"
                placeholder={facets.max_price != null ? String(Math.ceil(facets.max_price / 100)) : 'Max'}
                defaultValue={params.max != null ? params.max / 100 : ''}
                className="input"
                aria-label="Maximum price"
              />
            </div>
          </fieldset>
          {Object.entries(facets.options).map(([name, values]) => (
            <fieldset key={name}>
              <legend className="label">{name}</legend>
              <div className="flex flex-wrap gap-2">
                {values.slice(0, 30).map((v) => (
                  <label key={v} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 px-2 py-1 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                    <input type="checkbox" name="opt" value={`${name}:${v}`} defaultChecked={selected[name]?.includes(v)} className="accent-brand-700" />
                    {v}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="space-y-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="stock" value="1" defaultChecked={params.inStock} className="accent-brand-700" />
              In stock only
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="sale" value="1" defaultChecked={params.onSale} className="accent-brand-700" />
              On sale
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary flex-1">
              Apply
            </button>
            <Link href={params.q ? `${basePath}?q=${encodeURIComponent(params.q)}` : basePath} className="btn">
              Clear
            </Link>
          </div>
        </form>
      </aside>

      <section aria-live="polite">
        <p className="mb-4 text-sm text-stone-600">
          {total} {total === 1 ? 'product' : 'products'}
        </p>
        {products.length === 0 ? (
          <div className="card text-center text-stone-600">
            <p>No products match these filters.</p>
            <Link href={basePath} className="link mt-2 inline-block">
              Clear filters
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
            {products.map((p, i) => (
              <ProductCard key={p.id} product={p} priority={i < 2} />
            ))}
          </div>
        )}
        {total > page * PAGE_SIZE && page < 100 && (
          <div className="mt-10 text-center">
            <Link href={`${basePath}${buildQuery(rawQuery, { page: String(page + 1) })}`} scroll={false} className="btn">
              Load more
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
