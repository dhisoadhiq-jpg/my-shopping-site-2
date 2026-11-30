import type { Metadata } from 'next';
import { PolicyPage } from '@/components/policy-page';

export const metadata: Metadata = { title: 'Returns' };

// Review this text for your business before launch.
export default function ReturnsPage() {
  return (
    <PolicyPage
      title="Returns"
      updated="30 November 2026"
      sections={[
        { heading: 'Damaged or wrong items', body: ['If an item arrives damaged or is not what you ordered, email {email} within 3 days of delivery with your order number and a photo. We will replace it or refund you.'] },
        { heading: 'Change of mind', body: ['Unused items in their original packaging can be returned within 7 days of delivery. Delivery fees are not refunded.'] },
        { heading: 'Refunds', body: ['Refunds are made by bank transfer to the account you paid from, usually within 5 working days of receiving the return.'] },
      ]}
    />
  );
}
