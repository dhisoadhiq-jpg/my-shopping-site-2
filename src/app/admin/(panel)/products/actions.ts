'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { assertPermission } from '@/lib/auth';
import { formValues, friendlyError, type ActionState } from '@/lib/errors';
import { isExternalImage, parseMoney } from '@/lib/format';
import { getPublicSetting } from '@/lib/shop';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { combinations, firstError, parseOptionLines, productSchema } from '@/lib/validation';

function readProduct(formData: FormData) {
  return productSchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
    categoryId: formData.get('categoryId'),
    description: String(formData.get('description') ?? '').replace(/\r\n/g, '\n'),
    brand: formData.get('brand') ?? undefined,
    tags: formData.get('tags') ?? '',
    status: formData.get('status') ?? 'draft',
    isFeatured: formData.get('isFeatured') === 'on',
    seoTitle: formData.get('seoTitle') ?? undefined,
    seoDescription: formData.get('seoDescription') ?? undefined,
  });
}

function revalidateShop(slug?: string) {
  revalidatePath('/admin/products');
  revalidatePath('/', 'layout');
  if (slug) revalidatePath(`/p/${slug}`);
}

const skuPart = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 12);

export async function createProduct(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const values = formValues(formData);
  try {
    await assertPermission('products.manage');
  } catch (e) {
    return { error: (e as Error).message, values };
  }
  const parsed = readProduct(formData);
  if (!parsed.success) return { error: firstError(parsed.error), values };
  const price = parseMoney(formData.get('price'));
  if (!Number.isFinite(price) || price <= 0) return { error: 'Enter a price, e.g. 450.00', values };
  const sku = String(formData.get('sku') ?? '').trim() || `${skuPart(parsed.data.slug)}-${Date.now().toString(36).toUpperCase()}`;
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(sku)) return { error: 'SKU can use letters, numbers, dot, dash and underscore.', values };

  const p = parsed.data;
  const supabase = await createClient();
  const { data: product, error } = await supabase
    .from('products')
    .insert({
      name: p.name,
      slug: p.slug,
      category_id: p.categoryId,
      description: p.description,
      brand: p.brand ?? null,
      tags: p.tags,
      status: 'draft',
      is_featured: p.isFeatured,
      seo_title: p.seoTitle ?? null,
      seo_description: p.seoDescription ?? null,
    })
    .select('id')
    .single();
  if (error || !product) return { error: friendlyError(error?.message), values };

  const lowStock = await getPublicSetting<number>('low_stock_default', 3);
  const { error: vError } = await supabase.from('product_variants').insert({ product_id: product.id, sku, options: {}, price, low_stock_threshold: lowStock });
  if (vError) {
    await supabase.from('products').delete().eq('id', product.id);
    return { error: friendlyError(vError.message), values };
  }
  revalidateShop();
  redirect(`/admin/products/${product.id}?created=1`);
}

export async function updateProduct(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  try {
    await assertPermission('products.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = z.uuid().safeParse(formData.get('id'));
  const parsed = readProduct(formData);
  if (!id.success) return { error: 'Invalid product.' };
  if (!parsed.success) return { error: firstError(parsed.error) };
  const p = parsed.data;
  const supabase = await createClient();

  if (p.status === 'active') {
    const { count } = await supabase.from('product_variants').select('id', { count: 'exact', head: true }).eq('product_id', id.data).eq('is_active', true);
    if (!count) return { error: 'Add at least one active variant before making the product active.' };
  }

  const { data: before } = await supabase.from('products').select('slug').eq('id', id.data).maybeSingle();
  const { error } = await supabase
    .from('products')
    .update({
      name: p.name,
      slug: p.slug,
      category_id: p.categoryId,
      description: p.description,
      brand: p.brand ?? null,
      tags: p.tags,
      status: p.status,
      is_featured: p.isFeatured,
      seo_title: p.seoTitle ?? null,
      seo_description: p.seoDescription ?? null,
    })
    .eq('id', id.data);
  if (error) return { error: friendlyError(error.message) };
  revalidateShop(before?.slug);
  revalidateShop(p.slug);
  revalidatePath(`/admin/products/${id.data}`);
  return { ok: true, message: 'Saved.' };
}

/** Saves option lines and creates any missing variant combinations. */
export async function saveOptions(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  try {
    await assertPermission('products.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) return { error: 'Invalid product.' };
  let options: { name: string; values: string[] }[];
  try {
    options = parseOptionLines(String(formData.get('options') ?? ''));
  } catch (e) {
    return { error: (e as Error).message };
  }
  const combos = combinations(options);
  if (combos.length > 100) return { error: `That makes ${combos.length} variants. Keep it to 100 or fewer.` };

  const supabase = await createClient();
  const { data: product } = await supabase.from('products').select('slug').eq('id', id.data).single();
  const { data: existing } = await supabase.from('product_variants').select('id, options, price, sku, is_active').eq('product_id', id.data);
  const variants = (existing ?? []) as { id: string; options: Record<string, string>; price: number; sku: string; is_active: boolean }[];
  const key = (o: Record<string, string>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
  const existingByKey = new Map(variants.map((v) => [key(v.options as Record<string, string>), v]));
  const wanted = new Set(combos.map(key));
  const basePrice = variants[0]?.price ?? 100;
  const lowStock = await getPublicSetting<number>('low_stock_default', 3);

  const { error: pError } = await supabase.from('products').update({ options }).eq('id', id.data);
  if (pError) return { error: friendlyError(pError.message) };

  // Turn off variants that no longer match the options (kept for order history).
  const toDisable = variants.filter((v) => !wanted.has(key(v.options as Record<string, string>)) && v.is_active).map((v) => v.id);
  if (toDisable.length) {
    const { error } = await supabase.from('product_variants').update({ is_active: false }).in('id', toDisable);
    if (error) return { error: friendlyError(error.message) };
  }
  // Re-enable matching ones and add new ones.
  const toEnable = combos.map((c) => existingByKey.get(key(c))).filter((v) => v && !v.is_active).map((v) => v!.id);
  if (toEnable.length) await supabase.from('product_variants').update({ is_active: true }).in('id', toEnable);

  const fresh = combos
    .filter((c) => !existingByKey.has(key(c)))
    .map((c, i) => ({
      product_id: id.data,
      options: c,
      price: basePrice,
      low_stock_threshold: lowStock,
      sku: [skuPart(product?.slug ?? 'P'), ...Object.values(c).map(skuPart)].join('-').slice(0, 56) + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
      position: variants.length + i,
    }));
  if (fresh.length) {
    const { error } = await supabase.from('product_variants').insert(fresh);
    if (error) return { error: friendlyError(error.message) };
  }
  revalidateShop(product?.slug);
  revalidatePath(`/admin/products/${id.data}`);
  return { ok: true, message: `Options saved. ${fresh.length} new variants added${toDisable.length ? `, ${toDisable.length} turned off` : ''}. New variants start with 0 stock.` };
}

const variantSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  sku: z.string().trim().regex(/^[A-Za-z0-9._-]{1,64}$/, 'SKU can use letters, numbers, dot, dash and underscore'),
  lowStock: z.coerce.number().int().min(0).max(100000),
  isActive: z.boolean(),
  imageId: z.union([z.uuid(), z.literal('')]).transform((v) => v || null),
});

export async function updateVariant(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  try {
    await assertPermission('products.manage');
  } catch (e) {
    return { error: (e as Error).message };
  }
  const parsed = variantSchema.safeParse({
    id: formData.get('id'),
    productId: formData.get('productId'),
    sku: formData.get('sku'),
    lowStock: formData.get('lowStock'),
    isActive: formData.get('isActive') === 'on',
    imageId: formData.get('imageId') ?? '',
  });
  if (!parsed.success) return { error: firstError(parsed.error) };
  const price = parseMoney(formData.get('price'));
  const compareRaw = String(formData.get('compareAt') ?? '').trim();
  const compareAt = compareRaw ? parseMoney(compareRaw) : null;
  if (!Number.isFinite(price) || price <= 0) return { error: 'Enter a valid price.' };
  if (compareAt !== null && (!Number.isFinite(compareAt) || compareAt <= price)) return { error: 'Compare-at price must be higher than the price.' };

  const supabase = await createClient();
  const { error } = await supabase
    .from('product_variants')
    .update({
      sku: parsed.data.sku,
      price,
      compare_at_price: compareAt,
      low_stock_threshold: parsed.data.lowStock,
      is_active: parsed.data.isActive,
      image_id: parsed.data.imageId,
    })
    .eq('id', parsed.data.id)
    .eq('product_id', parsed.data.productId);
  if (error) return { error: friendlyError(error.message) };
  revalidatePath(`/admin/products/${parsed.data.productId}`);
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Saved.' };
}

const imageSchema = z.object({ id: z.uuid(), productId: z.uuid() });

export async function updateImage(formData: FormData) {
  await assertPermission('products.manage');
  const parsed = imageSchema.safeParse({ id: formData.get('id'), productId: formData.get('productId') });
  if (!parsed.success) return;
  const supabase = await createClient();
  const intent = formData.get('intent');

  if (intent === 'alt') {
    const alt = String(formData.get('alt') ?? '').trim().slice(0, 200);
    if (alt) await supabase.from('product_images').update({ alt }).eq('id', parsed.data.id);
  } else if (intent === 'up' || intent === 'down') {
    const { data: images } = await supabase.from('product_images').select('id, position').eq('product_id', parsed.data.productId).order('position');
    const list = images ?? [];
    const i = list.findIndex((x) => x.id === parsed.data.id);
    const j = intent === 'up' ? i - 1 : i + 1;
    if (i >= 0 && j >= 0 && j < list.length) {
      [list[i], list[j]] = [list[j], list[i]];
      await Promise.all(list.map((img, idx) => supabase.from('product_images').update({ position: idx }).eq('id', img.id)));
    }
  } else if (intent === 'delete') {
    const { data: image } = await supabase.from('product_images').select('path').eq('id', parsed.data.id).maybeSingle();
    const { error } = await supabase.from('product_images').delete().eq('id', parsed.data.id);
    if (!error && image && !isExternalImage(image.path)) {
      // Files are only removed after the row delete passed the permission check.
      await createAdminClient()
        .storage.from('products')
        .remove([1600, 800, 400, 200].map((w) => `${image.path}-${w}.webp`));
    }
  }
  revalidatePath(`/admin/products/${parsed.data.productId}`);
  revalidatePath('/', 'layout');
}

export async function deleteProduct(formData: FormData) {
  await assertPermission('products.manage');
  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) return;
  const supabase = await createClient();
  // Counted with the service client: order rows are hidden from roles without order access.
  const { count } = await createAdminClient().from('order_items').select('id', { count: 'exact', head: true }).eq('product_id', id.data);
  // Products with orders are archived, never deleted, so order history stays intact.
  if (count) {
    await supabase.from('products').update({ status: 'archived' }).eq('id', id.data);
    revalidateShop();
    redirect(`/admin/products/${id.data}?archived=1`);
  }
  const { data: images } = await supabase.from('product_images').select('path').eq('product_id', id.data);
  const { error } = await supabase.from('products').delete().eq('id', id.data);
  const stored = (images ?? []).filter((img) => !isExternalImage(img.path));
  if (!error && stored.length) {
    await createAdminClient()
      .storage.from('products')
      .remove(stored.flatMap((img) => [1600, 800, 400, 200].map((w) => `${img.path}-${w}.webp`)));
  }
  revalidateShop();
  redirect('/admin/products');
}
