import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Staff view of a bank slip: checks the permission, then redirects to a
// signed storage link that expires after 5 minutes.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse('Not found', { status: 404 });

  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc('has_permission', { p_code: 'orders.slips' });
  if (!allowed) return new NextResponse('Forbidden', { status: 403 });

  // RLS on payment_slips and storage.objects also require orders.slips.
  const { data: slip } = await supabase.from('payment_slips').select('path').eq('id', id).maybeSingle();
  if (!slip) return new NextResponse('Not found', { status: 404 });

  const { data, error } = await supabase.storage.from('slips').createSignedUrl(slip.path, 300);
  if (error || !data) return new NextResponse('Could not open the slip', { status: 500 });

  const res = NextResponse.redirect(data.signedUrl, 302);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
