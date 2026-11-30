import 'server-only';
import { cache } from 'react';
import { createPublicClient } from '@/lib/supabase/server';

// Public shop data (settings, categories, delivery areas, bank accounts).

export type StoreInfo = { name: string; email: string; phone: string; address: string; instagram?: string };

export const getStore = cache(async (): Promise<StoreInfo> => {
  const { data } = await createPublicClient().from('settings').select('value').eq('key', 'store').maybeSingle();
  return { name: 'Fihaara', email: '', phone: '', address: '', ...((data?.value as Partial<StoreInfo>) ?? {}) };
});

export async function getPublicSetting<T>(key: string, fallback: T): Promise<T> {
  const { data } = await createPublicClient().from('settings').select('value').eq('key', key).maybeSingle();
  return (data?.value as T) ?? fallback;
}

export type Category = { id: string; parent_id: string | null; name: string; slug: string; description: string | null; sort_order: number };

export const getCategories = cache(async (): Promise<Category[]> => {
  const { data } = await createPublicClient()
    .from('categories')
    .select('id, parent_id, name, slug, description, sort_order')
    .eq('is_active', true)
    .order('sort_order')
    .order('name');
  return (data ?? []) as Category[];
});

export const getDeliveryAreas = cache(async () => {
  const { data } = await createPublicClient()
    .from('delivery_areas')
    .select('id, name, fee')
    .eq('is_active', true)
    .order('sort_order')
    .order('name');
  return (data ?? []) as { id: string; name: string; fee: number }[];
});

export const getBankAccounts = cache(async () => {
  const { data } = await createPublicClient()
    .from('bank_accounts')
    .select('bank_name, account_name, account_number, currency')
    .eq('is_active', true)
    .order('sort_order');
  return (data ?? []) as { bank_name: string; account_name: string; account_number: string; currency: string }[];
});

export type ProductCardData = {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  min_price: number;
  max_compare_price: number | null;
  in_stock: boolean;
  image_path: string | null;
  image_alt: string | null;
  category_name: string;
  total_count: number;
};

export type SearchParams = {
  q?: string;
  category?: string;
  min?: number;
  max?: number;
  inStock?: boolean;
  onSale?: boolean;
  options?: Record<string, string[]>;
  sort?: 'relevance' | 'newest' | 'price_asc' | 'price_desc';
  page?: number;
  featured?: boolean;
};

export const PAGE_SIZE = 24;

export async function searchProducts(p: SearchParams): Promise<{ products: ProductCardData[]; total: number }> {
  const page = Math.max(1, Math.min(p.page ?? 1, 100));
  const { data, error } = await createPublicClient().rpc('search_products', {
    p_query: p.q ?? null,
    p_category: p.category ?? null,
    p_min_price: p.min ?? null,
    p_max_price: p.max ?? null,
    p_in_stock: p.inStock ?? false,
    p_on_sale: p.onSale ?? false,
    p_options: p.options ?? {},
    p_sort: p.sort ?? (p.q ? 'relevance' : 'newest'),
    p_limit: PAGE_SIZE * page,
    p_offset: 0,
    p_featured: p.featured ?? false,
  });
  if (error) {
    console.error('search_products', error.message);
    return { products: [], total: 0 };
  }
  const rows = (data ?? []) as ProductCardData[];
  return { products: rows, total: Number(rows[0]?.total_count ?? 0) };
}

export async function getFacets(category?: string) {
  const { data } = await createPublicClient().rpc('catalog_facets', { p_category: category ?? null });
  return (data ?? { min_price: null, max_price: null, options: {} }) as {
    min_price: number | null;
    max_price: number | null;
    options: Record<string, string[]>;
  };
}

/** Reads filter values from the URL query string. */
export function parseSearchParams(sp: Record<string, string | string[] | undefined>): SearchParams {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.slice(0, 100);
  };
  const num = (k: string) => {
    const v = Number(one(k));
    return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : undefined;
  };
  const options: Record<string, string[]> = {};
  const raw = sp.opt;
  for (const entry of (Array.isArray(raw) ? raw : raw ? [raw] : []).slice(0, 20)) {
    const [k, v] = entry.split(':');
    if (k && v) (options[k.slice(0, 30)] ??= []).push(v.slice(0, 40));
  }
  const sort = one('sort');
  return {
    q: one('q')?.trim() || undefined,
    min: num('min'),
    max: num('max'),
    inStock: one('stock') === '1',
    onSale: one('sale') === '1',
    options,
    sort: sort === 'newest' || sort === 'price_asc' || sort === 'price_desc' || sort === 'relevance' ? sort : undefined,
    page: Number(one('page')) || 1,
  };
}
