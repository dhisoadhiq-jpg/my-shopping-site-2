'use client';

import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui';
import { laariToInput } from '@/lib/format';
import { saveBankAccount, saveDeliveryArea, saveStoreSettings } from './actions';

type Store = { name: string; email: string; phone: string; address: string; instagram?: string };

export function StoreForm(props: { store: Store; paymentWindowHours: number; paymentInstructions: string; orderPrefix: string; lowStockDefault: number }) {
  const [state, action] = useActionState(saveStoreSettings, null);
  const field = (name: string, label: string, value: string | number, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={name} className="label">
        {label}
      </label>
      <input id={name} name={name} defaultValue={value} className="input" {...extra} />
    </div>
  );
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {field('name', 'Store name', props.store.name, { required: true, maxLength: 80 })}
        {field('email', 'Contact email', props.store.email, { type: 'email', maxLength: 254 })}
        {field('phone', 'Contact phone', props.store.phone, { maxLength: 30 })}
        {field('address', 'Address', props.store.address, { maxLength: 200 })}
        {field('instagram', 'Instagram (optional)', props.store.instagram ?? '', { maxLength: 100 })}
        {field('paymentWindowHours', 'Payment window (hours)', props.paymentWindowHours, { type: 'number', min: 1, max: 168, required: true })}
        {field('orderPrefix', 'Order number prefix', props.orderPrefix, { maxLength: 10, required: true })}
        {field('lowStockDefault', 'Default low-stock alert', props.lowStockDefault, { type: 'number', min: 0, required: true })}
      </div>
      <div>
        <label htmlFor="paymentInstructions" className="label">
          Payment instructions shown to customers
        </label>
        <textarea id="paymentInstructions" name="paymentInstructions" defaultValue={props.paymentInstructions} maxLength={500} rows={2} className="input" />
      </div>
      <FormMessage state={state} />
      <SubmitButton>Save settings</SubmitButton>
    </form>
  );
}

type Bank = { id: string; bank_name: string; account_name: string; account_number: string; currency: string; sort_order: number; is_active: boolean };

export function BankForm({ bank }: { bank?: Bank }) {
  const [state, action] = useActionState(saveBankAccount, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={bank?.id ?? ''} />
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_70px_60px_auto_auto]">
        <label className="block">
          <span className="label text-xs">Bank</span>
          <input name="bankName" required defaultValue={bank?.bank_name} maxLength={80} className="input py-1.5" />
        </label>
        <label className="block">
          <span className="label text-xs">Account name</span>
          <input name="accountName" required defaultValue={bank?.account_name} maxLength={120} className="input py-1.5" />
        </label>
        <label className="block">
          <span className="label text-xs">Account number</span>
          <input name="accountNumber" required defaultValue={bank?.account_number} maxLength={40} className="input py-1.5 font-mono" />
        </label>
        <label className="block">
          <span className="label text-xs">Currency</span>
          <input name="currency" required defaultValue={bank?.currency ?? 'MVR'} maxLength={3} className="input py-1.5" />
        </label>
        <label className="block">
          <span className="label text-xs">Order</span>
          <input name="sortOrder" type="number" min={0} defaultValue={bank?.sort_order ?? 0} className="input py-1.5" />
        </label>
        <label className="flex items-center gap-1 pb-2 text-xs">
          <input type="checkbox" name="isActive" defaultChecked={bank?.is_active ?? true} className="accent-brand-700" />
          Shown
        </label>
        <SubmitButton className="btn btn-sm">{bank ? 'Save' : 'Add'}</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

type Area = { id: string; name: string; fee: number; sort_order: number; is_active: boolean };

export function AreaForm({ area }: { area?: Area }) {
  const [state, action] = useActionState(saveDeliveryArea, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={area?.id ?? ''} />
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_120px_60px_auto_auto]">
        <label className="block">
          <span className="label text-xs">Area</span>
          <input name="name" required defaultValue={area?.name} maxLength={80} className="input py-1.5" />
        </label>
        <label className="block">
          <span className="label text-xs">Fee (MVR)</span>
          <input name="fee" required inputMode="decimal" defaultValue={laariToInput(area?.fee ?? 0)} className="input py-1.5" />
        </label>
        <label className="block">
          <span className="label text-xs">Order</span>
          <input name="sortOrder" type="number" min={0} defaultValue={area?.sort_order ?? 0} className="input py-1.5" />
        </label>
        <label className="flex items-center gap-1 pb-2 text-xs">
          <input type="checkbox" name="isActive" defaultChecked={area?.is_active ?? true} className="accent-brand-700" />
          Active
        </label>
        <SubmitButton className="btn btn-sm">{area ? 'Save' : 'Add'}</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
