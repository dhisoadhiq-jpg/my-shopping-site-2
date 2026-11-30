import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ProductForm } from '../product-form';

export const metadata = { title: 'New product' };

export default async function NewProductPage() {
  await requirePermission('products.manage');
  const supabase = await createClient();
  const { data: categories } = await supabase.from('categories').select('id, name, parent_id').order('sort_order').order('name');

  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/admin/products" className="text-sm text-stone-500 hover:text-brand-700">
        ← Products
      </Link>
      <h1 className="text-2xl font-semibold">New product</h1>
      {!categories?.length ? (
        <p className="card">
          Create a category first.{' '}
          <Link href="/admin/categories" className="link">
            Go to categories
          </Link>
        </p>
      ) : (
        <div className="card">
          <ProductForm categories={categories} />
        </div>
      )}
    </div>
  );
}
