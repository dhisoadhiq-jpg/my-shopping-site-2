import { requirePermission } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { CategoryForm } from './category-form';

export const metadata = { title: 'Categories' };

export default async function CategoriesPage() {
  await requirePermission('products.manage');
  const supabase = await createClient();
  const { data } = await supabase.from('categories').select('id, name, slug, parent_id, description, sort_order, is_active').order('sort_order').order('name');
  const categories = data ?? [];
  const parents = categories.filter((c) => !c.parent_id);

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="text-2xl font-semibold">Categories</h1>
      <section className="card">
        <h2 className="mb-3 font-semibold">New category</h2>
        <CategoryForm parents={parents} />
      </section>
      <section className="card space-y-5">
        <h2 className="font-semibold">All categories (two levels)</h2>
        {parents.length === 0 && <p className="text-sm text-stone-500">No categories yet.</p>}
        {parents.map((p) => (
          <div key={p.id} className="space-y-3 border-t border-stone-100 pt-4 first:border-0 first:pt-0">
            <CategoryForm category={p} parents={parents} />
            <div className="space-y-3 border-l-2 border-stone-200 pl-4">
              {categories
                .filter((c) => c.parent_id === p.id)
                .map((c) => (
                  <CategoryForm key={c.id} category={c} parents={parents} />
                ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
