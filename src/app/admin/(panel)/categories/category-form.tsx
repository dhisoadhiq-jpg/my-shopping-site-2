'use client';

import { useActionState, useState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui';
import { slugify } from '@/lib/format';
import { deleteCategory, saveCategory } from './actions';

type Category = { id: string; name: string; slug: string; parent_id: string | null; description: string | null; sort_order: number; is_active: boolean };

export function CategoryForm({ category, parents }: { category?: Category; parents: { id: string; name: string }[] }) {
  const [state, action] = useActionState(saveCategory, null);
  const [del, delAction] = useActionState(deleteCategory, null);
  const [slug, setSlug] = useState(category?.slug ?? '');
  const [touched, setTouched] = useState(!!category);

  return (
    <div className="space-y-2">
      <form action={action} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_80px_auto_auto]">
        {category && <input type="hidden" name="id" value={category.id} />}
        <label className="block">
          <span className="label text-xs">Name</span>
          <input
            name="name"
            required
            maxLength={80}
            defaultValue={category?.name}
            onChange={(e) => !touched && setSlug(slugify(e.target.value))}
            className="input py-1.5"
          />
        </label>
        <label className="block">
          <span className="label text-xs">Slug</span>
          <input
            name="slug"
            required
            maxLength={100}
            value={slug}
            onChange={(e) => {
              setTouched(true);
              setSlug(e.target.value);
            }}
            className="input py-1.5 font-mono"
          />
        </label>
        <label className="block">
          <span className="label text-xs">Parent</span>
          <select name="parentId" defaultValue={category?.parent_id ?? ''} className="input py-1.5">
            <option value="">None (top level)</option>
            {parents
              .filter((p) => p.id !== category?.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
        <label className="block">
          <span className="label text-xs">Order</span>
          <input name="sortOrder" type="number" min={0} defaultValue={category?.sort_order ?? 0} className="input py-1.5" />
        </label>
        <label className="flex items-center gap-1.5 pb-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={category?.is_active ?? true} className="accent-brand-700" />
          Visible
        </label>
        <SubmitButton className="btn btn-sm">{category ? 'Save' : 'Add category'}</SubmitButton>
      </form>
      <div className="flex items-center gap-3">
        <FormMessage state={del?.error ? del : state} />
        {category && (
          <form action={delAction}>
            <input type="hidden" name="id" value={category.id} />
            <SubmitButton className="link text-xs text-rose-700" confirm={`Delete ${category.name}?`}>
              Delete
            </SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
