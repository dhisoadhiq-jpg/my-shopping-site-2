import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { emailPaymentReminder, emailStatusChange } from '@/lib/email';
import { env } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Called by Vercel Cron (see vercel.json). Vercel sends
// "Authorization: Bearer <CRON_SECRET>". Also keeps a Free Supabase
// project from pausing.
function authorised(request: NextRequest) {
  const secret = env.cronSecret;
  if (!secret || secret === 'change-me') return false;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: NextRequest) {
  if (!authorised(request)) return new NextResponse('Unauthorized', { status: 401 });
  const admin = createAdminClient();
  const report: Record<string, number | string> = {};

  // 1. Reject unpaid orders past their deadline (pg_cron also does this hourly).
  const { data: expired, error: expireError } = await admin.rpc('expire_unpaid_orders');
  report.expired = expireError ? `error: ${expireError.message}` : Number(expired ?? 0);

  // 2. Tell customers whose orders expired.
  const { data: toNotify } = await admin
    .from('orders')
    .select('id, order_number, customer_name, email, total, payment_due_at, reject_reason, reject_note')
    .eq('status', 'rejected')
    .eq('reject_reason', 'payment_window_expired')
    .neq('notified_status', 'rejected')
    .limit(200);
  for (const o of toNotify ?? []) {
    await emailStatusChange(o, 'rejected');
    await admin.from('orders').update({ notified_status: 'rejected' }).eq('id', o.id);
  }
  report.expiryEmails = toNotify?.length ?? 0;

  // 3. Payment reminders for orders due within the next 24 hours.
  const soon = new Date(Date.now() + 24 * 3600e3).toISOString();
  const { data: due } = await admin
    .from('orders')
    .select('id, order_number, customer_name, email, total, payment_due_at')
    .eq('status', 'pending')
    .is('reminder_sent_at', null)
    .lt('payment_due_at', soon)
    .gt('payment_due_at', new Date().toISOString())
    .limit(200);
  for (const o of due ?? []) {
    await emailPaymentReminder(o);
    await admin.from('orders').update({ reminder_sent_at: new Date().toISOString() }).eq('id', o.id);
  }
  report.reminders = due?.length ?? 0;

  // 4. Delete old bank slips (12 months after delivery, 90 days after rejection).
  const { data: purge } = await admin.rpc('slips_due_for_purge', { p_limit: 200 });
  const slips = (purge ?? []) as { id: string; path: string }[];
  if (slips.length) {
    const { error } = await admin.storage.from('slips').remove(slips.map((s) => s.path));
    if (!error) await admin.from('payment_slips').delete().in('id', slips.map((s) => s.id));
  }
  report.slipsPurged = slips.length;

  // 5. Clear old rate-limit counters.
  await admin.rpc('prune_rate_limits');

  console.info('daily cron', report);
  return NextResponse.json({ ok: true, ...report });
}
