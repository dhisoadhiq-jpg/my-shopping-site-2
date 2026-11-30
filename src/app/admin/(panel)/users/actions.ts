'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { assertPermission } from '@/lib/auth';
import { env } from '@/lib/env';
import { friendlyError, type ActionState } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { emailSchema } from '@/lib/validation';

const roleSchema = z.enum(['super_admin', 'product_manager', 'order_manager', 'viewer']);

async function audit(actorId: string, action: string, entityId: string, after?: unknown) {
  await createAdminClient().from('audit_log').insert({ actor_id: actorId, action, entity: 'staff_members', entity_id: entityId, after: after ?? null });
}

export async function inviteStaff(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  let me;
  try {
    me = await assertPermission('users.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const email = emailSchema.safeParse(formData.get('email'));
  const role = roleSchema.safeParse(formData.get('role'));
  if (!email.success) return { error: 'Enter a valid email.' };
  if (!role.success) return { error: 'Choose a role.' };

  const admin = createAdminClient();
  const { data: existingId } = await admin.rpc('user_id_by_email', { p_email: email.data });
  let userId = existingId as string | null;
  let invited = false;

  if (!userId) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email.data, { redirectTo: `${env.siteUrl}/auth/confirm` });
    if (error || !data.user) return { error: `Could not send the invite: ${error?.message ?? 'unknown error'}` };
    userId = data.user.id;
    invited = true;
  }
  if (!userId) return { error: 'Could not find or create the account.' };

  // Role assignment runs as the signed-in Super Admin, so the database checks it.
  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_set_staff', { p_user_id: userId, p_role: role.data, p_active: true });
  if (error) return { error: friendlyError(error.message) };
  await admin.auth.admin.updateUserById(userId, { ban_duration: 'none' });
  await audit(me.userId, invited ? 'invite' : 'grant_role', userId, { email: email.data, role: role.data });

  revalidatePath('/admin/users');
  return {
    ok: true,
    message: invited
      ? `Invite sent to ${email.data}. The link expires after 24 hours.`
      : `${email.data} already had an account and now has staff access. They sign in at /admin/login and set up their authenticator.`,
  };
}

export async function updateStaff(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  let me;
  try {
    me = await assertPermission('users.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const userId = z.uuid().safeParse(formData.get('userId'));
  const role = roleSchema.safeParse(formData.get('role'));
  const active = formData.get('active') === 'on';
  if (!userId.success || !role.success) return { error: 'Invalid request.' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_set_staff', { p_user_id: userId.data, p_role: role.data, p_active: active });
  if (error) return { error: friendlyError(error.message) };

  // Disabled staff are also blocked from signing in at all. Database access
  // stops immediately because every request checks is_active.
  await createAdminClient().auth.admin.updateUserById(userId.data, { ban_duration: active ? 'none' : '876000h' });
  await audit(me.userId, active ? 'update' : 'disable', userId.data, { role: role.data, active });
  revalidatePath('/admin/users');
  return { ok: true, message: 'Saved.' };
}

export async function resetStaffMfa(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  let me;
  try {
    me = await assertPermission('users.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const userId = z.uuid().safeParse(formData.get('userId'));
  if (!userId.success) return { error: 'Invalid request.' };
  if (userId.data === me.userId) return { error: 'You cannot reset your own two-step sign in.' };

  const supabase = await createClient();
  const { data: staff } = await supabase.from('staff_members').select('user_id').eq('user_id', userId.data).maybeSingle();
  if (!staff) return { error: 'Not a staff member.' };

  const admin = createAdminClient();
  const { data: factors, error } = await admin.auth.admin.mfa.listFactors({ userId: userId.data });
  if (error) return { error: 'Could not load their authenticators.' };
  for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: userId.data });
  await audit(me.userId, 'reset_mfa', userId.data);
  revalidatePath('/admin/users');
  return { ok: true, message: 'Two-step sign in reset. They will set it up again at next sign in.' };
}

export async function removeStaff(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  let me;
  try {
    me = await assertPermission('users.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const userId = z.uuid().safeParse(formData.get('userId'));
  if (!userId.success) return { error: 'Invalid request.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_remove_staff', { p_user_id: userId.data });
  if (error) return { error: friendlyError(error.message) };
  await audit(me.userId, 'remove', userId.data);
  revalidatePath('/admin/users');
  return { ok: true, message: 'Staff access removed. Their account stays as a customer account.' };
}
