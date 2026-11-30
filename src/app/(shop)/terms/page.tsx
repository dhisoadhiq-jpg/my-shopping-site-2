import type { Metadata } from 'next';
import { PolicyPage } from '@/components/policy-page';

export const metadata: Metadata = { title: 'Terms' };

// Review this text for your business and Maldives requirements before launch.
export default function TermsPage() {
  return (
    <PolicyPage
      title="Terms of sale"
      updated="30 November 2026"
      sections={[
        { heading: 'Orders', body: ['Placing an order reserves the items for you. The order is confirmed once we verify your bank transfer. Prices are in Maldivian Rufiyaa (MVR) and include any applicable taxes.'] },
        { heading: 'Payment', body: ['Pay by bank transfer to the account shown at checkout, using your order number as the reference, and upload the bank slip within the time shown. Orders without a valid slip by then are cancelled automatically and the items are released.'] },
        { heading: 'Delivery', body: ['We deliver to the areas listed at checkout. The delivery fee depends on your area and is shown before you place the order.'] },
        { heading: 'Cancellations and refunds', body: ['If we cannot fulfil a paid order, we refund the full amount by bank transfer. See our returns page for returns.'] },
        { heading: 'Contact', body: ['Questions about an order? Email {email}.'] },
      ]}
    />
  );
}
