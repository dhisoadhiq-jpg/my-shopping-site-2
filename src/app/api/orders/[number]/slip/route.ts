import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { emailSlipReceived } from '@/lib/email';
import { friendlyError } from '@/lib/errors';
import { processSlip, UploadError } from '@/lib/images';
import { loadAccessibleOrder } from '@/lib/order-access';
import { clientIp, rateLimit, verifyTurnstile } from '@/lib/security';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const ip = await clientIp();

  // Same-origin only (the browser always sends Origin on POST).
  const origin = request.headers.get('origin');
  if (!origin || origin !== request.nextUrl.origin) return fail('Bad request.', 403);

  const order = await loadAccessibleOrder(number);
  if (!order) return fail('Order not found.', 404);
  if (!['pending', 'slip_uploaded'].includes(order.status)) return fail('A slip can no longer be uploaded for this order.');
  if (!(await rateLimit('slipUpload', `${order.id}:${ip}`))) return fail('Too many uploads. Please wait and try again.', 429);

  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > 5 * 1024 * 1024) return fail('File is too large. Try a screenshot of the slip.', 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail('Upload failed. Please try again.');
  }
  if (!(await verifyTurnstile(form.get('cf-turnstile-response'), ip))) return fail('Please complete the security check and try again.');

  const file = form.get('slip');
  if (!(file instanceof File) || file.size === 0) return fail('Choose a photo or PDF of your bank slip.');

  const transferRef = String(form.get('transferRef') ?? '').trim().slice(0, 80) || null;
  const dateRaw = String(form.get('transferDate') ?? '');
  const transferDate = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) && !Number.isNaN(Date.parse(dateRaw)) ? dateRaw : null;

  let processed;
  try {
    processed = await processSlip(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    return fail(e instanceof UploadError ? e.message : 'This file could not be read.');
  }

  const admin = createAdminClient();
  const path = `${order.id}/${randomUUID()}.${processed.ext}`;
  const { error: uploadError } = await admin.storage
    .from('slips')
    .upload(path, processed.data, { contentType: processed.mime, upsert: false, cacheControl: 'private, max-age=0' });
  if (uploadError) {
    console.error('slip upload', uploadError.message);
    return fail('Upload failed. Please try again.', 500);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await admin.rpc('attach_slip', {
    p_order_id: order.id,
    p_path: path,
    p_mime: processed.mime,
    p_size: processed.data.length,
    p_transfer_ref: transferRef,
    p_transfer_date: transferDate,
    p_actor: user?.id ?? null,
  });
  if (error) {
    await admin.storage.from('slips').remove([path]);
    return fail(friendlyError(error.message));
  }

  if (order.status === 'pending') await emailSlipReceived(order);
  return NextResponse.json({ ok: true });
}
