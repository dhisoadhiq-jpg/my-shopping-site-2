'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { assertPermission } from '@/lib/auth';
import { emailStatusChange } from '@/lib/email';
import { friendlyError, type ActionState } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';

const statusSchema = z.object({
  orderId: z.uuid(),
  to: z.enum(['approved', 'delivered', 'rejected', 'pending']),
  reason: z.string().max(40).optional(),
  note: z.string().trim().max(1000).optional(),
});

export async function changeOrderStatus(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  try {
    await assertPermission('orders.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const parsed = statusSchema.safeParse({
    orderId: formData.get('orderId'),
    to: formData.get('to'),
    reason: formData.get('reason') || undefined,
    note: formData.get('note') || undefined,
  });
  if (!parsed.success) return { error: 'Invalid request.' };
  const { orderId, to, reason, note } = parsed.data;

  // The database checks the permission and the allowed transition again.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('set_order_status', {
    p_order_id: orderId,
    p_to: to,
    p_reason: to === 'rejected' ? (reason ?? null) : null,
    p_note: note ?? null,
  });
  if (error) return { error: friendlyError(error.message) };

  const order = data as { id: string; order_number: string; customer_name: string; email: string; total: number; payment_due_at: string; reject_reason: string | null; reject_note: string | null };
  await emailStatusChange(order, to, note);
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath('/admin/orders');
  return { ok: true, message: 'Order updated and customer emailed.' };
}

const deliverySchema = z.object({
  orderId: z.uuid(),
  island: z.string().trim().min(2).max(80),
  addressLine: z.string().trim().min(3).max(300),
  notes: z.string().trim().max(500).optional(),
});

export async function updateDelivery(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = deliverySchema.safeParse({
    orderId: formData.get('orderId'),
    island: formData.get('island'),
    addressLine: formData.get('addressLine'),
    notes: formData.get('notes') || undefined,
  });
  if (!parsed.success) return { error: 'Check the address fields.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('update_order_delivery', {
    p_order_id: parsed.data.orderId,
    p_island: parsed.data.island,
    p_address_line: parsed.data.addressLine,
    p_notes: parsed.data.notes ?? null,
  });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath(`/admin/orders/${parsed.data.orderId}`);
  return { ok: true, message: 'Delivery details saved.' };
}
