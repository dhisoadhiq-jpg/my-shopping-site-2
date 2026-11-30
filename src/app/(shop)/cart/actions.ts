'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { MAX_QTY, readCart, writeCart } from '@/lib/cart';
import { createPublicClient } from '@/lib/supabase/server';
import type { ActionState } from '@/lib/errors';

const lineSchema = z.object({
  variantId: z.uuid(),
  quantity: z.coerce.number().int().min(0).max(MAX_QTY),
});

export async function addToCart(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const parsed = lineSchema.safeParse({ variantId: formData.get('variantId'), quantity: formData.get('quantity') ?? 1 });
  if (!parsed.success || parsed.data.quantity < 1) return { error: 'Choose an option first.' };
  const { variantId, quantity } = parsed.data;

  const { data: variant } = await createPublicClient()
    .from('product_variants')
    .select('id, stock, is_active, products!inner(status)')
    .eq('id', variantId)
    .maybeSingle();
  if (!variant || !variant.is_active) return { error: 'This item is no longer available.' };

  const lines = await readCart();
  const existing = lines.find((l) => l.v === variantId);
  const wanted = (existing?.q ?? 0) + quantity;
  if (wanted > variant.stock) {
    return { error: variant.stock === 0 ? 'Sorry, this is out of stock.' : `Only ${variant.stock} left in stock.` };
  }
  const next = existing ? lines.map((l) => (l.v === variantId ? { ...l, q: Math.min(wanted, MAX_QTY) } : l)) : [...lines, { v: variantId, q: quantity }];
  await writeCart(next);
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Added to cart.' };
}

export async function updateCartLine(formData: FormData) {
  const parsed = lineSchema.safeParse({ variantId: formData.get('variantId'), quantity: formData.get('quantity') });
  if (!parsed.success) redirect('/cart');
  const { variantId, quantity } = parsed.data;
  const lines = await readCart();
  await writeCart(quantity === 0 ? lines.filter((l) => l.v !== variantId) : lines.map((l) => (l.v === variantId ? { ...l, q: quantity } : l)));
  revalidatePath('/', 'layout');
  redirect('/cart');
}
