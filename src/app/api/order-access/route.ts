import { NextResponse, type NextRequest } from 'next/server';
import { grantOrderAccess, verifyOrderLink } from '@/lib/order-access';
import { createAdminClient } from '@/lib/supabase/admin';

// Emailed order links land here: the signed token is checked, an access
// cookie is set for that order, and the visitor goes to the order page.
export async function GET(request: NextRequest) {
  const number = request.nextUrl.searchParams.get('n') ?? '';
  const token = request.nextUrl.searchParams.get('t') ?? '';
  const base = request.nextUrl.origin;

  if (!/^[A-Za-z0-9-]{3,40}$/.test(number)) return NextResponse.redirect(`${base}/track?error=link`);
  const { data: order } = await createAdminClient().from('orders').select('id').eq('order_number', number).maybeSingle();
  if (!order || !verifyOrderLink(token, order.id)) return NextResponse.redirect(`${base}/track?error=link`);

  await grantOrderAccess(number, order.id);
  const res = NextResponse.redirect(`${base}/order/${encodeURIComponent(number)}`);
  res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
