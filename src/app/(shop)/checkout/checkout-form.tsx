'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { Turnstile } from '@/components/turnstile';
import { FieldError, FormMessage, SubmitButton } from '@/components/ui';
import { money } from '@/lib/format';
import { placeOrder } from './actions';

type Props = {
  idempotencyKey: string;
  areas: { id: string; name: string; fee: number }[];
  subtotal: number;
  defaults: { name: string; email: string; phone: string; areaId: string; island: string; addressLine: string; notes: string };
  paymentWindowHours: number;
};

export function CheckoutForm({ idempotencyKey, areas, subtotal, defaults, paymentWindowHours }: Props) {
  const [state, action] = useActionState(placeOrder, null);
  const [areaId, setAreaId] = useState(defaults.areaId);
  const v = (name: keyof Props['defaults']) => state?.values?.[name] ?? defaults[name];
  const fee = areas.find((a) => a.id === areaId)?.fee ?? 0;
  const errors = state?.fieldErrors;
  const describedBy = (name: string) => (errors?.[name] ? `${name}-error` : undefined);

  return (
    <form action={action} className="grid gap-8 lg:grid-cols-[1fr_340px]" noValidate>
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <div className="space-y-8">
        <fieldset className="space-y-4">
          <legend className="text-lg font-semibold">Contact</legend>
          <div>
            <label htmlFor="name" className="label">
              Full name
            </label>
            <input id="name" name="name" autoComplete="name" required maxLength={120} defaultValue={v('name')} className="input" aria-describedby={describedBy('name')} />
            <FieldError errors={errors} name="name" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="email" className="label">
                Email
              </label>
              <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={v('email')} className="input" aria-describedby={describedBy('email')} />
              <FieldError errors={errors} name="email" />
            </div>
            <div>
              <label htmlFor="phone" className="label">
                Mobile number
              </label>
              <input id="phone" name="phone" type="tel" autoComplete="tel" required placeholder="+960 777 1234" maxLength={20} defaultValue={v('phone')} className="input" aria-describedby={describedBy('phone')} />
              <FieldError errors={errors} name="phone" />
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-lg font-semibold">Delivery</legend>
          <div>
            <label htmlFor="areaId" className="label">
              Delivery area
            </label>
            <select id="areaId" name="areaId" required value={areaId} onChange={(e) => setAreaId(e.target.value)} className="input" aria-describedby={describedBy('areaId')}>
              <option value="">Choose…</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.fee === 0 ? 'free' : money(a.fee)})
                </option>
              ))}
            </select>
            <FieldError errors={errors} name="areaId" />
          </div>
          <div>
            <label htmlFor="island" className="label">
              Island / atoll
            </label>
            <input id="island" name="island" required maxLength={80} defaultValue={v('island')} className="input" aria-describedby={describedBy('island')} />
            <FieldError errors={errors} name="island" />
          </div>
          <div>
            <label htmlFor="addressLine" className="label">
              Address (house name, road, floor)
            </label>
            <input id="addressLine" name="addressLine" autoComplete="street-address" required maxLength={300} defaultValue={v('addressLine')} className="input" aria-describedby={describedBy('addressLine')} />
            <FieldError errors={errors} name="addressLine" />
          </div>
          <div>
            <label htmlFor="notes" className="label">
              Delivery notes (optional)
            </label>
            <textarea id="notes" name="notes" rows={2} maxLength={500} defaultValue={v('notes')} className="input" />
          </div>
        </fieldset>
      </div>

      <aside className="card h-fit space-y-4">
        <h2 className="text-lg font-semibold">Summary</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd>{money(subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Delivery</dt>
            <dd>{areaId ? money(fee) : '—'}</dd>
          </div>
          <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd>{money(subtotal + fee)}</dd>
          </div>
        </dl>
        <p className="text-sm text-stone-600">
          After you place the order, transfer the total to our bank account and upload the slip within {paymentWindowHours} hours. Items are reserved for you until then.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="acceptTerms" className="mt-0.5 accent-brand-700" required />
          <span>
            I accept the{' '}
            <Link href="/terms" className="link" target="_blank">
              terms
            </Link>{' '}
            and{' '}
            <Link href="/privacy" className="link" target="_blank">
              privacy policy
            </Link>
            .
          </span>
        </label>
        <FieldError errors={errors} name="acceptTerms" />
        <Turnstile resetSignal={state} />
        <FormMessage state={state} />
        <SubmitButton className="btn btn-primary w-full" pendingText="Placing order…">
          Place order
        </SubmitButton>
      </aside>
    </form>
  );
}
