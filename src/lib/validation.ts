import { z } from 'zod';

const trimmed = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(min, min <= 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Maldives mobile/landline: +960 followed by 7 digits; spaces and dashes allowed. */
export const phoneSchema = z
  .string({ error: 'Phone is required' })
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .transform((v) => (/^\d{7}$/.test(v) ? `+960${v}` : v.replace(/^00960/, '+960').replace(/^960/, '+960')))
  .refine((v) => /^\+960\d{7}$/.test(v), 'Enter a Maldives number, e.g. +960 777 1234');

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254));

export const passwordSchema = (min: number) =>
  z.string().min(min, `Use at least ${min} characters`).max(128, 'Use at most 128 characters');

export const checkoutSchema = z.object({
  name: trimmed(2, 120, 'Name'),
  email: emailSchema,
  phone: phoneSchema,
  areaId: z.uuid('Choose a delivery area'),
  island: trimmed(2, 80, 'Island'),
  addressLine: trimmed(3, 300, 'Address'),
  notes: optionalText(500),
  idempotencyKey: z.uuid(),
  acceptTerms: z.literal('on', { error: 'Please accept the terms' }),
});

export const signUpSchema = z.object({
  fullName: trimmed(2, 120, 'Name'),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema(10),
});

export const trackSchema = z.object({
  orderNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,10}-\d{4}-\d{6}$/, 'Enter the order number from your email, e.g. FH-2026-000123'),
  phone: phoneSchema,
});

export const productSchema = z.object({
  name: trimmed(2, 160, 'Name'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes')
    .max(180),
  categoryId: z.uuid('Choose a category'),
  description: z.string().trim().max(10000).default(''),
  brand: optionalText(80),
  tags: z
    .string()
    .trim()
    .max(400)
    .transform((v) =>
      v
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 20),
    ),
  status: z.enum(['draft', 'active', 'archived']),
  isFeatured: z.boolean(),
  seoTitle: optionalText(70),
  seoDescription: optionalText(170),
});

export const categorySchema = z.object({
  name: trimmed(1, 80, 'Name'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes')
    .max(100),
  parentId: z.union([z.uuid(), z.literal('')]).transform((v) => v || null),
  description: optionalText(1000),
  sortOrder: z.coerce.number().int().min(0).max(10000),
  isActive: z.boolean(),
});

/**
 * Parses option lines like "Size: S, M, L" into [{name, values}].
 * Max 3 options, 30 values each.
 */
export function parseOptionLines(input: string): { name: string; values: string[] }[] {
  const out: { name: string; values: string[] }[] = [];
  for (const raw of input.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 1) throw new Error(`"${line}" should look like "Size: S, M, L"`);
    const name = line.slice(0, idx).trim().slice(0, 30);
    const values = [...new Set(line.slice(idx + 1).split(',').map((v) => v.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
    if (!values.length) throw new Error(`Add at least one value for ${name}`);
    if (out.some((o) => o.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is listed twice`);
    out.push({ name, values });
  }
  if (out.length > 3) throw new Error('Use at most 3 options per product');
  return out;
}

/** All combinations of option values: [{Size: 'S', Colour: 'Red'}, ...] */
export function combinations(options: { name: string; values: string[] }[]): Record<string, string>[] {
  return options.reduce<Record<string, string>[]>(
    (acc, opt) => acc.flatMap((combo) => opt.values.map((v) => ({ ...combo, [opt.name]: v }))),
    [{}],
  );
}

export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Please check the form.';
}

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
