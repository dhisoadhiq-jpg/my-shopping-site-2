'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionState } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { phoneSchema } from '@/lib/validation';

export async function updateProfile(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ fullName: z.string().trim().min(2, 'Enter your name').max(120), phone: phoneSchema })
    .safeParse({ fullName: formData.get('fullName'), phone: formData.get('phone') });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Please sign in again.' };
  const { error } = await supabase.from('profiles').update({ full_name: parsed.data.fullName, phone: parsed.data.phone }).eq('id', user.id);
  if (error) return { error: 'Could not save. Please try again.' };
  revalidatePath('/account');
  return { ok: true, message: 'Saved.' };
}

export async function deleteAddress(formData: FormData) {
  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from('addresses').delete().eq('id', id.data); // RLS: own rows only
  revalidatePath('/account');
}
