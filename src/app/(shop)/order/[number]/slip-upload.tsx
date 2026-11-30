'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { compressImage, MAX_UPLOAD_BYTES } from '@/components/compress';
import { Turnstile } from '@/components/turnstile';

export function SlipUpload({ orderNumber, replacing }: { orderNumber: string; replacing: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get('slip');
    if (!(file instanceof File) || file.size === 0) {
      setError('Choose a photo or PDF of your bank slip.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('File is larger than 10 MB.');
      return;
    }
    setBusy(true);
    try {
      const compressed = await compressImage(file, 'slip');
      if (compressed.size > MAX_UPLOAD_BYTES) {
        setError('File is still too large after compression. Try a screenshot of the slip.');
        return;
      }
      data.set('slip', compressed);
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/slip`, { method: 'POST', body: data });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Upload failed. Please try again.');
        return;
      }
      form.reset();
      router.refresh();
    } catch {
      setError('Upload failed. Check your connection and try again.');
    } finally {
      setBusy(false);
      setAttempt((a) => a + 1);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="slip" className="label">
          {replacing ? 'Replace bank slip' : 'Bank slip (photo, screenshot or PDF)'}
        </label>
        <input id="slip" name="slip" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" required className="input" />
        <p className="mt-1 text-xs text-stone-500">Max 10 MB. Make sure the amount, date and reference are readable.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="transferRef" className="label">
            Transfer reference (optional)
          </label>
          <input id="transferRef" name="transferRef" maxLength={80} className="input" />
        </div>
        <div>
          <label htmlFor="transferDate" className="label">
            Transfer date (optional)
          </label>
          <input id="transferDate" name="transferDate" type="date" className="input" />
        </div>
      </div>
      <Turnstile resetSignal={attempt} />
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn btn-primary w-full sm:w-auto">
        {busy ? 'Uploading…' : replacing ? 'Upload new slip' : 'Upload slip'}
      </button>
    </form>
  );
}
