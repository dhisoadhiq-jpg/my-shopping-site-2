import 'server-only';
import { cookies } from 'next/headers';
import { env } from '@/lib/env';
import { sign, verify } from '@/lib/signing';
import { createPublicClient } from '@/lib/supabase/server';

// The cart lives in a signed, HTTP-only cookie: only variant ids and
// quantities. Prices and stock are always read from the database.

const COOKIE = 'fh_cart';
const PURPOSE = 'cart';
const MAX_LINES = 30;
export const MAX_QTY = 20;

export type CartLine = { v: string; q: number };

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function readCart(): Promise<CartLine[]> {
  const store = await cookies();
  const lines = verify<CartLine[]>(store.get(COOKIE)?.value, PURPOSE);
  if (!Array.isArray(lines)) return [];
  return lines
    .filter((l) => typeof l?.v === 'string' && uuidRe.test(l.v) && Number.isInteger(l.q) && l.q > 0)
    .map((l) => ({ v: l.v, q: Math.min(l.q, MAX_QTY) }))
    .slice(0, MAX_LINES);
}

export async function writeCart(lines: CartLine[]) {
  const store = await cookies();
  const clean = lines.filter((l) => l.q > 0).slice(0, MAX_LINES);
  if (clean.length === 0) {
    store.delete(COOKIE);
    return;
  }
  store.set(COOKIE, sign(clean, PURPOSE), {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearCart() {
  (await cookies()).delete(COOKIE);
}

export type CartItem = {
  variantId: string;
  quantity: number;
  productName: string;
  productSlug: string;
  options: Record<string, string>;
  sku: string;
  price: number;
  stock: number;
  imagePath: string | null;
  available: boolean;
  lineTotal: number;
};

/** Cart lines joined with live prices and stock. */
export async function loadCart(): Promise<{ items: CartItem[]; subtotal: number; count: number }> {
  const lines = await readCart();
  if (lines.length === 0) return { items: [], subtotal: 0, count: 0 };

  const supabase = createPublicClient();
  const { data } = await supabase
    .from('product_variants')
    .select('id, sku, options, price, stock, is_active, image_id, products!inner(name, slug, status, product_images(id, path, position))')
    .in(
      'id',
      lines.map((l) => l.v),
    );

  type Row = {
    id: string;
    sku: string;
    options: Record<string, string>;
    price: number;
    stock: number;
    is_active: boolean;
    image_id: string | null;
    products: { name: string; slug: string; status: string; product_images: { id: string; path: string; position: number }[] };
  };
  const byId = new Map(((data ?? []) as unknown as Row[]).map((r) => [r.id, r]));

  const items: CartItem[] = [];
  for (const line of lines) {
    const row = byId.get(line.v);
    if (!row) continue;
    const images = [...(row.products.product_images ?? [])].sort((a, b) => a.position - b.position);
    const image = images.find((i) => i.id === row.image_id) ?? images[0];
    const available = row.is_active && row.products.status === 'active' && row.stock > 0;
    const quantity = Math.min(line.q, Math.max(row.stock, 0), MAX_QTY);
    items.push({
      variantId: row.id,
      quantity: available ? quantity : line.q,
      productName: row.products.name,
      productSlug: row.products.slug,
      options: row.options ?? {},
      sku: row.sku,
      price: row.price,
      stock: row.stock,
      imagePath: image?.path ?? null,
      available,
      lineTotal: available ? row.price * quantity : 0,
    });
  }
  return {
    items,
    subtotal: items.reduce((s, i) => s + i.lineTotal, 0),
    count: items.reduce((s, i) => s + (i.available ? i.quantity : 0), 0),
  };
}
