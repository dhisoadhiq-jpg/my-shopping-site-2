import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CatalogView } from '@/components/catalog-view';
import { getCategories, parseSearchParams } from '@/lib/shop';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function findCategory(slug: string) {
  const categories = await getCategories();
  const category = categories.find((c) => c.slug === slug);
  if (!category) return null;
  const parent = category.parent_id ? categories.find((c) => c.id === category.parent_id) : undefined;
  const children = categories.filter((c) => c.parent_id === category.id);
  return { category, parent, children };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await findCategory((await params).slug);
  if (!found) return { title: 'Not found' };
  return {
    title: found.category.name,
    description: found.category.description ?? `Shop ${found.category.name} at Fihaara.`,
    alternates: { canonical: `/c/${found.category.slug}` },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const raw = await searchParams;
  const found = await findCategory(slug);
  if (!found) notFound();
  const { category, parent, children } = found;

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="mb-2 text-sm text-stone-500">
        <Link href="/" className="hover:text-brand-700">
          Home
        </Link>
        {parent && (
          <>
            {' / '}
            <Link href={`/c/${parent.slug}`} className="hover:text-brand-700">
              {parent.name}
            </Link>
          </>
        )}
      </nav>
      <h1 className="text-2xl font-semibold">{category.name}</h1>
      {category.description && <p className="mt-2 max-w-2xl text-stone-600">{category.description}</p>}
      {children.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {children.map((c) => (
            <li key={c.id}>
              <Link href={`/c/${c.slug}`} className="badge border border-stone-200 px-3 py-1 text-sm hover:border-brand-600">
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <CatalogView basePath={`/c/${category.slug}`} category={category.slug} params={parseSearchParams(raw)} rawQuery={raw} />
      </div>
    </div>
  );
}
