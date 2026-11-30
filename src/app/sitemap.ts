import type { MetadataRoute } from 'next';
import { createPublicClient } from '@/lib/supabase/server';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const supabase = createPublicClient();
  const [{ data: products }, { data: categories }] = await Promise.all([
    supabase.from('products').select('slug, updated_at').eq('status', 'active').limit(5000),
    supabase.from('categories').select('slug, updated_at').eq('is_active', true),
  ]);
  return [
    { url: site, changeFrequency: 'daily', priority: 1 },
    ...(categories ?? []).map((c) => ({ url: `${site}/c/${c.slug}`, lastModified: c.updated_at, priority: 0.7 })),
    ...(products ?? []).map((p) => ({ url: `${site}/p/${p.slug}`, lastModified: p.updated_at, priority: 0.8 })),
  ];
}
