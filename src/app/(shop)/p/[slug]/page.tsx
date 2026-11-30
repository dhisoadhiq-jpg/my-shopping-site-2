import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { productImageUrl } from '@/lib/format';
import { createPublicClient } from '@/lib/supabase/server';
import { Gallery } from './gallery';
import { VariantPicker, type PickerVariant } from './variant-picker';

type Props = { params: Promise<{ slug: string }> };

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand: string | null;
  options: { name: string; values: string[] }[];
  seo_title: string | null;
  seo_description: string | null;
  categories: { name: string; slug: string } | null;
  product_images: { id: string; path: string; alt: string; position: number }[];
  product_variants: (PickerVariant & { is_active: boolean; sku: string; position: number })[];
};

const getProduct = cache(async (slug: string): Promise<ProductRow | null> => {
  if (!/^[a-z0-9-]{1,180}$/.test(slug)) return null;
  const { data } = await createPublicClient()
    .from('products')
    .select(
      'id, name, slug, description, brand, options, seo_title, seo_description, categories(name, slug), product_images(id, path, alt, position), product_variants(id, sku, options, price, compare_at_price, stock, low_stock_threshold, image_id, is_active, position)',
    )
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();
  return (data as unknown as ProductRow) ?? null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getProduct((await params).slug);
  if (!product) return { title: 'Not found' };
  const image = [...product.product_images].sort((a, b) => a.position - b.position)[0];
  const description = product.seo_description ?? product.description.slice(0, 160);
  return {
    title: product.seo_title ?? product.name,
    description,
    alternates: { canonical: `/p/${product.slug}` },
    openGraph: { title: product.name, description, images: image ? [{ url: productImageUrl(image.path, 1600)! }] : [] },
  };
}

export default async function ProductPage({ params }: Props) {
  const product = await getProduct((await params).slug);
  if (!product) notFound();

  const images = [...product.product_images].sort((a, b) => a.position - b.position);
  const variants = product.product_variants.filter((v) => v.is_active).sort((a, b) => a.position - b.position);
  if (variants.length === 0) notFound();

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? '';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description.slice(0, 500),
    image: images.map((i) => productImageUrl(i.path, 1600)),
    brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
    offers: variants.map((v) => ({
      '@type': 'Offer',
      sku: v.sku,
      price: (v.price / 100).toFixed(2),
      priceCurrency: 'MVR',
      availability: v.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `${siteUrl}/p/${product.slug}`,
    })),
  };

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-stone-500">
        <Link href="/" className="hover:text-brand-700">
          Home
        </Link>
        {product.categories && (
          <>
            {' / '}
            <Link href={`/c/${product.categories.slug}`} className="hover:text-brand-700">
              {product.categories.name}
            </Link>
          </>
        )}
      </nav>
      <div className="grid gap-10 lg:grid-cols-2">
        <Gallery images={images} name={product.name} />
        <div>
          {product.brand && <p className="text-sm uppercase tracking-wide text-stone-500">{product.brand}</p>}
          <h1 className="text-2xl font-semibold sm:text-3xl">{product.name}</h1>
          <div className="mt-6">
            <VariantPicker
              options={product.options}
              variants={variants.map(({ id, options, price, compare_at_price, stock, low_stock_threshold, image_id }) => ({
                id,
                options,
                price,
                compare_at_price,
                stock,
                low_stock_threshold,
                image_id,
              }))}
            />
          </div>
          {product.description && (
            <section className="mt-10" aria-labelledby="desc">
              <h2 id="desc" className="text-lg font-semibold">
                Description
              </h2>
              {/* Plain text only: React escapes it, line breaks are kept with CSS. */}
              <p className="mt-2 whitespace-pre-line text-stone-700">{product.description}</p>
            </section>
          )}
          <section className="mt-8 rounded-xl bg-stone-50 p-4 text-sm text-stone-700">
            <p>Pay by bank transfer and upload your slip after ordering. Delivered across the Maldives.</p>
            <Link href="/delivery" className="link mt-1 inline-block">
              Delivery and payment details
            </Link>
          </section>
        </div>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </div>
  );
}
