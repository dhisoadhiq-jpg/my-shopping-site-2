'use client';

import { useActionState } from 'react';
import { Turnstile } from '@/components/turnstile';
import { FormMessage, SubmitButton } from '@/components/ui';
import { trackOrder } from './actions';

export function TrackForm() {
  const [state, action] = useActionState(trackOrder, null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="orderNumber" className="label">
          Order number
        </label>
        <input id="orderNumber" name="orderNumber" required placeholder="FH-2026-000123" maxLength={30} defaultValue={state?.values?.orderNumber} className="input uppercase" />
      </div>
      <div>
        <label htmlFor="phone" className="label">
          Mobile number
        </label>
        <input id="phone" name="phone" type="tel" required placeholder="+960 777 1234" maxLength={20} defaultValue={state?.values?.phone} className="input" />
      </div>
      <Turnstile resetSignal={state} />
      <FormMessage state={state} />
      <SubmitButton className="btn btn-primary w-full" pendingText="Looking up…">
        Find order
      </SubmitButton>
    </form>
  );
}
