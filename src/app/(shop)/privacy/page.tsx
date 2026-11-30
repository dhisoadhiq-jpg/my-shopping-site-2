import type { Metadata } from 'next';
import { PolicyPage } from '@/components/policy-page';

export const metadata: Metadata = { title: 'Privacy policy' };

// Review this text for your business and Maldives requirements before launch.
export default function PrivacyPage() {
  return (
    <PolicyPage
      title="Privacy policy"
      updated="30 November 2026"
      sections={[
        { heading: 'What we collect', body: ['When you order, we collect your name, email, mobile number, delivery address and the bank slip you upload. If you create an account, we also keep your saved addresses and order history.'] },
        { heading: 'Why we use it', body: ['We use this information only to process, deliver and support your orders, to confirm payments, and to send you emails about your orders. We do not sell your information or use it for advertising.'] },
        { heading: 'Who can see it', body: ['Only {store} staff who handle orders can see your contact details and bank slips. Staff accounts are protected with two-step sign-in, and every staff action is logged. Our hosting providers (Supabase, Vercel) and email provider (Resend) process data on our behalf.'] },
        { heading: 'How long we keep it', body: ['Bank slips are deleted 12 months after delivery, or 90 days after an order is cancelled. Order records are kept as long as required for accounting.'] },
        { heading: 'Your choices', body: ['You can ask us to see, correct or delete your information by emailing {email}. If we must keep an order for accounting, we remove your personal details from it instead.'] },
        { heading: 'Cookies', body: ['We use only essential cookies: to keep you signed in, to remember your cart, and to let you view your order. We do not use advertising or tracking cookies.'] },
      ]}
    />
  );
}
