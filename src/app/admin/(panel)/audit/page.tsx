import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Audit log' };

const PAGE = 100;

function diff(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string {
  if (!before && after) return Object.entries(after).filter(([k]) => !['created_at', 'updated_at'].includes(k)).slice(0, 6).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ');
  if (before && !after) return 'deleted';
  if (!before || !after) return '';
  return Object.keys(after)
    .filter((k) => k !== 'updated_at' && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((k) => `${k}: ${JSON.stringify(before[k])} → ${JSON.stringify(after[k])}`)
    .join(', ');
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string; page?: string }> }) {
  await requirePermission('audit.view');
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const supabase = await createClient();

  let query = supabase
    .from('audit_log')
    .select('id, actor_id, action, entity, entity_id, before, after, ip, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.entity && /^[a-z_]{2,40}$/.test(sp.entity)) query = query.eq('entity', sp.entity);
  const [{ data, count }, { data: staff }] = await Promise.all([query, supabase.rpc('admin_list_staff')]);
  const emails = new Map(((staff ?? []) as { user_id: string; email: string }[]).map((s) => [s.user_id, s.email]));

  const entities = ['orders', 'products', 'product_variants', 'product_images', 'categories', 'staff_members', 'customers', 'settings', 'bank_accounts', 'delivery_areas'];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Audit log</h1>
      <p className="text-sm text-stone-600">Every staff change is recorded here. Entries cannot be edited or deleted.</p>
      <nav className="flex flex-wrap gap-2 text-sm">
        <Link href="/admin/audit" className={`badge border px-3 py-1 ${!sp.entity ? 'border-brand-700 bg-brand-50' : 'border-stone-200 bg-white'}`}>
          All
        </Link>
        {entities.map((e) => (
          <Link key={e} href={`/admin/audit?entity=${e}`} className={`badge border px-3 py-1 ${sp.entity === e ? 'border-brand-700 bg-brand-50' : 'border-stone-200 bg-white'}`}>
            {e.replace(/_/g, ' ')}
          </Link>
        ))}
      </nav>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Action</th>
              <th>What</th>
              <th>Changes</th>
              <th>IP</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-xs">{dateTime(a.created_at)}</td>
                <td className="text-xs">{a.actor_id ? (emails.get(a.actor_id) ?? 'Customer') : 'System'}</td>
                <td className="text-xs font-medium">{a.action}</td>
                <td className="text-xs">
                  {a.entity === 'orders' && a.entity_id ? (
                    <Link href={`/admin/orders/${a.entity_id}`} className="link">
                      order
                    </Link>
                  ) : (
                    a.entity.replace(/_/g, ' ')
                  )}
                </td>
                <td className="max-w-md truncate text-xs text-stone-600" title={diff(a.before as Record<string, unknown>, a.after as Record<string, unknown>)}>
                  {diff(a.before as Record<string, unknown>, a.after as Record<string, unknown>)}
                </td>
                <td className="text-xs text-stone-500">{a.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(count ?? 0) > PAGE && (
        <div className="flex gap-2">
          {page > 1 && (
            <Link className="btn btn-sm" href={`?${new URLSearchParams({ ...(sp.entity ? { entity: sp.entity } : {}), page: String(page - 1) })}`}>
              Newer
            </Link>
          )}
          {page * PAGE < (count ?? 0) && (
            <Link className="btn btn-sm" href={`?${new URLSearchParams({ ...(sp.entity ? { entity: sp.entity } : {}), page: String(page + 1) })}`}>
              Older
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
