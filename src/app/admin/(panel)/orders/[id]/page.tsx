import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductImage } from '@/components/product-card';
import { requirePermission } from '@/lib/auth';
import { dateTime, money, optionsLabel, REJECT_REASONS, STATUS_LABELS, STATUS_STYLES } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { DeliveryForm, OrderStatusActions } from './order-actions';

export const metadata = { title: 'Order' };

type Detail = {
  id: string;
  order_number: string;
  user_id: string | null;
  customer_name: string;
  email: string;
  phone: string;
  delivery_area_name: string;
  island: string;
  address_line: string;
  delivery_notes: string | null;
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: string;
  payment_due_at: string;
  reject_reason: string | null;
  reject_note: string | null;
  created_at: string;
  contact_visible: boolean;
  items: { id: string; product_name: string; sku: string; options: Record<string, string>; image_path: string | null; unit_price: number; quantity: number; line_total: number }[];
  history: { from_status: string | null; to_status: string; note: string | null; created_at: string; actor_email: string | null }[];
  slips: { id: string; mime: string; size_bytes: number; transfer_ref: string | null; transfer_date: string | null; is_current: boolean; created_at: string }[] | null;
};

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePermission('orders.view');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const supabase = await createClient();
  const { data } = await supabase.rpc('admin_order_detail', { p_order_id: id });
  if (!data) notFound();
  const o = data as Detail;
  const canManage = staff.can('orders.manage');
  const currentSlip = o.slips?.find((s) => s.is_current);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/orders" className="text-sm text-stone-500 hover:text-brand-700">
            ← Orders
          </Link>
          <h1 className="text-2xl font-semibold">Order {o.order_number}</h1>
          <p className="text-sm text-stone-500">
            Placed {dateTime(o.created_at)} · {o.user_id ? 'Customer account' : 'Guest'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`badge px-3 py-1 text-sm ${STATUS_STYLES[o.status]}`}>{STATUS_LABELS[o.status]}</span>
          <Link href={`/admin/orders/${o.id}/print`} className="btn btn-sm" target="_blank">
            Print packing slip
          </Link>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {o.slips !== null && (
            <section className="card space-y-3">
              <h2 className="font-semibold">Bank slip</h2>
              {!currentSlip ? (
                <p className="text-sm text-stone-500">{o.status === 'pending' ? `No slip yet. Payment due ${dateTime(o.payment_due_at)}.` : 'No current slip.'}</p>
              ) : (
                <>
                  <p className="text-sm">
                    Uploaded {dateTime(currentSlip.created_at)}
                    {currentSlip.transfer_ref && <> · Ref: {currentSlip.transfer_ref}</>}
                    {currentSlip.transfer_date && <> · Transfer date: {currentSlip.transfer_date}</>}
                  </p>
                  <p className="text-sm font-medium">Expected amount: {money(o.total)} · Reference: {o.order_number}</p>
                  {currentSlip.mime === 'application/pdf' ? (
                    <a href={`/admin/slips/${currentSlip.id}`} target="_blank" rel="noopener" className="btn">
                      Open PDF slip
                    </a>
                  ) : (
                    <a href={`/admin/slips/${currentSlip.id}`} target="_blank" rel="noopener" className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived signed URL */}
                      <img src={`/admin/slips/${currentSlip.id}`} alt={`Bank slip for ${o.order_number}`} className="max-h-[600px] rounded-lg border border-stone-200 bg-stone-50 object-contain" />
                    </a>
                  )}
                </>
              )}
              {o.slips.length > 1 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-stone-600">Earlier slips ({o.slips.length - 1})</summary>
                  <ul className="mt-2 space-y-1">
                    {o.slips
                      .filter((s) => !s.is_current)
                      .map((s) => (
                        <li key={s.id}>
                          <a href={`/admin/slips/${s.id}`} target="_blank" rel="noopener" className="link">
                            {dateTime(s.created_at)}
                          </a>
                        </li>
                      ))}
                  </ul>
                </details>
              )}
            </section>
          )}

          <section className="card">
            <h2 className="font-semibold">Items</h2>
            <ul className="mt-3 divide-y divide-stone-100">
              {o.items.map((i) => (
                <li key={i.id} className="flex gap-3 py-3">
                  <ProductImage path={i.image_path} alt="" sizes="56px" className="aspect-square w-14 rounded-lg" />
                  <div className="flex-1 text-sm">
                    <p className="font-medium">{i.product_name}</p>
                    <p className="text-stone-500">
                      {optionsLabel(i.options)} {optionsLabel(i.options) && '·'} SKU {i.sku}
                    </p>
                    <p>
                      {i.quantity} × {money(i.unit_price)}
                    </p>
                  </div>
                  <p className="text-sm font-medium tabular-nums">{money(i.line_total)}</p>
                </li>
              ))}
            </ul>
            <dl className="mt-3 ml-auto max-w-xs space-y-1 text-sm">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd>{money(o.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Delivery</dt>
                <dd>{money(o.delivery_fee)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>Total</dt>
                <dd>{money(o.total)}</dd>
              </div>
            </dl>
          </section>

          <section className="card">
            <h2 className="font-semibold">History</h2>
            <ol className="mt-3 space-y-3 text-sm">
              {o.history.map((h, i) => (
                <li key={i} className="border-l-2 border-stone-200 pl-3">
                  <p>
                    <span className="font-medium">{STATUS_LABELS[h.to_status]}</span>
                    <span className="text-stone-500"> · {dateTime(h.created_at)}</span>
                    <span className="text-stone-500"> · {h.actor_email ?? 'Customer or system'}</span>
                  </p>
                  {h.note && <p className="text-stone-700">{h.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="space-y-6">
          {canManage && (
            <section className="card">
              <h2 className="mb-3 font-semibold">Actions</h2>
              <OrderStatusActions orderId={o.id} status={o.status} hasSlip={!!currentSlip} canRejectApproved={staff.can('settings.manage')} />
            </section>
          )}
          {o.status === 'rejected' && (
            <section className="card border-rose-200">
              <h2 className="font-semibold">Rejected</h2>
              <p className="text-sm">{REJECT_REASONS[o.reject_reason ?? ''] ?? o.reject_reason}</p>
              {o.reject_note && <p className="mt-1 text-sm text-stone-600">{o.reject_note}</p>}
            </section>
          )}
          <section className="card text-sm">
            <h2 className="mb-2 font-semibold">Customer</h2>
            <p>{o.customer_name}</p>
            <p>{o.contact_visible ? <a href={`tel:${o.phone}`} className="link">{o.phone}</a> : o.phone}</p>
            <p>{o.contact_visible ? <a href={`mailto:${o.email}`} className="link">{o.email}</a> : o.email}</p>
            {!o.contact_visible && <p className="mt-2 text-xs text-stone-500">Contact details are hidden for your role.</p>}
          </section>
          <section className="card text-sm">
            <h2 className="mb-2 font-semibold">Delivery</h2>
            <p className="font-medium">{o.delivery_area_name}</p>
            {canManage && o.contact_visible && o.status !== 'delivered' && o.status !== 'rejected' ? (
              <div className="mt-3">
                <DeliveryForm orderId={o.id} island={o.island} addressLine={o.address_line} notes={o.delivery_notes ?? ''} />
              </div>
            ) : (
              <>
                <p>{o.address_line}</p>
                <p>{o.island}</p>
                {o.delivery_notes && <p className="mt-1 text-stone-600">{o.delivery_notes}</p>}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
