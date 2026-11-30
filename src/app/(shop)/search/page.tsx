import type { Metadata } from 'next';
import { CatalogView } from '@/components/catalog-view';
import { parseSearchParams } from '@/lib/shop';
import { clientIp, rateLimit } from '@/lib/security';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = parseSearchParams(await searchParams);
  return { title: q ? `Search: ${q}` : 'All products', robots: q ? { index: false } : undefined };
}

export default async function SearchPage({ searchParams }: Props) {
  const raw = await searchParams;
  const params = parseSearchParams(raw);

  if (params.q && !(await rateLimit('search', await clientIp()))) {
    return (
      <div className="container-page py-10">
        <p className="card">Too many searches. Please wait a minute and try again.</p>
      </div>
    );
  }

  return (
    <div className="container-page py-8">
      <h1 className="mb-6 text-2xl font-semibold">{params.q ? `Results for “${params.q}”` : 'All products'}</h1>
      <CatalogView basePath="/search" params={params} rawQuery={raw} />
    </div>
  );
}
