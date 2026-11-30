import Link from 'next/link';
import { ProductCard } from '@/components/product-card';
import { getCategories, searchProducts } from '@/lib/shop';

export default async function HomePage() {
  const [categories, newest, featured] = await Promise.all([
    getCategories(),
    searchProducts({ sort: 'newest' }),
    searchProducts({ sort: 'newest', featured: true }),
  ]);
  const picks = featured.products.slice(0, 8);
  const topLevel = categories.filter((c) => !c.parent_id);

  return (
    <div className="container-page space-y-14 py-8">
      <section className="rounded-2xl bg-brand-50 px-6 py-12 sm:px-10">
        <h1 className="max-w-xl text-3xl font-semibold tracking-tight text-brand-800 sm:text-4xl">Shop online, delivered across the Maldives</h1>
        <p className="mt-3 max-w-lg text-stone-700">Order as a guest or with an account. Pay by bank transfer and upload your slip.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/search" className="btn btn-primary">
            Browse all products
          </Link>
          <Link href="/track" className="btn">
            Track an order
          </Link>
        </div>
      </section>

      {topLevel.length > 0 && (
        <section aria-labelledby="cats">
          <h2 id="cats" className="text-lg font-semibold">
            Shop by category
          </h2>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {topLevel.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.slug}`} className="card block text-center font-medium hover:border-brand-600">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {picks.length > 0 && (
        <section aria-labelledby="featured">
          <h2 id="featured" className="text-lg font-semibold">
            Featured
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
            {picks.map((p, i) => (
              <ProductCard key={p.id} product={p} priority={i < 2} />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="new">
        <div className="flex items-end justify-between">
          <h2 id="new" className="text-lg font-semibold">
            New arrivals
          </h2>
          <Link href="/search?sort=newest" className="link text-sm">
            See all
          </Link>
        </div>
        {newest.products.length === 0 ? (
          <p className="mt-4 text-stone-600">Products will appear here soon.</p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
            {newest.products.slice(0, 8).map((p, i) => (
              <ProductCard key={p.id} product={p} priority={picks.length === 0 && i < 2} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
