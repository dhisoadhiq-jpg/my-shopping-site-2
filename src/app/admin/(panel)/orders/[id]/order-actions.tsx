'use client';

import { useActionState, useState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui';
import { REJECT_REASONS } from '@/lib/format';
import { changeOrderStatus, updateDelivery } from '../actions';

type Props = { orderId: string; status: string; hasSlip: boolean; canRejectApproved: boolean };

export function OrderStatusActions({ orderId, status, hasSlip, canRejectApproved }: Props) {
  const [state, action] = useActionState(changeOrderStatus, null);
  const [mode, setMode] = useState<'none' | 'reject' | 'sendback'>('none');

  if (status === 'delivered' || status === 'rejected') return <p className="text-sm text-stone-500">This order is closed.</p>;

  return (
    <div className="space-y-4">
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        {status === 'slip_uploaded' && (
          <form action={action}>
            <input type="hidden" name="orderId" value={orderId} />
            <input type="hidden" name="to" value="approved" />
            <SubmitButton
              className="btn btn-primary"
              confirm="Approve this payment? Only approve after you see the money in the bank account, with the right amount and reference."
              pendingText="Approving…"
            >
              Approve payment
            </SubmitButton>
          </form>
        )}
        {status === 'approved' && (
          <form action={action}>
            <input type="hidden" name="orderId" value={orderId} />
            <input type="hidden" name="to" value="delivered" />
            <SubmitButton className="btn btn-primary" confirm="Mark this order as delivered?" pendingText="Saving…">
              Mark delivered
            </SubmitButton>
          </form>
        )}
        {status === 'slip_uploaded' && (
          <button type="button" className="btn" onClick={() => setMode(mode === 'sendback' ? 'none' : 'sendback')}>
            Ask for new slip
          </button>
        )}
        {(status !== 'approved' || canRejectApproved) && (
          <button type="button" className="btn text-rose-700" onClick={() => setMode(mode === 'reject' ? 'none' : 'reject')}>
            Reject order
          </button>
        )}
      </div>
      {status === 'slip_uploaded' && hasSlip && (
        <p className="text-xs text-stone-500">Before approving: check the bank statement for the exact amount and the order number as reference.</p>
      )}

      {mode === 'sendback' && (
        <form action={action} className="space-y-3 rounded-lg border border-stone-200 p-4">
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="to" value="pending" />
          <label htmlFor="sendback-note" className="label">
            Message to the customer (required)
          </label>
          <textarea id="sendback-note" name="note" required maxLength={1000} rows={3} className="input" placeholder="The slip is unreadable / the amount is short by MVR 50…" />
          <p className="text-xs text-stone-500">The order goes back to Pending with 24 more hours to pay. The customer is emailed.</p>
          <SubmitButton className="btn">Send back to customer</SubmitButton>
        </form>
      )}

      {mode === 'reject' && (
        <form action={action} className="space-y-3 rounded-lg border border-rose-200 p-4">
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="to" value="rejected" />
          <div>
            <label htmlFor="reason" className="label">
              Reason
            </label>
            <select id="reason" name="reason" required className="input" defaultValue="">
              <option value="" disabled>
                Choose…
              </option>
              {Object.entries(REJECT_REASONS)
                .filter(([k]) => k !== 'payment_window_expired' && (status === 'approved' ? true : k !== 'cannot_fulfil'))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="reject-note" className="label">
              Note to the customer (optional)
            </label>
            <textarea id="reject-note" name="note" maxLength={1000} rows={2} className="input" />
          </div>
          {status === 'approved' && <p className="text-sm text-rose-800">This order was paid. Refund the customer by bank transfer and mention it in the note.</p>}
          <p className="text-xs text-stone-500">Stock is returned and the customer is emailed. This cannot be undone.</p>
          <SubmitButton className="btn btn-danger" confirm="Reject this order? This cannot be undone.">
            Reject order
          </SubmitButton>
        </form>
      )}
    </div>
  );
}

export function DeliveryForm({ orderId, island, addressLine, notes }: { orderId: string; island: string; addressLine: string; notes: string }) {
  const [state, action] = useActionState(updateDelivery, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <div>
        <label htmlFor="island" className="label">
          Island
        </label>
        <input id="island" name="island" defaultValue={island} required maxLength={80} className="input" />
      </div>
      <div>
        <label htmlFor="addressLine" className="label">
          Address
        </label>
        <input id="addressLine" name="addressLine" defaultValue={addressLine} required maxLength={300} className="input" />
      </div>
      <div>
        <label htmlFor="notes" className="label">
          Delivery notes
        </label>
        <textarea id="notes" name="notes" defaultValue={notes} maxLength={500} rows={2} className="input" />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn btn-sm">Save delivery details</SubmitButton>
    </form>
  );
}
