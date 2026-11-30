import { requirePermission, ROLE_LABELS } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { InviteForm, StaffRowActions } from './forms';

export const metadata = { title: 'Users & roles' };

type Staff = {
  user_id: string;
  email: string;
  full_name: string | null;
  role_code: string;
  is_active: boolean;
  last_sign_in_at: string | null;
  mfa_enabled: boolean;
  invited_at: string;
  confirmed: boolean;
};

export default async function UsersPage() {
  const me = await requirePermission('users.manage');
  const supabase = await createClient();
  const [{ data }, { data: perms }] = await Promise.all([
    supabase.rpc('admin_list_staff'),
    supabase.from('role_permissions').select('role_code, permission_code, permissions(description)'),
  ]);
  const staff = (data ?? []) as Staff[];
  const byRole = new Map<string, string[]>();
  for (const p of (perms ?? []) as unknown as { role_code: string; permissions: { description: string } | null }[]) {
    byRole.set(p.role_code, [...(byRole.get(p.role_code) ?? []), p.permissions?.description ?? '']);
  }

  return (
    <div className="max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold">Users &amp; roles</h1>
      <section className="card">
        <h2 className="mb-3 font-semibold">Invite a staff member</h2>
        <InviteForm />
        <p className="mt-2 text-xs text-stone-500">They get an email to choose a password, then set up an authenticator app at first sign in.</p>
      </section>

      <section className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Role</th>
              <th>Status</th>
              <th>Last sign in</th>
              <th>Manage</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.user_id}>
                <td>
                  <span className="font-medium">{s.full_name || s.email}</span>
                  {s.full_name && <span className="block text-xs text-stone-500">{s.email}</span>}
                </td>
                <td>{ROLE_LABELS[s.role_code] ?? s.role_code}</td>
                <td className="space-y-1 text-xs">
                  <span className={`badge ${s.is_active ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-200 text-stone-700'}`}>{s.is_active ? 'Active' : 'Disabled'}</span>
                  <span className="block">{s.mfa_enabled ? '2-step on' : <span className="text-amber-700">2-step not set up</span>}</span>
                  {!s.confirmed && <span className="block text-amber-700">Invite not accepted</span>}
                </td>
                <td className="text-xs whitespace-nowrap">{s.last_sign_in_at ? dateTime(s.last_sign_in_at) : 'Never'}</td>
                <td>
                  <StaffRowActions userId={s.user_id} role={s.role_code} active={s.is_active} isSelf={s.user_id === me.userId} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2 className="font-semibold">What each role can do</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(ROLE_LABELS).map(([code, label]) => (
            <div key={code}>
              <p className="font-medium">{label}</p>
              <ul className="mt-1 list-disc pl-5 text-xs text-stone-600">
                {(byRole.get(code) ?? []).sort().map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-stone-500">There must always be at least one active Super Admin. Nobody can change their own role.</p>
      </section>
    </div>
  );
}
