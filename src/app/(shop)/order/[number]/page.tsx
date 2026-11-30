import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductImage } from '@/components/product-card';
import { dateTime, money, optionsLabel, REJECT_REASONS, STATUS_LABELS, STATUS_STYLES } from '@/lib/format';
import { loadAccessibleOrder } from '@/lib/order-access';
import { getBankAccounts, getPublicSetting } from '@/lib/shop';
import { createAdminClient } from '@/lib/supabase/admin';
import { SlipUpload } from './slip-upload';

export const metadata: Metadata = { title: 'Your order', robots: { index: false, follow: false } };

type Props = { params: Promise<{ number: string }>; searchParams: Promise<{ placed?: string }> };

const STEPS = ['pending', 'slip_uploaded', 'approved', 'delivered'] as const;

function maskPhone(phone: string) {
  return phone.length > 4 ? `${phone.slice(0, 4)}•••${phone.slice(-2)}` : phone;
}

export default async function OrderPage({ params, searchParams }: Props) {
  const { number } = await params;
  const { placed } = await searchParams;
  const order = await loadAccessibleOrder(decodeURIComponent(number));

  if (!order) {
    return (
      <div className="container-page max-w-xl py-12">
        <h1 className="text-2xl font-semibold">Find your order</h1>
        <p className="mt-2 text-stone-600">To see this order, open the link in your order email, sign in, or look it up with your phone number.</p>
        <div className="mt-6 flex gap-3">
          <Link href="/track" className="btn btn-primary">
            Track an order
          </Link>
          <Link href={`/login?next=/order/${encodeURIComponent(number)}`} className="btn">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  const admin = createAdminClient();
  const [{ data: items }, { data: history }, { data: slip }, banks, instructions] = await Promise.all([
    admin.from('order_items').select('id, product_name, sku, options, image_path, unit_price, quantity, line_total').eq('order_id', order.id),
    admin.from('order_status_history').select('to_status, note, created_at').eq('order_id', order.id).order('created_at'),
    admin.from('payment_slips').select('created_at').eq('order_id', order.id).eq('is_current', true).maybeSingle(),
    getBankAccounts(),
    getPublicSetting<string>('payment_instructions', ''),
  ]);

  const awaitingPayment = order.status === 'pending';
  const canUpload = order.status === 'pending' || order.status === 'slip_uploaded';
  const stepIndex = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  const sentBack = awaitingPayment && (history ?? []).some((h) => h.to_status === 'slip_uploaded');

  return (
    <div className="container-page max-w-3xl space-y-8 py-8">
      {placed && (
        <div role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-900">
          <p className="font-semibold">Thank you! Your order is placed.</p>
          <p className="text-sm">We emailed the details to you. Pay by bank transfer and upload your slip below.</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Order {order.order_number}</h1>
          <p className="text-sm text-stone-500">Placed {dateTime(order.created_at)}</p>
        </div>
        <span className={`badge px-3 py-1 text-sm ${STATUS_STYLES[order.status]}`}>{STATUS_LABELS[order.status]}</span>
      </div>

      {order.status === 'rejected' ? (
        <div className="card border-rose-200 bg-rose-50">
          <p className="font-semibold text-rose-900">This order was cancelled.</p>
          <p className="text-sm text-rose-900">Reason: {REJECT_REASONS[order.reject_reason ?? ''] ?? 'Cancelled'}</p>
          {order.reject_note && <p className="mt-1 text-sm text-rose-900">{order.reject_note}</p>}
        </div>
      ) : (
        <ol className="grid grid-cols-4 gap-2 text-center text-xs sm:text-sm" aria-label="Order progress">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === stepIndex ? 'step' : undefined}>
              <div className={`h-1.5 rounded-full ${i <= stepIndex ? 'bg-brand-700' : 'bg-stone-200'}`} />
              <p className={`mt-2 ${i <= stepIndex ? 'font-medium text-stone-900' : 'text-stone-500'}`}>{STATUS_LABELS[s]}</p>
            </li>
          ))}
        </ol>
      )}

      {awaitingPayment && (
        <section className="card space-y-4" aria-labelledby="pay">
          <h2 id="pay" className="text-lg font-semibold">
            {sentBack ? 'Please upload a new bank slip' : 'Pay by bank transfer'}
          </h2>
          {sentBack && (history ?? []).at(-1)?.note && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{(history ?? []).at(-1)?.note}</p>}
          <p>
            Transfer <strong>{money(order.total)}</strong> and use <strong>{order.order_number}</strong> as the reference. Upload the slip before{' '}
            <strong>{dateTime(order.payment_due_at)}</strong>, or the order is cancelled automatically.
          </p>
          {instructions && <p className="text-sm text-stone-600">{instructions}</p>}
          <ul className="space-y-2">
            {banks.map((b) => (
              <li key={b.account_number} className="rounded-lg bg-stone-50 p-3 text-sm">
                <p className="font-medium">{b.bank_name}</p>
                <p>{b.account_name}</p>
                <p className="font-mono text-base tracking-wide">{b.account_number}</p>
                <p className="text-stone-500">{b.currency}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {canUpload && (
        <section className="card space-y-3" aria-labelledby="slip">
          <h2 id="slip" className="text-lg font-semibold">
            Bank slip
          </h2>
          {order.status === 'slip_uploaded' && slip && (
            <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900">
              Slip received {dateTime(slip.created_at)}. We will confirm your payment soon. You can replace it if you uploaded the wrong file.
            </p>
          )}
          <SlipUpload orderNumber={order.order_number} replacing={order.status === 'slip_uploaded'} />
        </section>
      )}

      <section aria-labelledby="items">
        <h2 id="items" className="text-lg font-semibold">
          Items
        </h2>
        <ul className="mt-3 divide-y divide-stone-200 border-y border-stone-200">
          {(items ?? []).map((i) => (
            <li key={i.id} className="flex gap-4 py-3">
              <ProductImage path={i.image_path} alt={i.product_name} sizes="64px" className="aspect-square w-16 rounded-lg" />
              <div className="flex-1">
                <p className="font-medium">{i.product_name}</p>
                <p className="text-sm text-stone-500">{optionsLabel(i.options as Record<string, string>)}</p>
                <p className="text-sm">
                  {i.quantity} × {money(i.unit_price)}
                </p>
              </div>
              <p className="font-medium">{money(i.line_total)}</p>
            </li>
          ))}
        </ul>
        <dl className="mt-3 ml-auto max-w-xs space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd>{money(order.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Delivery ({order.delivery_area_name})</dt>
            <dd>{money(order.delivery_fee)}</dd>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd>{money(order.total)}</dd>
          </div>
        </dl>
      </section>

      <section className="grid gap-6 sm:grid-cols-2">
        <div>
          <h2 className="font-semibold">Delivery to</h2>
          <p className="mt-1 text-sm text-stone-700">
            {order.customer_name}
            <br />
            {order.address_line}
            <br />
            {order.island}
            <br />
            {maskPhone(order.phone)}
          </p>
        </div>
        <div>
          <h2 className="font-semibold">History</h2>
          <ul className="mt-1 space-y-1 text-sm text-stone-700">
            {(history ?? []).map((h, i) => (
              <li key={i}>
                <span className="text-stone-500">{dateTime(h.created_at)}</span> · {STATUS_LABELS[h.to_status]}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
