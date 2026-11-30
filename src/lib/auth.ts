import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

export type Permission =
  | 'dashboard.view'
  | 'catalog.read'
  | 'products.manage'
  | 'stock.adjust'
  | 'orders.view'
  | 'orders.contact'
  | 'orders.slips'
  | 'orders.manage'
  | 'orders.export'
  | 'customers.manage'
  | 'users.manage'
  | 'settings.manage'
  | 'audit.view';

export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  product_manager: 'Product Manager',
  order_manager: 'Order Manager',
  viewer: 'Viewer',
};

/** The signed-in user, verified with Supabase Auth (not just read from the cookie). */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export type StaffContext = {
  userId: string;
  email: string;
  role: string;
  permissions: Set<Permission>;
  can: (p: Permission) => boolean;
};

/**
 * For admin pages: requires a signed-in, active staff member with an
 * MFA-verified session. Sends people to sign in or finish MFA otherwise.
 */
export const requireStaff = cache(async (): Promise<StaffContext> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');

  const { data: role } = await supabase.rpc('staff_role');
  if (!role) redirect('/admin/login?error=not_staff');

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== 'aal2') redirect('/admin/mfa');

  const { data: perms } = await supabase.rpc('my_permissions');
  const permissions = new Set<Permission>((perms ?? []) as Permission[]);
  return {
    userId: user.id,
    email: user.email ?? '',
    role: role as string,
    permissions,
    can: (p: Permission) => permissions.has(p),
  };
});

/** Page guard: staff with a given permission, or a "no access" page. */
export async function requirePermission(permission: Permission): Promise<StaffContext> {
  const staff = await requireStaff();
  if (!staff.can(permission)) redirect('/admin?error=forbidden');
  return staff;
}

/** Action guard: like requirePermission but throws, for server actions and routes. */
export async function assertPermission(permission: Permission): Promise<StaffContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Please sign in again.');
  const { data: ok } = await supabase.rpc('has_permission', { p_code: permission });
  if (!ok) throw new Error('You do not have permission to do that.');
  const { data: role } = await supabase.rpc('staff_role');
  const { data: perms } = await supabase.rpc('my_permissions');
  const permissions = new Set<Permission>((perms ?? []) as Permission[]);
  return { userId: user.id, email: user.email ?? '', role: role as string, permissions, can: (p) => permissions.has(p) };
}
