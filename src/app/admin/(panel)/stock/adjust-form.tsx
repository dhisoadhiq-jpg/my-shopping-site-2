'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/ui';
import { adjustStock } from './actions';

export function AdjustForm({ variantId }: { variantId: string }) {
  const [state, action] = useActionState(adjustStock, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="variantId" value={variantId} />
      <input name="change" type="number" required step={1} placeholder="+/-" aria-label="Change" className="input w-20 py-1.5" />
      <select name="reason" aria-label="Reason" className="input w-28 py-1.5 text-xs" defaultValue="restock">
        <option value="restock">Restock</option>
        <option value="adjustment">Adjustment</option>
        <option value="correction">Correction</option>
      </select>
      <input name="note" required maxLength={500} placeholder="Note" aria-label="Note" className="input w-36 py-1.5 text-xs" />
      <SubmitButton className="btn btn-sm" pendingText="…">
        Apply
      </SubmitButton>
      {state?.error && <span className="w-full text-xs text-rose-700">{state.error}</span>}
      {state?.ok && <span className="w-full text-xs text-emerald-700">{state.message}</span>}
    </form>
  );
}
