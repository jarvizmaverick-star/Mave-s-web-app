import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { decodeQrisImage, toDynamicQris, validateQris } from './server/qris.ts';
import { ALERT_PAGE, CONTENT_PAGE, GOAL_PAGE, QR_PAGE, TIP_PAGE } from './server/pages.ts';
import { SEED_GOAL_STARTED_AT, SEED_NOV_TIP, SEED_TIPS } from './server/seedTips.ts';
import {
  DEFAULT_GDRIVE_AUTO_SEND,
  DEFAULT_GDRIVE_ENABLED,
  DEFAULT_GDRIVE_SCRIPT_URL,
  DEFAULT_GDRIVE_SECRET,
  DEFAULT_QRIS_MERCHANT,
  DEFAULT_QRIS_PAYLOAD,
} from './server/seedConfig.ts';
import { lookupSeedThumbnail } from './server/seedThumbnails.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, 'data');
const MEDIA_DIR = path.resolve(DATA_DIR, 'media');
const STATE_FILE = path.resolve(DATA_DIR, 'state.json');
const TRANSLATION_CACHE_FILE = path.resolve(DATA_DIR, 'translations.json');
const SOUNDS_DIR = path.resolve(__dirname, 'public', 'sounds');

const PAY_WINDOW_MIN = 60;
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const PIN_RE = /^\d{6}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_THUMB_DATA_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const sanitizeThumbData = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return s.length <= 200_000 && SAFE_THUMB_DATA_RE.test(s) ? s : '';
};
const SEED_APPS_SCRIPT_PATH_RE = /^\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;
const isValidSeedAppsScriptUrl = (raw: string): boolean => {
  const s = String(raw || '').trim();
  if (!s || s.length > 300) return false;
  try {
    const u = new URL(s);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'script.google.com' &&
      u.port === '' &&
      !u.username &&
      !u.password &&
      u.search === '' &&
      u.hash === '' &&
      SEED_APPS_SCRIPT_PATH_RE.test(u.pathname)
    );
  } catch {
    return false;
  }
};
const SOUND_PRESETS = new Set(['milky', 'bubble', 'chime', 'coin', 'sparkle', 'softbell', 'pop']);
const UI_SOUND_PRESETS = new Set(['none', 'thock', 'glass', 'paper', 'matte', 'wood']);

fs.mkdirSync(MEDIA_DIR, { recursive: true });

// ---------------- Types ----------------
type AnimEntry = 'pop' | 'slide' | 'fade';
type IdleAnim = 'none' | 'float' | 'pulse' | 'shake' | 'wiggle' | 'bounce' | 'glow' | 'swing';
type AlignH = 'left' | 'center' | 'right';
type AlignV = 'top' | 'center' | 'bottom';
type SoundPreset = 'milky' | 'bubble' | 'chime' | 'coin' | 'sparkle' | 'softbell' | 'pop';
type UiSoundPreset = 'none' | 'thock' | 'glass' | 'paper' | 'matte' | 'wood';

interface UiSoundConfig {
  enabled: boolean;
  source: 'preset' | 'custom';
  preset: UiSoundPreset;
  sound_id: string;
  sound_name: string;
  volume: number;
}

interface AlertConfig {
  template: string;
  show_message: boolean;
  min_amount: number;
  duration: number;
  sound: boolean;
  volume: number;
  bg_from: string;
  bg_to: string;
  text_color: string;
  accent_color: string;
  radius: number;
  animation: AnimEntry;
  idle_anim: IdleAnim;
  align_h: AlignH;
  align_v: AlignV;
  show_bg: boolean;
  image_id: string;
  image_size: number;
  sound_source: 'preset' | 'custom';
  sound_preset: SoundPreset;
  sound_id: string;
}

interface Milestone {
  amount: number;
  label: string;
}

interface GoalConfig {
  title: string;
  target: number;
  bg_from: string;
  bg_to: string;
  bar_from: string;
  bar_to: string;
  text_color: string;
  show_percent: boolean;
  radius: number;
  milestones: Milestone[];
  celebrate: boolean;
  sound: boolean;
  align_h: AlignH;
  align_v: AlignV;
}

interface QrConfig {
  title: string;
  subtitle: string;
  bg_from: string;
  bg_to: string;
  text_color: string;
  qr_dark: string;
  qr_light: string;
  size: number;
  radius: number;
  show_link: boolean;
  float_anim: boolean;
  align_h: AlignH;
  align_v: AlignV;
}

interface MessageConfig {
  enabled: boolean;
  label: string;
  placeholder: string;
  max_length: number;
  min_amount: number;
  blocked_words: string[];
}

interface Settings {
  creator_name: string;
  greeting: string;
  min_amount: number;
  presets: number[];
  qris_payload: string;
  qris_merchant: string;
  overlay_key: string;
  goal_started_at: string;
  goal_test_at: string;
  alert: AlertConfig;
  goal: GoalConfig;
  qr: QrConfig;
  message: MessageConfig;
  automation: AutomationConfig;
  discount: DiscountConfig;
  audio: AudioConfig;
  ui_sound: UiSoundConfig;
}

interface AudioConfig {
  open: boolean;
  hero_title: string;
  hero_sub: string;
  eta_note: string;
  max_days_per_order: number;
  raw_price_per_5: number;
  sfx_price_per_5: number;
  d8_price_flat: number;
  s1_title: string;
  s1_cap: string;
  s2_title: string;
  s2_cap: string;
  sfw_desc: string;
  nsfw_desc: string;
  raw_desc: string;
  sfx_desc: string;
  d8_desc: string;
  theme_hint: string;
  rights_note: string;
  limits: string[];
  discord_url: string;
  contact_email: string;
}

interface AudioOrder {
  id: string;
  tip_id: string;
  rating: 'SFW' | 'NSFW';
  name: string;
  pkg: 'raw' | 'sfx';
  pkg_label: string;
  minutes: number;
  is_8d: boolean;
  format: 'MP3' | 'WAV';
  style: 'improv' | 'script';
  theme: string;
  script: string;
  avoid: string;
  channel: 'discord' | 'email';
  contact: string;
  total: number;
  status: 'awaiting_payment' | 'queue' | 'progress' | 'done';
  drive_link: string;
  created_at: string;
  updated_at: string;
}

interface AudioConsult {
  id: string;
  name: string;
  contact: string;
  budget: string;
  note: string;
  deal_price: number | null;
  deal_note: string;
  created_at: string;
}

interface AudioTestimonial {
  id: string;
  name: string;
  rating: number;
  message: string;
  visible: boolean;
  created_at: string;
}

interface DiscountConfig {
  enabled: boolean;
  title: string;
  description: string;
  discount_type: 'percent' | 'fixed';
  value: number;
  scope: 'all' | 'single' | 'multiple';
  content_ids: string[];
  button_label: string;
}

interface AutomationConfig {
  enabled: boolean;
  webhook_key: string;
  hmac_secret: string;
  provider: 'gopay_merchant' | 'any';
  match_waiting: boolean;
  max_age_minutes: number;
  gdrive_enabled: boolean;
  gdrive_script_url: string;
  gdrive_secret: string;
  gdrive_auto_send: boolean;
}

interface WebhookLog {
  id: string;
  received_at: string;
  app: string;
  title: string;
  text: string;
  amount: number | null;
  status: 'matched' | 'unmatched' | 'ignored' | 'error';
  note: string;
  tip_id: string;
  tip_name: string;
}

interface Tip {
  id: string;
  name: string;
  amount: number;
  unique_code: number;
  total: number;
  message: string;
  status: 'waiting' | 'pending' | 'approved' | 'rejected';
  is_test: boolean;
  kind: 'tip' | 'content' | 'audio';
  content_id: string;
  content_title: string;
  email: string;
  created_at: string;
  claimed_at: string | null;
  approved_at: string | null;
  gdrive_status?: 'sent' | 'failed' | 'skipped';
  gdrive_sent_at?: string | null;
  gdrive_error?: string;
}

interface ContentItem {
  id: string;
  thumbnail_id: string;
  thumbnail_data?: string;
  title: string;
  caption: string;
  description: string;
  price: number;
  drive_link: string;
  active: boolean;
  created_at: string;
}

interface MediaItem {
  id: string;
  kind: 'image' | 'audio';
  name: string;
  mime: string;
  size: number;
  filename: string;
  created_at: string;
}

interface StoredState {
  adminPinHash: string | null;
  uniqueSeq: number;
  settings: Settings;
  tips: Tip[];
  contents: ContentItem[];
  media: MediaItem[];
  webhookLogs: WebhookLog[];
  audioOrders: AudioOrder[];
  audioConsults: AudioConsult[];
  testimonials: AudioTestimonial[];
  seededNovember2026?: boolean;
  cloudSyncedAt?: string;
  localModifiedAt?: string;
}

// ---------------- Defaults ----------------
const isoNow = () => new Date().toISOString();

function defaultSettings(): Settings {
  return {
    creator_name: 'Creator',
    greeting: 'Dukung live aku lewat tip ya, makasih banyak!',
    min_amount: 1000,
    presets: [5000, 10000, 25000, 50000, 100000],
    qris_payload: DEFAULT_QRIS_PAYLOAD,
    qris_merchant: DEFAULT_QRIS_MERCHANT,
    overlay_key: crypto.randomBytes(6).toString('base64url'),
    goal_started_at: isoNow(),
    goal_test_at: '',
    alert: {
      template: '{name} baru saja tip {amount}',
      show_message: true,
      min_amount: 1000,
      duration: 6,
      sound: true,
      volume: 0.8,
      bg_from: '#0A0A0A',
      bg_to: '#3A3A3A',
      text_color: '#FFFFFF',
      accent_color: '#FFFFFF',
      radius: 24,
      animation: 'pop',
      idle_anim: 'none',
      align_h: 'center',
      align_v: 'center',
      show_bg: true,
      image_id: '',
      image_size: 160,
      sound_source: 'preset',
      sound_preset: 'milky',
      sound_id: '',
    },
    goal: {
      title: 'Goal Live Hari Ini',
      target: 500000,
      bg_from: '#0A0A0A',
      bg_to: '#262626',
      bar_from: '#FFFFFF',
      bar_to: '#8A8A8A',
      text_color: '#FFFFFF',
      show_percent: true,
      radius: 20,
      milestones: [
        { amount: 100000, label: 'Minum kopi' },
        { amount: 250000, label: 'Challenge pedas' },
        { amount: 400000, label: 'Main 1 jam lagi' },
      ],
      celebrate: true,
      sound: true,
      align_h: 'center',
      align_v: 'top',
    },
    qr: {
      title: 'Scan untuk Tip',
      subtitle: 'QRIS · semua e-wallet',
      bg_from: '#0A0A0A',
      bg_to: '#2A2A2A',
      text_color: '#FFFFFF',
      qr_dark: '#000000',
      qr_light: '#FFFFFF',
      size: 220,
      radius: 24,
      show_link: false,
      float_anim: true,
      align_h: 'right',
      align_v: 'bottom',
    },
    message: {
      enabled: true,
      label: 'Pesan untuk streamer',
      placeholder: 'Tulis pesan yang akan muncul di live',
      max_length: 150,
      min_amount: 0,
      blocked_words: [],
    },
    automation: {
      enabled: false,
      webhook_key: crypto.randomBytes(12).toString('base64url'),
      hmac_secret: '',
      provider: 'gopay_merchant',
      match_waiting: true,
      max_age_minutes: 60,
      gdrive_enabled: DEFAULT_GDRIVE_ENABLED && isValidSeedAppsScriptUrl(DEFAULT_GDRIVE_SCRIPT_URL),
      gdrive_script_url: isValidSeedAppsScriptUrl(DEFAULT_GDRIVE_SCRIPT_URL)
        ? DEFAULT_GDRIVE_SCRIPT_URL
        : '',
      gdrive_secret:
        DEFAULT_GDRIVE_SECRET.length >= 12 && /^[A-Za-z0-9_-]{12,128}$/.test(DEFAULT_GDRIVE_SECRET)
          ? DEFAULT_GDRIVE_SECRET
          : crypto.randomBytes(16).toString('base64url'),
      gdrive_auto_send: DEFAULT_GDRIVE_AUTO_SEND,
    },
    discount: {
      enabled: false,
      title: 'Promo Spesial!',
      description: 'Klaim potongan harga untuk konten pilihan sekarang.',
      discount_type: 'percent',
      value: 20,
      scope: 'all',
      content_ids: [],
      button_label: 'Klaim Diskon',
    },
    audio: {
      open: true,
      hero_title: 'Custom Audio',
      hero_sub: 'ASMR RP · Male VA · SFW / NSFW · Private only',
      eta_note: '1–3 hari / order',
      max_days_per_order: 3,
      raw_price_per_5: 80000,
      sfx_price_per_5: 100000,
      d8_price_flat: 40000,
      s1_title: '1. Paket',
      s1_cap: 'Per 5 menit',
      s2_title: '2. Detail Order',
      s2_cap: 'Discord / Email',
      sfw_desc: 'Hangat, santai, comfort',
      nsfw_desc: 'Dewasa · wajib 18+',
      raw_desc: 'Vokal bersih tanpa SFX',
      sfx_desc: 'Termasuk ambience & SFX',
      d8_desc: 'Flat per order · efek kiri-kanan',
      theme_hint: 'Tulis suasana, dinamika, dan setting bila ada.',
      rights_note: 'Private · pemakaian pribadi · 1× revisi ringan · kirim GDrive via Discord / Email',
      limits: [
        'Ageplay di bawah 18',
        'Gore',
        'Event dunia nyata',
        'Real person impersonation',
        'Hate speech / racist',
        'Homophobic',
      ],
      discord_url: '',
      contact_email: '',
    },
    ui_sound: {
      enabled: true,
      source: 'preset',
      preset: 'thock',
      sound_id: '',
      sound_name: '',
      volume: 0.65,
    },
  };
}

function loadState(): StoredState {
  const defFresh = defaultSettings();
  defFresh.goal_started_at = SEED_GOAL_STARTED_AT;
  const fresh: StoredState = {
    adminPinHash: null,
    uniqueSeq: 0,
    settings: defFresh,
    tips: SEED_TIPS.map((t) => ({ ...t })),
    contents: [],
    media: [],
    webhookLogs: [],
    audioOrders: [],
    audioConsults: [],
    testimonials: [],
    seededNovember2026: true,
  };
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      const def = defaultSettings();
      if (raw && raw.settings && typeof raw.settings === 'object' && 'overlay_key' in raw.settings) {
        const rawAuto = raw.settings.automation || {};
        const needsKey = typeof rawAuto.webhook_key !== 'string' || rawAuto.webhook_key.length < 8;
        const rawGdriveUrl =
          typeof rawAuto.gdrive_script_url === 'string' ? rawAuto.gdrive_script_url.trim().slice(0, 300) : '';
        const resolvedGdriveUrl = isValidSeedAppsScriptUrl(rawGdriveUrl)
          ? rawGdriveUrl
          : isValidSeedAppsScriptUrl(def.automation.gdrive_script_url)
            ? def.automation.gdrive_script_url
            : '';
        const usedEnvGdriveUrl = !isValidSeedAppsScriptUrl(rawGdriveUrl) && Boolean(resolvedGdriveUrl);
        const needsGdriveSecret =
          typeof rawAuto.gdrive_secret !== 'string' || rawAuto.gdrive_secret.length < 12;
        const rawMedia: MediaItem[] = Array.isArray(raw.media) ? raw.media : [];
        const rawContents: ContentItem[] = Array.isArray(raw.contents) ? raw.contents : [];
        let thumbHydrated = false;
        for (const c of rawContents) {
          if (!c || typeof c !== 'object') continue;
          if (!c.thumbnail_data && c.thumbnail_id && !hasMediaFile(c.thumbnail_id, rawMedia)) {
            const fallback = lookupSeedThumbnail(c.id, c.thumbnail_id);
            if (fallback) {
              c.thumbnail_data = fallback;
              thumbHydrated = true;
            }
          }
        }
        const needsPersist = needsKey || needsGdriveSecret || usedEnvGdriveUrl || thumbHydrated;
        const hydrated: StoredState = {
          adminPinHash: typeof raw.adminPinHash === 'string' ? raw.adminPinHash : null,
          uniqueSeq: typeof raw.uniqueSeq === 'number' ? raw.uniqueSeq : 0,
          settings: {
            ...def,
            ...raw.settings,
            qris_payload: raw.settings.qris_payload || DEFAULT_QRIS_PAYLOAD,
            qris_merchant: raw.settings.qris_merchant || DEFAULT_QRIS_MERCHANT,
            alert: { ...def.alert, ...(raw.settings.alert || {}) },
            goal: { ...def.goal, ...(raw.settings.goal || {}) },
            qr: { ...def.qr, ...(raw.settings.qr || {}) },
            message: { ...def.message, ...(raw.settings.message || {}) },
            discount: sanitizeDiscount(raw.settings.discount, def.discount),
            audio: sanitizeAudioConfig(raw.settings.audio, def.audio),
            ui_sound: sanitizeUiSound(raw.settings.ui_sound, def.ui_sound),
            automation: {
              ...def.automation,
              ...rawAuto,
              webhook_key: needsKey ? def.automation.webhook_key : rawAuto.webhook_key,
              hmac_secret: typeof rawAuto.hmac_secret === 'string' ? rawAuto.hmac_secret : '',
              provider: rawAuto.provider === 'any' ? 'any' : 'gopay_merchant',
              match_waiting: typeof rawAuto.match_waiting === 'boolean' ? rawAuto.match_waiting : true,
              max_age_minutes: clampInt(rawAuto.max_age_minutes, 5, 1440, 60),
              gdrive_enabled: usedEnvGdriveUrl
                ? def.automation.gdrive_enabled
                : typeof rawAuto.gdrive_enabled === 'boolean'
                  ? rawAuto.gdrive_enabled && isValidSeedAppsScriptUrl(resolvedGdriveUrl)
                  : def.automation.gdrive_enabled,
              gdrive_script_url: resolvedGdriveUrl,
              gdrive_secret: needsGdriveSecret ? def.automation.gdrive_secret : rawAuto.gdrive_secret,
              gdrive_auto_send:
                typeof rawAuto.gdrive_auto_send === 'boolean'
                  ? rawAuto.gdrive_auto_send
                  : def.automation.gdrive_auto_send,
            },
          },
          tips: Array.isArray(raw.tips) ? raw.tips : [],
          contents: rawContents,
          media: rawMedia,
          webhookLogs: Array.isArray(raw.webhookLogs) ? raw.webhookLogs.slice(0, 30) : [],
          audioOrders: Array.isArray(raw.audioOrders) ? raw.audioOrders : [],
          audioConsults: Array.isArray(raw.audioConsults) ? raw.audioConsults : [],
          testimonials: Array.isArray(raw.testimonials) ? raw.testimonials : [],
          seededNovember2026: Boolean(raw.seededNovember2026),
          cloudSyncedAt: typeof raw.cloudSyncedAt === 'string' ? raw.cloudSyncedAt : '',
          localModifiedAt: typeof raw.localModifiedAt === 'string' ? raw.localModifiedAt : '',
        };
        let seedChanged = false;
        if (!hydrated.seededNovember2026) {
          const ids = new Set(hydrated.tips.map((t) => t.id));
          const hasDec = hydrated.tips.some((t) => String(t.created_at || '').startsWith('2026-12'));
          if (!hasDec) {
            for (const st of SEED_TIPS) {
              if (!ids.has(st.id)) {
                hydrated.tips.push({ ...st });
                ids.add(st.id);
              }
            }
          } else if (!ids.has(SEED_NOV_TIP.id)) {
            hydrated.tips.push({ ...SEED_NOV_TIP });
          }
          const curStart = Date.parse(hydrated.settings.goal_started_at || '');
          const seedStart = Date.parse(SEED_GOAL_STARTED_AT);
          if (Number.isNaN(curStart) || curStart > seedStart) {
            hydrated.settings.goal_started_at = SEED_GOAL_STARTED_AT;
          }
          hydrated.seededNovember2026 = true;
          seedChanged = true;
        }
        if (needsPersist || seedChanged) saveStateSync(hydrated);
        return hydrated;
      }
    }
  } catch {
    // Ignore corrupted legacy state and initialize clean TipStream state
  }
  saveStateSync(fresh);
  return fresh;
}

function saveStateSync(next: StoredState) {
  const tmp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, STATE_FILE);
}

function hasMediaFile(id: string | undefined, mediaList: MediaItem[]): boolean {
  if (!id || !SAFE_ID_RE.test(id)) return false;
  const item = mediaList.find((m) => m.id === id);
  if (!item) return false;
  const full = path.resolve(MEDIA_DIR, item.filename);
  return full.startsWith(MEDIA_DIR + path.sep) && fs.existsSync(full);
}

function applySeedThumbnails(contents: ContentItem[], mediaList: MediaItem[]): boolean {
  let changed = false;
  for (const c of contents) {
    if (!c || typeof c !== 'object') continue;
    if (!c.thumbnail_data && c.thumbnail_id && !hasMediaFile(c.thumbnail_id, mediaList)) {
      const fallback = lookupSeedThumbnail(c.id, c.thumbnail_id);
      if (fallback) {
        c.thumbnail_data = fallback;
        changed = true;
      }
    }
  }
  return changed;
}

let state: StoredState = loadState();
const persist = () => {
  state.localModifiedAt = isoNow();
  saveStateSync(state);
};
const persistClean = () => saveStateSync(state);

// ---------------- Security helpers ----------------
function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  try {
    const derived = crypto.scryptSync(pin, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

function timingSafeStrEq(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function getEnvPin(): string | null {
  const v = (process.env.ADMIN_PIN || '').trim();
  return PIN_RE.test(v) ? v : null;
}

function getAuthStatus(): { configured: boolean; source: 'env' | 'claimed' | 'none' } {
  if (getEnvPin()) return { configured: true, source: 'env' };
  if (state.adminPinHash) return { configured: true, source: 'claimed' };
  return { configured: false, source: 'none' };
}

function verifyCurrentPin(pin: string): boolean {
  const envPin = getEnvPin();
  if (state.adminPinHash) return verifyPinHash(pin, state.adminPinHash);
  if (envPin) return timingSafeStrEq(pin, envPin);
  return false;
}

// Ephemeral in-memory session tokens
const sessions = new Map<string, number>();

function issueToken(): string {
  const tok = crypto.randomBytes(32).toString('base64url');
  sessions.set(tok, Date.now() + TOKEN_TTL_MS);
  return tok;
}

function verifyToken(token: string): boolean {
  const exp = sessions.get(token);
  if (!exp) return false;
  if (Date.now() > exp) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match || !verifyToken(match[1])) {
    res.status(401).json({ detail: 'Silakan masuk dengan PIN terlebih dahulu' });
    return;
  }
  next();
}

function checkOverlayKey(key: string): boolean {
  if (!key || !state.settings.overlay_key) return false;
  return timingSafeStrEq(key, state.settings.overlay_key);
}

// Simple rate limiting
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();
const publicHits = new Map<string, number[]>();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function checkPublicRate(req: Request, res: Response, next: NextFunction) {
  const ip = getClientIp(req);
  const nowMs = Date.now();
  const recent = (publicHits.get(ip) || []).filter((t) => nowMs - t < 60_000);
  if (recent.length >= 25) {
    res.status(429).json({ detail: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
    return;
  }
  recent.push(nowMs);
  publicHits.set(ip, recent);
  next();
}

// ---------------- SSE real-time broadcast ----------------
const sseClients = new Set<Response>();
function broadcast(event: string, data: Record<string, unknown> = {}) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

// ---------------- Helpers ----------------
function sanitizeHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_RE.test(value.trim()) ? value.trim().toUpperCase() : fallback;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanMessage(raw: string): string {
  let msg = String(raw || '').trim().slice(0, state.settings.message.max_length);
  const blocked = state.settings.message.blocked_words || [];
  for (const w of blocked) {
    const word = w.trim();
    if (!word) continue;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    msg = msg.replace(new RegExp(escaped, 'gi'), '****');
  }
  return msg;
}

function nextUniqueCode(): number {
  state.uniqueSeq = (state.uniqueSeq % 50) + 1;
  persist();
  return state.uniqueSeq;
}

function wibDate(iso: string): Date {
  return new Date(Date.parse(iso) + 7 * 3600 * 1000);
}

function monthKeyWib(iso: string): string {
  const d = wibDate(iso);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function startOfTodayWibUtcMs(): number {
  const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
  const startWib = Date.UTC(nowWib.getUTCFullYear(), nowWib.getUTCMonth(), nowWib.getUTCDate());
  return startWib - 7 * 3600 * 1000;
}

function getBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL.startsWith('http')) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}`;
}

function sniffMedia(buf: Buffer): { kind: 'image' | 'audio'; mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // GIF
  if (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a') {
    return { kind: 'image', mime: 'image/gif', ext: '.gif' };
  }
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { kind: 'image', mime: 'image/png', ext: '.png' };
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg', ext: '.jpg' };
  }
  // WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { kind: 'image', mime: 'image/webp', ext: '.webp' };
  }
  // WAV
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') {
    return { kind: 'audio', mime: 'audio/wav', ext: '.wav' };
  }
  // OGG
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
    return { kind: 'audio', mime: 'audio/ogg', ext: '.ogg' };
  }
  // MP3 (ID3 or frame sync)
  if (buf.subarray(0, 3).toString('ascii') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return { kind: 'audio', mime: 'audio/mpeg', ext: '.mp3' };
  }
  // M4A / MP4 audio
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { kind: 'audio', mime: 'audio/mp4', ext: '.m4a' };
  }
  return null;
}

function getGoalCurrent(): number {
  const startMs = Date.parse(state.settings.goal_started_at || '1970-01-01T00:00:00Z');
  return state.tips
    .filter((t) => t.status === 'approved' && !t.is_test && Date.parse(t.approved_at || t.created_at) >= startMs)
    .reduce((acc, t) => acc + t.amount, 0);
}

const webhookHits = new Map<string, number[]>();

function checkWebhookRate(req: Request, res: Response, next: NextFunction) {
  const ip = getClientIp(req);
  const nowMs = Date.now();
  const recent = (webhookHits.get(ip) || []).filter((t) => nowMs - t < 60_000);
  if (recent.length >= 60) {
    res.status(429).json({ detail: 'Terlalu banyak webhook. Coba lagi sebentar.' });
    return;
  }
  recent.push(nowMs);
  webhookHits.set(ip, recent);
  next();
}

const GOPAY_MERCHANT_PACKAGES = new Set([
  'com.gojek.gopaymerchant',
  'com.gojek.merchant',
  'com.gopay.merchant',
]);

function isGoPayMerchantPackage(pkg: string): boolean {
  const norm = pkg.trim().toLowerCase();
  if (!norm) return true; // allow when NotifyHook template omits package field
  if (GOPAY_MERCHANT_PACKAGES.has(norm)) return true;
  const compact = norm.replace(/[\s._-]+/g, '');
  return (
    compact.includes('gopaymerchant') ||
    compact.includes('gopaybisnis') ||
    compact.includes('gojekmerchant') ||
    compact.includes('gobiz')
  );
}

function parseIdrNumber(raw: string): number | null {
  let s = raw.trim().replace(/\s+/g, '');
  if (!s) return null;
  // Strip trailing decimal cents like ,00 or .00
  s = s.replace(/[.,]00$/, '');
  const digits = s.replace(/\D/g, '');
  if (!digits) return null;
  const val = Number(digits);
  if (!Number.isFinite(val) || val < 100 || val > 100_000_000) return null;
  return Math.round(val);
}

function extractPaymentAmount(title: string, text: string, explicitAmount: unknown): number | null {
  if (explicitAmount !== undefined && explicitAmount !== null && explicitAmount !== '') {
    if (typeof explicitAmount === 'number' && Number.isFinite(explicitAmount)) {
      const val = Math.round(explicitAmount);
      if (val >= 100 && val <= 100_000_000) return val;
    } else if (typeof explicitAmount === 'string') {
      const parsed = parseIdrNumber(explicitAmount);
      if (parsed !== null) return parsed;
    }
  }
  const combined = `${title} ${text}`;
  // Skip obvious non-incoming notifications (OTP, promo, payout) when no payment-received cue is present
  const lower = combined.toLowerCase();
  const hasIncomingCue = /(diterima|berhasil|pembayaran|qris|masuk|dibayar|terima|lunas|paid|received|payment)/.test(lower);
  const hasRejectCue = /(gagal|ditolak|kode otp|jangan bagikan|promo|diskon|cashback|pencairan|withdrawal|tarik dana)/.test(lower);
  if (hasRejectCue && !hasIncomingCue) return null;

  const rpRegex = /(?:rp|idr)\.?\s*([0-9][0-9.,]*)/gi;
  const matches: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = rpRegex.exec(combined)) !== null) {
    const val = parseIdrNumber(m[1]);
    if (val !== null) matches.push(val);
  }
  if (matches.length > 0) return matches[0];

  // Fallback: bare formatted amount (e.g. "Pembayaran 10.001 diterima" without "Rp")
  if (hasIncomingCue) {
    const bareRegex = /\b([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,8})\b/g;
    while ((m = bareRegex.exec(combined)) !== null) {
      const val = parseIdrNumber(m[1]);
      if (val !== null) return val;
    }
  }
  return null;
}

function sanitizeDiscount(raw: unknown, fallback: DiscountConfig): DiscountConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...fallback };
  const d = raw as Record<string, unknown>;
  const discount_type: 'percent' | 'fixed' = d.discount_type === 'fixed' ? 'fixed' : 'percent';
  const scope: 'all' | 'single' | 'multiple' =
    d.scope === 'single' ? 'single' : d.scope === 'multiple' ? 'multiple' : 'all';
  const rawVal = d.value !== undefined ? Number(d.value) : fallback.value;
  const value =
    discount_type === 'percent'
      ? clampInt(rawVal, 0, 95, fallback.value)
      : clampInt(rawVal, 0, 100_000_000, fallback.value);
  const content_ids = Array.isArray(d.content_ids)
    ? Array.from(
        new Set(
          d.content_ids
            .map((id) => String(id || '').trim())
            .filter((id) => id.length > 0 && id.length <= 80 && SAFE_ID_RE.test(id)),
        ),
      ).slice(0, 100)
    : [...fallback.content_ids];
  return {
    enabled: typeof d.enabled === 'boolean' ? d.enabled : fallback.enabled,
    title: typeof d.title === 'string' ? d.title.trim().slice(0, 60) || fallback.title : fallback.title,
    description: typeof d.description === 'string' ? d.description.trim().slice(0, 140) : fallback.description,
    discount_type,
    value,
    scope,
    content_ids: scope === 'single' ? content_ids.slice(0, 1) : content_ids,
    button_label:
      typeof d.button_label === 'string'
        ? d.button_label.trim().slice(0, 28) || 'Klaim Diskon'
        : fallback.button_label || 'Klaim Diskon',
  };
}

function sanitizeAudioConfig(raw: unknown, fallback: AudioConfig): AudioConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...fallback, limits: [...fallback.limits] };
  const a = raw as Record<string, unknown>;
  const str = (key: string, fb: string, max: number) =>
    typeof a[key] === 'string' ? (a[key] as string).trim().slice(0, max) : fb;
  const limits = Array.isArray(a.limits)
    ? a.limits.map((x) => String(x || '').trim().slice(0, 120)).filter(Boolean).slice(0, 20)
    : [...fallback.limits];
  const rawDiscord = str('discord_url', fallback.discord_url, 240);
  const safeDiscord = rawDiscord && /^https?:\/\//i.test(rawDiscord) ? rawDiscord : rawDiscord ? '' : '';
  const rawEmail = str('contact_email', fallback.contact_email, 160);
  const safeEmail = rawEmail && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rawEmail) ? rawEmail : '';
  return {
    open: typeof a.open === 'boolean' ? a.open : fallback.open,
    hero_title: str('hero_title', fallback.hero_title, 60) || fallback.hero_title,
    hero_sub: str('hero_sub', fallback.hero_sub, 160),
    eta_note: str('eta_note', fallback.eta_note, 80),
    max_days_per_order: clampInt(a.max_days_per_order, 1, 14, fallback.max_days_per_order),
    raw_price_per_5: clampInt(a.raw_price_per_5, 1000, 10_000_000, fallback.raw_price_per_5),
    sfx_price_per_5: clampInt(a.sfx_price_per_5, 1000, 10_000_000, fallback.sfx_price_per_5),
    d8_price_flat: clampInt(a.d8_price_flat, 0, 10_000_000, fallback.d8_price_flat),
    s1_title: str('s1_title', fallback.s1_title, 40) || fallback.s1_title,
    s1_cap: str('s1_cap', fallback.s1_cap, 40),
    s2_title: str('s2_title', fallback.s2_title, 40) || fallback.s2_title,
    s2_cap: str('s2_cap', fallback.s2_cap, 40),
    sfw_desc: str('sfw_desc', fallback.sfw_desc, 100),
    nsfw_desc: str('nsfw_desc', fallback.nsfw_desc, 100),
    raw_desc: str('raw_desc', fallback.raw_desc, 120),
    sfx_desc: str('sfx_desc', fallback.sfx_desc, 120),
    d8_desc: str('d8_desc', fallback.d8_desc, 120),
    theme_hint: str('theme_hint', fallback.theme_hint, 180),
    rights_note: str('rights_note', fallback.rights_note, 220),
    limits,
    discord_url: safeDiscord || (rawDiscord === '' ? '' : fallback.discord_url),
    contact_email: safeEmail || (rawEmail === '' ? '' : fallback.contact_email),
  };
}

function syncAudioOrderOnTipApproved(tipId: string): boolean {
  const order = state.audioOrders.find((o) => o.tip_id === tipId);
  if (order && order.status === 'awaiting_payment') {
    order.status = 'queue';
    order.updated_at = isoNow();
    return true;
  }
  return false;
}

function computeContentPricing(
  item: ContentItem,
  discount: DiscountConfig,
): { original_price: number; discounted_price: number; discount_amount: number; has_discount: boolean } {
  const original_price = item.price;
  if (!discount.enabled || discount.value <= 0) {
    return { original_price, discounted_price: original_price, discount_amount: 0, has_discount: false };
  }
  const matches =
    discount.scope === 'all'
      ? true
      : discount.scope === 'single'
        ? discount.content_ids.length > 0 && discount.content_ids[0] === item.id
        : discount.content_ids.includes(item.id);
  if (!matches) {
    return { original_price, discounted_price: original_price, discount_amount: 0, has_discount: false };
  }
  const rawCut =
    discount.discount_type === 'percent'
      ? Math.round((original_price * Math.min(95, discount.value)) / 100)
      : Math.round(discount.value);
  const maxCut = Math.max(0, original_price - 1000);
  const discount_amount = Math.max(0, Math.min(rawCut, maxCut));
  if (discount_amount <= 0) {
    return { original_price, discounted_price: original_price, discount_amount: 0, has_discount: false };
  }
  return {
    original_price,
    discounted_price: original_price - discount_amount,
    discount_amount,
    has_discount: true,
  };
}

function sanitizeUiSound(raw: unknown, fallback: UiSoundConfig): UiSoundConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const preset = typeof o.preset === 'string' && UI_SOUND_PRESETS.has(o.preset)
    ? (o.preset as UiSoundPreset)
    : fallback.preset;
  const source: 'preset' | 'custom' = o.source === 'custom' ? 'custom' : o.source === 'preset' ? 'preset' : fallback.source;
  const sound_id =
    typeof o.sound_id === 'string' && (o.sound_id === '' || SAFE_ID_RE.test(o.sound_id))
      ? o.sound_id
      : fallback.sound_id;
  const sound_name =
    typeof o.sound_name === 'string'
      ? o.sound_name.replace(/[^\w .()-]/g, '').trim().slice(0, 80)
      : fallback.sound_name;
  const vol = Number(o.volume);
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : fallback.enabled,
    source,
    preset,
    sound_id,
    sound_name,
    volume: Number.isFinite(vol) ? Math.max(0.05, Math.min(1, vol)) : fallback.volume,
  };
}

function publicSettingsSnapshot(s: Settings) {
  return {
    ...s,
    automation: {
      enabled: s.automation.enabled,
      webhook_key: s.automation.webhook_key,
      has_hmac_secret: Boolean(s.automation.hmac_secret),
      provider: s.automation.provider,
      match_waiting: s.automation.match_waiting,
      max_age_minutes: s.automation.max_age_minutes,
      gdrive_enabled: Boolean(s.automation.gdrive_enabled),
      gdrive_script_url: s.automation.gdrive_script_url || '',
      gdrive_secret: s.automation.gdrive_secret || '',
      has_gdrive_secret: Boolean(s.automation.gdrive_secret),
      gdrive_auto_send: s.automation.gdrive_auto_send !== false,
    },
  };
}

function pushWebhookLog(entry: Omit<WebhookLog, 'id' | 'received_at'>): WebhookLog {
  const row: WebhookLog = {
    id: crypto.randomUUID(),
    received_at: isoNow(),
    ...entry,
  };
  state.webhookLogs.unshift(row);
  if (state.webhookLogs.length > 30) state.webhookLogs = state.webhookLogs.slice(0, 30);
  return row;
}

function processNotifyHookPayload(body: Record<string, unknown>, isDryTest = false): {
  status: 'matched' | 'unmatched' | 'ignored';
  note: string;
  amount: number | null;
  tip_id: string;
  tip_name: string;
  log: WebhookLog;
} {
  const cfg = state.settings.automation;
  const nestedCandidates = [body.data, body.notification, body.payload, body.event];
  const merged: Record<string, unknown> = {};
  for (const c of nestedCandidates) {
    if (c && typeof c === 'object' && !Array.isArray(c)) {
      Object.assign(merged, c as Record<string, unknown>);
    }
  }
  Object.assign(merged, body);
  const appName = String(
    merged.app ??
      merged.app_name ??
      merged.appName ??
      merged.package ??
      merged.packageName ??
      merged.package_name ??
      merged.pkg ??
      '',
  )
    .trim()
    .slice(0, 120);
  const title = String(
    merged.title ??
      merged.heading ??
      merged.bigTitle ??
      merged.notification_title ??
      merged.subtitle ??
      merged.subject ??
      '',
  )
    .trim()
    .slice(0, 160);
  const text = String(
    merged.text ??
      merged.body ??
      merged.message ??
      merged.msg ??
      merged.content ??
      merged.contentText ??
      merged.bigText ??
      merged.summaryText ??
      merged.subText ??
      merged.notification_text ??
      '',
  )
    .trim()
    .slice(0, 400);
  const explicitAmount = merged.amount ?? merged.nominal ?? merged.total ?? merged.value;

  if (!isDryTest && !cfg.enabled) {
    const log = pushWebhookLog({
      app: appName,
      title,
      text,
      amount: null,
      status: 'ignored',
      note: 'Otomatisasi sedang nonaktif',
      tip_id: '',
      tip_name: '',
    });
    persist();
    broadcast('webhook');
    return { status: 'ignored', note: log.note, amount: null, tip_id: '', tip_name: '', log };
  }

  if (cfg.provider === 'gopay_merchant' && !isGoPayMerchantPackage(appName)) {
    const log = pushWebhookLog({
      app: appName,
      title,
      text,
      amount: null,
      status: 'ignored',
      note: `Aplikasi dilewati (${appName})`,
      tip_id: '',
      tip_name: '',
    });
    persist();
    broadcast('webhook');
    return { status: 'ignored', note: log.note, amount: null, tip_id: '', tip_name: '', log };
  }

  const amount = extractPaymentAmount(title, text, explicitAmount);
  if (amount === null) {
    const log = pushWebhookLog({
      app: appName,
      title,
      text,
      amount: null,
      status: 'ignored',
      note: 'Nominal pembayaran tidak terbaca',
      tip_id: '',
      tip_name: '',
    });
    persist();
    broadcast('webhook');
    return { status: 'ignored', note: log.note, amount: null, tip_id: '', tip_name: '', log };
  }

  const cutoffMs = Date.now() - cfg.max_age_minutes * 60_000;
  const candidates = state.tips
    .filter((t) => {
      if (t.is_test) return false;
      if (t.total !== amount) return false;
      const okStatus = t.status === 'pending' || (cfg.match_waiting && t.status === 'waiting');
      if (!okStatus) return false;
      return Date.parse(t.claimed_at || t.created_at) >= cutoffMs;
    })
    .sort((a, b) => {
      // Prefer pending over waiting, then newest first
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      return Date.parse(b.claimed_at || b.created_at) - Date.parse(a.claimed_at || a.created_at);
    });

  if (candidates.length === 0) {
    const log = pushWebhookLog({
      app: appName,
      title,
      text,
      amount,
      status: 'unmatched',
      note: `Tidak ada tip aktif dengan total Rp ${amount.toLocaleString('id-ID')}`,
      tip_id: '',
      tip_name: '',
    });
    persist();
    broadcast('webhook');
    return { status: 'unmatched', note: log.note, amount, tip_id: '', tip_name: '', log };
  }

  const tip = candidates[0];
  let audioChanged = false;
  if (!isDryTest) {
    tip.status = 'approved';
    tip.approved_at = isoNow();
    audioChanged = syncAudioOrderOnTipApproved(tip.id);
  }
  const log = pushWebhookLog({
    app: appName,
    title,
    text,
    amount,
    status: 'matched',
    note: isDryTest
      ? `Tes cocok dengan ${tip.name} (Rp ${tip.total.toLocaleString('id-ID')}, tidak mengubah status)`
      : `Auto-approve ${tip.name} (Rp ${tip.total.toLocaleString('id-ID')})`,
    tip_id: tip.id,
    tip_name: tip.name,
  });
  if (!isDryTest) {
    broadcast('tips');
    broadcast('alert', { id: tip.id });
    broadcast('goal');
    if (audioChanged) broadcast('audio');
    if (tip.kind === 'content') {
      void inviteBuyerToDrive(tip);
    }
  }
  broadcast('webhook');
  persist();
  return { status: 'matched', note: log.note, amount, tip_id: tip.id, tip_name: tip.name, log };
}

function verifyWebhookHmac(req: Request, rawBody: Buffer | undefined, secret: string): boolean {
  if (!secret) return true;
  const headerCandidates = [
    req.headers['x-signature'],
    req.headers['x-hub-signature-256'],
    req.headers['x-hub-signature'],
    req.headers['x-notifyhook-signature'],
    req.headers['x-webhook-signature'],
  ];
  const rawSig = headerCandidates.find((v) => typeof v === 'string' && v.trim().length > 0);
  if (typeof rawSig !== 'string' || !rawBody) return false;
  const cleaned = rawSig.trim().replace(/^sha256=/i, '').toLowerCase();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex').toLowerCase();
  return timingSafeStrEq(cleaned, expected);
}

// ---------------- Express app ----------------
const app = express();
app.disable('x-powered-by');
const captureRawBody = (req: Request, _res: Response, buf: Buffer) => {
  (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
};
app.use(express.json({ limit: '1mb', verify: captureRawBody }));
app.use(express.urlencoded({ extended: true, limit: '1mb', verify: captureRawBody }));
app.use(
  express.text({
    type: ['text/plain', 'application/octet-stream'],
    limit: '1mb',
    verify: captureRawBody,
  }),
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Health
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

// SSE stream for real-time updates
app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: {"ok":true}\n\n`);
  sseClients.add(res);
  const keep = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keep);
      sseClients.delete(res);
    }
  }, 20_000);
  req.on('close', () => {
    clearInterval(keep);
    sseClients.delete(res);
  });
});

// ---------------- Auth ----------------
app.get('/api/auth/status', (_req, res) => {
  res.json(getAuthStatus());
});

app.post('/api/auth/setup', (req, res) => {
  const status = getAuthStatus();
  if (status.configured) {
    res.status(409).json({ detail: 'PIN admin sudah diatur sebelumnya.' });
    return;
  }
  const pin = String(req.body?.pin || '').trim();
  if (!PIN_RE.test(pin)) {
    res.status(400).json({ detail: 'PIN harus 6 digit angka' });
    return;
  }
  state.adminPinHash = hashPin(pin);
  persist();
  res.json({ access_token: issueToken(), token_type: 'bearer' });
});

app.post('/api/auth/login', (req, res) => {
  const status = getAuthStatus();
  if (!status.configured) {
    res.status(409).json({ detail: 'PIN admin belum diatur. Silakan buat PIN 6 digit dulu.' });
    return;
  }
  const ip = getClientIp(req);
  const rec = loginAttempts.get(ip) || { count: 0, lockedUntil: 0 };
  if (Date.now() < rec.lockedUntil) {
    const wait = Math.ceil((rec.lockedUntil - Date.now()) / 1000);
    res.status(429).json({ detail: `Terlalu banyak percobaan. Coba lagi dalam ${wait} detik.` });
    return;
  }
  const pin = String(req.body?.pin || '').trim();
  if (!PIN_RE.test(pin) || !verifyCurrentPin(pin)) {
    rec.count += 1;
    if (rec.count >= 5) {
      rec.lockedUntil = Date.now() + 60_000;
      rec.count = 0;
    }
    loginAttempts.set(ip, rec);
    res.status(401).json({ detail: 'PIN salah' });
    return;
  }
  loginAttempts.delete(ip);
  res.json({ access_token: issueToken(), token_type: 'bearer' });
});

app.get('/api/auth/me', requireAdmin, (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/auth/change-pin', requireAdmin, (req, res) => {
  const currentPin = String(req.body?.current_pin || '').trim();
  const newPin = String(req.body?.new_pin || '').trim();
  if (!PIN_RE.test(currentPin) || !PIN_RE.test(newPin)) {
    res.status(400).json({ detail: 'PIN harus 6 digit angka' });
    return;
  }
  if (!verifyCurrentPin(currentPin)) {
    res.status(401).json({ detail: 'PIN lama salah' });
    return;
  }
  state.adminPinHash = hashPin(newPin);
  persist();
  res.json({ ok: true });
});

// ---------------- Admin ----------------
app.get('/api/admin/links', requireAdmin, (req, res) => {
  const base = getBaseUrl(req);
  const k = encodeURIComponent(state.settings.overlay_key);
  res.json({
    base,
    tip_url: `${base}/tip`,
    content_url: `${base}/konten`,
    alert_url: `${base}/alert?k=${k}`,
    goal_url: `${base}/goal?k=${k}`,
    qr_url: `${base}/qr?k=${k}`,
    is_preview: false,
  });
});

app.get('/api/admin/settings', requireAdmin, (_req, res) => {
  res.json(publicSettingsSnapshot(state.settings));
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const body = req.body || {};
  const s = state.settings;

  if (typeof body.creator_name === 'string') {
    const trimmed = body.creator_name.trim().slice(0, 40);
    if (!trimmed) {
      res.status(400).json({ detail: 'Nama creator tidak boleh kosong' });
      return;
    }
    s.creator_name = trimmed;
  }
  if (typeof body.greeting === 'string') {
    s.greeting = body.greeting.trim().slice(0, 160);
  }
  if (body.min_amount !== undefined) {
    s.min_amount = clampInt(body.min_amount, 1000, 100_000_000, s.min_amount);
  }
  if (Array.isArray(body.presets)) {
    const list = body.presets
      .map((n: unknown) => Math.round(Number(n)))
      .filter((n: number) => Number.isFinite(n) && n >= 1000 && n <= 100_000_000)
      .slice(0, 8);
    if (list.length > 0) s.presets = list;
  }

  if (body.alert && typeof body.alert === 'object') {
    const a = body.alert;
    const prev = s.alert;
    const entryAnim: AnimEntry = ['pop', 'slide', 'fade'].includes(a.animation) ? a.animation : prev.animation;
    const idleAnim: IdleAnim = ['none', 'float', 'pulse', 'shake', 'wiggle', 'bounce', 'glow', 'swing'].includes(a.idle_anim)
      ? a.idle_anim
      : prev.idle_anim;
    const alignH: AlignH = ['left', 'center', 'right'].includes(a.align_h) ? a.align_h : prev.align_h;
    const alignV: AlignV = ['top', 'center', 'bottom'].includes(a.align_v) ? a.align_v : prev.align_v;
    const soundPreset: SoundPreset = SOUND_PRESETS.has(a.sound_preset) ? a.sound_preset : prev.sound_preset;
    const vol = Number(a.volume);
    s.alert = {
      template: typeof a.template === 'string' ? a.template.slice(0, 160) : prev.template,
      show_message: typeof a.show_message === 'boolean' ? a.show_message : prev.show_message,
      min_amount: clampInt(a.min_amount, 0, 100_000_000, prev.min_amount),
      duration: clampInt(a.duration, 2, 30, prev.duration),
      sound: typeof a.sound === 'boolean' ? a.sound : prev.sound,
      volume: Number.isFinite(vol) ? Math.max(0.05, Math.min(1, vol)) : prev.volume,
      bg_from: sanitizeHex(a.bg_from, prev.bg_from),
      bg_to: sanitizeHex(a.bg_to, prev.bg_to),
      text_color: sanitizeHex(a.text_color, prev.text_color),
      accent_color: sanitizeHex(a.accent_color, prev.accent_color),
      radius: clampInt(a.radius, 0, 48, prev.radius),
      animation: entryAnim,
      idle_anim: idleAnim,
      align_h: alignH,
      align_v: alignV,
      show_bg: typeof a.show_bg === 'boolean' ? a.show_bg : prev.show_bg,
      image_id: typeof a.image_id === 'string' && (a.image_id === '' || SAFE_ID_RE.test(a.image_id)) ? a.image_id : prev.image_id,
      image_size: clampInt(a.image_size, 60, 600, prev.image_size),
      sound_source: a.sound_source === 'custom' ? 'custom' : a.sound_source === 'preset' ? 'preset' : prev.sound_source,
      sound_preset: soundPreset,
      sound_id: typeof a.sound_id === 'string' && (a.sound_id === '' || SAFE_ID_RE.test(a.sound_id)) ? a.sound_id : prev.sound_id,
    };
  }

  if (body.goal && typeof body.goal === 'object') {
    const g = body.goal;
    const prev = s.goal;
    const target = clampInt(g.target, 1000, 1_000_000_000, prev.target);
    const milestones: Milestone[] = Array.isArray(g.milestones)
      ? g.milestones
          .map((m: Record<string, unknown>) => ({
            amount: clampInt(m?.amount, 1, 1_000_000_000, 0),
            label: typeof m?.label === 'string' ? m.label.trim().slice(0, 40) : '',
          }))
          .filter((m: Milestone) => m.amount > 0 && m.amount < target)
          .sort((a: Milestone, b: Milestone) => a.amount - b.amount)
          .slice(0, 8)
      : prev.milestones;
    s.goal = {
      title: typeof g.title === 'string' ? g.title.trim().slice(0, 80) || prev.title : prev.title,
      target,
      bg_from: sanitizeHex(g.bg_from, prev.bg_from),
      bg_to: sanitizeHex(g.bg_to, prev.bg_to),
      bar_from: sanitizeHex(g.bar_from, prev.bar_from),
      bar_to: sanitizeHex(g.bar_to, prev.bar_to),
      text_color: sanitizeHex(g.text_color, prev.text_color),
      show_percent: typeof g.show_percent === 'boolean' ? g.show_percent : prev.show_percent,
      radius: clampInt(g.radius, 0, 48, prev.radius),
      milestones,
      celebrate: typeof g.celebrate === 'boolean' ? g.celebrate : prev.celebrate,
      sound: typeof g.sound === 'boolean' ? g.sound : prev.sound,
      align_h: ['left', 'center', 'right'].includes(g.align_h) ? g.align_h : prev.align_h,
      align_v: ['top', 'center', 'bottom'].includes(g.align_v) ? g.align_v : prev.align_v,
    };
  }

  if (body.qr && typeof body.qr === 'object') {
    const q = body.qr;
    const prev = s.qr;
    s.qr = {
      title: typeof q.title === 'string' ? q.title.trim().slice(0, 40) : prev.title,
      subtitle: typeof q.subtitle === 'string' ? q.subtitle.trim().slice(0, 60) : prev.subtitle,
      bg_from: sanitizeHex(q.bg_from, prev.bg_from),
      bg_to: sanitizeHex(q.bg_to, prev.bg_to),
      text_color: sanitizeHex(q.text_color, prev.text_color),
      qr_dark: sanitizeHex(q.qr_dark, prev.qr_dark),
      qr_light: sanitizeHex(q.qr_light, prev.qr_light),
      size: clampInt(q.size, 100, 600, prev.size),
      radius: clampInt(q.radius, 0, 48, prev.radius),
      show_link: typeof q.show_link === 'boolean' ? q.show_link : prev.show_link,
      float_anim: typeof q.float_anim === 'boolean' ? q.float_anim : prev.float_anim,
      align_h: ['left', 'center', 'right'].includes(q.align_h) ? q.align_h : prev.align_h,
      align_v: ['top', 'center', 'bottom'].includes(q.align_v) ? q.align_v : prev.align_v,
    };
  }

  if (body.message && typeof body.message === 'object') {
    const m = body.message;
    const prev = s.message;
    s.message = {
      enabled: typeof m.enabled === 'boolean' ? m.enabled : prev.enabled,
      label: typeof m.label === 'string' ? m.label.trim().slice(0, 40) || 'Pesan' : prev.label,
      placeholder: typeof m.placeholder === 'string' ? m.placeholder.trim().slice(0, 80) : prev.placeholder,
      max_length: clampInt(m.max_length, 20, 300, prev.max_length),
      min_amount: clampInt(m.min_amount, 0, 100_000_000, prev.min_amount),
      blocked_words: Array.isArray(m.blocked_words)
        ? m.blocked_words.map((w: unknown) => String(w || '').trim()).filter(Boolean).slice(0, 100)
        : prev.blocked_words,
    };
  }

  if (body.discount && typeof body.discount === 'object') {
    s.discount = sanitizeDiscount(body.discount, s.discount);
    broadcast('contents');
  }

  if (body.ui_sound && typeof body.ui_sound === 'object') {
    s.ui_sound = sanitizeUiSound(body.ui_sound, s.ui_sound);
  }

  persist();
  broadcast('settings');
  res.json(publicSettingsSnapshot(s));
});

app.post('/api/admin/qris', requireAdmin, upload.single('image'), async (req, res) => {
  try {
    if (!req.file?.buffer) {
      res.status(400).json({ detail: 'Pilih file gambar QRIS terlebih dahulu' });
      return;
    }
    const payload = await decodeQrisImage(req.file.buffer);
    const info = validateQris(payload);
    state.settings.qris_payload = payload.replace(/\r|\n/g, '').trim();
    state.settings.qris_merchant = info.merchant_name || 'QRIS Aktif';
    persist();
    broadcast('settings');
    res.json(state.settings);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal membaca QRIS';
    res.status(400).json({ detail: msg });
  }
});

app.post('/api/admin/qris/text', requireAdmin, (req, res) => {
  try {
    const raw = String(req.body?.payload || '').replace(/\r|\n/g, '').trim();
    if (!raw) {
      res.status(400).json({ detail: 'Tempel kode QRIS dulu' });
      return;
    }
    const info = validateQris(raw);
    state.settings.qris_payload = raw;
    state.settings.qris_merchant = info.merchant_name || 'QRIS Aktif';
    persist();
    broadcast('settings');
    res.json(state.settings);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Kode QRIS tidak valid';
    res.status(400).json({ detail: msg });
  }
});

app.post('/api/admin/overlay/rotate-key', requireAdmin, (_req, res) => {
  state.settings.overlay_key = crypto.randomBytes(6).toString('base64url');
  persist();
  broadcast('settings');
  res.json(publicSettingsSnapshot(state.settings));
});

// ---------------- NotifyHook / GoPay Merchant Automation ----------------
function buildAutomationPayload(req: Request) {
  const cfg = state.settings.automation;
  const base = getBaseUrl(req);
  const webhook_url = `${base}/api/webhook/notifyhook?k=${encodeURIComponent(cfg.webhook_key)}`;
  return {
    automation: {
      enabled: cfg.enabled,
      webhook_key: cfg.webhook_key,
      has_hmac_secret: Boolean(cfg.hmac_secret),
      provider: cfg.provider,
      match_waiting: cfg.match_waiting,
      max_age_minutes: cfg.max_age_minutes,
    },
    webhook_url,
    logs: state.webhookLogs,
  };
}

app.get('/api/admin/automation', requireAdmin, (req, res) => {
  res.json(buildAutomationPayload(req));
});

app.put('/api/admin/automation', requireAdmin, (req, res) => {
  const body = req.body || {};
  const cfg = state.settings.automation;
  if (typeof body.enabled === 'boolean') cfg.enabled = body.enabled;
  if (body.provider === 'gopay_merchant' || body.provider === 'any') cfg.provider = body.provider;
  if (typeof body.match_waiting === 'boolean') cfg.match_waiting = body.match_waiting;
  if (body.max_age_minutes !== undefined) {
    cfg.max_age_minutes = clampInt(body.max_age_minutes, 5, 1440, cfg.max_age_minutes);
  }
  if (body.clear_hmac_secret === true) {
    cfg.hmac_secret = '';
  } else if (typeof body.hmac_secret === 'string' && body.hmac_secret.trim().length > 0) {
    cfg.hmac_secret = body.hmac_secret.trim().slice(0, 200);
  }
  persist();
  broadcast('settings');
  broadcast('webhook');
  res.json(buildAutomationPayload(req));
});

app.post('/api/admin/automation/rotate-key', requireAdmin, (req, res) => {
  state.settings.automation.webhook_key = crypto.randomBytes(12).toString('base64url');
  persist();
  broadcast('settings');
  broadcast('webhook');
  res.json(buildAutomationPayload(req));
});

app.post('/api/admin/automation/clear-logs', requireAdmin, (req, res) => {
  state.webhookLogs = [];
  persist();
  broadcast('webhook');
  res.json(buildAutomationPayload(req));
});

app.post('/api/admin/automation/test', requireAdmin, (req, res) => {
  const body = req.body || {};
  const sample = {
    app: typeof body.app === 'string' ? body.app : 'com.gojek.gopaymerchant',
    title: typeof body.title === 'string' ? body.title : 'Pembayaran QRIS diterima',
    text: typeof body.text === 'string' ? body.text : 'Pembayaran sebesar Rp 10.001 berhasil diterima di GoPay Merchant',
  };
  const result = processNotifyHookPayload(sample, true);
  res.json({
    ok: true,
    result: {
      status: result.status,
      note: result.note,
      amount: result.amount,
      tip_id: result.tip_id,
      tip_name: result.tip_name,
    },
    ...buildAutomationPayload(req),
  });
});

// ---------------- Google Drive Auto-Invite (Apps Script) ----------------
const APPS_SCRIPT_PATH_RE = /^\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;
const SAFE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const gdriveInFlight = new Set<string>();

function isValidAppsScriptUrl(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s || s.length > 300) return false;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return false;
    if (u.hostname !== 'script.google.com') return false;
    if (u.port !== '') return false;
    if (u.username || u.password) return false;
    if (u.search !== '' || u.hash !== '') return false;
    return APPS_SCRIPT_PATH_RE.test(u.pathname);
  } catch {
    return false;
  }
}

function isAllowedAppsScriptRedirect(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    if (u.port !== '' || u.username || u.password) return false;
    return u.hostname === 'script.googleusercontent.com' || u.hostname === 'script.google.com';
  } catch {
    return false;
  }
}

function extractDriveId(raw: string): { id: string; isFolder: boolean } | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const folderMatch = s.match(/\/folders\/([A-Za-z0-9_-]{10,120})/);
  if (folderMatch) return { id: folderMatch[1], isFolder: true };
  const fileMatch = s.match(/\/d\/([A-Za-z0-9_-]{10,120})/);
  if (fileMatch) return { id: fileMatch[1], isFolder: false };
  const idQuery = s.match(/[?&]id=([A-Za-z0-9_-]{10,120})/);
  if (idQuery) return { id: idQuery[1], isFolder: false };
  if (/^[A-Za-z0-9_-]{20,120}$/.test(s)) return { id: s, isFolder: false };
  return null;
}

function buildGDrivePayload() {
  const cfg = state.settings.automation;
  const url = cfg.gdrive_script_url || '';
  return {
    gdrive_enabled: Boolean(cfg.gdrive_enabled),
    gdrive_script_url: url,
    gdrive_secret: cfg.gdrive_secret || '',
    has_gdrive_secret: Boolean(cfg.gdrive_secret),
    gdrive_auto_send: cfg.gdrive_auto_send !== false,
    url_valid: url ? isValidAppsScriptUrl(url) : false,
  };
}

async function callAppsScript(
  scriptUrl: string,
  payload: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }> {
  if (!isValidAppsScriptUrl(scriptUrl)) {
    return {
      ok: false,
      error: 'URL Web App tidak valid. Harus https://script.google.com/macros/s/.../exec',
    };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    let currentUrl = scriptUrl;
    let method: 'POST' | 'GET' = 'POST';
    let body: string | undefined = JSON.stringify(payload);
    let res: globalThis.Response | null = null;

    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(currentUrl, {
        method,
        headers:
          method === 'POST'
            ? { 'Content-Type': 'application/json', Accept: 'application/json' }
            : { Accept: 'application/json' },
        body,
        redirect: 'manual',
        signal: ac.signal,
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location') || '';
        const nextUrl = new URL(loc, currentUrl).toString();
        if (!isAllowedAppsScriptRedirect(nextUrl)) {
          return { ok: false, error: 'Redirect Apps Script menuju domain tidak diizinkan.' };
        }
        currentUrl = nextUrl;
        // Apps Script redirects POST to GET on script.googleusercontent.com/macros/echo
        method = 'GET';
        body = undefined;
        continue;
      }
      break;
    }

    if (!res) {
      return { ok: false, error: 'Tidak ada respons dari Google Apps Script.' };
    }
    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed.startsWith('{')) {
      if (trimmed.includes('accounts.google.com') || trimmed.includes('<html') || trimmed.includes('<!DOCTYPE')) {
        return {
          ok: false,
          error:
            'Apps Script mengembalikan halaman login/HTML. Pastikan Deploy → Who has access diatur ke "Anyone" lalu gunakan URL /exec.',
        };
      }
      return {
        ok: false,
        error: `Respons Apps Script tidak valid (HTTP ${res.status}).`,
      };
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      return { ok: false, error: 'Respons JSON dari Apps Script rusak.' };
    }
    if (!res.ok || parsed.ok !== true) {
      const msg = typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error.trim().slice(0, 220)
        : `Apps Script menolak permintaan (HTTP ${res.status}).`;
      return { ok: false, data: parsed, error: msg };
    }
    return { ok: true, data: parsed };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: 'Koneksi ke Apps Script timeout (15 detik). Coba lagi.' };
    }
    return { ok: false, error: 'Gagal menghubungi Google Apps Script. Cek URL & koneksi internet.' };
  } finally {
    clearTimeout(timer);
  }
}

async function inviteBuyerToDrive(
  tip: Tip,
  opts: { force?: boolean; manual?: boolean } = {},
): Promise<{ status: 'sent' | 'failed' | 'skipped'; error?: string; already_shared?: boolean }> {
  const cfg = state.settings.automation;
  const isManual = Boolean(opts.manual);

  if (tip.kind !== 'content') {
    return { status: 'skipped', error: 'Bukan transaksi konten digital.' };
  }
  if (!isManual && (!cfg.gdrive_enabled || cfg.gdrive_auto_send === false)) {
    return { status: 'skipped' };
  }
  if (!cfg.gdrive_script_url || !isValidAppsScriptUrl(cfg.gdrive_script_url)) {
    if (isManual) {
      return { status: 'failed', error: 'URL Google Apps Script belum dipasang atau tidak valid.' };
    }
    return { status: 'skipped' };
  }
  if (!cfg.gdrive_secret || cfg.gdrive_secret.length < 12) {
    if (isManual) {
      return { status: 'failed', error: 'Secret key Apps Script belum siap.' };
    }
    return { status: 'skipped' };
  }
  if (tip.gdrive_status === 'sent' && !opts.force) {
    return { status: 'sent' };
  }
  if (gdriveInFlight.has(tip.id)) {
    return { status: 'skipped', error: 'Undangan sedang dikirim, tunggu sebentar.' };
  }

  const buyerEmail = String(tip.email || '').trim().toLowerCase();
  if (!buyerEmail || buyerEmail.length > 200 || !SAFE_EMAIL_RE.test(buyerEmail)) {
    tip.gdrive_status = 'failed';
    tip.gdrive_error = 'Email pembeli tidak valid.';
    persist();
    broadcast('tips');
    return { status: 'failed', error: tip.gdrive_error };
  }

  const content = state.contents.find((c) => c.id === tip.content_id);
  const parsedDrive = extractDriveId(content?.drive_link || '');
  if (!content || !parsedDrive) {
    tip.gdrive_status = 'failed';
    tip.gdrive_error = 'Link Google Drive konten belum diisi atau formatnya tidak dikenali.';
    persist();
    broadcast('tips');
    return { status: 'failed', error: tip.gdrive_error };
  }

  gdriveInFlight.add(tip.id);
  try {
    const res = await callAppsScript(cfg.gdrive_script_url, {
      action: 'invite',
      secret: cfg.gdrive_secret,
      email: buyerEmail,
      file_id: parsedDrive.id,
      is_folder: parsedDrive.isFolder,
      title: tip.content_title || content.title || 'Konten Eksklusif',
      buyer_name: tip.name || 'Supporter',
      tip_id: tip.id,
    });
    if (res.ok) {
      tip.gdrive_status = 'sent';
      tip.gdrive_sent_at = isoNow();
      tip.gdrive_error = '';
      persist();
      broadcast('tips');
      return { status: 'sent', already_shared: Boolean(res.data?.already_shared) };
    }
    tip.gdrive_status = 'failed';
    tip.gdrive_error = (res.error || 'Gagal mengirim akses Google Drive.').slice(0, 220);
    persist();
    broadcast('tips');
    return { status: 'failed', error: tip.gdrive_error };
  } finally {
    gdriveInFlight.delete(tip.id);
  }
}

app.get('/api/admin/gdrive', requireAdmin, (_req, res) => {
  res.json(buildGDrivePayload());
});

app.put('/api/admin/gdrive', requireAdmin, (req, res) => {
  const body = req.body || {};
  const cfg = state.settings.automation;
  if (typeof body.gdrive_script_url === 'string') {
    const nextUrl = body.gdrive_script_url.trim();
    if (nextUrl && !isValidAppsScriptUrl(nextUrl)) {
      res.status(400).json({
        detail:
          'URL harus berformat https://script.google.com/macros/s/.../exec tanpa parameter tambahan.',
      });
      return;
    }
    cfg.gdrive_script_url = nextUrl;
  }
  if (typeof body.gdrive_auto_send === 'boolean') {
    cfg.gdrive_auto_send = body.gdrive_auto_send;
  }
  if (typeof body.gdrive_enabled === 'boolean') {
    if (body.gdrive_enabled && !isValidAppsScriptUrl(cfg.gdrive_script_url)) {
      res.status(400).json({
        detail: 'Isi dan simpan URL Web App Apps Script yang valid dulu sebelum mengaktifkan.',
      });
      return;
    }
    cfg.gdrive_enabled = body.gdrive_enabled;
  }
  persist();
  broadcast('settings');
  res.json(buildGDrivePayload());
});

app.post('/api/admin/gdrive/rotate-secret', requireAdmin, (_req, res) => {
  state.settings.automation.gdrive_secret = crypto.randomBytes(16).toString('base64url');
  persist();
  broadcast('settings');
  res.json(buildGDrivePayload());
});

app.post('/api/admin/gdrive/test', requireAdmin, async (req, res) => {
  const cfg = state.settings.automation;
  const candidateUrl =
    typeof req.body?.gdrive_script_url === 'string' && req.body.gdrive_script_url.trim()
      ? req.body.gdrive_script_url.trim()
      : cfg.gdrive_script_url;
  if (!isValidAppsScriptUrl(candidateUrl)) {
    res.status(400).json({
      detail: 'URL harus berformat https://script.google.com/macros/s/.../exec',
    });
    return;
  }
  const result = await callAppsScript(candidateUrl, {
    action: 'ping',
    secret: cfg.gdrive_secret,
  });
  if (!result.ok) {
    res.status(502).json({
      ok: false,
      detail: result.error || 'Tes koneksi Apps Script gagal.',
    });
    return;
  }
  res.json({
    ok: true,
    message:
      typeof result.data?.message === 'string'
        ? result.data.message
        : 'Terhubung ke Google Apps Script & siap mengundang pembeli!',
  });
});

app.post('/api/admin/tips/:id/invite-drive', requireAdmin, async (req, res) => {
  const tip = state.tips.find((t) => t.id === req.params.id);
  if (!tip) {
    res.status(404).json({ detail: 'Transaksi tidak ditemukan' });
    return;
  }
  if (tip.kind !== 'content') {
    res.status(400).json({ detail: 'Transaksi ini bukan pembelian konten digital.' });
    return;
  }
  if (tip.status !== 'approved') {
    res.status(400).json({ detail: 'Setujui pembayaran dulu sebelum mengirim akses Google Drive.' });
    return;
  }
  const force = Boolean(req.body?.force);
  const result = await inviteBuyerToDrive(tip, { force, manual: true });
  if (result.status === 'failed') {
    res.status(502).json({ ok: false, detail: result.error || 'Gagal mengirim akses Drive.', tip });
    return;
  }
  res.json({
    ok: true,
    status: result.status,
    already_shared: Boolean(result.already_shared),
    tip,
  });
});

app.get('/api/webhook/notifyhook', checkWebhookRate, (req, res) => {
  const cfg = state.settings.automation;
  const providedKey = String(req.query.k || req.query.key || req.headers['x-webhook-key'] || '').trim();
  if (!providedKey || !timingSafeStrEq(providedKey, cfg.webhook_key)) {
    res.status(403).json({ ok: false, detail: 'Webhook key tidak valid' });
    return;
  }
  res.json({
    ok: true,
    enabled: cfg.enabled,
    method: 'POST',
    detail: 'Endpoint aktif. Kirim notifikasi memakai method POST JSON.',
  });
});

app.post('/api/webhook/notifyhook', checkWebhookRate, (req, res) => {
  const cfg = state.settings.automation;
  const providedKey = String(req.query.k || req.query.key || req.headers['x-webhook-key'] || '').trim();
  if (!providedKey || !timingSafeStrEq(providedKey, cfg.webhook_key)) {
    pushWebhookLog({
      app: '',
      title: 'Key tidak valid',
      text: providedKey
        ? `Request masuk dengan key berbeda (${providedKey.slice(0, 4)}…)`
        : 'Request masuk tanpa parameter ?k=',
      amount: null,
      status: 'error',
      note: 'URL webhook tidak cocok — salin ulang URL dari Pengaturan',
      tip_id: '',
      tip_name: '',
    });
    persist();
    broadcast('webhook');
    res.status(403).json({ ok: false, detail: 'Webhook key tidak valid' });
    return;
  }
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!verifyWebhookHmac(req, rawBody, cfg.hmac_secret)) {
    pushWebhookLog({
      app: '',
      title: 'Signature tidak valid',
      text: 'Permintaan ditolak karena HMAC SHA-256 tidak cocok',
      amount: null,
      status: 'error',
      note: 'HMAC tidak valid',
      tip_id: '',
      tip_name: '',
    });
    persist();
    broadcast('webhook');
    res.status(401).json({ ok: false, detail: 'Signature HMAC tidak valid' });
    return;
  }
  let body: Record<string, unknown> = {};
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      } else {
        body = { text: req.body.trim() };
      }
    } catch {
      body = { text: req.body.trim() };
    }
  } else if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    body = req.body as Record<string, unknown>;
  }
  // Allow query-param fallback when NotifyHook sends empty body
  if (Object.keys(body).length === 0) {
    const q = req.query as Record<string, unknown>;
    for (const key of ['app', 'package', 'title', 'text', 'body', 'message', 'amount', 'nominal']) {
      if (q[key] !== undefined) body[key] = q[key];
    }
  }
  const result = processNotifyHookPayload(body, false);
  res.json({
    ok: true,
    status: result.status,
    amount: result.amount,
    note: result.note,
    tip_id: result.tip_id || undefined,
  });
});

// ---------------- Backup & Restore ----------------
app.get('/api/admin/cloud-state', requireAdmin, (_req, res) => {
  res.json({
    cloudSyncedAt: state.cloudSyncedAt || '',
    localModifiedAt: state.localModifiedAt || '',
    tipCount: state.tips.length,
    contentCount: state.contents.length,
  });
});

app.post('/api/admin/cloud-state/synced', requireAdmin, (req, res) => {
  const rawTs = typeof req.body?.syncedAt === 'string' ? req.body.syncedAt.trim() : '';
  const ts = rawTs && !Number.isNaN(Date.parse(rawTs)) ? new Date(rawTs).toISOString() : isoNow();
  state.cloudSyncedAt = ts;
  if (req.body?.clearDirty) {
    state.localModifiedAt = '';
  }
  persistClean();
  res.json({ ok: true, cloudSyncedAt: state.cloudSyncedAt, localModifiedAt: state.localModifiedAt || '' });
});

app.get('/api/admin/backup', requireAdmin, (_req, res) => {
  res.json({
    version: 1,
    exported_at: isoNow(),
    cloudSyncedAt: state.cloudSyncedAt || '',
    localModifiedAt: state.localModifiedAt || '',
    uniqueSeq: state.uniqueSeq,
    settings: publicSettingsSnapshot(state.settings),
    tips: state.tips,
    contents: state.contents,
    audioOrders: state.audioOrders,
    audioConsults: state.audioConsults,
    testimonials: state.testimonials,
  });
});

app.post('/api/admin/backup/restore', requireAdmin, (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ detail: 'Format file backup tidak valid' });
    return;
  }
  const b = body as Record<string, unknown>;
  const def = defaultSettings();
  const s = state.settings;

  if (b.settings && typeof b.settings === 'object' && !Array.isArray(b.settings)) {
    const incoming = b.settings as Partial<Settings> & {
      automation?: Partial<AutomationConfig>;
    };
    const prevHmac = s.automation.hmac_secret;
    const prevAutoKey = s.automation.webhook_key;
    const prevGdriveSecret = s.automation.gdrive_secret;
    const prevGdriveUrl = s.automation.gdrive_script_url;
    const prevOverlayKey = s.overlay_key;

    if (typeof incoming.creator_name === 'string' && incoming.creator_name.trim()) {
      s.creator_name = incoming.creator_name.trim().slice(0, 40);
    }
    if (typeof incoming.greeting === 'string') {
      s.greeting = incoming.greeting.trim().slice(0, 160);
    }
    if (incoming.min_amount !== undefined) {
      s.min_amount = clampInt(incoming.min_amount, 1000, 100_000_000, s.min_amount);
    }
    if (Array.isArray(incoming.presets)) {
      const list = incoming.presets
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1000 && n <= 100_000_000)
        .slice(0, 8);
      if (list.length > 0) s.presets = list;
    }
    if (typeof incoming.qris_payload === 'string') {
      s.qris_payload = incoming.qris_payload.replace(/\r|\n/g, '').trim().slice(0, 1024);
    }
    if (typeof incoming.qris_merchant === 'string') {
      s.qris_merchant = incoming.qris_merchant.trim().slice(0, 80);
    }
    if (typeof incoming.overlay_key === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(incoming.overlay_key)) {
      s.overlay_key = incoming.overlay_key;
    } else {
      s.overlay_key = prevOverlayKey;
    }
    if (typeof incoming.goal_started_at === 'string' && !Number.isNaN(Date.parse(incoming.goal_started_at))) {
      s.goal_started_at = incoming.goal_started_at;
    }
    if (incoming.alert && typeof incoming.alert === 'object') {
      const a = incoming.alert;
      s.alert = {
        ...def.alert,
        ...s.alert,
        template: typeof a.template === 'string' ? a.template.slice(0, 160) : s.alert.template,
        show_message: typeof a.show_message === 'boolean' ? a.show_message : s.alert.show_message,
        min_amount: clampInt(a.min_amount, 0, 100_000_000, s.alert.min_amount),
        duration: clampInt(a.duration, 2, 30, s.alert.duration),
        sound: typeof a.sound === 'boolean' ? a.sound : s.alert.sound,
        volume: Number.isFinite(Number(a.volume)) ? Math.max(0.05, Math.min(1, Number(a.volume))) : s.alert.volume,
        bg_from: sanitizeHex(a.bg_from, s.alert.bg_from),
        bg_to: sanitizeHex(a.bg_to, s.alert.bg_to),
        text_color: sanitizeHex(a.text_color, s.alert.text_color),
        accent_color: sanitizeHex(a.accent_color, s.alert.accent_color),
        radius: clampInt(a.radius, 0, 48, s.alert.radius),
        animation: ['pop', 'slide', 'fade'].includes(a.animation) ? a.animation : s.alert.animation,
        idle_anim: ['none', 'float', 'pulse', 'shake', 'wiggle', 'bounce', 'glow', 'swing'].includes(a.idle_anim)
          ? a.idle_anim
          : s.alert.idle_anim,
        align_h: ['left', 'center', 'right'].includes(a.align_h) ? a.align_h : s.alert.align_h,
        align_v: ['top', 'center', 'bottom'].includes(a.align_v) ? a.align_v : s.alert.align_v,
        show_bg: typeof a.show_bg === 'boolean' ? a.show_bg : s.alert.show_bg,
        image_id: typeof a.image_id === 'string' && (a.image_id === '' || SAFE_ID_RE.test(a.image_id)) ? a.image_id : s.alert.image_id,
        image_size: clampInt(a.image_size, 60, 600, s.alert.image_size),
        sound_source: a.sound_source === 'custom' ? 'custom' : 'preset',
        sound_preset: SOUND_PRESETS.has(a.sound_preset) ? a.sound_preset : s.alert.sound_preset,
        sound_id: typeof a.sound_id === 'string' && (a.sound_id === '' || SAFE_ID_RE.test(a.sound_id)) ? a.sound_id : s.alert.sound_id,
      };
    }
    if (incoming.goal && typeof incoming.goal === 'object') {
      const g = incoming.goal;
      const target = clampInt(g.target, 1000, 1_000_000_000, s.goal.target);
      s.goal = {
        ...def.goal,
        ...s.goal,
        title: typeof g.title === 'string' ? g.title.trim().slice(0, 80) || s.goal.title : s.goal.title,
        target,
        bg_from: sanitizeHex(g.bg_from, s.goal.bg_from),
        bg_to: sanitizeHex(g.bg_to, s.goal.bg_to),
        bar_from: sanitizeHex(g.bar_from, s.goal.bar_from),
        bar_to: sanitizeHex(g.bar_to, s.goal.bar_to),
        text_color: sanitizeHex(g.text_color, s.goal.text_color),
        show_percent: typeof g.show_percent === 'boolean' ? g.show_percent : s.goal.show_percent,
        radius: clampInt(g.radius, 0, 48, s.goal.radius),
        milestones: Array.isArray(g.milestones)
          ? g.milestones
              .map((m) => ({
                amount: clampInt(m?.amount, 1, 1_000_000_000, 0),
                label: typeof m?.label === 'string' ? m.label.trim().slice(0, 40) : '',
              }))
              .filter((m) => m.amount > 0 && m.amount < target)
              .sort((x, y) => x.amount - y.amount)
              .slice(0, 8)
          : s.goal.milestones,
        celebrate: typeof g.celebrate === 'boolean' ? g.celebrate : s.goal.celebrate,
        sound: typeof g.sound === 'boolean' ? g.sound : s.goal.sound,
        align_h: ['left', 'center', 'right'].includes(g.align_h) ? g.align_h : s.goal.align_h,
        align_v: ['top', 'center', 'bottom'].includes(g.align_v) ? g.align_v : s.goal.align_v,
      };
    }
    if (incoming.qr && typeof incoming.qr === 'object') {
      const q = incoming.qr;
      s.qr = {
        ...def.qr,
        ...s.qr,
        title: typeof q.title === 'string' ? q.title.trim().slice(0, 40) : s.qr.title,
        subtitle: typeof q.subtitle === 'string' ? q.subtitle.trim().slice(0, 60) : s.qr.subtitle,
        bg_from: sanitizeHex(q.bg_from, s.qr.bg_from),
        bg_to: sanitizeHex(q.bg_to, s.qr.bg_to),
        text_color: sanitizeHex(q.text_color, s.qr.text_color),
        qr_dark: sanitizeHex(q.qr_dark, s.qr.qr_dark),
        qr_light: sanitizeHex(q.qr_light, s.qr.qr_light),
        size: clampInt(q.size, 100, 600, s.qr.size),
        radius: clampInt(q.radius, 0, 48, s.qr.radius),
        show_link: typeof q.show_link === 'boolean' ? q.show_link : s.qr.show_link,
        float_anim: typeof q.float_anim === 'boolean' ? q.float_anim : s.qr.float_anim,
        align_h: ['left', 'center', 'right'].includes(q.align_h) ? q.align_h : s.qr.align_h,
        align_v: ['top', 'center', 'bottom'].includes(q.align_v) ? q.align_v : s.qr.align_v,
      };
    }
    if (incoming.message && typeof incoming.message === 'object') {
      const m = incoming.message;
      s.message = {
        ...def.message,
        ...s.message,
        enabled: typeof m.enabled === 'boolean' ? m.enabled : s.message.enabled,
        label: typeof m.label === 'string' ? m.label.trim().slice(0, 40) || 'Pesan' : s.message.label,
        placeholder: typeof m.placeholder === 'string' ? m.placeholder.trim().slice(0, 80) : s.message.placeholder,
        max_length: clampInt(m.max_length, 20, 300, s.message.max_length),
        min_amount: clampInt(m.min_amount, 0, 100_000_000, s.message.min_amount),
        blocked_words: Array.isArray(m.blocked_words)
          ? m.blocked_words.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 100)
          : s.message.blocked_words,
      };
    }
    if (incoming.automation && typeof incoming.automation === 'object') {
      const au = incoming.automation;
      const incomingGdriveUrl =
        typeof au.gdrive_script_url === 'string' ? au.gdrive_script_url.trim() : '';
      const validGdriveUrl = isValidAppsScriptUrl(incomingGdriveUrl)
        ? incomingGdriveUrl
        : isValidAppsScriptUrl(prevGdriveUrl)
          ? prevGdriveUrl
          : isValidAppsScriptUrl(DEFAULT_GDRIVE_SCRIPT_URL)
            ? DEFAULT_GDRIVE_SCRIPT_URL
            : '';
      const incomingHasValidUrl = isValidAppsScriptUrl(incomingGdriveUrl);
      s.automation = {
        enabled: typeof au.enabled === 'boolean' ? au.enabled : s.automation.enabled,
        webhook_key:
          typeof au.webhook_key === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(au.webhook_key)
            ? au.webhook_key
            : prevAutoKey,
        hmac_secret: prevHmac, // never overwrite server-side secret from exported JSON
        provider: au.provider === 'any' ? 'any' : 'gopay_merchant',
        match_waiting: typeof au.match_waiting === 'boolean' ? au.match_waiting : s.automation.match_waiting,
        max_age_minutes: clampInt(au.max_age_minutes, 5, 1440, s.automation.max_age_minutes),
        gdrive_enabled: incomingHasValidUrl
          ? typeof au.gdrive_enabled === 'boolean'
            ? au.gdrive_enabled
            : s.automation.gdrive_enabled
          : isValidAppsScriptUrl(validGdriveUrl)
            ? Boolean(s.automation.gdrive_enabled || DEFAULT_GDRIVE_ENABLED)
            : false,
        gdrive_script_url: validGdriveUrl,
        gdrive_secret:
          typeof au.gdrive_secret === 'string' && /^[A-Za-z0-9_-]{12,128}$/.test(au.gdrive_secret)
            ? au.gdrive_secret
            : prevGdriveSecret || def.automation.gdrive_secret,
        gdrive_auto_send:
          typeof au.gdrive_auto_send === 'boolean' ? au.gdrive_auto_send : s.automation.gdrive_auto_send,
      };
    }
    if (incoming.discount && typeof incoming.discount === 'object') {
      s.discount = sanitizeDiscount(incoming.discount, s.discount);
    }
    if (incoming.audio && typeof incoming.audio === 'object') {
      s.audio = sanitizeAudioConfig(incoming.audio, s.audio);
    }
    if (incoming.ui_sound && typeof incoming.ui_sound === 'object') {
      s.ui_sound = sanitizeUiSound(incoming.ui_sound, s.ui_sound);
    }
  }

  if (typeof b.uniqueSeq === 'number' && Number.isFinite(b.uniqueSeq) && b.uniqueSeq >= 0) {
    state.uniqueSeq = Math.floor(b.uniqueSeq);
  }

  if (Array.isArray(b.tips)) {
    const validTips: Tip[] = [];
    for (const raw of b.tips.slice(0, 2000)) {
      if (!raw || typeof raw !== 'object') continue;
      const t = raw as Partial<Tip>;
      const status = t.status === 'waiting' || t.status === 'pending' || t.status === 'approved' || t.status === 'rejected'
        ? t.status
        : null;
      const amount = Math.round(Number(t.amount));
      if (!status || !Number.isFinite(amount) || amount < 0 || !t.created_at || Number.isNaN(Date.parse(String(t.created_at)))) {
        continue;
      }
      validTips.push({
        id: typeof t.id === 'string' && t.id.trim() ? t.id.trim().slice(0, 80) : crypto.randomUUID(),
        name: typeof t.name === 'string' ? t.name.slice(0, 60) : 'Anonim',
        amount,
        unique_code: clampInt(t.unique_code, 0, 9999, 0),
        total: clampInt(t.total, 0, 1_000_000_000, amount),
        message: typeof t.message === 'string' ? t.message.slice(0, 400) : '',
        status,
        is_test: Boolean(t.is_test),
        kind: t.kind === 'content' ? 'content' : t.kind === 'audio' ? 'audio' : 'tip',
        content_id: typeof t.content_id === 'string' ? t.content_id.slice(0, 80) : '',
        content_title: typeof t.content_title === 'string' ? t.content_title.slice(0, 120) : '',
        email: typeof t.email === 'string' ? t.email.slice(0, 160) : '',
        created_at: String(t.created_at),
        claimed_at: typeof t.claimed_at === 'string' ? t.claimed_at : null,
        approved_at: typeof t.approved_at === 'string' ? t.approved_at : null,
        gdrive_status:
          t.gdrive_status === 'sent' || t.gdrive_status === 'failed' || t.gdrive_status === 'skipped'
            ? t.gdrive_status
            : undefined,
        gdrive_sent_at: typeof t.gdrive_sent_at === 'string' ? t.gdrive_sent_at : null,
        gdrive_error: typeof t.gdrive_error === 'string' ? t.gdrive_error.slice(0, 300) : undefined,
      });
    }
    state.tips = validTips;
  }

  if (Array.isArray(b.contents)) {
    const prevById = new Map(state.contents.map((c) => [c.id, c]));
    const validContents: ContentItem[] = [];
    for (const raw of b.contents.slice(0, 200)) {
      if (!raw || typeof raw !== 'object') continue;
      const c = raw as Partial<ContentItem>;
      if (typeof c.title !== 'string' || !c.title.trim()) continue;
      const cid = typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 80) : crypto.randomUUID();
      const tid =
        typeof c.thumbnail_id === 'string' && (c.thumbnail_id === '' || SAFE_ID_RE.test(c.thumbnail_id))
          ? c.thumbnail_id
          : '';
      let thumbData = sanitizeThumbData(c.thumbnail_data);
      if (!thumbData && tid && !hasMediaFile(tid, state.media)) {
        const prevThumb = sanitizeThumbData(prevById.get(cid)?.thumbnail_data);
        thumbData = prevThumb || lookupSeedThumbnail(cid, tid);
      }
      validContents.push({
        id: cid,
        thumbnail_id: tid,
        thumbnail_data: thumbData,
        title: c.title.trim().slice(0, 100),
        caption: typeof c.caption === 'string' ? c.caption.slice(0, 180) : '',
        description: typeof c.description === 'string' ? c.description.slice(0, 2000) : '',
        price: clampInt(c.price, 1000, 100_000_000, 10000),
        drive_link: typeof c.drive_link === 'string' && /^https?:\/\//i.test(c.drive_link.trim()) ? c.drive_link.trim().slice(0, 500) : '',
        active: typeof c.active === 'boolean' ? c.active : true,
        created_at: typeof c.created_at === 'string' && !Number.isNaN(Date.parse(c.created_at)) ? c.created_at : isoNow(),
      });
    }
    state.contents = validContents;
  }

  if (Array.isArray(b.audioOrders)) {
    state.audioOrders = b.audioOrders.slice(0, 500) as AudioOrder[];
  }
  if (Array.isArray(b.audioConsults)) {
    state.audioConsults = b.audioConsults.slice(0, 500) as AudioConsult[];
  }
  if (Array.isArray(b.testimonials)) {
    state.testimonials = b.testimonials.slice(0, 500) as AudioTestimonial[];
  }

  const cloudTs = typeof b.cloud_synced_at === 'string' ? b.cloud_synced_at.trim() : '';
  if (cloudTs && !Number.isNaN(Date.parse(cloudTs))) {
    state.cloudSyncedAt = new Date(cloudTs).toISOString();
    state.localModifiedAt = '';
    persistClean();
  } else {
    persist();
  }
  broadcast('settings');
  broadcast('tips');
  broadcast('goal');
  broadcast('contents');
  broadcast('webhook');
  broadcast('audio');
  res.json({
    ok: true,
    tips_count: state.tips.length,
    contents_count: state.contents.length,
    cloudSyncedAt: state.cloudSyncedAt || '',
    settings: publicSettingsSnapshot(state.settings),
  });
});

app.post('/api/admin/overlay/test', requireAdmin, (_req, res) => {
  const amt = Math.max(state.settings.alert.min_amount, 25000);
  const nowStr = isoNow();
  const testTip: Tip = {
    id: crypto.randomUUID(),
    name: 'Penonton Setia',
    amount: amt,
    unique_code: 0,
    total: amt,
    message: 'Ini contoh tip alert. Semangat live-nya!',
    status: 'approved',
    is_test: true,
    kind: 'tip',
    content_id: '',
    content_title: '',
    email: '',
    created_at: nowStr,
    claimed_at: nowStr,
    approved_at: nowStr,
  };
  state.tips.unshift(testTip);
  if (state.tips.length > 2000) state.tips = state.tips.slice(0, 2000);
  persist();
  broadcast('alert', { id: testTip.id });
  res.json({ ok: true, id: testTip.id });
});

app.post('/api/admin/goal/reset', requireAdmin, (_req, res) => {
  state.settings.goal_started_at = isoNow();
  persist();
  broadcast('goal');
  res.json({ ok: true, goal_started_at: state.settings.goal_started_at });
});

app.post('/api/admin/goal/test-celebration', requireAdmin, (_req, res) => {
  state.settings.goal_test_at = isoNow();
  persist();
  broadcast('goal');
  res.json({ ok: true, goal_test_at: state.settings.goal_test_at });
});

app.get('/api/admin/tips', requireAdmin, (req, res) => {
  const status = String(req.query.status || 'pending');
  const limit = clampInt(req.query.limit, 1, 500, 100);
  const rows = state.tips
    .filter((t) => !t.is_test && (status === 'all' || t.status === status))
    .sort((a, b) => Date.parse(b.claimed_at || b.created_at) - Date.parse(a.claimed_at || a.created_at))
    .slice(0, limit);
  res.json(rows);
});

app.post('/api/admin/tips/:id/move-to-pending', requireAdmin, (req, res) => {
  const tip = state.tips.find((t) => t.id === req.params.id);
  if (!tip) {
    res.status(404).json({ detail: 'Tip tidak ditemukan' });
    return;
  }
  tip.status = 'pending';
  if (!tip.claimed_at) tip.claimed_at = isoNow();
  persist();
  broadcast('tips');
  res.json(tip);
});

app.post('/api/admin/tips/:id/approve', requireAdmin, (req, res) => {
  const tip = state.tips.find((t) => t.id === req.params.id);
  if (!tip) {
    res.status(404).json({ detail: 'Tip tidak ditemukan' });
    return;
  }
  tip.status = 'approved';
  tip.approved_at = isoNow();
  const audioChanged = syncAudioOrderOnTipApproved(tip.id);
  persist();
  broadcast('tips');
  broadcast('alert', { id: tip.id });
  broadcast('goal');
  if (audioChanged) broadcast('audio');
  if (tip.kind === 'content') {
    void inviteBuyerToDrive(tip);
  }
  res.json(tip);
});

app.post('/api/admin/tips/:id/reject', requireAdmin, (req, res) => {
  const tip = state.tips.find((t) => t.id === req.params.id);
  if (!tip) {
    res.status(404).json({ detail: 'Tip tidak ditemukan' });
    return;
  }
  tip.status = 'rejected';
  persist();
  broadcast('tips');
  res.json(tip);
});

app.delete('/api/admin/tips/:id', requireAdmin, (req, res) => {
  const idx = state.tips.findIndex((t) => t.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Tip tidak ditemukan' });
    return;
  }
  state.tips.splice(idx, 1);
  persist();
  broadcast('tips');
  broadcast('goal');
  res.json({ ok: true });
});

app.get('/api/admin/stats', requireAdmin, (_req, res) => {
  const realTips = state.tips.filter((t) => !t.is_test);
  const pending = realTips.filter((t) => t.status === 'pending').length;
  const startToday = startOfTodayWibUtcMs();
  const todayApproved = realTips.filter(
    (t) => t.status === 'approved' && Date.parse(t.approved_at || t.created_at) >= startToday
  );
  const todayTotal = todayApproved.reduce((a, t) => a + t.amount, 0);
  res.json({
    pending,
    today_total: todayTotal,
    today_count: todayApproved.length,
    goal_current: getGoalCurrent(),
    goal_target: state.settings.goal.target,
  });
});

app.get('/api/admin/history/months', requireAdmin, (_req, res) => {
  const map = new Map<string, { month: string; total: number; count: number; rejected: number }>();
  for (const t of state.tips) {
    if (t.is_test || (t.status !== 'approved' && t.status !== 'rejected')) continue;
    const mk = monthKeyWib(t.created_at);
    const row = map.get(mk) || { month: mk, total: 0, count: 0, rejected: 0 };
    if (t.status === 'approved') {
      row.total += t.amount;
      row.count += 1;
    } else {
      row.rejected += 1;
    }
    map.set(mk, row);
  }
  const list = Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  res.json(list);
});

app.get('/api/admin/history', requireAdmin, (req, res) => {
  const month = String(req.query.month || '');
  const status = req.query.status === 'rejected' ? 'rejected' : 'approved';
  const tips = state.tips
    .filter((t) => !t.is_test && t.status === status && monthKeyWib(t.created_at) === month)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const total = tips.reduce((acc, t) => acc + t.amount, 0);
  const count = tips.length;
  const average = count ? Math.round(total / count) : 0;

  let topSupporter: { name: string; total: number } | null = null;
  if (status === 'approved' && tips.length > 0) {
    const byName = new Map<string, number>();
    for (const t of tips) {
      byName.set(t.name, (byName.get(t.name) || 0) + t.amount);
    }
    for (const [name, amt] of byName.entries()) {
      if (!topSupporter || amt > topSupporter.total) {
        topSupporter = { name, total: amt };
      }
    }
  }

  res.json({ month, status, total, count, average, top_supporter: topSupporter, tips });
});

// ---------------- Media ----------------
app.post('/api/admin/media', requireAdmin, upload.single('file'), (req, res) => {
  if (!req.file?.buffer) {
    res.status(400).json({ detail: 'Pilih file terlebih dahulu' });
    return;
  }
  const info = sniffMedia(req.file.buffer);
  if (!info) {
    res.status(400).json({ detail: 'Format file tidak didukung (GIF/PNG/JPG/WEBP atau MP3/WAV/OGG/M4A).' });
    return;
  }
  if (info.kind === 'audio' && req.file.buffer.length > 5 * 1024 * 1024) {
    res.status(400).json({ detail: 'Ukuran file suara maksimal 5 MB.' });
    return;
  }
  if (info.kind === 'image' && req.file.buffer.length > 10 * 1024 * 1024) {
    res.status(400).json({ detail: 'Ukuran gambar maksimal 10 MB.' });
    return;
  }

  const id = crypto.randomBytes(12).toString('hex');
  const filename = `${id}${info.ext}`;
  const target = path.resolve(MEDIA_DIR, filename);
  if (!target.startsWith(MEDIA_DIR + path.sep)) {
    res.status(400).json({ detail: 'Path tidak valid' });
    return;
  }
  fs.writeFileSync(target, req.file.buffer);

  const safeName = (req.file.originalname || filename).replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 60) || filename;
  const item: MediaItem = {
    id,
    kind: info.kind,
    name: safeName,
    mime: info.mime,
    size: req.file.buffer.length,
    filename,
    created_at: isoNow(),
  };
  state.media.unshift(item);
  persist();
  res.json(item);
});

app.get('/api/admin/media', requireAdmin, (req, res) => {
  const kind = req.query.kind === 'audio' ? 'audio' : req.query.kind === 'image' ? 'image' : null;
  const list = state.media.filter((m) => !kind || m.kind === kind);
  res.json(list);
});

app.delete('/api/admin/media/:id', requireAdmin, (req, res) => {
  const id = req.params.id;
  const idx = state.media.findIndex((m) => m.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Media tidak ditemukan' });
    return;
  }
  const [removed] = state.media.splice(idx, 1);
  const full = path.resolve(MEDIA_DIR, removed.filename);
  if (full.startsWith(MEDIA_DIR + path.sep) && fs.existsSync(full)) {
    fs.unlinkSync(full);
  }
  if (state.settings.alert.image_id === id) state.settings.alert.image_id = '';
  if (state.settings.alert.sound_id === id) {
    state.settings.alert.sound_id = '';
    state.settings.alert.sound_source = 'preset';
  }
  if (state.settings.ui_sound?.sound_id === id) {
    state.settings.ui_sound.sound_id = '';
    state.settings.ui_sound.sound_name = '';
    state.settings.ui_sound.source = 'preset';
  }
  persist();
  res.json({ ok: true });
});

app.get('/api/media/:id', (req, res) => {
  const id = req.params.id;
  if (!SAFE_ID_RE.test(id)) {
    res.status(400).end();
    return;
  }
  const item = state.media.find((m) => m.id === id);
  if (!item) {
    res.status(404).end();
    return;
  }
  const full = path.resolve(MEDIA_DIR, item.filename);
  if (!full.startsWith(MEDIA_DIR + path.sep) || !fs.existsSync(full)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', item.mime);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(full).pipe(res);
});

// Preset sounds
app.get('/api/sounds/:name', (req, res) => {
  const base = req.params.name.replace(/\.wav$/i, '');
  if (!SOUND_PRESETS.has(base)) {
    res.status(404).end();
    return;
  }
  const file = path.resolve(SOUNDS_DIR, `${base}.wav`);
  if (!file.startsWith(SOUNDS_DIR + path.sep) || !fs.existsSync(file)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(file).pipe(res);
});

// QR generator PNG
app.get('/api/qr', async (req, res) => {
  try {
    const data = String(req.query.data || '').slice(0, 2048);
    if (!data) {
      res.status(400).json({ detail: 'data diperlukan' });
      return;
    }
    const scale = clampInt(req.query.scale, 2, 20, 10);
    const dark = sanitizeHex(req.query.dark, '#000000');
    const light = sanitizeHex(req.query.light, '#FFFFFF');
    const buf = await QRCode.toBuffer(data, {
      type: 'png',
      scale,
      margin: 2,
      color: { dark, light },
      errorCorrectionLevel: 'M',
    });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  } catch {
    res.status(500).json({ detail: 'Gagal membuat QR' });
  }
});

// ---------------- Admin Contents ----------------
app.get('/api/admin/contents', requireAdmin, (_req, res) => {
  res.json(state.contents);
});

app.post('/api/admin/contents/reorder', requireAdmin, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string') : [];
  if (!ids.length) {
    res.status(400).json({ detail: 'Daftar urutan kosong' });
    return;
  }
  const byId = new Map(state.contents.map((c) => [c.id, c]));
  const next: ContentItem[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      next.push(item);
      seen.add(id);
    }
  }
  for (const c of state.contents) {
    if (!seen.has(c.id)) next.push(c);
  }
  state.contents = next;
  persist();
  broadcast('contents');
  res.json(state.contents);
});

app.post('/api/admin/contents', requireAdmin, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 80);
  const price = clampInt(b.price, 1000, 100_000_000, 0);
  const driveLink = String(b.drive_link || '').trim().slice(0, 500);
  if (!title) {
    res.status(400).json({ detail: 'Judul wajib diisi' });
    return;
  }
  if (price < 1000) {
    res.status(400).json({ detail: 'Harga minimal Rp 1.000' });
    return;
  }
  if (!/^https?:\/\//i.test(driveLink)) {
    res.status(400).json({ detail: 'Link Google Drive harus diawali https://' });
    return;
  }
  const item: ContentItem = {
    id: crypto.randomUUID(),
    thumbnail_id: typeof b.thumbnail_id === 'string' && SAFE_ID_RE.test(b.thumbnail_id) ? b.thumbnail_id : '',
    thumbnail_data: sanitizeThumbData(b.thumbnail_data),
    title,
    caption: String(b.caption || '').trim().slice(0, 140),
    description: String(b.description || '').trim().slice(0, 2000),
    price,
    drive_link: driveLink,
    active: b.active !== false,
    created_at: isoNow(),
  };
  state.contents.unshift(item);
  persist();
  broadcast('contents');
  res.json(item);
});

app.put('/api/admin/contents/:id', requireAdmin, (req, res) => {
  const item = state.contents.find((c) => c.id === req.params.id);
  if (!item) {
    res.status(404).json({ detail: 'Konten tidak ditemukan' });
    return;
  }
  const b = req.body || {};
  if (typeof b.title === 'string' && b.title.trim()) item.title = b.title.trim().slice(0, 80);
  if (typeof b.caption === 'string') item.caption = b.caption.trim().slice(0, 140);
  if (typeof b.description === 'string') item.description = b.description.trim().slice(0, 2000);
  if (b.price !== undefined) item.price = clampInt(b.price, 1000, 100_000_000, item.price);
  if (typeof b.drive_link === 'string') {
    const dl = b.drive_link.trim().slice(0, 500);
    if (!/^https?:\/\//i.test(dl)) {
      res.status(400).json({ detail: 'Link Google Drive harus diawali https://' });
      return;
    }
    item.drive_link = dl;
  }
  if (typeof b.thumbnail_id === 'string') {
    item.thumbnail_id = b.thumbnail_id === '' || SAFE_ID_RE.test(b.thumbnail_id) ? b.thumbnail_id : item.thumbnail_id;
  }
  if (typeof b.thumbnail_data === 'string') {
    item.thumbnail_data = sanitizeThumbData(b.thumbnail_data);
  }
  if (typeof b.active === 'boolean') item.active = b.active;
  persist();
  broadcast('contents');
  res.json(item);
});

app.delete('/api/admin/contents/:id', requireAdmin, (req, res) => {
  const idx = state.contents.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Konten tidak ditemukan' });
    return;
  }
  state.contents.splice(idx, 1);
  persist();
  broadcast('contents');
  res.json({ ok: true });
});

// ---------------- Public ----------------
const PUBLIC_FS_BASE =
  'https://firestore.googleapis.com/v1/projects/knowledgeable-rope-s3x0l/databases/ai-studio-mavesqrisstreamo-6fa92076-ba0d-4e15-9d32-78be48f3f912/documents';
let lastPublicHydrateAt = 0;
let publicHydrateInFlight: Promise<void> | null = null;

function parseFsVal(v: unknown): unknown {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if ('stringValue' in o) return o.stringValue;
  if ('integerValue' in o) return Number(o.integerValue);
  if ('doubleValue' in o) return Number(o.doubleValue);
  if ('booleanValue' in o) return Boolean(o.booleanValue);
  if ('nullValue' in o) return null;
  if ('arrayValue' in o) {
    const arr = (o.arrayValue as { values?: unknown[] })?.values;
    return Array.isArray(arr) ? arr.map(parseFsVal) : [];
  }
  if ('mapValue' in o) {
    const fields = (o.mapValue as { fields?: Record<string, unknown> })?.fields;
    return parseFsObj(fields);
  }
  return null;
}

function parseFsObj(fields?: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) out[k] = parseFsVal(v);
  return out;
}

async function hydratePublicCloudIfNeeded() {
  if (applySeedThumbnails(state.contents, state.media)) {
    persistClean();
  }
  const needsQris = !state.settings.qris_payload;
  const needsContents = state.contents.length === 0;
  const needsThumbs = state.contents.some(
    (c) => !c.thumbnail_data && Boolean(c.thumbnail_id) && !hasMediaFile(c.thumbnail_id, state.media),
  );
  if (!needsQris && !needsContents && !needsThumbs) return;
  const now = Date.now();
  if (now - lastPublicHydrateAt < 30_000) return;
  if (publicHydrateInFlight) return publicHydrateInFlight;
  lastPublicHydrateAt = now;
  publicHydrateInFlight = (async () => {
    try {
      let changed = false;
      if (needsQris || state.settings.creator_name === 'Creator') {
        const profRes = await fetch(`${PUBLIC_FS_BASE}/publicProfiles/main`);
        if (profRes.ok) {
          const profJson = (await profRes.json()) as { fields?: Record<string, unknown> };
          const p = parseFsObj(profJson.fields);
          const s = state.settings;
          if (typeof p.creator_name === 'string' && p.creator_name.trim() && s.creator_name === 'Creator') {
            s.creator_name = p.creator_name.trim().slice(0, 80);
            changed = true;
          }
          if (typeof p.greeting === 'string' && s.greeting === defaultSettings().greeting) {
            s.greeting = p.greeting.slice(0, 300);
            changed = true;
          }
          if (typeof p.min_amount === 'number' && p.min_amount >= 1000 && s.min_amount === 1000) {
            s.min_amount = clampInt(p.min_amount, 1000, 100_000_000, 1000);
            changed = true;
          }
          if (Array.isArray(p.presets) && p.presets.length && s.qris_payload === '') {
            const cleanPresets = p.presets.map((n) => clampInt(n, 0, 100_000_000, 0)).filter((n) => n > 0).slice(0, 20);
            if (cleanPresets.length) {
              s.presets = cleanPresets;
              changed = true;
            }
          }
          if (typeof p.qris_payload === 'string' && p.qris_payload.startsWith('000201') && !s.qris_payload) {
            try {
              const info = validateQris(p.qris_payload);
              s.qris_payload = p.qris_payload.replace(/\r|\n/g, '').trim().slice(0, 1000);
              s.qris_merchant = (typeof p.qris_merchant === 'string' && p.qris_merchant.trim()
                ? p.qris_merchant.trim()
                : info.merchant_name || 'QRIS Aktif'
              ).slice(0, 120);
              changed = true;
            } catch {
              // Ignore malformed cloud QRIS
            }
          }
          if (p.discount && typeof p.discount === 'object') {
            s.discount = sanitizeDiscount(p.discount, s.discount);
            changed = true;
          }
          if (p.audio && typeof p.audio === 'object') {
            s.audio = sanitizeAudioConfig(p.audio, s.audio);
            changed = true;
          }
        }
      }
      if (needsContents || needsThumbs) {
        const qRes = await fetch(`${PUBLIC_FS_BASE}:runQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'publicContents' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'publicVisible' },
                  op: 'EQUAL',
                  value: { booleanValue: true },
                },
              },
              limit: 100,
            },
          }),
        });
        if (qRes.ok) {
          const rows = (await qRes.json()) as Array<{ document?: { fields?: Record<string, unknown> } }>;
          const hydrated: ContentItem[] = [];
          const cloudThumbById = new Map<string, string>();
          for (const row of Array.isArray(rows) ? rows : []) {
            if (!row?.document?.fields) continue;
            const c = parseFsObj(row.document.fields);
            if (typeof c.id !== 'string' || typeof c.title !== 'string' || !c.title.trim()) continue;
            const cid = c.id.slice(0, 80);
            const tid = typeof c.thumbnail_id === 'string' && SAFE_ID_RE.test(c.thumbnail_id) ? c.thumbnail_id : '';
            const td = sanitizeThumbData(c.thumbnail_data) || lookupSeedThumbnail(cid, tid);
            if (td) cloudThumbById.set(cid, td);
            hydrated.push({
              id: cid,
              thumbnail_id: tid,
              thumbnail_data: td,
              title: c.title.trim().slice(0, 100),
              caption: typeof c.caption === 'string' ? c.caption.slice(0, 180) : '',
              description: typeof c.description === 'string' ? c.description.slice(0, 2000) : '',
              price: clampInt(c.price, 1000, 100_000_000, 10000),
              drive_link: '',
              active: true,
              created_at: typeof c.created_at === 'string' ? c.created_at : isoNow(),
            });
          }
          if (hydrated.length > 0 && state.contents.length === 0) {
            state.contents = hydrated;
            changed = true;
          } else if (cloudThumbById.size > 0) {
            for (const item of state.contents) {
              if (!item.thumbnail_data && item.thumbnail_id && !hasMediaFile(item.thumbnail_id, state.media)) {
                const td = cloudThumbById.get(item.id);
                if (td) {
                  item.thumbnail_data = td;
                  changed = true;
                }
              }
            }
          }
        }
      }
      // Never stamp localModifiedAt during background public hydration,
      // otherwise Cloud auto-restore will mistakenly treat the server as locally dirty.
      if (changed) persistClean();
    } catch {
      // Ignore transient Firestore REST errors
    } finally {
      publicHydrateInFlight = null;
    }
  })();
  return publicHydrateInFlight;
}

app.get('/api/public/profile', async (_req, res) => {
  await hydratePublicCloudIfNeeded();
  const s = state.settings;
  res.json({
    creator_name: s.creator_name,
    greeting: s.greeting,
    min_amount: s.min_amount,
    presets: s.presets,
    qris_ready: Boolean(s.qris_payload),
    message: {
      enabled: s.message.enabled,
      label: s.message.label,
      placeholder: s.message.placeholder,
      max_length: s.message.max_length,
      min_amount: s.message.min_amount,
    },
    alert: {
      template: s.alert.template,
      show_message: s.alert.show_message,
      min_amount: s.alert.min_amount,
      bg_from: s.alert.bg_from,
      bg_to: s.alert.bg_to,
      text_color: s.alert.text_color,
      accent_color: s.alert.accent_color,
      radius: s.alert.radius,
    },
    ui_sound: {
      enabled: s.ui_sound.enabled,
      source: s.ui_sound.source,
      preset: s.ui_sound.preset,
      sound_id: s.ui_sound.sound_id,
      volume: s.ui_sound.volume,
    },
  });
});

app.get('/api/public/ui-sound', (_req, res) => {
  const u = state.settings.ui_sound;
  res.json({
    enabled: u.enabled,
    source: u.source,
    preset: u.preset,
    sound_id: u.sound_id,
    volume: u.volume,
  });
});

app.post('/api/public/tips', checkPublicRate, async (req, res) => {
  try {
    await hydratePublicCloudIfNeeded();
    const s = state.settings;
    if (!s.qris_payload) {
      res.status(400).json({ detail: 'Creator belum mengatur QRIS' });
      return;
    }
    const name = String(req.body?.name || '').trim().slice(0, 30);
    const amount = clampInt(req.body?.amount, 0, 100_000_000, 0);
    const rawMsg = s.message.enabled ? String(req.body?.message || '').trim() : '';
    if (!name) {
      res.status(400).json({ detail: 'Isi nama kamu dulu ya' });
      return;
    }
    if (amount < s.min_amount) {
      res.status(400).json({ detail: `Minimal tip Rp ${s.min_amount.toLocaleString('id-ID')}` });
      return;
    }
    if (rawMsg && amount < s.message.min_amount) {
      res.status(400).json({
        detail: `Pesan kustom hanya untuk tip minimal Rp ${s.message.min_amount.toLocaleString('id-ID')}.`,
      });
      return;
    }

    const code = nextUniqueCode();
    const total = amount + code;
    const dynamicPayload = toDynamicQris(s.qris_payload, total);
    const qrDataUrl = await QRCode.toDataURL(dynamicPayload, { width: 420, margin: 2 });
    const tip: Tip = {
      id: crypto.randomUUID(),
      name,
      amount,
      unique_code: code,
      total,
      message: rawMsg ? cleanMessage(rawMsg) : '',
      status: 'waiting',
      is_test: false,
      kind: 'tip',
      content_id: '',
      content_title: '',
      email: '',
      created_at: isoNow(),
      claimed_at: null,
      approved_at: null,
    };
    state.tips.unshift(tip);
    if (state.tips.length > 2000) state.tips = state.tips.slice(0, 2000);
    persist();
    broadcast('tips');

    const expiresAt = new Date(Date.now() + PAY_WINDOW_MIN * 60 * 1000).toISOString();
    res.json({ tip, qr: qrDataUrl, merchant: s.qris_merchant, expires_at: expiresAt });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal membuat QRIS';
    res.status(400).json({ detail: msg });
  }
});

app.post('/api/public/tips/:id/paid', checkPublicRate, (req, res) => {
  const tip = state.tips.find((t) => t.id === req.params.id);
  if (!tip) {
    res.status(404).json({ detail: 'Transaksi tidak ditemukan' });
    return;
  }
  if (tip.status === 'waiting') {
    tip.status = 'pending';
    tip.claimed_at = isoNow();
    persist();
    broadcast('tips', { newPending: true });
  }
  res.json({ id: tip.id, status: tip.status });
});

app.get('/api/public/tips/:id', (req, res) => {
  const tip = state.tips.find((t) => t.id === req.params.id);
  if (!tip) {
    res.status(404).json({ detail: 'Transaksi tidak ditemukan' });
    return;
  }
  res.json({ id: tip.id, status: tip.status });
});

app.get('/api/public/contents', async (_req, res) => {
  await hydratePublicCloudIfNeeded();
  const disc = state.settings.discount;
  const activeItems = state.contents.filter((c) => c.active);
  const list = activeItems.map(({ drive_link: _secret, ...pub }) => {
    const p = computeContentPricing({ ...pub, drive_link: '' }, disc);
    return {
      ...pub,
      original_price: p.original_price,
      discounted_price: p.discounted_price,
      discount_amount: p.discount_amount,
      has_discount: p.has_discount,
    };
  });
  const discountedItems = list.filter((c) => c.has_discount);
  const activeDiscount =
    disc.enabled && disc.value > 0 && discountedItems.length > 0
      ? {
          enabled: true,
          title: disc.title,
          description: disc.description,
          discount_type: disc.discount_type,
          value: disc.value,
          scope: disc.scope,
          button_label: disc.button_label || 'Klaim Diskon',
          target_count: discountedItems.length,
          target_ids: discountedItems.map((c) => c.id),
          target_label:
            disc.scope === 'all'
              ? 'Semua konten'
              : discountedItems.length === 1
                ? discountedItems[0].title
                : `${discountedItems.length} konten pilihan`,
        }
      : null;
  res.json({
    creator_name: state.settings.creator_name,
    qris_ready: Boolean(state.settings.qris_payload),
    discount: activeDiscount,
    contents: list,
  });
});

app.post('/api/public/contents/:id/buy', checkPublicRate, async (req, res) => {
  try {
    await hydratePublicCloudIfNeeded();
    const s = state.settings;
    if (!s.qris_payload) {
      res.status(400).json({ detail: 'Pembayaran belum tersedia' });
      return;
    }
    const item = state.contents.find((c) => c.id === req.params.id && c.active);
    if (!item) {
      res.status(404).json({ detail: 'Konten tidak ditemukan' });
      return;
    }
    const name = String(req.body?.name || '').trim().slice(0, 30);
    const email = String(req.body?.email || '').trim().slice(0, 120);
    const claimDiscount = Boolean(req.body?.claim_discount);
    if (!name) {
      res.status(400).json({ detail: 'Isi nama kamu dulu ya' });
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      res.status(400).json({ detail: 'Email tidak valid' });
      return;
    }

    const pricing = computeContentPricing(item, s.discount);
    const chargedAmount = claimDiscount && pricing.has_discount ? pricing.discounted_price : item.price;
    const appliedDiscount = claimDiscount && pricing.has_discount;
    const code = nextUniqueCode();
    const total = chargedAmount + code;
    const dynamicPayload = toDynamicQris(s.qris_payload, total);
    const qrDataUrl = await QRCode.toDataURL(dynamicPayload, { width: 420, margin: 2 });
    const tip: Tip = {
      id: crypto.randomUUID(),
      name,
      amount: chargedAmount,
      unique_code: code,
      total,
      message: appliedDiscount ? `Diskon ${s.discount.discount_type === 'percent' ? s.discount.value + '%' : 'Rp ' + pricing.discount_amount.toLocaleString('id-ID')}` : '',
      status: 'waiting',
      is_test: false,
      kind: 'content',
      content_id: item.id,
      content_title: item.title,
      email,
      created_at: isoNow(),
      claimed_at: null,
      approved_at: null,
    };
    state.tips.unshift(tip);
    if (state.tips.length > 2000) state.tips = state.tips.slice(0, 2000);
    persist();
    broadcast('tips');

    const expiresAt = new Date(Date.now() + PAY_WINDOW_MIN * 60 * 1000).toISOString();
    res.json({ tip, qr: qrDataUrl, merchant: s.qris_merchant, expires_at: expiresAt });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal membuat QRIS';
    res.status(400).json({ detail: msg });
  }
});

// ---------------- Custom Audio Public & Admin ----------------
function audioQueueStats() {
  const active = state.audioOrders.filter((o) => o.status === 'queue' || o.status === 'progress').length;
  const maxDays = clampInt(state.settings.audio.max_days_per_order, 1, 14, 3);
  const eta = new Date(Date.now() + (active + 1) * maxDays * 86400_000);
  return { active_queue: active, eta_date: eta.toISOString(), max_days_per_order: maxDays };
}

app.get('/api/public/audio', async (_req, res) => {
  await hydratePublicCloudIfNeeded();
  const q = audioQueueStats();
  res.json({
    config: state.settings.audio,
    qris_ready: Boolean(state.settings.qris_payload),
    ...q,
    testimonials: state.testimonials.filter((t) => t.visible).slice(0, 60),
  });
});

// ---------------- Public Caption Translator (Gemini + SHA-256 cache) ----------------
let geminiClient: GoogleGenAI | null = null;
let geminiKeyUsed = '';
function getGeminiClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (!geminiClient || geminiKeyUsed !== key) {
    geminiKeyUsed = key;
    geminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 20000 },
    });
  }
  return geminiClient;
}

const MAX_TRANSLATION_CACHE = 600;
let translationCache: Record<string, string> = {};
try {
  if (fs.existsSync(TRANSLATION_CACHE_FILE)) {
    const raw = JSON.parse(fs.readFileSync(TRANSLATION_CACHE_FILE, 'utf8'));
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'string' && v.trim()) translationCache[k] = v;
      }
    }
  }
} catch {
  translationCache = {};
}

function saveTranslationCache() {
  try {
    const entries = Object.entries(translationCache);
    if (entries.length > MAX_TRANSLATION_CACHE) {
      translationCache = Object.fromEntries(entries.slice(entries.length - MAX_TRANSLATION_CACHE));
    }
    fs.writeFileSync(TRANSLATION_CACHE_FILE, JSON.stringify(translationCache), 'utf8');
  } catch (err) {
    console.error('[translate] cache save failed:', err instanceof Error ? err.message : err);
  }
}

function trHash(text: string): string {
  return 'en:' + crypto.createHash('sha256').update(text).digest('hex').slice(0, 20);
}

function collectPublicTranslatableTexts(): string[] {
  const s = state.settings;
  const set = new Set<string>();
  const add = (val: unknown) => {
    if (typeof val !== 'string') return;
    const t = val.trim();
    if (!t || t.length > 2000) return;
    if (!/[a-zA-Z]/.test(t)) return;
    set.add(t);
  };

  add(s.greeting);
  add(s.message?.label);
  add(s.message?.placeholder);
  add(s.alert?.template);

  const disc = s.discount;
  const activeItems = state.contents.filter((c) => c.active);
  if (disc && disc.enabled) {
    add(disc.title);
    add(disc.description);
    add(disc.button_label);
    const discCount = activeItems.filter((c) => computeContentPricing(c, disc).has_discount).length;
    if (discCount > 0) {
      if (disc.scope === 'all') add('Semua konten');
      else if (discCount > 1) add(`${discCount} konten pilihan`);
    }
  }

  for (const c of activeItems) {
    add(c.title);
    add(c.caption);
    add(c.description);
  }

  const a = s.audio;
  if (a) {
    add(a.hero_title);
    add(a.hero_sub);
    add(a.eta_note);
    add(a.s1_title);
    add(a.s1_cap);
    add(a.s2_title);
    add(a.s2_cap);
    add(a.sfw_desc);
    add(a.nsfw_desc);
    add(a.raw_desc);
    add(a.sfx_desc);
    add(a.d8_desc);
    add(a.theme_hint);
    add(a.rights_note);
    if (Array.isArray(a.limits)) {
      for (const lim of a.limits) add(lim);
    }
  }

  for (const t of state.testimonials.filter((x) => x.visible).slice(0, 60)) {
    add(t.message);
  }

  return Array.from(set);
}

let translateInFlight: Promise<{ partial: boolean; error?: string }> | null = null;
const TRANSLATE_BATCH_SIZE = 40;

async function translateBatchWithGemini(ai: GoogleGenAI, batch: string[]): Promise<Record<string, string>> {
  const payload = batch.map((text, idx) => ({ id: String(idx), text }));
  const attempt = async () => {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      generation_config: { thinking_level: 'minimal' },
      system_instruction:
        'You translate creator hub, tipping, exclusive content storefront, and custom audio commission captions from Indonesian into natural, concise English. Preserve emojis, brand names, proper nouns, prices (Rp), Discord usernames, email addresses, punctuation, line breaks, and placeholders like {name}, {amount}, {message}. If a string is already in natural English (e.g., "Support Me", "Custom Audio", "SFW"), keep it unchanged. Do not add quotes or commentary.',
      input: JSON.stringify(payload),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  en: { type: 'string' },
                },
                required: ['id', 'en'],
              },
            },
          },
          required: ['items'],
        },
      },
    });
    const raw = (interaction.output_text || '').trim();
    if (!raw) throw new Error('Empty translation output');
    const parsed = JSON.parse(raw) as { items?: Array<{ id?: string; en?: string }> };
    const out: Record<string, string> = {};
    if (Array.isArray(parsed.items)) {
      for (const it of parsed.items) {
        const idx = Number(it?.id);
        if (Number.isInteger(idx) && idx >= 0 && idx < batch.length && typeof it?.en === 'string') {
          const cleaned = it.en.trim();
          if (cleaned) out[batch[idx]] = cleaned;
        }
      }
    }
    return out;
  };

  try {
    return await attempt();
  } catch (err) {
    await new Promise((r) => setTimeout(r, 800));
    try {
      return await attempt();
    } catch {
      throw err;
    }
  }
}

async function ensureEnglishTranslations(texts: string[]): Promise<{ partial: boolean; error?: string }> {
  const missing = texts.filter((t) => !translationCache[trHash(t)]);
  if (!missing.length) return { partial: false };

  const ai = getGeminiClient();
  if (!ai) {
    return { partial: true, error: 'Translator belum dikonfigurasi (GEMINI_API_KEY tidak tersedia).' };
  }

  if (translateInFlight) {
    return translateInFlight;
  }

  translateInFlight = (async () => {
    let partial = false;
    let lastError: string | undefined;
    try {
      let changed = false;
      for (let i = 0; i < missing.length; i += TRANSLATE_BATCH_SIZE) {
        const batch = missing.slice(i, i + TRANSLATE_BATCH_SIZE);
        try {
          const translated = await translateBatchWithGemini(ai, batch);
          for (const [src, en] of Object.entries(translated)) {
            translationCache[trHash(src)] = en;
            changed = true;
          }
          if (Object.keys(translated).length < batch.length) partial = true;
        } catch (err) {
          partial = true;
          lastError = err instanceof Error ? err.message : 'Gagal menerjemahkan';
          console.error('[translate] batch error:', lastError);
        }
      }
      if (changed) saveTranslationCache();
    } finally {
      translateInFlight = null;
    }
    return lastError ? { partial, error: lastError } : { partial };
  })();

  return translateInFlight;
}

app.get('/api/public/translations', async (req, res) => {
  await hydratePublicCloudIfNeeded();
  const lang = String(req.query.lang || 'id').toLowerCase();
  if (lang !== 'en') {
    res.json({ lang: 'id', map: {} });
    return;
  }
  const texts = collectPublicTranslatableTexts();
  const status = await ensureEnglishTranslations(texts);
  const map: Record<string, string> = {};
  for (const t of texts) {
    const en = translationCache[trHash(t)];
    if (en) map[t] = en;
  }
  res.json({
    lang: 'en',
    map,
    ...(status.partial ? { partial: true } : {}),
    ...(status.error ? { error: status.error } : {}),
  });
});

app.post('/api/public/audio/orders', checkPublicRate, async (req, res) => {
  try {
    await hydratePublicCloudIfNeeded();
    const s = state.settings;
    const cfg = s.audio;
    if (!cfg.open) {
      res.status(400).json({ detail: 'Order custom audio sedang ditutup sementara' });
      return;
    }
    if (!s.qris_payload) {
      res.status(400).json({ detail: 'Pembayaran QRIS belum diatur creator' });
      return;
    }
    const body = req.body || {};
    const rating: 'SFW' | 'NSFW' = body.rating === 'NSFW' ? 'NSFW' : 'SFW';
    const pkg: 'raw' | 'sfx' = body.pkg === 'sfx' ? 'sfx' : 'raw';
    const rawMins = clampInt(body.minutes, 5, 60, 5);
    const minutes = Math.max(5, Math.min(60, Math.round(rawMins / 5) * 5));
    const is_8d = Boolean(body.is_8d);
    const format: 'MP3' | 'WAV' = body.format === 'WAV' ? 'WAV' : 'MP3';
    const style: 'improv' | 'script' = body.style === 'script' ? 'script' : 'improv';
    const name = String(body.name || '').trim().slice(0, 40) || 'Tanpa nama';
    const theme = String(body.theme || '').trim().slice(0, 140);
    const script = String(body.script || '').trim().slice(0, 4000);
    const avoid = String(body.avoid || '').trim().slice(0, 600);
    const channel: 'discord' | 'email' = body.channel === 'email' ? 'email' : 'discord';
    const contact = String(body.contact || '').trim().slice(0, 120);

    if (!theme) {
      res.status(400).json({ detail: 'Tulis theme dulu' });
      return;
    }
    if (!script) {
      res.status(400).json({ detail: style === 'script' ? 'Tempel script dulu' : 'Isi brief singkat dulu' });
      return;
    }
    if (!contact) {
      res.status(400).json({ detail: channel === 'email' ? 'Isi email kamu' : 'Isi username Discord kamu' });
      return;
    }
    if (channel === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact)) {
      res.status(400).json({ detail: 'Email tidak valid' });
      return;
    }
    if (rating === 'NSFW' && !body.age_confirmed) {
      res.status(400).json({ detail: 'Konfirmasi usia 18+ wajib dicentang untuk order NSFW' });
      return;
    }
    if (!body.tos_accepted) {
      res.status(400).json({ detail: 'Centang persetujuan batasan & syarat dulu' });
      return;
    }

    const blocks = minutes / 5;
    const base = (pkg === 'sfx' ? cfg.sfx_price_per_5 : cfg.raw_price_per_5) * blocks;
    const amount = base + (is_8d ? cfg.d8_price_flat : 0);
    const pkg_label = pkg === 'sfx' ? 'Full SFX' : 'Raw Audio';
    const code = nextUniqueCode();
    const total = amount + code;
    const dynamicPayload = toDynamicQris(s.qris_payload, total);
    const qrDataUrl = await QRCode.toDataURL(dynamicPayload, { width: 420, margin: 2 });
    const nowStr = isoNow();
    const tipId = crypto.randomUUID();
    const orderId = crypto.randomUUID();

    const tip: Tip = {
      id: tipId,
      name: name.slice(0, 30),
      amount,
      unique_code: code,
      total,
      message: `${rating} · ${pkg_label} · ${minutes}m${is_8d ? ' · 8D' : ''}`,
      status: 'waiting',
      is_test: false,
      kind: 'audio',
      content_id: orderId,
      content_title: `Custom Audio · ${pkg_label} (${minutes}m)`,
      email: channel === 'email' ? contact : '',
      created_at: nowStr,
      claimed_at: null,
      approved_at: null,
    };

    const order: AudioOrder = {
      id: orderId,
      tip_id: tipId,
      rating,
      name,
      pkg,
      pkg_label,
      minutes,
      is_8d,
      format,
      style,
      theme,
      script,
      avoid,
      channel,
      contact,
      total,
      status: 'awaiting_payment',
      drive_link: '',
      created_at: nowStr,
      updated_at: nowStr,
    };

    state.tips.unshift(tip);
    if (state.tips.length > 2000) state.tips = state.tips.slice(0, 2000);
    state.audioOrders.unshift(order);
    if (state.audioOrders.length > 500) state.audioOrders = state.audioOrders.slice(0, 500);
    persist();
    broadcast('tips');
    broadcast('audio');

    const expiresAt = new Date(Date.now() + PAY_WINDOW_MIN * 60 * 1000).toISOString();
    res.json({ order: { id: order.id, status: order.status, total }, tip, qr: qrDataUrl, merchant: s.qris_merchant, expires_at: expiresAt });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal membuat pesanan';
    res.status(400).json({ detail: msg });
  }
});

app.post('/api/public/audio/consults', checkPublicRate, (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim().slice(0, 40);
  const contact = String(body.contact || '').trim().slice(0, 120);
  const budget = String(body.budget || '').trim().slice(0, 80);
  const note = String(body.note || '').trim().slice(0, 1000);
  if (!name || !contact || !note) {
    res.status(400).json({ detail: 'Lengkapi nama, kontak, dan pesan dulu' });
    return;
  }
  const c: AudioConsult = {
    id: crypto.randomUUID(),
    name,
    contact,
    budget,
    note,
    deal_price: null,
    deal_note: '',
    created_at: isoNow(),
  };
  state.audioConsults.unshift(c);
  if (state.audioConsults.length > 300) state.audioConsults = state.audioConsults.slice(0, 300);
  persist();
  broadcast('audio');
  res.json({ ok: true, id: c.id });
});

app.post('/api/public/audio/testimonials', checkPublicRate, (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim().slice(0, 28) || 'Anonim';
  const rating = clampInt(body.rating, 1, 5, 5);
  const message = String(body.message || '').trim().slice(0, 240);
  if (!message) {
    res.status(400).json({ detail: 'Tulis testimoni dulu' });
    return;
  }
  const t: AudioTestimonial = {
    id: crypto.randomUUID(),
    name,
    rating,
    message,
    visible: true,
    created_at: isoNow(),
  };
  state.testimonials.unshift(t);
  if (state.testimonials.length > 200) state.testimonials = state.testimonials.slice(0, 200);
  persist();
  broadcast('audio');
  res.json(t);
});

app.get('/api/public/audio/deals/:id', (req, res) => {
  const c = state.audioConsults.find((x) => x.id === req.params.id && x.deal_price && x.deal_price >= 1000);
  if (!c) {
    res.status(404).json({ detail: 'Link kesepakatan tidak ditemukan' });
    return;
  }
  res.json({
    id: c.id,
    name: c.name,
    deal_price: c.deal_price,
    deal_note: c.deal_note || c.budget || 'Custom Audio',
    qris_ready: Boolean(state.settings.qris_payload),
  });
});

app.post('/api/public/audio/deals/:id/pay', checkPublicRate, async (req, res) => {
  try {
    const s = state.settings;
    if (!s.qris_payload) {
      res.status(400).json({ detail: 'Pembayaran QRIS belum diatur creator' });
      return;
    }
    const c = state.audioConsults.find((x) => x.id === req.params.id && x.deal_price && x.deal_price >= 1000);
    if (!c || !c.deal_price) {
      res.status(404).json({ detail: 'Link kesepakatan tidak ditemukan' });
      return;
    }
    const code = nextUniqueCode();
    const total = c.deal_price + code;
    const dynamicPayload = toDynamicQris(s.qris_payload, total);
    const qrDataUrl = await QRCode.toDataURL(dynamicPayload, { width: 420, margin: 2 });
    const nowStr = isoNow();
    const tipId = crypto.randomUUID();
    const orderId = crypto.randomUUID();
    const isEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.contact);

    const tip: Tip = {
      id: tipId,
      name: c.name.slice(0, 30),
      amount: c.deal_price,
      unique_code: code,
      total,
      message: 'Deal Custom Audio',
      status: 'waiting',
      is_test: false,
      kind: 'audio',
      content_id: orderId,
      content_title: `Custom Audio · Deal`,
      email: isEmail ? c.contact : '',
      created_at: nowStr,
      claimed_at: null,
      approved_at: null,
    };
    const order: AudioOrder = {
      id: orderId,
      tip_id: tipId,
      rating: 'SFW',
      name: c.name,
      pkg: 'sfx',
      pkg_label: 'Deal Konsul',
      minutes: 5,
      is_8d: false,
      format: 'MP3',
      style: 'improv',
      theme: c.deal_note || c.budget || 'Kesepakatan konsul',
      script: c.note,
      avoid: '',
      channel: isEmail ? 'email' : 'discord',
      contact: c.contact,
      total,
      status: 'awaiting_payment',
      drive_link: '',
      created_at: nowStr,
      updated_at: nowStr,
    };
    state.tips.unshift(tip);
    state.audioOrders.unshift(order);
    persist();
    broadcast('tips');
    broadcast('audio');
    const expiresAt = new Date(Date.now() + PAY_WINDOW_MIN * 60 * 1000).toISOString();
    res.json({ order: { id: order.id, status: order.status, total }, tip, qr: qrDataUrl, merchant: s.qris_merchant, expires_at: expiresAt });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal membuat QRIS';
    res.status(400).json({ detail: msg });
  }
});

app.get('/api/admin/audio', requireAdmin, (_req, res) => {
  res.json({
    config: state.settings.audio,
    orders: state.audioOrders,
    consults: state.audioConsults,
    testimonials: state.testimonials,
  });
});

app.put('/api/admin/audio/config', requireAdmin, (req, res) => {
  state.settings.audio = sanitizeAudioConfig(req.body, state.settings.audio);
  persist();
  broadcast('audio');
  res.json(state.settings.audio);
});

app.post('/api/admin/audio/orders/:id/status', requireAdmin, (req, res) => {
  const order = state.audioOrders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ detail: 'Order tidak ditemukan' });
    return;
  }
  const st = req.body?.status;
  if (st === 'queue' || st === 'progress' || st === 'done' || st === 'awaiting_payment') {
    order.status = st;
  }
  if (typeof req.body?.drive_link === 'string') {
    const dl = req.body.drive_link.trim().slice(0, 500);
    if (!dl || /^https?:\/\//i.test(dl)) order.drive_link = dl;
  }
  order.updated_at = isoNow();
  persist();
  broadcast('audio');
  res.json(order);
});

app.delete('/api/admin/audio/orders/:id', requireAdmin, (req, res) => {
  const idx = state.audioOrders.findIndex((o) => o.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Order tidak ditemukan' });
    return;
  }
  state.audioOrders.splice(idx, 1);
  persist();
  broadcast('audio');
  res.json({ ok: true });
});

app.post('/api/admin/audio/consults/:id/deal', requireAdmin, (req, res) => {
  const c = state.audioConsults.find((x) => x.id === req.params.id);
  if (!c) {
    res.status(404).json({ detail: 'Konsul tidak ditemukan' });
    return;
  }
  const price = clampInt(req.body?.deal_price, 1000, 100_000_000, 0);
  if (price < 1000) {
    res.status(400).json({ detail: 'Nominal minimal Rp 1.000' });
    return;
  }
  c.deal_price = price;
  c.deal_note = typeof req.body?.deal_note === 'string' ? req.body.deal_note.trim().slice(0, 140) : c.budget;
  persist();
  broadcast('audio');
  res.json({ consult: c, deal_url: `/tip?deal=${encodeURIComponent(c.id)}` });
});

app.delete('/api/admin/audio/consults/:id', requireAdmin, (req, res) => {
  const idx = state.audioConsults.findIndex((x) => x.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Konsul tidak ditemukan' });
    return;
  }
  state.audioConsults.splice(idx, 1);
  persist();
  broadcast('audio');
  res.json({ ok: true });
});

app.post('/api/admin/audio/testimonials/:id/toggle', requireAdmin, (req, res) => {
  const t = state.testimonials.find((x) => x.id === req.params.id);
  if (!t) {
    res.status(404).json({ detail: 'Testimoni tidak ditemukan' });
    return;
  }
  t.visible = !t.visible;
  persist();
  broadcast('audio');
  res.json(t);
});

app.delete('/api/admin/audio/testimonials/:id', requireAdmin, (req, res) => {
  const idx = state.testimonials.findIndex((x) => x.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ detail: 'Testimoni tidak ditemukan' });
    return;
  }
  state.testimonials.splice(idx, 1);
  persist();
  broadcast('audio');
  res.json({ ok: true });
});

// ---------------- Overlay Data ----------------
const getOverlayKeyParam = (req: Request) => String(req.query.k || req.query.key || '');

app.get('/api/overlay/data/alerts', (req, res) => {
  if (!checkOverlayKey(getOverlayKeyParam(req))) {
    res.status(403).json({ detail: 'Key overlay tidak valid' });
    return;
  }
  const after = String(req.query.after || '9');
  const serverTime = isoNow();
  const cfg = state.settings.alert;
  const alerts = state.tips
    .filter(
      (t) =>
        t.status === 'approved' &&
        t.kind === 'tip' &&
        t.approved_at &&
        t.approved_at > after &&
        (t.is_test || t.amount >= cfg.min_amount)
    )
    .sort((a, b) => (a.approved_at || '').localeCompare(b.approved_at || ''))
    .slice(0, 10)
    .map((t) => ({
      id: t.id,
      name: t.name,
      amount: t.amount,
      message: t.message,
      approved_at: t.approved_at,
    }));
  res.json({ server_time: serverTime, config: cfg, alerts });
});

app.get('/api/overlay/data/goal', (req, res) => {
  if (!checkOverlayKey(getOverlayKeyParam(req))) {
    res.status(403).json({ detail: 'Key overlay tidak valid' });
    return;
  }
  res.json({
    config: state.settings.goal,
    current: getGoalCurrent(),
    test_at: state.settings.goal_test_at,
  });
});

app.get('/api/overlay/data/qr', (req, res) => {
  if (!checkOverlayKey(getOverlayKeyParam(req))) {
    res.status(403).json({ detail: 'Key overlay tidak valid' });
    return;
  }
  res.json({ config: state.settings.qr });
});

// ---------------- Standalone HTML pages (short URLs + /api/* aliases) ----------------
const sendTipPage = (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(TIP_PAGE);
};
const sendContentPage = (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(CONTENT_PAGE);
};
const sendAlertPage = (req: Request, res: Response) => {
  if (!checkOverlayKey(getOverlayKeyParam(req))) {
    res.status(403).send('Key overlay tidak valid');
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(ALERT_PAGE);
};
const sendGoalPage = (req: Request, res: Response) => {
  if (!checkOverlayKey(getOverlayKeyParam(req))) {
    res.status(403).send('Key overlay tidak valid');
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(GOAL_PAGE);
};
const sendQrPage = (req: Request, res: Response) => {
  if (!checkOverlayKey(getOverlayKeyParam(req))) {
    res.status(403).send('Key overlay tidak valid');
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(QR_PAGE);
};

// Short routes
app.get('/tip', sendTipPage);
app.get('/konten', (_req: Request, res: Response) => {
  res.redirect(302, '/tip#content');
});
app.get('/alert', sendAlertPage);
app.get('/goal', sendGoalPage);
app.get('/qr', sendQrPage);
app.get('/audio-preview', (_req: Request, res: Response) => {
  res.redirect(302, '/tip#audio');
});

// Backward-compatible aliases
app.get('/api/tip', sendTipPage);
app.get('/api/konten', sendContentPage);
app.get('/api/overlay/alert', sendAlertPage);
app.get('/api/overlay/goal', sendGoalPage);
app.get('/api/overlay/qr', sendQrPage);

// ---------------- Vite / Static Serving ----------------
async function start() {
  const isProd = process.env.NODE_ENV === 'production' || fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
  if (!isProd || process.env.NODE_ENV === 'development') {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TipStream server running on http://localhost:${PORT}`);
  });
}

start();
