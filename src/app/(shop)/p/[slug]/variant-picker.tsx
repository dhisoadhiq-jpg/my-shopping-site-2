'use client';

import Link from 'next/link';
import { useActionState, useMemo, useState } from 'react';
import { addToCart } from '@/app/(shop)/cart/actions';
import { FormMessage, SubmitButton } from '@/components/ui';
import { money } from '@/lib/format';

export type PickerVariant = {
  id: string;
  options: Record<string, string>;
  price: number;
  compare_at_price: number | null;
  stock: number;
  low_stock_threshold: number;
  image_id: string | null;
};

type Props = {
  options: { name: string; values: string[] }[];
  variants: PickerVariant[];
};

export function VariantPicker({ options, variants }: Props) {
  const single = options.length === 0 ? variants[0] : undefined;
  const firstInStock = variants.find((v) => v.stock > 0) ?? variants[0];
  const [chosen, setChosen] = useState<Record<string, string>>(options.length ? { ...(firstInStock?.options ?? {}) } : {});
  const [state, action] = useActionState(addToCart, null);

  const variant = useMemo(
    () => single ?? variants.find((v) => options.every((o) => v.options[o.name] === chosen[o.name])),
    [single, variants, options, chosen],
  );

  // A value is selectable if some variant with it (and the other chosen values) exists.
  const exists = (name: string, value: string) =>
    variants.some((v) => v.options[name] === value && options.every((o) => o.name === name || !chosen[o.name] || v.options[o.name] === chosen[o.name]));
  const inStock = (name: string, value: string) =>
    variants.some((v) => v.stock > 0 && v.options[name] === value && options.every((o) => o.name === name || !chosen[o.name] || v.options[o.name] === chosen[o.name]));

  const onSale = variant?.compare_at_price != null && variant.compare_at_price > variant.price;

  return (
    <form action={action} className="space-y-5">
      <div aria-live="polite">
        <p className="text-2xl font-semibold">
          {variant ? money(variant.price) : money(Math.min(...variants.map((v) => v.price)))}
          {onSale && <span className="ml-3 text-base font-normal text-stone-400 line-through">{money(variant!.compare_at_price)}</span>}
        </p>
        {variant && (
          <p className={`mt-1 text-sm ${variant.stock === 0 ? 'text-rose-700' : variant.stock <= variant.low_stock_threshold ? 'text-amber-700' : 'text-emerald-700'}`}>
            {variant.stock === 0 ? 'Out of stock' : variant.stock <= variant.low_stock_threshold ? `Only ${variant.stock} left` : 'In stock'}
          </p>
        )}
      </div>

      {options.map((o) => (
        <fieldset key={o.name}>
          <legend className="label">
            {o.name}: <span className="font-normal">{chosen[o.name] ?? 'Choose'}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {o.values.map((value) => {
              const available = exists(o.name, value);
              const stocked = inStock(o.name, value);
              const active = chosen[o.name] === value;
              return (
                <button
                  key={value}
                  type="button"
                  disabled={!available}
                  aria-pressed={active}
                  onClick={() => setChosen((c) => ({ ...c, [o.name]: value }))}
                  className={`min-w-11 rounded-lg border px-3 py-2 text-sm ${active ? 'border-brand-700 bg-brand-50 font-medium' : 'border-stone-300'} ${!stocked ? 'text-stone-400 line-through' : ''} disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {value}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      <input type="hidden" name="variantId" value={variant?.id ?? ''} />
      <div className="flex items-end gap-3">
        <div>
          <label htmlFor="quantity" className="label">
            Quantity
          </label>
          <input id="quantity" name="quantity" type="number" min={1} max={Math.max(1, Math.min(variant?.stock ?? 1, 20))} defaultValue={1} className="input w-20" />
        </div>
        {variant && variant.stock > 0 ? (
          <SubmitButton className="btn btn-primary flex-1" pendingText="Adding…">
            Add to cart
          </SubmitButton>
        ) : (
          <button type="button" className="btn flex-1" disabled>
            {variant ? 'Out of stock' : 'Not available'}
          </button>
        )}
      </div>
      <FormMessage state={state} />
      {state?.ok && (
        <Link href="/cart" className="btn w-full">
          Go to cart
        </Link>
      )}
    </form>
  );
}
