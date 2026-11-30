'use server';

import { redirect } from 'next/navigation';
import { clearCart, readCart } from '@/lib/cart';
import { emailOrderPlaced } from '@/lib/email';
import { formValues, friendlyError, type ActionState } from '@/lib/errors';
import { grantOrderAccess } from '@/lib/order-access';
import { clientIp, rateLimit, verifyTurnstile } from '@/lib/security';
import { getBankAccounts } from '@/lib/shop';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { checkoutSchema, fieldErrors } from '@/lib/validation';

export async function placeOrder(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const values = formValues(formData, ['idempotencyKey']);
  const ip = await clientIp();
  if (!(await rateLimit('checkout', ip))) return { error: 'Too many orders from your connection. Please try again later.', values };
  if (!(await verifyTurnstile(formData.get('cf-turnstile-response'), ip))) {
    return { error: 'Please complete the security check and try again.', values };
  }

  const parsed = checkoutSchema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    areaId: formData.get('areaId'),
    island: formData.get('island'),
    addressLine: formData.get('addressLine'),
    notes: formData.get('notes') ?? undefined,
    idempotencyKey: formData.get('idempotencyKey'),
    acceptTerms: formData.get('acceptTerms'),
  });
  if (!parsed.success) return { error: 'Please check the highlighted fields.', fieldErrors: fieldErrors(parsed.error), values };
  const input = parsed.data;

  const cart = await readCart();
  if (cart.length === 0) return { error: 'Your cart is empty.', values };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Prices, stock and totals are worked out in the database, never taken from the form.
  const { data, error } = await createAdminClient().rpc('place_order', {
    p_user_id: user?.id ?? null,
    p_items: cart.map((l) => ({ variant_id: l.v, quantity: l.q })),
    p_contact: { name: input.name, email: input.email, phone: input.phone },
    p_delivery: { area_id: input.areaId, island: input.island, address_line: input.addressLine, notes: input.notes ?? '' },
    p_idempotency_key: input.idempotencyKey,
  });
  if (error) return { error: friendlyError(error.message), values };

  const result = data as { order_id: string; order_number: string; total: number; payment_due_at: string; duplicate: boolean };
  await clearCart();
  await grantOrderAccess(result.order_number, result.order_id);

  if (!result.duplicate) {
    if (user) {
      // Save the address for next time if the customer has none yet.
      const { count } = await supabase.from('addresses').select('id', { count: 'exact', head: true });
      if (!count) {
        await supabase.from('addresses').insert({
          user_id: user.id,
          recipient_name: input.name,
          phone: input.phone,
          delivery_area_id: input.areaId,
          island: input.island,
          address_line: input.addressLine,
          notes: input.notes ?? null,
          is_default: true,
        });
      }
    }
    await emailOrderPlaced(
      { id: result.order_id, order_number: result.order_number, customer_name: input.name, email: input.email, total: result.total, payment_due_at: result.payment_due_at },
      await getBankAccounts(),
    );
  }

  redirect(`/order/${encodeURIComponent(result.order_number)}?placed=1`);
}
