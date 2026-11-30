'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { assertPermission } from '@/lib/auth';
import { friendlyError, type ActionState } from '@/lib/errors';
import { parseMoney } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

async function guard(): Promise<string | null> {
  try {
    await assertPermission('settings.manage');
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

function done(message = 'Saved.'): ActionState {
  revalidatePath('/admin/settings');
  revalidatePath('/', 'layout');
  return { ok: true, message };
}

const storeSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.union([z.email(), z.literal('')]),
  phone: z.string().trim().max(30),
  address: z.string().trim().max(200),
  instagram: z.string().trim().max(100),
  paymentWindowHours: z.coerce.number().int().min(1).max(168),
  paymentInstructions: z.string().trim().max(500),
  orderPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,10}$/, 'Order prefix: 1-10 letters or numbers'),
  lowStockDefault: z.coerce.number().int().min(0).max(1000),
});

export async function saveStoreSettings(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const denied = await guard();
  if (denied) return { error: denied };
  const parsed = storeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const s = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from('settings').upsert([
    { key: 'store', value: { name: s.name, email: s.email, phone: s.phone, address: s.address, instagram: s.instagram }, is_public: true },
    { key: 'payment_window_hours', value: s.paymentWindowHours, is_public: true },
    { key: 'payment_instructions', value: s.paymentInstructions, is_public: true },
    { key: 'order_prefix', value: s.orderPrefix, is_public: false },
    { key: 'low_stock_default', value: s.lowStockDefault, is_public: true },
  ]);
  if (error) return { error: friendlyError(error.message) };
  return done();
}

const bankSchema = z.object({
  id: z.union([z.uuid(), z.literal('')]),
  bankName: z.string().trim().min(2).max(80),
  accountName: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().regex(/^[0-9A-Za-z -]{4,40}$/, 'Check the account number'),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  sortOrder: z.coerce.number().int().min(0).max(1000),
  isActive: z.boolean(),
});

export async function saveBankAccount(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const denied = await guard();
  if (denied) return { error: denied };
  const parsed = bankSchema.safeParse({ ...Object.fromEntries(formData), isActive: formData.get('isActive') === 'on' });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const b = parsed.data;
  const row = { bank_name: b.bankName, account_name: b.accountName, account_number: b.accountNumber, currency: b.currency, sort_order: b.sortOrder, is_active: b.isActive };
  const supabase = await createClient();
  const { error } = b.id ? await supabase.from('bank_accounts').update(row).eq('id', b.id) : await supabase.from('bank_accounts').insert(row);
  if (error) return { error: friendlyError(error.message) };
  return done();
}

const areaSchema = z.object({
  id: z.union([z.uuid(), z.literal('')]),
  name: z.string().trim().min(2).max(80),
  sortOrder: z.coerce.number().int().min(0).max(1000),
  isActive: z.boolean(),
});

export async function saveDeliveryArea(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const denied = await guard();
  if (denied) return { error: denied };
  const parsed = areaSchema.safeParse({ ...Object.fromEntries(formData), isActive: formData.get('isActive') === 'on' });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const fee = parseMoney(formData.get('fee'));
  if (!Number.isFinite(fee) || fee < 0) return { error: 'Enter a fee, e.g. 30.00 (0 for free).' };
  const a = parsed.data;
  const row = { name: a.name, fee, sort_order: a.sortOrder, is_active: a.isActive };
  const supabase = await createClient();
  const { error } = a.id ? await supabase.from('delivery_areas').update(row).eq('id', a.id) : await supabase.from('delivery_areas').insert(row);
  if (error) return { error: error.message.includes('duplicate') ? 'That area already exists.' : friendlyError(error.message) };
  return done();
}
