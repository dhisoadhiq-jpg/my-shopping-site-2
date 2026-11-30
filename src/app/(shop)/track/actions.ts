'use server';

import { redirect } from 'next/navigation';
import { formValues, type ActionState } from '@/lib/errors';
import { grantOrderAccess } from '@/lib/order-access';
import { clientIp, rateLimit, verifyTurnstile } from '@/lib/security';
import { createAdminClient } from '@/lib/supabase/admin';
import { trackSchema } from '@/lib/validation';

const NOT_FOUND = 'We could not find an order with that number and phone. Check both and try again.';

export async function trackOrder(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const values = formValues(formData);
  const ip = await clientIp();
  if (!(await rateLimit('track', ip))) return { error: 'Too many attempts. Please try again in an hour.', values };
  if (!(await verifyTurnstile(formData.get('cf-turnstile-response'), ip))) return { error: 'Please complete the security check.', values };

  const parsed = trackSchema.safeParse({ orderNumber: formData.get('orderNumber'), phone: formData.get('phone') });
  // Same message for every failure, so this cannot be used to probe order numbers.
  if (!parsed.success) return { error: NOT_FOUND, values };

  const { data: order } = await createAdminClient()
    .from('orders')
    .select('id, order_number, phone')
    .eq('order_number', parsed.data.orderNumber)
    .maybeSingle();
  if (!order || order.phone !== parsed.data.phone) return { error: NOT_FOUND, values };

  await grantOrderAccess(order.order_number, order.id);
  redirect(`/order/${encodeURIComponent(order.order_number)}`);
}
