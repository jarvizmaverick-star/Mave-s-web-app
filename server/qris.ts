/**
 * QRIS (EMVCo MPM) helpers: decode image, validate, convert static -> dynamic with amount.
 * Direct TypeScript port of tipstream backend/qris.py without Python/OpenCV dependencies.
 */
import { Jimp } from 'jimp';
import jsQR from 'jsqr';

export type TlvItem = [string, string];

export interface QrisInfo {
  merchant_name: string;
  merchant_city: string;
  is_static: boolean;
}

export function crc16(data: string): string {
  const bytes = Buffer.from(data, 'utf8');
  let crc = 0xffff;
  for (const ch of bytes) {
    crc ^= ch << 8;
    for (let i = 0; i < 8; i++) {
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function parseTlv(payload: string): TlvItem[] {
  const out: TlvItem[] = [];
  let i = 0;
  while (i < payload.length) {
    if (i + 4 > payload.length) {
      throw new Error('Struktur QRIS rusak');
    }
    const tag = payload.slice(i, i + 2);
    const lenStr = payload.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(lenStr)) {
      throw new Error('Struktur QRIS rusak');
    }
    const length = Number.parseInt(lenStr, 10);
    if (i + 4 + length > payload.length) {
      throw new Error('Struktur QRIS rusak');
    }
    out.push([tag, payload.slice(i + 4, i + 4 + length)]);
    i += 4 + length;
  }
  return out;
}

export function buildTlv(items: TlvItem[]): string {
  return items.map(([t, v]) => `${t}${String(v.length).padStart(2, '0')}${v}`).join('');
}

export function validateQris(raw: string): QrisInfo {
  const payload = raw.replace(/\r|\n/g, '').trim();
  if (!payload.startsWith('000201')) {
    throw new Error('Bukan kode QRIS (format EMVCo tidak dikenali)');
  }
  let items: TlvItem[];
  try {
    items = parseTlv(payload);
  } catch {
    throw new Error('Struktur QRIS rusak');
  }
  const tags = new Map<string, string>(items);
  if (!tags.has('63') || payload.slice(-4).toUpperCase() !== crc16(payload.slice(0, -4))) {
    throw new Error('Checksum QRIS tidak valid');
  }
  if (!payload.toUpperCase().includes('ID.CO.QRIS')) {
    throw new Error('QR ini bukan QRIS Indonesia');
  }
  return {
    merchant_name: tags.get('59') ?? '',
    merchant_city: tags.get('60') ?? '',
    is_static: tags.get('01') === '11',
  };
}

export function toDynamicQris(payload: string, amount: number): string {
  const items = parseTlv(payload.trim())
    .filter(([t]) => t !== '63' && t !== '54')
    .map(([t, v]): TlvItem => [t, t === '01' ? '12' : v]);
  const idx = items.findIndex(([t]) => t > '54');
  const amtItem: TlvItem = ['54', String(Math.floor(amount))];
  if (idx === -1) {
    items.push(amtItem);
  } else {
    items.splice(idx, 0, amtItem);
  }
  const body = buildTlv(items) + '6304';
  return body + crc16(body);
}

function tryJsQr(image: { bitmap: { data: Buffer | Uint8Array; width: number; height: number } }): string | null {
  const { data, width, height } = image.bitmap;
  const clamped = new Uint8ClampedArray(data.buffer, data.byteOffset, width * height * 4);
  const res = jsQR(clamped, width, height, { inversionAttempts: 'attemptBoth' });
  return res?.data?.trim() || null;
}

function pickBest(texts: string[]): string | null {
  for (const t of texts) {
    if (t && t.trim().startsWith('000201')) {
      return t.trim();
    }
  }
  return texts.find(Boolean) ?? null;
}

export async function decodeQrisImage(buffer: Buffer): Promise<string> {
  if (!buffer || buffer.length === 0) {
    throw new Error('File gambar kosong. Pilih ulang gambar QRIS kamu.');
  }
  let base;
  try {
    base = await Jimp.read(buffer);
  } catch {
    throw new Error('Format gambar tidak didukung. Gunakan JPG, PNG, atau WEBP.');
  }

  // Composite transparent PNG onto white background so QR contrast stays clean
  const whiteBg = new Jimp({ width: base.bitmap.width, height: base.bitmap.height, color: 0xffffffff });
  whiteBg.composite(base, 0, 0);
  const img = whiteBg;

  const found: string[] = [];
  const attempt = (candidate: typeof img) => {
    const txt = tryJsQr(candidate);
    if (txt) {
      found.push(txt);
      if (txt.startsWith('000201')) return txt;
    }
    return null;
  };

  let hit = attempt(img);
  if (hit) return hit;

  const maxSide = Math.max(img.bitmap.width, img.bitmap.height);
  for (const target of [1600, 1200, 800, 500]) {
    if (maxSide > target) {
      const scaled = img.clone().scaleToFit({ w: target, h: target });
      hit = attempt(scaled);
      if (hit) return hit;
      const gray = scaled.clone().greyscale().contrast(0.35);
      hit = attempt(gray);
      if (hit) return hit;
    }
  }

  const grayFull = img.clone().greyscale().contrast(0.45);
  hit = attempt(grayFull);
  if (hit) return hit;

  if (maxSide < 600) {
    const upscaled = img.clone().resize({ w: img.bitmap.width * 2, h: img.bitmap.height * 2 });
    hit = attempt(upscaled);
    if (hit) return hit;
  }

  const best = pickBest(found);
  if (best) return best;

  throw new Error(
    'QR code tidak terdeteksi. Pakai screenshot QRIS yang jelas (tidak terpotong) atau tempel kode QRIS secara manual.'
  );
}
