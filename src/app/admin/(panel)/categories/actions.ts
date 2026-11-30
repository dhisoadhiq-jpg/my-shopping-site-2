'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { assertPermission } from '@/lib/auth';
import { friendlyError, type ActionState } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { categorySchema, firstError } from '@/lib/validation';

export async function saveCategory(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  try {
    await assertPermission('products.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = formData.get('id');
  const parsed = categorySchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
    parentId: formData.get('parentId') ?? '',
    description: formData.get('description') ?? undefined,
    sortOrder: formData.get('sortOrder') ?? 0,
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.success) return { error: firstError(parsed.error) };
  const c = parsed.data;
  const row = { name: c.name, slug: c.slug, parent_id: c.parentId, description: c.description ?? null, sort_order: c.sortOrder, is_active: c.isActive };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from('categories').update(row).eq('id', z.uuid().parse(id))
    : await supabase.from('categories').insert(row);
  if (error) return { error: error.message.includes('two levels') ? 'Categories can only be two levels deep.' : friendlyError(error.message) };
  revalidatePath('/admin/categories');
  revalidatePath('/', 'layout');
  return { ok: true, message: id ? 'Saved.' : 'Category created.' };
}

export async function deleteCategory(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  try {
    await assertPermission('products.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) return { error: 'Invalid category.' };
  const supabase = await createClient();
  const { error } = await supabase.from('categories').delete().eq('id', id.data);
  if (error) return { error: 'This category still has products or sub-categories. Move them first, or turn the category off.' };
  revalidatePath('/admin/categories');
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Deleted.' };
}
