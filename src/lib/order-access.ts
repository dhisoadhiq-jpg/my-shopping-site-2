import 'server-only';
import { cookies } from 'next/headers';
import { env } from '@/lib/env';
import { sign, verify } from '@/lib/signing';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

// Guests reach their order through a signed link (emailed) or by order
// number + phone. Either sets a short-lived signed cookie for that order.

const LINK_PURPOSE = 'order-link';
const COOKIE_PURPOSE = 'order-cookie';
const COOKIE_PREFIX = 'fh_oa_';
const LINK_DAYS = 60;
const COOKIE_HOURS = 24 * 7;

type Grant = { o: string; e: number };

export function orderLinkToken(orderId: string) {
  return sign({ o: orderId, e: Date.now() + LINK_DAYS * 864e5 } satisfies Grant, LINK_PURPOSE);
}

export function orderLink(orderNumber: string, orderId: string) {
  return `${env.siteUrl}/api/order-access?n=${encodeURIComponent(orderNumber)}&t=${orderLinkToken(orderId)}`;
}

export function verifyOrderLink(token: string | undefined, orderId: string) {
  const g = verify<Grant>(token, LINK_PURPOSE);
  return !!g && g.o === orderId && g.e > Date.now();
}

function cookieName(orderNumber: string) {
  return COOKIE_PREFIX + orderNumber.replace(/[^A-Za-z0-9-]/g, '');
}

export async function grantOrderAccess(orderNumber: string, orderId: string) {
  const store = await cookies();
  store.set(cookieName(orderNumber), sign({ o: orderId, e: Date.now() + COOKIE_HOURS * 36e5 } satisfies Grant, COOKIE_PURPOSE), {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: COOKIE_HOURS * 3600,
  });
}

export type OrderRecord = {
  id: string;
  order_number: string;
  user_id: string | null;
  customer_name: string;
  email: string;
  phone: string;
  delivery_area_name: string;
  island: string;
  address_line: string;
  delivery_notes: string | null;
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: 'pending' | 'slip_uploaded' | 'approved' | 'delivered' | 'rejected';
  payment_due_at: string;
  reject_reason: string | null;
  reject_note: string | null;
  created_at: string;
};

/**
 * Loads an order if the current visitor may see it: its signed-in owner,
 * or a guest holding a valid access cookie for it. Returns null otherwise.
 */
export async function loadAccessibleOrder(orderNumber: string): Promise<OrderRecord | null> {
  if (!/^[A-Za-z0-9-]{3,40}$/.test(orderNumber)) return null;
  const admin = createAdminClient();
  const { data: order } = await admin
    .from('orders')
    .select(
      'id, order_number, user_id, customer_name, email, phone, delivery_area_name, island, address_line, delivery_notes, subtotal, delivery_fee, total, status, payment_due_at, reject_reason, reject_note, created_at',
    )
    .eq('order_number', orderNumber)
    .maybeSingle();
  if (!order) return null;

  const store = await cookies();
  const grant = verify<Grant>(store.get(cookieName(orderNumber))?.value, COOKIE_PURPOSE);
  if (grant && grant.o === order.id && grant.e > Date.now()) return order as OrderRecord;

  if (order.user_id) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user?.id === order.user_id) return order as OrderRecord;
  }
  return null;
}
