import type { MediaItem } from './types';

// Keep admin session token strictly in memory (never localStorage/sessionStorage).
let memoryToken: string | null = null;

export function getToken(): string | null {
  return memoryToken;
}

export function setToken(token: string | null) {
  memoryToken = token;
}

export function clearToken() {
  memoryToken = null;
}

export function mediaUrl(id: string): string {
  return id ? `/api/media/${encodeURIComponent(id)}` : '';
}

const SAFE_THUMB_DATA_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function contentThumbSrc(item: { thumbnail_id?: string; thumbnail_data?: string }): string {
  if (item.thumbnail_data && item.thumbnail_data.length <= 200_000 && SAFE_THUMB_DATA_RE.test(item.thumbnail_data)) {
    return item.thumbnail_data;
  }
  return item.thumbnail_id ? mediaUrl(item.thumbnail_id) : '';
}

export async function compressThumbnailToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar'));
      el.src = objectUrl;
    });
    const targets: Array<{ maxW: number; mime: string; q: number }> = [
      { maxW: 640, mime: 'image/webp', q: 0.78 },
      { maxW: 640, mime: 'image/jpeg', q: 0.76 },
      { maxW: 480, mime: 'image/jpeg', q: 0.68 },
      { maxW: 360, mime: 'image/jpeg', q: 0.6 },
    ];
    for (const t of targets) {
      const scale = Math.min(1, t.maxW / Math.max(1, img.naturalWidth || img.width));
      const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL(t.mime, t.q);
      if (dataUrl.length <= 185_000 && SAFE_THUMB_DATA_RE.test(dataUrl)) {
        return dataUrl;
      }
    }
    throw new Error('Ukuran gambar terlalu besar untuk disimpan permanen');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function tipLink(): string {
  return `${window.location.origin}/tip`;
}

export function overlayUrl(kind: 'alert' | 'goal' | 'qr', key: string): string {
  return `${window.location.origin}/${kind}?k=${encodeURIComponent(key)}`;
}

export function rp(n: number): string {
  return `Rp ${Number(n || 0).toLocaleString('id-ID')}`;
}

export function rpShort(n: number): string {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `Rp ${(v / 1_000_000).toFixed(v % 1_000_000 === 0 ? 0 : 1)}jt`;
  if (v >= 1_000) return `Rp ${Math.round(v / 1_000)}rb`;
  return rp(v);
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof data?.detail === 'string' ? data.detail : `Permintaan gagal (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function uploadMediaFile(file: File): Promise<MediaItem> {
  const form = new FormData();
  form.append('file', file);
  return api<MediaItem>('/admin/media', { method: 'POST', body: form });
}

export async function uploadQrisFile<T>(file: File): Promise<T> {
  const form = new FormData();
  form.append('image', file);
  return api<T>('/admin/qris', { method: 'POST', body: form });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
