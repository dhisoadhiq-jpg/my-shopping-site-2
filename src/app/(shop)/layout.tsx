import Link from 'next/link';
import { loadCart } from '@/lib/cart';
import { getCategories, getStore } from '@/lib/shop';
import { getUser } from '@/lib/auth';

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [store, categories, cart, user] = await Promise.all([getStore(), getCategories(), loadCart(), getUser()]);
  const topLevel = categories.filter((c) => !c.parent_id);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="container-page flex h-16 items-center gap-4">
          <Link href="/" className="text-xl font-semibold tracking-tight text-brand-800">
            {store.name}
          </Link>
          <form action="/search" className="ml-auto hidden max-w-md flex-1 sm:block" role="search">
            <label htmlFor="q-desktop" className="sr-only">
              Search products
            </label>
            <input id="q-desktop" name="q" type="search" placeholder="Search products" maxLength={100} className="input py-2" />
          </form>
          <nav className="ml-auto flex items-center gap-1 sm:ml-0" aria-label="Account and cart">
            <Link href={user ? '/account' : '/login'} className="btn border-transparent px-3">
              {user ? 'Account' : 'Sign in'}
            </Link>
            <Link href="/cart" className="btn border-transparent px-3" aria-label={`Cart, ${cart.count} items`}>
              Cart
              <span className="badge bg-brand-700 text-white">{cart.count}</span>
            </Link>
          </nav>
        </div>
        <div className="container-page pb-3 sm:hidden">
          <form action="/search" role="search">
            <label htmlFor="q-mobile" className="sr-only">
              Search products
            </label>
            <input id="q-mobile" name="q" type="search" placeholder="Search products" maxLength={100} className="input py-2" />
          </form>
        </div>
        {topLevel.length > 0 && (
          <nav className="border-t border-stone-100" aria-label="Categories">
            <ul className="container-page flex gap-5 overflow-x-auto py-2.5 text-sm whitespace-nowrap">
              {topLevel.map((c) => (
                <li key={c.id}>
                  <Link href={`/c/${c.slug}`} className="text-stone-700 hover:text-brand-700">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        {children}
      </main>

      <footer className="mt-16 border-t border-stone-200 bg-stone-50">
        <div className="container-page grid gap-8 py-10 text-sm sm:grid-cols-3">
          <div>
            <p className="font-semibold">{store.name}</p>
            {store.address && <p className="mt-1 text-stone-600">{store.address}</p>}
            {store.phone && <p className="text-stone-600">{store.phone}</p>}
            {store.email && (
              <a className="link" href={`mailto:${store.email}`}>
                {store.email}
              </a>
            )}
          </div>
          <div>
            <p className="font-semibold">Orders</p>
            <ul className="mt-2 space-y-1">
              <li>
                <Link className="text-stone-600 hover:text-brand-700" href="/track">
                  Track an order
                </Link>
              </li>
              <li>
                <Link className="text-stone-600 hover:text-brand-700" href="/delivery">
                  Delivery and payment
                </Link>
              </li>
              <li>
                <Link className="text-stone-600 hover:text-brand-700" href="/returns">
                  Returns
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="font-semibold">Legal</p>
            <ul className="mt-2 space-y-1">
              <li>
                <Link className="text-stone-600 hover:text-brand-700" href="/terms">
                  Terms
                </Link>
              </li>
              <li>
                <Link className="text-stone-600 hover:text-brand-700" href="/privacy">
                  Privacy
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <p className="container-page pb-8 text-xs text-stone-500">
          © {new Date().getFullYear()} {store.name}. Prices in MVR.
        </p>
      </footer>
    </div>
  );
}
