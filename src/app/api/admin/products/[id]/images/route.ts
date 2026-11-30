import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { processProductImage, UploadError } from '@/lib/images';
import { rateLimit } from '@/lib/security';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 30;

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return fail('Not found.', 404);
  const origin = request.headers.get('origin');
  if (!origin || origin !== request.nextUrl.origin) return fail('Bad request.', 403);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail('Please sign in again.', 401);
  const { data: allowed } = await supabase.rpc('has_permission', { p_code: 'products.manage' });
  if (!allowed) return fail('You do not have permission to do that.', 403);
  if (!(await rateLimit('adminUpload', user.id))) return fail('Too many uploads. Please wait a little.', 429);

  const { data: product } = await supabase.from('products').select('id, slug').eq('id', id).maybeSingle();
  if (!product) return fail('Product not found.', 404);
  const { count } = await supabase.from('product_images').select('id', { count: 'exact', head: true }).eq('product_id', id);
  if ((count ?? 0) >= 10) return fail('A product can have up to 10 images.');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail('Upload failed.');
  }
  const file = form.get('image');
  if (!(file instanceof File) || file.size === 0) return fail('Choose an image.');
  const alt = String(form.get('alt') ?? '').trim().slice(0, 200) || product.slug.replace(/-/g, ' ');

  let processed;
  try {
    processed = await processProductImage(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    return fail(e instanceof UploadError ? e.message : 'This image could not be read.');
  }

  const base = `${id}/${randomUUID()}`;
  const admin = createAdminClient();
  for (const f of processed.files) {
    const { error } = await admin.storage
      .from('products')
      .upload(`${base}-${f.width}.webp`, f.data, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
    if (error) {
      await admin.storage.from('products').remove(processed.files.map((x) => `${base}-${x.width}.webp`));
      console.error('product image upload', error.message);
      return fail('Upload failed. Please try again.', 500);
    }
  }

  // Insert as the staff user so RLS and the audit log record who did it.
  const { error } = await supabase.from('product_images').insert({
    product_id: id,
    path: base,
    alt,
    position: count ?? 0,
    width: processed.width,
    height: processed.height,
  });
  if (error) {
    await admin.storage.from('products').remove(processed.files.map((x) => `${base}-${x.width}.webp`));
    return fail('Could not save the image.', 500);
  }
  revalidatePath(`/admin/products/${id}`);
  revalidatePath(`/p/${product.slug}`);
  return NextResponse.json({ ok: true });
}
