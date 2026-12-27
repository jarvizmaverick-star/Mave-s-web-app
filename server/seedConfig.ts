/**
 * Permanent creator storefront config (QRIS & Google Apps Script fallback).
 * Reads DEFAULT_QRIS_* and DEFAULT_GDRIVE_* from environment when set.
 * Once configured in Settings or Secrets, TipStream keeps them permanently
 * available even before Cloud sync finishes.
 */
export const DEFAULT_QRIS_PAYLOAD = (process.env.DEFAULT_QRIS_PAYLOAD || '')
  .replace(/\r|\n/g, '')
  .trim();
export const DEFAULT_QRIS_MERCHANT = (process.env.DEFAULT_QRIS_MERCHANT || '').trim();

export const DEFAULT_GDRIVE_SCRIPT_URL = (process.env.DEFAULT_GDRIVE_SCRIPT_URL || '').trim();
export const DEFAULT_GDRIVE_SECRET = (process.env.DEFAULT_GDRIVE_SECRET || '').trim();
export const DEFAULT_GDRIVE_ENABLED =
  process.env.DEFAULT_GDRIVE_ENABLED === 'true' ||
  (process.env.DEFAULT_GDRIVE_ENABLED !== 'false' && Boolean(DEFAULT_GDRIVE_SCRIPT_URL));
export const DEFAULT_GDRIVE_AUTO_SEND = process.env.DEFAULT_GDRIVE_AUTO_SEND !== 'false';

