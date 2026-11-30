// Formatting shared by server and client code.

const CURRENCY = process.env.NEXT_PUBLIC_CURRENCY ?? 'MVR';
export const TIME_ZONE = 'Indian/Maldives';

/** 123450 laari -> "MVR 1,234.50" */
export function money(laari: number | null | undefined): string {
  const value = (laari ?? 0) / 100;
  return `${CURRENCY} ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "1,234.50" -> 123450. Returns NaN for bad input. */
export function parseMoney(input: FormDataEntryValue | string | null | undefined): number {
  if (typeof input !== 'string') return NaN;
  const clean = input.replace(/[,\s]/g, '').replace(/^MVR/i, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return NaN;
  return Math.round(Number(clean) * 100);
}

export function laariToInput(laari: number | null | undefined): string {
  if (laari == null) return '';
  return (laari / 100).toFixed(2);
}

export function dateTime(value: string | Date | null | undefined): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function date(value: string | Date | null | undefined): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(value),
  );
}

export const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  slip_uploaded: 'Slip Uploaded',
  approved: 'Approved',
  delivered: 'Delivered',
  rejected: 'Rejected',
};

export const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-900',
  slip_uploaded: 'bg-sky-100 text-sky-900',
  approved: 'bg-indigo-100 text-indigo-900',
  delivered: 'bg-emerald-100 text-emerald-900',
  rejected: 'bg-rose-100 text-rose-900',
};

export const REJECT_REASONS: Record<string, string> = {
  payment_not_received: 'Payment not received',
  payment_window_expired: 'Payment window expired',
  slip_invalid: 'Slip invalid or unreadable',
  amount_mismatch: 'Amount does not match',
  out_of_stock: 'Out of stock',
  customer_request: 'Customer request',
  cannot_fulfil: 'Cannot fulfil (refund issued)',
  other: 'Other',
};

export function optionsLabel(options: Record<string, string> | null | undefined): string {
  if (!options) return '';
  return Object.entries(options)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');
}

/** Free stock photos (demo products) are hot-linked from Unsplash; only this prefix is allowed (see migration 5 and the CSP). */
export const UNSPLASH_PREFIX = 'https://images.unsplash.com/photo-';

export function isExternalImage(path: string | null | undefined): boolean {
  return !!path && path.startsWith(UNSPLASH_PREFIX);
}

export function productImageUrl(path: string | null | undefined, width: 200 | 400 | 800 | 1600 = 800): string | null {
  if (!path) return null;
  if (isExternalImage(path)) return `${path}?w=${width}&q=80&auto=format&fit=crop`;
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
  return `${base}/storage/v1/object/public/products/${path}-${width}.webp`;
}

export function productImageSrcSet(path: string): string {
  return ([200, 400, 800, 1600] as const).map((w) => `${productImageUrl(path, w)} ${w}w`).join(', ');
}

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}
