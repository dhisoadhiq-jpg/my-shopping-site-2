import type { Metadata } from 'next';
import { getDeliveryAreas, getPublicSetting } from '@/lib/shop';
import { money } from '@/lib/format';

export const metadata: Metadata = { title: 'Delivery and payment' };

export default async function DeliveryPage() {
  const [areas, hours] = await Promise.all([getDeliveryAreas(), getPublicSetting<number>('payment_window_hours', 48)]);
  return (
    <article className="container-page max-w-2xl py-10">
      <h1 className="text-2xl font-semibold">Delivery and payment</h1>
      <h2 className="mt-8 text-lg font-semibold">How to pay</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-stone-700">
        <li>Place your order. The items are reserved for you.</li>
        <li>Transfer the total to our bank account, using your order number as the reference.</li>
        <li>Upload a photo, screenshot or PDF of the bank slip on your order page within {hours} hours.</li>
        <li>We check the payment and email you when it is confirmed and when it is delivered.</li>
      </ol>
      <h2 className="mt-8 text-lg font-semibold">Delivery fees</h2>
      <table className="table mt-2">
        <thead>
          <tr>
            <th>Area</th>
            <th className="text-right">Fee</th>
          </tr>
        </thead>
        <tbody>
          {areas.map((a) => (
            <tr key={a.id}>
              <td>{a.name}</td>
              <td className="text-right">{a.fee === 0 ? 'Free' : money(a.fee)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
