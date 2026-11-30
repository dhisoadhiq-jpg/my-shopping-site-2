'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { friendlyError, type ActionState } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';

const schema = z.object({
  variantId: z.uuid(),
  change: z.coerce.number().int().min(-100000).max(100000),
  reason: z.enum(['restock', 'adjustment', 'correction']),
  note: z.string().trim().min(2, 'Add a short note').max(500),
});

export async function adjustStock(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = schema.safeParse({
    variantId: formData.get('variantId'),
    change: formData.get('change'),
    reason: formData.get('reason'),
    note: formData.get('note'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (parsed.data.change === 0) return { error: 'Enter a non-zero amount, e.g. 10 or -2.' };

  // The database function checks the permission and stops stock going below zero.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('adjust_stock', {
    p_variant_id: parsed.data.variantId,
    p_change: parsed.data.change,
    p_reason: parsed.data.reason,
    p_note: parsed.data.note,
  });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath('/admin/stock');
  revalidatePath('/', 'layout');
  return { ok: true, message: `Stock is now ${data}.` };
}
