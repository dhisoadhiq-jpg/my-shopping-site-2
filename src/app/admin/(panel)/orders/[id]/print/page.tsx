import { notFound } from 'next/navigation';
import { requirePermission } from '@/lib/auth';
import { dateTime, money, optionsLabel, STATUS_LABELS } from '@/lib/format';
import { getStore } from '@/lib/shop';
import { createClient } from '@/lib/supabase/server';
import { PrintButton } from './print-button';

export const metadata = { title: 'Packing slip' };

type Detail = {
  order_number: string;
  customer_name: string;
  phone: string;
  delivery_area_name: string;
  island: string;
  address_line: string;
  delivery_notes: string | null;
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: string;
  created_at: string;
  items: { id: string; product_name: string; sku: string; options: Record<string, string>; unit_price: number; quantity: number; line_total: number }[];
};

export default async function PrintOrderPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission('orders.view');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const [{ data }, store] = await Promise.all([supabase.rpc('admin_order_detail', { p_order_id: id }), getStore()]);
  if (!data) notFound();
  const o = data as Detail;

  return (
    <div className="mx-auto max-w-2xl bg-white p-8 text-sm print:p-0">
      <div className="mb-6 flex justify-between print:hidden">
        <PrintButton />
      </div>
      <div className="flex justify-between">
        <div>
          <p className="text-xl font-semibold">{store.name}</p>
          <p>{store.address}</p>
          <p>{store.phone}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold">Order {o.order_number}</p>
          <p>{dateTime(o.created_at)}</p>
          <p>{STATUS_LABELS[o.status]}</p>
        </div>
      </div>
      <div className="mt-6">
        <p className="font-semibold">Deliver to</p>
        <p>{o.customer_name}</p>
        <p>{o.phone}</p>
        <p>{o.address_line}</p>
        <p>
          {o.island} · {o.delivery_area_name}
        </p>
        {o.delivery_notes && <p className="mt-1">Notes: {o.delivery_notes}</p>}
      </div>
      <table className="table mt-6">
        <thead>
          <tr>
            <th>Item</th>
            <th>SKU</th>
            <th className="text-right">Qty</th>
            <th className="text-right">Price</th>
            <th className="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {o.items.map((i) => (
            <tr key={i.id}>
              <td>
                {i.product_name}
                {optionsLabel(i.options) && <span className="block text-xs">{optionsLabel(i.options)}</span>}
              </td>
              <td>{i.sku}</td>
              <td className="text-right">{i.quantity}</td>
              <td className="text-right">{money(i.unit_price)}</td>
              <td className="text-right">{money(i.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-4 ml-auto max-w-xs space-y-1">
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
    </div>
  );
}
