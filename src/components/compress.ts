'use client';

// Browser-side compression before upload: makes uploads fast on mobile
// data and keeps requests under the hosting limit. The server re-encodes
// everything again, so this step is for speed, not security.

export type CompressPreset = 'product' | 'slip';

const PRESETS: Record<CompressPreset, { maxEdge: number; quality: number }> = {
  product: { maxEdge: 2560, quality: 0.95 },
  slip: { maxEdge: 2400, quality: 0.9 },
};

// Vercel functions accept request bodies up to 4.5 MB.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export async function compressImage(file: File, preset: CompressPreset): Promise<File> {
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) return file; // e.g. PDF slips
  const { maxEdge, quality } = PRESETS[preset];
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    // Small JPEGs are already fine: skip re-encoding them.
    if (scale === 1 && file.type === 'image/jpeg' && file.size < 1.5 * 1024 * 1024) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#ffffff'; // transparent PNGs become white, not black
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return file;
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg' });
  } catch {
    // The browser could not decode it (e.g. HEIC outside Safari): send as is
    // and let the server give a clear message.
    return file;
  }
}
