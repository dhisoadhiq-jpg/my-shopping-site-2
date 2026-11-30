import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductImage } from '@/components/product-card';
import { SubmitButton } from '@/components/ui';
import { requirePermission } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { deleteProduct, updateImage } from '../actions';
import { ProductForm } from '../product-form';
import { ImageUploader, OptionsForm, VariantRow, type VariantRowData } from './editors';

export const metadata = { title: 'Edit product' };

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; archived?: string }> }) {
  const staff = await requirePermission('catalog.read');
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const canEdit = staff.can('products.manage');

  const supabase = await createClient();
  const [{ data: product }, { data: categories }, { data: variants }, { data: images }] = await Promise.all([
    supabase
      .from('products')
      .select('id, name, slug, category_id, description, brand, tags, status, is_featured, seo_title, seo_description, options')
      .eq('id', id)
      .maybeSingle(),
    supabase.from('categories').select('id, name, parent_id').order('sort_order').order('name'),
    supabase
      .from('product_variants')
      .select('id, sku, options, price, compare_at_price, stock, low_stock_threshold, is_active, image_id, position')
      .eq('product_id', id)
      .order('is_active', { ascending: false })
      .order('position'),
    supabase.from('product_images').select('id, path, alt, position').eq('product_id', id).order('position'),
  ]);
  if (!product) notFound();
  const optionsText = ((product.options ?? []) as { name: string; values: string[] }[]).map((o) => `${o.name}: ${o.values.join(', ')}`).join('\n');

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/products" className="text-sm text-stone-500 hover:text-brand-700">
            ← Products
          </Link>
          <h1 className="text-2xl font-semibold">{product.name}</h1>
        </div>
        {product.status === 'active' && (
          <Link href={`/p/${product.slug}`} target="_blank" className="btn btn-sm">
            View in shop
          </Link>
        )}
      </div>
      {sp.created && (
        <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Product created as Draft. Add images, options and stock, then set it to Active.</p>
      )}
      {sp.archived && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This product has orders, so it was archived instead of deleted.</p>}

      <section className="card">
        <h2 className="mb-4 font-semibold">Details</h2>
        <ProductForm categories={categories ?? []} product={product} readOnly={!canEdit} />
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Images</h2>
        {canEdit && <ImageUploader productId={id} count={images?.length ?? 0} />}
        {!images?.length ? (
          <p className="text-sm text-stone-500">No images yet. The first image is the main image.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {images.map((img, i) => (
              <li key={img.id} className="space-y-2">
                <ProductImage path={img.path} alt={img.alt} sizes="200px" className="aspect-[4/5] w-full rounded-lg" />
                <p className="text-xs text-stone-500">{i === 0 ? 'Main image' : `Image ${i + 1}`}</p>
                {canEdit && (
                  <>
                    <form action={updateImage} className="flex gap-1">
                      <input type="hidden" name="id" value={img.id} />
                      <input type="hidden" name="productId" value={id} />
                      <input type="hidden" name="intent" value="alt" />
                      <input name="alt" defaultValue={img.alt} maxLength={200} aria-label="Alt text" className="input px-2 py-1 text-xs" />
                      <SubmitButton className="btn btn-sm">Save</SubmitButton>
                    </form>
                    <div className="flex gap-1">
                      {(['up', 'down', 'delete'] as const).map((intent) => (
                        <form key={intent} action={updateImage}>
                          <input type="hidden" name="id" value={img.id} />
                          <input type="hidden" name="productId" value={id} />
                          <input type="hidden" name="intent" value={intent} />
                          <SubmitButton
                            className={`btn btn-sm ${intent === 'delete' ? 'text-rose-700' : ''}`}
                            confirm={intent === 'delete' ? 'Delete this image?' : undefined}
                          >
                            {intent === 'up' ? '←' : intent === 'down' ? '→' : 'Delete'}
                          </SubmitButton>
                        </form>
                      ))}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Options and variants</h2>
          {staff.can('stock.adjust') && (
            <Link href={`/admin/stock?product=${id}`} className="btn btn-sm">
              Adjust stock
            </Link>
          )}
        </div>
        {canEdit && <OptionsForm productId={id} initial={optionsText} />}
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Variant</th>
                <th>SKU</th>
                <th>Price</th>
                <th>Compare at</th>
                <th className="text-right">Stock</th>
                <th>Alert at</th>
                <th>Image</th>
                <th>Active</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {(variants ?? []).map((v) => (
                <VariantRow key={v.id} productId={id} variant={v as VariantRowData} images={images ?? []} readOnly={!canEdit} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canEdit && (
        <section className="card border-rose-200">
          <h2 className="font-semibold">Delete product</h2>
          <p className="mt-1 text-sm text-stone-600">Products that have been ordered are archived instead, so order history stays complete.</p>
          <form action={deleteProduct} className="mt-3">
            <input type="hidden" name="id" value={id} />
            <SubmitButton className="btn btn-danger" confirm="Delete this product? This cannot be undone.">
              Delete product
            </SubmitButton>
          </form>
        </section>
      )}
    </div>
  );
}
