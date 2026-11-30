import 'server-only';
import sharp from 'sharp';

// Server-side image processing. Every upload is identified by its bytes,
// decoded, re-encoded (which drops EXIF/GPS and any hidden payload) and
// size-limited. Product images keep near-lossless quality; slips are
// tuned to stay readable at a small size.

export const MAX_PRODUCT_UPLOAD = 15 * 1024 * 1024;
export const MAX_SLIP_UPLOAD = 10 * 1024 * 1024;
const MAX_PDF = 2 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
export const PRODUCT_WIDTHS = [1600, 800, 400, 200] as const;

export type Sniffed = 'jpeg' | 'png' | 'webp' | 'avif' | 'heic' | 'pdf' | null;

/** Detects the real file type from its first bytes. */
export function sniff(buf: Buffer): Sniffed {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12);
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'heic';
  }
  if (buf.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  return null;
}

export class UploadError extends Error {}

function decoder(buf: Buffer) {
  return sharp(buf, { limitInputPixels: MAX_PIXELS, failOn: 'error', sequentialRead: true }).rotate();
}

export type ProcessedProductImage = { width: number; height: number; files: { width: number; data: Buffer }[] };

/** Product image -> WebP q88 at 1600/800/400/200 px (long edge), no metadata. */
export async function processProductImage(buf: Buffer): Promise<ProcessedProductImage> {
  if (buf.length > MAX_PRODUCT_UPLOAD) throw new UploadError('Image is larger than 15 MB.');
  const type = sniff(buf);
  if (!type || type === 'pdf') throw new UploadError('Upload a JPEG, PNG, WebP or AVIF image.');

  let meta: Awaited<ReturnType<ReturnType<typeof decoder>['metadata']>>;
  try {
    meta = await decoder(buf).metadata();
  } catch {
    throw new UploadError(
      type === 'heic' ? 'HEIC photos cannot be read here. Export the photo as JPEG and try again.' : 'This image could not be read.',
    );
  }
  if (!meta.width || !meta.height) throw new UploadError('This image could not be read.');
  // EXIF orientations 5-8 swap width and height.
  const swap = (meta.orientation ?? 1) >= 5;
  const srcW = swap ? meta.height : meta.width;
  const srcH = swap ? meta.width : meta.height;
  if (Math.max(srcW, srcH) < 400) throw new UploadError('Image is too small. Use at least 800 px on the long edge.');

  const files: { width: number; data: Buffer }[] = [];
  for (const target of PRODUCT_WIDTHS) {
    const data = await decoder(buf)
      .resize({ width: target, height: target, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88, smartSubsample: true, effort: 5 })
      .toBuffer();
    files.push({ width: target, data });
  }
  const largest = Math.min(Math.max(srcW, srcH), 1600) / Math.max(srcW, srcH);
  return { width: Math.round(srcW * largest), height: Math.round(srcH * largest), files };
}

export type ProcessedSlip = { data: Buffer; mime: 'image/webp' | 'application/pdf'; ext: 'webp' | 'pdf' };

/** Bank slip -> one WebP q70 (max 2000 px, lightly sharpened), or a checked PDF. */
export async function processSlip(buf: Buffer): Promise<ProcessedSlip> {
  if (buf.length > MAX_SLIP_UPLOAD) throw new UploadError('File is larger than 10 MB.');
  const type = sniff(buf);
  if (!type) throw new UploadError('Upload a photo (JPEG, PNG, WebP) or a PDF of your bank slip.');

  if (type === 'pdf') {
    if (buf.length > MAX_PDF) throw new UploadError('PDF slips must be under 2 MB. Try a screenshot instead.');
    const text = buf.toString('latin1');
    if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA|AA|SubmitForm|ImportData|GoToR)\b/.test(text)) {
      throw new UploadError('This PDF contains active content and cannot be accepted. Upload a screenshot instead.');
    }
    if (!/%%EOF\s*$/.test(text.slice(-1024))) throw new UploadError('This PDF looks incomplete. Please try again.');
    return { data: buf, mime: 'application/pdf', ext: 'pdf' };
  }

  try {
    const data = await decoder(buf)
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .sharpen({ sigma: 0.6 })
      .webp({ quality: 70, effort: 4 })
      .toBuffer();
    return { data, mime: 'image/webp', ext: 'webp' };
  } catch {
    throw new UploadError(
      type === 'heic' ? 'HEIC photos cannot be read here. Take a screenshot of the slip and upload that.' : 'This image could not be read.',
    );
  }
}
