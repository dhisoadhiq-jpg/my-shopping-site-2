import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductImage } from '@/components/product-card';
import { SubmitButton } from '@/components/ui';
import { loadCart, MAX_QTY } from '@/lib/cart';
import { money, optionsLabel } from '@/lib/format';
import { updateCartLine } from './actions';

export const metadata: Metadata = { title: 'Cart', robots: { index: false } };

export default async function CartPage() {
  const { items, subtotal, count } = await loadCart();
  const hasProblem = items.some((i) => !i.available);

  return (
    <div className="container-page py-8">
      <h1 className="text-2xl font-semibold">Your cart</h1>
      {items.length === 0 ? (
        <div className="card mt-6 text-center">
          <p className="text-stone-600">Your cart is empty.</p>
          <Link href="/search" className="btn btn-primary mt-4">
            Start shopping
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_320px]">
          <ul className="divide-y divide-stone-200 border-y border-stone-200">
            {items.map((item) => (
              <li key={item.variantId} className="flex gap-4 py-4">
                <Link href={`/p/${item.productSlug}`} className="w-20 shrink-0 sm:w-24">
                  <ProductImage path={item.imagePath} alt={item.productName} sizes="96px" className="aspect-[4/5] w-full rounded-lg" />
                </Link>
                <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:justify-between">
                  <div>
                    <Link href={`/p/${item.productSlug}`} className="font-medium hover:text-brand-700">
                      {item.productName}
                    </Link>
                    {Object.keys(item.options).length > 0 && <p className="text-sm text-stone-500">{optionsLabel(item.options)}</p>}
                    <p className="text-sm">{money(item.price)}</p>
                    {!item.available && <p className="text-sm font-medium text-rose-700">No longer available. Please remove it.</p>}
                    {item.available && item.quantity < item.stock && item.stock <= 3 && <p className="text-sm text-amber-700">Only {item.stock} left</p>}
                  </div>
                  <div className="flex items-start gap-2">
                    <form action={updateCartLine} className="flex items-center gap-2">
                      <input type="hidden" name="variantId" value={item.variantId} />
                      <label htmlFor={`q-${item.variantId}`} className="sr-only">
                        Quantity for {item.productName}
                      </label>
                      <input
                        id={`q-${item.variantId}`}
                        name="quantity"
                        type="number"
                        min={1}
                        max={Math.max(1, Math.min(item.stock, MAX_QTY))}
                        defaultValue={item.quantity}
                        className="input w-20 py-1.5"
                      />
                      <SubmitButton className="btn btn-sm">Update</SubmitButton>
                    </form>
                    <form action={updateCartLine}>
                      <input type="hidden" name="variantId" value={item.variantId} />
                      <input type="hidden" name="quantity" value="0" />
                      <SubmitButton className="btn btn-sm border-transparent text-rose-700">Remove</SubmitButton>
                    </form>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <aside className="card h-fit space-y-3">
            <div className="flex justify-between">
              <span>Subtotal ({count} items)</span>
              <span className="font-semibold">{money(subtotal)}</span>
            </div>
            <p className="text-sm text-stone-500">Delivery fee is added at checkout, based on your delivery area.</p>
            {hasProblem ? (
              <p className="text-sm text-rose-700">Remove unavailable items to continue.</p>
            ) : (
              <Link href="/checkout" className="btn btn-primary w-full">
                Checkout
              </Link>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
