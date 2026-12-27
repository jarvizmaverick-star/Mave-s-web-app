import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { api } from './api';
import { CREATOR_EMAIL, OperationType, db, handleFirestoreError } from './firebase';
import type {
  AudioConsult,
  AudioOrder,
  AudioTestimonial,
  ContentItem,
  Settings,
  Tip,
} from './types';

export interface CloudMeta {
  version: number;
  uniqueSeq: number;
  tipCount: number;
  contentCount: number;
  audioOrderCount: number;
  consultCount: number;
  testimonialCount: number;
  updatedAt?: Date | null;
}

export interface LocalCloudState {
  cloudSyncedAt: string;
  localModifiedAt: string;
  tipCount: number;
  contentCount: number;
}

interface BackupPayload {
  version: number;
  exported_at: string;
  uniqueSeq: number;
  settings: Settings;
  tips: Tip[];
  contents: ContentItem[];
  audioOrders: AudioOrder[];
  audioConsults: AudioConsult[];
  testimonials: AudioTestimonial[];
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;
const SAFE_THUMB_DATA_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const clip = (v: unknown, maxLen: number): string => String(v ?? '').slice(0, maxLen);
const safeThumbData = (v: unknown): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s.length <= 200_000 && SAFE_THUMB_DATA_RE.test(s) ? s : '';
};
const safeQrisPayload = (v: unknown): string => {
  const s = typeof v === 'string' ? v.replace(/\r|\n/g, '').trim() : '';
  return s.length <= 1000 && s.startsWith('000201') ? s : '';
};
const clampInt = (v: unknown, min: number, max: number, fb = 0): number => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fb;
  return Math.max(min, Math.min(max, n));
};
const safeDocId = (id: unknown): string | null => {
  const s = String(id ?? '').trim();
  if (!s || s.length > 80 || !SAFE_ID_RE.test(s)) return null;
  return s;
};
const isAllowedUser = (user: User | null): user is User =>
  Boolean(user && user.emailVerified && user.email === CREATOR_EMAIL);

function tsToDate(ts: unknown): Date | null {
  if (!ts) return null;
  if (typeof (ts as Timestamp).toDate === 'function') {
    try {
      return (ts as Timestamp).toDate();
    } catch {
      return null;
    }
  }
  return null;
}

function stableHash(backup: BackupPayload): string {
  return JSON.stringify({
    u: backup.uniqueSeq,
    s: backup.settings,
    t: backup.tips.map((x) => [x.id, x.status, x.amount, x.approved_at]),
    c: backup.contents.map((x) => [x.id, x.title, x.price, x.active, x.drive_link, x.thumbnail_id, (x.thumbnail_data || '').length]),
    o: backup.audioOrders.map((x) => [x.id, x.status, x.drive_link, x.updated_at]),
    k: backup.audioConsults.map((x) => [x.id, x.deal_price, x.deal_note]),
    m: backup.testimonials.map((x) => [x.id, x.visible]),
  });
}

let lastPushedHash = '';
let lastKnownCounts: {
  tips: number;
  contents: number;
  audioOrders: number;
  audioConsults: number;
  testimonials: number;
} | null = null;

export function resetCloudSyncCache() {
  lastPushedHash = '';
  lastKnownCounts = null;
}

export async function getLocalCloudState(): Promise<LocalCloudState> {
  return api<LocalCloudState>('/admin/cloud-state');
}

async function markServerCloudSynced(syncedAt: string, clearDirty = false): Promise<void> {
  try {
    await api('/admin/cloud-state/synced', {
      method: 'POST',
      body: JSON.stringify({ syncedAt, clearDirty }),
    });
  } catch {
    // Non-fatal metadata update
  }
}

export async function deleteTipFromCloud(user: User | null, tipId: string): Promise<void> {
  if (!isAllowedUser(user)) return;
  const id = safeDocId(tipId);
  if (!id) return;
  const path = `users/${user.uid}/tips/${id}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'tips', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function getCloudMeta(user: User): Promise<CloudMeta | null> {
  if (!isAllowedUser(user)) return null;
  const path = `users/${user.uid}/meta/summary`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'meta', 'summary'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      version: Number(d.version || 1),
      uniqueSeq: Number(d.uniqueSeq || 0),
      tipCount: Number(d.tipCount || 0),
      contentCount: Number(d.contentCount || 0),
      audioOrderCount: Number(d.audioOrderCount || 0),
      consultCount: Number(d.consultCount || 0),
      testimonialCount: Number(d.testimonialCount || 0),
      updatedAt: tsToDate(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function looksLikeFreshLocalSettings(s: Settings, contentCount: number): boolean {
  return (
    s.creator_name === 'Creator' &&
    !s.qris_payload &&
    contentCount === 0 &&
    !s.goal.milestones.some((m) => m.label && !['Minum kopi', 'Challenge pedas', 'Main 1 jam lagi'].includes(m.label))
  );
}

async function commitOpsInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  pathForError: string,
) {
  const CHUNK = 350;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const fn of ops.slice(i, i + CHUNK)) fn(batch);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, pathForError);
    }
  }
}

export async function pushBackupToCloud(
  user: User,
  options: { force?: boolean; syncDeletes?: boolean } = {},
): Promise<{ skipped: boolean; meta: CloudMeta | null }> {
  if (!isAllowedUser(user)) {
    throw new Error(`Akun Google harus ${CREATOR_EMAIL}`);
  }
  const backup = await api<BackupPayload>('/admin/backup');
  const sig = stableHash(backup);
  if (!options.force && !options.syncDeletes && sig === lastPushedHash) {
    return { skipped: true, meta: null };
  }

  const uid = user.uid;
  const nowTs = serverTimestamp();
  const s = backup.settings;

  // Enforce strict key/size/type constraints matching firestore.rules
  const presets = Array.isArray(s.presets)
    ? s.presets
        .map((n) => clampInt(n, 0, 100_000_000, 0))
        .filter((n) => n > 0)
        .slice(0, 20)
    : [];

  const uiSound = s.ui_sound
    ? {
        enabled: Boolean(s.ui_sound.enabled),
        source: s.ui_sound.source === 'custom' ? 'custom' : 'preset',
        preset: clip(s.ui_sound.preset || 'thock', 20),
        sound_id: safeDocId(s.ui_sound.sound_id) || '',
        sound_name: clip(s.ui_sound.sound_name || '', 120),
        volume: Number.isFinite(Number(s.ui_sound.volume))
          ? Math.max(0, Math.min(1, Number(s.ui_sound.volume)))
          : 0.65,
      }
    : { enabled: true, source: 'preset', preset: 'thock', sound_id: '', sound_name: '', volume: 0.65 };

  const settingsPayload = {
    ownerUid: uid,
    creator_name: clip(s.creator_name, 80),
    greeting: clip(s.greeting, 300),
    min_amount: clampInt(s.min_amount, 0, 100_000_000, 1000),
    presets,
    qris_payload: clip(s.qris_payload, 1000),
    qris_merchant: clip(s.qris_merchant, 120),
    overlay_key: clip(s.overlay_key, 128),
    goal_started_at: clip(s.goal_started_at, 64),
    goal_test_at: clip(s.goal_test_at, 64),
    alert: s.alert || {},
    goal: s.goal || {},
    qr: s.qr || {},
    message: s.message || {},
    automation: s.automation || {},
    discount: s.discount || {},
    audio: s.audio || {},
    ui_sound: uiSound,
    updatedAt: nowTs,
  };

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const validTips = (backup.tips || []).slice(0, 2000).filter((t) => safeDocId(t.id));
  const validContents = (backup.contents || []).slice(0, 300).filter((c) => safeDocId(c.id));
  const validOrders = (backup.audioOrders || []).slice(0, 500).filter((o) => safeDocId(o.id));
  const validConsults = (backup.audioConsults || []).slice(0, 500).filter((c) => safeDocId(c.id));
  const validTestimonials = (backup.testimonials || []).slice(0, 500).filter((t) => safeDocId(t.id));

  const metaDoc = {
    ownerUid: uid,
    version: 1,
    uniqueSeq: clampInt(backup.uniqueSeq, 0, 1_000_000, 0),
    tipCount: validTips.length,
    contentCount: validContents.length,
    audioOrderCount: validOrders.length,
    consultCount: validConsults.length,
    testimonialCount: validTestimonials.length,
    updatedAt: nowTs,
  };

  ops.push((b) => b.set(doc(db, 'users', uid, 'settings', 'current'), settingsPayload));
  ops.push((b) => b.set(doc(db, 'users', uid, 'meta', 'summary'), metaDoc));

  for (const t of validTips) {
    const id = safeDocId(t.id)!;
    const status = ['waiting', 'pending', 'approved', 'rejected'].includes(t.status)
      ? t.status
      : 'approved';
    const kind = ['tip', 'content', 'audio'].includes(t.kind) ? t.kind : 'tip';
    ops.push((b) =>
      b.set(doc(db, 'users', uid, 'tips', id), {
        ownerUid: uid,
        id,
        name: clip(t.name, 120),
        amount: clampInt(t.amount, 0, 100_000_000, 0),
        unique_code: clampInt(t.unique_code, 0, 100_000, 0),
        total: clampInt(t.total, 0, 100_100_000, 0),
        message: clip(t.message, 500),
        status,
        is_test: Boolean(t.is_test),
        kind,
        content_id: clip(t.content_id, 80),
        content_title: clip(t.content_title, 160),
        email: clip(t.email, 200),
        created_at: clip(t.created_at, 64),
        claimed_at: clip(t.claimed_at || '', 64),
        approved_at: clip(t.approved_at || '', 64),
        updatedAt: nowTs,
      }),
    );
  }

  for (const c of validContents) {
    const id = safeDocId(c.id)!;
    ops.push((b) =>
      b.set(doc(db, 'users', uid, 'contents', id), {
        ownerUid: uid,
        id,
        thumbnail_id: clip(c.thumbnail_id, 120),
        thumbnail_data: safeThumbData(c.thumbnail_data),
        title: clip(c.title, 160),
        caption: clip(c.caption, 300),
        description: clip(c.description, 2000),
        price: clampInt(c.price, 0, 100_000_000, 0),
        drive_link: clip(c.drive_link, 600),
        active: Boolean(c.active),
        created_at: clip(c.created_at, 64),
        updatedAt: nowTs,
      }),
    );
  }

  for (const o of validOrders) {
    const id = safeDocId(o.id)!;
    ops.push((b) =>
      b.set(doc(db, 'users', uid, 'audioOrders', id), {
        ownerUid: uid,
        id,
        tip_id: clip(o.tip_id, 80),
        rating: o.rating === 'NSFW' ? 'NSFW' : 'SFW',
        name: clip(o.name, 100),
        pkg: o.pkg === 'sfx' ? 'sfx' : 'raw',
        pkg_label: clip(o.pkg_label, 60),
        minutes: clampInt(o.minutes, 1, 240, 5),
        is_8d: Boolean(o.is_8d),
        format: o.format === 'WAV' ? 'WAV' : 'MP3',
        style: o.style === 'script' ? 'script' : 'improv',
        theme: clip(o.theme, 2000),
        script: clip(o.script, 6000),
        avoid: clip(o.avoid, 1000),
        channel: o.channel === 'email' ? 'email' : 'discord',
        contact: clip(o.contact, 200),
        total: clampInt(o.total, 0, 100_000_000, 0),
        status: ['awaiting_payment', 'queue', 'progress', 'done'].includes(o.status)
          ? o.status
          : 'queue',
        drive_link: clip(o.drive_link, 600),
        created_at: clip(o.created_at, 64),
        updated_at: clip(o.updated_at, 64),
        updatedAt: nowTs,
      }),
    );
  }

  for (const c of validConsults) {
    const id = safeDocId(c.id)!;
    ops.push((b) =>
      b.set(doc(db, 'users', uid, 'audioConsults', id), {
        ownerUid: uid,
        id,
        name: clip(c.name, 100),
        contact: clip(c.contact, 200),
        budget: clip(c.budget, 120),
        note: clip(c.note, 2000),
        deal_price: c.deal_price ? clampInt(c.deal_price, 0, 100_000_000, 0) : 0,
        deal_note: clip(c.deal_note, 200),
        created_at: clip(c.created_at, 64),
        updatedAt: nowTs,
      }),
    );
  }

  for (const t of validTestimonials) {
    const id = safeDocId(t.id)!;
    ops.push((b) =>
      b.set(doc(db, 'users', uid, 'testimonials', id), {
        ownerUid: uid,
        id,
        name: clip(t.name, 80),
        rating: clampInt(t.rating, 1, 5, 5),
        message: clip(t.message, 600),
        visible: Boolean(t.visible),
        created_at: clip(t.created_at, 64),
        updatedAt: nowTs,
      }),
    );
  }

  // Publish strictly sanitized public storefront snapshot for /tip (no secrets, no PII, no drive_link)
  const activeQueue = validOrders.filter(
    (o) => o.status === 'queue' || o.status === 'progress',
  ).length;
  const publicMessage = s.message
    ? {
        enabled: Boolean(s.message.enabled),
        label: clip(s.message.label, 80),
        placeholder: clip(s.message.placeholder, 120),
        max_length: clampInt(s.message.max_length, 20, 300, 150),
        min_amount: clampInt(s.message.min_amount, 0, 100_000_000, 0),
      }
    : {};
  ops.push((b) =>
    b.set(doc(db, 'publicProfiles', 'main'), {
      ownerUid: uid,
      creator_name: clip(s.creator_name, 80),
      greeting: clip(s.greeting, 300),
      min_amount: clampInt(s.min_amount, 0, 100_000_000, 1000),
      presets,
      qris_payload: safeQrisPayload(s.qris_payload),
      qris_merchant: clip(s.qris_merchant, 120),
      message: publicMessage,
      discount: s.discount || { enabled: false },
      audio: s.audio || {},
      ui_sound: {
        enabled: uiSound.enabled,
        source: uiSound.source,
        preset: uiSound.preset,
        sound_id: uiSound.sound_id,
        volume: uiSound.volume,
      },
      active_queue: activeQueue,
      updatedAt: nowTs,
    }),
  );

  for (const c of validContents) {
    const id = safeDocId(c.id)!;
    if (c.active) {
      ops.push((b) =>
        b.set(doc(db, 'publicContents', id), {
          ownerUid: uid,
          id,
          publicVisible: true,
          thumbnail_id: clip(c.thumbnail_id, 120),
          thumbnail_data: safeThumbData(c.thumbnail_data),
          title: clip(c.title, 160),
          caption: clip(c.caption, 300),
          description: clip(c.description, 2000),
          price: clampInt(c.price, 0, 100_000_000, 0),
          created_at: clip(c.created_at, 64),
          updatedAt: nowTs,
        }),
      );
    } else {
      ops.push((b) => b.delete(doc(db, 'publicContents', id)));
    }
  }

  for (const t of validTestimonials) {
    const id = safeDocId(t.id)!;
    if (t.visible) {
      ops.push((b) =>
        b.set(doc(db, 'publicTestimonials', id), {
          ownerUid: uid,
          id,
          publicVisible: true,
          name: clip(t.name, 80),
          rating: clampInt(t.rating, 1, 5, 5),
          message: clip(t.message, 600),
          created_at: clip(t.created_at, 64),
          updatedAt: nowTs,
        }),
      );
    } else {
      ops.push((b) => b.delete(doc(db, 'publicTestimonials', id)));
    }
  }

  // Prune stale remote documents when items were deleted locally or on forced/delete sync
  const countDropped =
    lastKnownCounts !== null &&
    (validTips.length < lastKnownCounts.tips ||
      validContents.length < lastKnownCounts.contents ||
      validOrders.length < lastKnownCounts.audioOrders ||
      validConsults.length < lastKnownCounts.audioConsults ||
      validTestimonials.length < lastKnownCounts.testimonials);

  if (options.syncDeletes || options.force || countDropped) {
    const prune = async (sub: string, keepIds: Set<string>, maxDocs: number, publicCol?: string) => {
      const q = query(collection(db, 'users', uid, sub), where('ownerUid', '==', uid), limit(maxDocs));
      const snap = await getDocs(q).catch(() => null);
      if (!snap) return;
      for (const d of snap.docs) {
        if (!keepIds.has(d.id)) {
          ops.push((b) => b.delete(doc(db, 'users', uid, sub, d.id)));
          if (publicCol) {
            ops.push((b) => b.delete(doc(db, publicCol, d.id)));
          }
        }
      }
    };
    await Promise.all([
      prune('tips', new Set(validTips.map((x) => safeDocId(x.id)!)), 2000),
      prune('contents', new Set(validContents.map((x) => safeDocId(x.id)!)), 300, 'publicContents'),
      prune('audioOrders', new Set(validOrders.map((x) => safeDocId(x.id)!)), 500),
      prune('audioConsults', new Set(validConsults.map((x) => safeDocId(x.id)!)), 500),
      prune('testimonials', new Set(validTestimonials.map((x) => safeDocId(x.id)!)), 500, 'publicTestimonials'),
    ]);
  }

  await commitOpsInChunks(ops, `users/${uid}`);
  const nowDate = new Date();
  await markServerCloudSynced(nowDate.toISOString(), true);
  lastPushedHash = sig;
  lastKnownCounts = {
    tips: validTips.length,
    contents: validContents.length,
    audioOrders: validOrders.length,
    audioConsults: validConsults.length,
    testimonials: validTestimonials.length,
  };
  return {
    skipped: false,
    meta: {
      version: 1,
      uniqueSeq: metaDoc.uniqueSeq,
      tipCount: metaDoc.tipCount,
      contentCount: metaDoc.contentCount,
      audioOrderCount: metaDoc.audioOrderCount,
      consultCount: metaDoc.consultCount,
      testimonialCount: metaDoc.testimonialCount,
      updatedAt: nowDate,
    },
  };
}

async function listOwned<T>(uid: string, sub: string, maxDocs: number): Promise<T[]> {
  const path = `users/${uid}/${sub}`;
  try {
    const q = query(collection(db, 'users', uid, sub), where('ownerUid', '==', uid), limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = { ...d.data() } as Record<string, unknown>;
      delete data.ownerUid;
      delete data.updatedAt;
      return data as T;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function pullBackupFromCloud(user: User): Promise<{
  restored: boolean;
  meta: CloudMeta | null;
}> {
  if (!isAllowedUser(user)) {
    throw new Error(`Akun Google harus ${CREATOR_EMAIL}`);
  }
  const uid = user.uid;
  const meta = await getCloudMeta(user);
  if (!meta) return { restored: false, meta: null };

  const settingsPath = `users/${uid}/settings/current`;
  let settingsSnap;
  try {
    settingsSnap = await getDoc(doc(db, 'users', uid, 'settings', 'current'));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, settingsPath);
  }
  if (!settingsSnap.exists()) return { restored: false, meta };

  const rawSettings = { ...settingsSnap.data() } as Record<string, unknown>;
  delete rawSettings.ownerUid;
  delete rawSettings.updatedAt;

  const [tips, contents, audioOrders, audioConsults, testimonials] = await Promise.all([
    listOwned<Tip>(uid, 'tips', 2000),
    listOwned<ContentItem>(uid, 'contents', 300),
    listOwned<AudioOrder>(uid, 'audioOrders', 500),
    listOwned<AudioConsult>(uid, 'audioConsults', 500),
    listOwned<AudioTestimonial>(uid, 'testimonials', 500),
  ]);

  const normalizedTips = tips.map((t) => ({
    ...t,
    claimed_at: t.claimed_at || null,
    approved_at: t.approved_at || null,
  }));
  const normalizedConsults = audioConsults.map((c) => ({
    ...c,
    deal_price: c.deal_price && c.deal_price > 0 ? c.deal_price : null,
  }));

  const cloudSyncedAt = meta.updatedAt ? meta.updatedAt.toISOString() : new Date().toISOString();

  await api('/admin/backup/restore', {
    method: 'POST',
    body: JSON.stringify({
      version: 1,
      cloud_synced_at: cloudSyncedAt,
      uniqueSeq: meta.uniqueSeq,
      settings: rawSettings,
      tips: normalizedTips,
      contents,
      audioOrders,
      audioConsults: normalizedConsults,
      testimonials,
    }),
  });

  // Update hash & counts so we don't immediately re-push the exact same state back
  const fresh = await api<BackupPayload>('/admin/backup');
  lastPushedHash = stableHash(fresh);
  lastKnownCounts = {
    tips: (fresh.tips || []).length,
    contents: (fresh.contents || []).length,
    audioOrders: (fresh.audioOrders || []).length,
    audioConsults: (fresh.audioConsults || []).length,
    testimonials: (fresh.testimonials || []).length,
  };
  return { restored: true, meta };
}
