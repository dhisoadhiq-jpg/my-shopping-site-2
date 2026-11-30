import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { loadCart } from '@/lib/cart';
import { money, optionsLabel } from '@/lib/format';
import { getDeliveryAreas, getPublicSetting } from '@/lib/shop';
import { createClient } from '@/lib/supabase/server';
import { CheckoutForm } from './checkout-form';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

export default async function CheckoutPage() {
  const cart = await loadCart();
  if (cart.items.length === 0) redirect('/cart');
  if (cart.items.some((i) => !i.available)) redirect('/cart');

  const [areas, windowHours] = await Promise.all([getDeliveryAreas(), getPublicSetting<number>('payment_window_hours', 48)]);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const defaults = { name: '', email: '', phone: '', areaId: '', island: '', addressLine: '', notes: '' };
  if (user) {
    const [{ data: profile }, { data: address }] = await Promise.all([
      supabase.from('profiles').select('full_name, phone').eq('id', user.id).maybeSingle(),
      supabase.from('addresses').select('*').order('is_default', { ascending: false }).limit(1).maybeSingle(),
    ]);
    defaults.email = user.email ?? '';
    defaults.name = address?.recipient_name ?? profile?.full_name ?? '';
    defaults.phone = address?.phone ?? profile?.phone ?? '';
    defaults.areaId = address?.delivery_area_id ?? '';
    defaults.island = address?.island ?? '';
    defaults.addressLine = address?.address_line ?? '';
    defaults.notes = address?.notes ?? '';
  }

  return (
    <div className="container-page py-8">
      <h1 className="text-2xl font-semibold">Checkout</h1>
      {!user && (
        <p className="mt-2 text-sm text-stone-600">
          Checking out as a guest.{' '}
          <Link href="/login?next=/checkout" className="link">
            Sign in
          </Link>{' '}
          to use saved details.
        </p>
      )}
      <details className="mt-4 rounded-xl bg-stone-50 p-4 text-sm">
        <summary className="cursor-pointer font-medium">
          {cart.count} items · {money(cart.subtotal)}
        </summary>
        <ul className="mt-3 space-y-1">
          {cart.items.map((i) => (
            <li key={i.variantId} className="flex justify-between gap-4">
              <span>
                {i.quantity} × {i.productName}
                {Object.keys(i.options).length > 0 && <span className="text-stone-500"> ({optionsLabel(i.options)})</span>}
              </span>
              <span>{money(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
      </details>
      <div className="mt-6">
        <CheckoutForm idempotencyKey={randomUUID()} areas={areas} subtotal={cart.subtotal} defaults={defaults} paymentWindowHours={windowHours} />
      </div>
    </div>
  );
}
