import { requirePermission } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AreaForm, BankForm, StoreForm } from './forms';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  await requirePermission('settings.manage');
  const supabase = await createClient();
  const [{ data: settings }, { data: banks }, { data: areas }] = await Promise.all([
    supabase.from('settings').select('key, value'),
    supabase.from('bank_accounts').select('*').order('sort_order'),
    supabase.from('delivery_areas').select('*').order('sort_order').order('name'),
  ]);
  const get = <T,>(key: string, fallback: T): T => (settings?.find((s) => s.key === key)?.value as T) ?? fallback;

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <section className="card">
        <h2 className="mb-4 font-semibold">Shop</h2>
        <StoreForm
          store={get('store', { name: 'Fihaara', email: '', phone: '', address: '' })}
          paymentWindowHours={get('payment_window_hours', 48)}
          paymentInstructions={get('payment_instructions', '')}
          orderPrefix={get('order_prefix', 'FH')}
          lowStockDefault={get('low_stock_default', 3)}
        />
      </section>
      <section className="card space-y-4">
        <div>
          <h2 className="font-semibold">Bank accounts</h2>
          <p className="text-sm text-stone-500">Shown at checkout and in order emails. Double-check the account numbers.</p>
        </div>
        {(banks ?? []).map((b) => (
          <BankForm key={b.id} bank={b} />
        ))}
        <div className="border-t border-stone-100 pt-4">
          <p className="mb-2 text-sm font-medium">Add a bank account</p>
          <BankForm />
        </div>
      </section>
      <section className="card space-y-4">
        <div>
          <h2 className="font-semibold">Delivery areas and fees</h2>
          <p className="text-sm text-stone-500">Customers choose one at checkout. Turn an area off instead of deleting it.</p>
        </div>
        {(areas ?? []).map((a) => (
          <AreaForm key={a.id} area={a} />
        ))}
        <div className="border-t border-stone-100 pt-4">
          <p className="mb-2 text-sm font-medium">Add an area</p>
          <AreaForm />
        </div>
      </section>
    </div>
  );
}
