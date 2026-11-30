'use client';

import { useState } from 'react';
import { ProductImage } from '@/components/product-card';

export function Gallery({ images, name }: { images: { id: string; path: string; alt: string }[]; name: string }) {
  const [index, setIndex] = useState(0);
  const current = images[index];
  return (
    <div>
      <ProductImage
        path={current?.path ?? null}
        alt={current?.alt ?? name}
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="aspect-[4/5] w-full rounded-2xl"
        priority
      />
      {images.length > 1 && (
        <ul className="mt-3 grid grid-cols-5 gap-2" aria-label="Product images">
          {images.map((img, i) => (
            <li key={img.id}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show image ${i + 1}: ${img.alt}`}
                aria-current={i === index}
                className={`block overflow-hidden rounded-lg border-2 ${i === index ? 'border-brand-700' : 'border-transparent'}`}
              >
                <ProductImage path={img.path} alt="" sizes="100px" className="aspect-square w-full" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
