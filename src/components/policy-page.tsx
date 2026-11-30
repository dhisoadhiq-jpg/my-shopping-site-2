import { getStore } from '@/lib/shop';

export async function PolicyPage({ title, updated, sections }: { title: string; updated: string; sections: { heading: string; body: string[] }[] }) {
  const store = await getStore();
  return (
    <article className="container-page max-w-2xl py-10">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-stone-500">Last updated {updated}</p>
      {sections.map((s) => (
        <section key={s.heading} className="mt-8">
          <h2 className="text-lg font-semibold">{s.heading}</h2>
          {s.body.map((p, i) => (
            <p key={i} className="mt-2 text-stone-700">
              {p.replaceAll('{store}', store.name).replaceAll('{email}', store.email || 'our email address')}
            </p>
          ))}
        </section>
      ))}
    </article>
  );
}
