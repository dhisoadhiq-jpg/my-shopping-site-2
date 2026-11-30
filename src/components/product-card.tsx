import Link from 'next/link';
import { money, productImageSrcSet, productImageUrl } from '@/lib/format';
import type { ProductCardData } from '@/lib/shop';

export function ProductImage({
  path,
  alt,
  sizes,
  className = '',
  priority = false,
}: {
  path: string | null;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  if (!path) return <div className={`flex items-center justify-center bg-stone-100 text-sm text-stone-400 ${className}`}>No image</div>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- images are pre-sized at upload
    <img
      src={productImageUrl(path, 800)!}
      srcSet={productImageSrcSet(path)}
      sizes={sizes}
      alt={alt}
      className={`bg-stone-100 object-cover ${className}`}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
    />
  );
}

export function ProductCard({ product, priority = false }: { product: ProductCardData; priority?: boolean }) {
  const onSale = product.max_compare_price != null && product.max_compare_price > product.min_price;
  return (
    <Link href={`/p/${product.slug}`} className="group block">
      <div className="relative overflow-hidden rounded-xl">
        <ProductImage
          path={product.image_path}
          alt={product.image_alt ?? product.name}
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
          className="aspect-[4/5] w-full transition duration-300 group-hover:scale-[1.03]"
          priority={priority}
        />
        {!product.in_stock && <span className="badge absolute left-2 top-2 bg-white/90 text-stone-700">Out of stock</span>}
        {product.in_stock && onSale && <span className="badge absolute left-2 top-2 bg-rose-600 text-white">Sale</span>}
      </div>
      <div className="mt-2 space-y-0.5">
        {product.brand && <p className="text-xs uppercase tracking-wide text-stone-500">{product.brand}</p>}
        <h3 className="line-clamp-2 text-sm font-medium text-stone-900">{product.name}</h3>
        <p className="text-sm">
          <span className="font-semibold">{money(product.min_price)}</span>
          {onSale && <span className="ml-2 text-stone-400 line-through">{money(product.max_compare_price)}</span>}
        </p>
      </div>
    </Link>
  );
}
