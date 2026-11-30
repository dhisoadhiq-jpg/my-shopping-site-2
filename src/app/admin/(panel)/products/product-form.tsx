'use client';

import { useActionState, useState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui';
import { slugify } from '@/lib/format';
import { createProduct, updateProduct } from './actions';

type Category = { id: string; name: string; parent_id: string | null };

type Product = {
  id: string;
  name: string;
  slug: string;
  category_id: string;
  description: string;
  brand: string | null;
  tags: string[];
  status: string;
  is_featured: boolean;
  seo_title: string | null;
  seo_description: string | null;
};

export function ProductForm({ categories, product, readOnly = false }: { categories: Category[]; product?: Product; readOnly?: boolean }) {
  const [state, action] = useActionState(product ? updateProduct : createProduct, null);
  const v = (k: string, fallback = '') => state?.values?.[k] ?? fallback;
  const [name, setName] = useState(product?.name ?? v('name'));
  const [slug, setSlug] = useState(product?.slug ?? v('slug'));
  const [slugTouched, setSlugTouched] = useState(!!product);
  const parents = categories.filter((c) => !c.parent_id);

  return (
    <form action={action} className="space-y-4">
      <fieldset disabled={readOnly} className="space-y-4">
        {product && <input type="hidden" name="id" value={product.id} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="name" className="label">
              Name
            </label>
            <input
              id="name"
              name="name"
              required
              maxLength={160}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="slug" className="label">
              URL slug
            </label>
            <input
              id="slug"
              name="slug"
              required
              maxLength={180}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              className="input font-mono"
            />
            <p className="mt-1 text-xs text-stone-500">/p/{slug || '…'}</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="categoryId" className="label">
              Category
            </label>
            <select id="categoryId" name="categoryId" required defaultValue={product?.category_id ?? v('categoryId')} className="input">
              <option value="">Choose…</option>
              {parents.map((p) => (
                <optgroup key={p.id} label={p.name}>
                  <option value={p.id}>{p.name}</option>
                  {categories
                    .filter((c) => c.parent_id === p.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {p.name} › {c.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="brand" className="label">
              Brand (optional)
            </label>
            <input id="brand" name="brand" maxLength={80} defaultValue={product?.brand ?? v('brand')} className="input" />
          </div>
          <div>
            <label htmlFor="tags" className="label">
              Tags (comma separated)
            </label>
            <input id="tags" name="tags" maxLength={400} defaultValue={product?.tags.join(', ') ?? v('tags')} className="input" />
          </div>
        </div>
        <div>
          <label htmlFor="description" className="label">
            Description (plain text, line breaks are kept)
          </label>
          <textarea id="description" name="description" rows={6} maxLength={10000} defaultValue={product?.description ?? v('description')} className="input" />
        </div>

        {!product && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="price" className="label">
                Price (MVR)
              </label>
              <input id="price" name="price" inputMode="decimal" required placeholder="450.00" defaultValue={v('price')} className="input" />
            </div>
            <div>
              <label htmlFor="sku" className="label">
                SKU (optional)
              </label>
              <input id="sku" name="sku" maxLength={64} defaultValue={v('sku')} className="input font-mono" />
            </div>
            <p className="text-xs text-stone-500 sm:col-span-2">After saving you can add images, options such as size and colour, and stock. New products start as Draft.</p>
          </div>
        )}

        <details className="rounded-lg border border-stone-200 p-3">
          <summary className="cursor-pointer text-sm font-medium">Search engine listing (optional)</summary>
          <div className="mt-3 space-y-3">
            <div>
              <label htmlFor="seoTitle" className="label">
                Title (max 70)
              </label>
              <input id="seoTitle" name="seoTitle" maxLength={70} defaultValue={product?.seo_title ?? v('seoTitle')} className="input" />
            </div>
            <div>
              <label htmlFor="seoDescription" className="label">
                Description (max 170)
              </label>
              <textarea id="seoDescription" name="seoDescription" maxLength={170} rows={2} defaultValue={product?.seo_description ?? v('seoDescription')} className="input" />
            </div>
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-6">
          {product && (
            <div>
              <label htmlFor="status" className="label">
                Status
              </label>
              <select id="status" name="status" defaultValue={product.status} className="input">
                <option value="draft">Draft (hidden)</option>
                <option value="active">Active (in the shop)</option>
                <option value="archived">Archived (hidden)</option>
              </select>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isFeatured" defaultChecked={product?.is_featured ?? v('isFeatured') === 'on'} className="accent-brand-700" />
            Featured on the home page
          </label>
        </div>
      </fieldset>
      <FormMessage state={state} />
      {!readOnly && <SubmitButton>{product ? 'Save product' : 'Create product'}</SubmitButton>}
    </form>
  );
}
