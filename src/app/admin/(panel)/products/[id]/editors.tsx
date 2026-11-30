'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useState } from 'react';
import { compressImage, MAX_UPLOAD_BYTES } from '@/components/compress';
import { FormMessage, SubmitButton } from '@/components/ui';
import { laariToInput, optionsLabel } from '@/lib/format';
import { saveOptions, updateVariant } from '../actions';

export function OptionsForm({ productId, initial }: { productId: string; initial: string }) {
  const [state, action] = useActionState(saveOptions, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={productId} />
      <label htmlFor="options" className="label">
        Options, one per line (up to 3)
      </label>
      <textarea id="options" name="options" rows={3} defaultValue={initial} placeholder={'Size: S, M, L\nColour: Black, White'} className="input font-mono" />
      <p className="text-xs text-stone-500">Leave empty for a product with a single variant. Removing a value turns its variants off (they stay in order history).</p>
      <FormMessage state={state} />
      <SubmitButton className="btn">Save options and create variants</SubmitButton>
    </form>
  );
}

export type VariantRowData = {
  id: string;
  sku: string;
  options: Record<string, string>;
  price: number;
  compare_at_price: number | null;
  stock: number;
  low_stock_threshold: number;
  is_active: boolean;
  image_id: string | null;
};

export function VariantRow({
  productId,
  variant,
  images,
  readOnly,
}: {
  productId: string;
  variant: VariantRowData;
  images: { id: string; alt: string; position: number }[];
  readOnly: boolean;
}) {
  const [state, action] = useActionState(updateVariant, null);
  const formId = `variant-${variant.id}`;
  return (
    <tr className={variant.is_active ? '' : 'opacity-60'}>
      <td>
        <form id={formId} action={action}>
          <input type="hidden" name="id" value={variant.id} />
          <input type="hidden" name="productId" value={productId} />
        </form>
        <span className="font-medium">{optionsLabel(variant.options) || 'Default'}</span>
        {state?.error && <span className="block text-xs text-rose-700">{state.error}</span>}
        {state?.ok && <span className="block text-xs text-emerald-700">Saved</span>}
      </td>
      <td>
        <input form={formId} name="sku" defaultValue={variant.sku} required maxLength={64} disabled={readOnly} aria-label="SKU" className="input w-40 py-1.5 font-mono text-xs" />
      </td>
      <td>
        <input form={formId} name="price" defaultValue={laariToInput(variant.price)} required inputMode="decimal" disabled={readOnly} aria-label="Price (MVR)" className="input w-24 py-1.5" />
      </td>
      <td>
        <input form={formId} name="compareAt" defaultValue={laariToInput(variant.compare_at_price)} inputMode="decimal" disabled={readOnly} aria-label="Compare-at price (MVR)" className="input w-24 py-1.5" />
      </td>
      <td className="text-right tabular-nums">{variant.stock}</td>
      <td>
        <input form={formId} name="lowStock" type="number" min={0} defaultValue={variant.low_stock_threshold} disabled={readOnly} aria-label="Low-stock alert at" className="input w-16 py-1.5" />
      </td>
      <td>
        <select form={formId} name="imageId" defaultValue={variant.image_id ?? ''} disabled={readOnly} aria-label="Variant image" className="input w-28 py-1.5 text-xs">
          <option value="">Main image</option>
          {images.map((img) => (
            <option key={img.id} value={img.id}>
              Image {img.position + 1}
            </option>
          ))}
        </select>
      </td>
      <td className="text-center">
        <input form={formId} type="checkbox" name="isActive" defaultChecked={variant.is_active} disabled={readOnly} aria-label="Active" className="accent-brand-700" />
      </td>
      <td>
        {!readOnly && (
          <button type="submit" form={formId} className="btn btn-sm">
            Save
          </button>
        )}
      </td>
    </tr>
  );
}

export function ImageUploader({ productId, count }: { productId: string; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    if (count + files.length > 10) {
      setError(`A product can have up to 10 images. You can add ${Math.max(0, 10 - count)} more.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      for (const [i, file] of files.entries()) {
        setProgress(`Uploading ${i + 1} of ${files.length}…`);
        if (file.size > 15 * 1024 * 1024) throw new Error(`${file.name} is larger than 15 MB.`);
        const compressed = await compressImage(file, 'product');
        if (compressed.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is still too large after compression.`);
        const body = new FormData();
        body.set('image', compressed);
        body.set('alt', file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 200));
        const res = await fetch(`/api/admin/products/${productId}/images`, { method: 'POST', body });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(json.error ?? `Upload of ${file.name} failed.`);
      }
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      router.refresh();
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  return (
    <div className="space-y-2">
      <label className={`btn ${busy ? 'pointer-events-none opacity-50' : 'cursor-pointer'}`}>
        {busy ? progress : 'Add images'}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic" multiple className="sr-only" onChange={onChange} disabled={busy} />
      </label>
      <p className="text-xs text-stone-500">JPEG, PNG, WebP. At least 800 px. Stored in 4 sizes at high quality. Edit the alt text below each image.</p>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
