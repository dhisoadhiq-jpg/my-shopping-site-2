import { NextResponse, type NextRequest } from 'next/server';
import { STATUS_LABELS } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

// CSV export of the filtered order list. Contact details stay masked for
// roles without the contact permission (the database does the masking).
function csvCell(value: unknown): string {
  let s = value == null ? '' : String(value);
  // Stop spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc('has_permission', { p_code: 'orders.export' });
  if (!allowed) return new NextResponse('Forbidden', { status: 403 });

  const sp = request.nextUrl.searchParams;
  const status = sp.get('status');
  const from = sp.get('from');
  const to = sp.get('to');
  const { data, error } = await supabase.rpc('admin_orders_list', {
    p_status: status && status in STATUS_LABELS ? status : null,
    p_search: sp.get('q'),
    p_from: from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00+05:00` : null,
    p_to: to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? new Date(Date.parse(`${to}T00:00:00+05:00`) + 864e5).toISOString() : null,
    p_overdue: sp.get('overdue') === '1',
    p_limit: 5000,
    p_offset: 0,
  });
  if (error) return new NextResponse('Export failed', { status: 500 });

  type Row = { order_number: string; created_at: string; customer_name: string; email: string; phone: string; delivery_area_name: string; island: string; status: string; item_count: number; total: number };
  const header = ['Order', 'Placed (UTC)', 'Customer', 'Email', 'Phone', 'Area', 'Island', 'Status', 'Items', 'Total (MVR)'];
  const lines = ((data ?? []) as Row[]).map((r) =>
    [r.order_number, r.created_at, r.customer_name, r.email, r.phone, r.delivery_area_name, r.island, STATUS_LABELS[r.status], r.item_count, (r.total / 100).toFixed(2)]
      .map(csvCell)
      .join(','),
  );
  const body = '﻿' + [header.join(','), ...lines].join('\r\n');
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="fihaara-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
