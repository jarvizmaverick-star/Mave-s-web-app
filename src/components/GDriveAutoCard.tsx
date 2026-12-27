import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderCheck,
  HardDrive,
  RefreshCw,
  Save,
  Send,
} from 'lucide-react';
import { api, copyText } from '../api';
import { feedback } from '../sound';
import type { GDrivePayload } from '../types';
import { Button, Card, Field, Toggle, useToast } from './ui';

const SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;

function buildAppsScriptCode(secret: string): string {
  const safeSecret = secret.replace(/[^A-Za-z0-9_-]/g, '');
  return `// TipStream Auto-Invite Google Drive (Gratis & 24/7)
// 1. Pastikan SECRET sama persis dengan di Pengaturan TipStream
const SECRET = '${safeSecret || 'GANTI_DENGAN_SECRET_KEY'}';

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function safeEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function resolveDriveItem(id, isFolder) {
  if (isFolder) {
    try { return { item: DriveApp.getFolderById(id), type: 'folder' }; } catch (e) {}
    return { item: DriveApp.getFileById(id), type: 'file' };
  }
  try { return { item: DriveApp.getFileById(id), type: 'file' }; } catch (e) {}
  return { item: DriveApp.getFolderById(id), type: 'folder' };
}

function hasAccess(item, email) {
  const target = email.toLowerCase();
  try {
    const owner = item.getOwner();
    if (owner && owner.getEmail().toLowerCase() === target) return true;
    const viewers = item.getViewers();
    for (let i = 0; i < viewers.length; i++) {
      if (viewers[i].getEmail().toLowerCase() === target) return true;
    }
    const editors = item.getEditors();
    for (let i = 0; i < editors.length; i++) {
      if (editors[i].getEmail().toLowerCase() === target) return true;
    }
  } catch (e) {}
  return false;
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!SECRET || !safeEq(String(body.secret || ''), SECRET)) {
      return jsonOut({ ok: false, error: 'Secret key tidak cocok.' });
    }

    if (body.action === 'ping') {
      return jsonOut({
        ok: true,
        message: 'Terhubung ke Google Apps Script & siap mengundang pembeli!'
      });
    }

    if (body.action === 'invite') {
      const email = String(body.email || '').trim().toLowerCase();
      const fileId = String(body.file_id || '').trim();
      const isFolder = Boolean(body.is_folder);
      const title = String(body.title || 'Konten Eksklusif').slice(0, 140);
      const buyerName = String(body.buyer_name || 'Kak').slice(0, 80);

      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(email)) {
        return jsonOut({ ok: false, error: 'Email pembeli tidak valid.' });
      }
      if (!/^[A-Za-z0-9_-]{10,120}$/.test(fileId)) {
        return jsonOut({ ok: false, error: 'ID file/folder Google Drive tidak valid.' });
      }

      const resolved = resolveDriveItem(fileId, isFolder);
      const item = resolved.item;
      const alreadyShared = hasAccess(item, email);

      if (!alreadyShared) {
        item.addViewer(email);
      }

      let emailSent = false;
      try {
        MailApp.sendEmail({
          to: email,
          subject: 'Akses konten kamu sudah aktif: ' + title,
          body:
            'Halo ' + buyerName + ',\\n\\n' +
            'Pembayaran kamu sudah dikonfirmasi! Akses Google Drive untuk "' + title + '" sudah dibuka khusus untuk email ' + email + '.\\n\\n' +
            'Buka konten di sini:\\n' + item.getUrl() + '\\n\\n' +
            'Catatan: login ke Google dengan email ini agar langsung bisa membuka file. Jangan bagikan link ini ke pihak lain ya. Terima kasih banyak!'
        });
        emailSent = true;
      } catch (mailErr) {
        // Akses Drive tetap aktif walau kuota email harian habis
      }

      return jsonOut({
        ok: true,
        already_shared: alreadyShared,
        email_sent: emailSent,
        target_type: resolved.type
      });
    }

    return jsonOut({ ok: false, error: 'Action tidak dikenali.' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message || err).slice(0, 180) });
  }
}`;
}

export function GDriveAutoCard({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const toast = useToast();
  const [data, setData] = useState<GDrivePayload | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<GDrivePayload>('/admin/gdrive');
      setData(res);
      setUrlInput(res.gdrive_script_url || '');
    } catch {
      // Ignore transient error
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const code = useMemo(
    () => buildAppsScriptCode(data?.gdrive_secret || ''),
    [data?.gdrive_secret],
  );

  if (!data) {
    return (
      <Card testID="gdrive-auto-card">
        <div className="flex items-center gap-3 text-[#808080] text-[13px] py-2">
          <HardDrive className="w-4 h-4" />
          <span>Memuat pengaturan auto-invite Google Drive…</span>
        </div>
      </Card>
    );
  }

  const trimmedUrl = urlInput.trim();
  const urlLooksValid = !trimmedUrl || SCRIPT_URL_RE.test(trimmedUrl);
  const urlDirty = trimmedUrl !== (data.gdrive_script_url || '');

  const patch = async (body: Record<string, unknown>, okToast?: string) => {
    setSaving(true);
    try {
      const res = await api<GDrivePayload>('/admin/gdrive', {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      setData(res);
      setUrlInput(res.gdrive_script_url || '');
      if (okToast) {
        feedback('success', 0.55);
        toast(okToast);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan pengaturan Drive', 'err');
    } finally {
      setSaving(false);
    }
  };

  const rotateSecret = async () => {
    setRotating(true);
    setTestBanner(null);
    try {
      const res = await api<GDrivePayload>('/admin/gdrive/rotate-secret', { method: 'POST' });
      setData(res);
      feedback('success', 0.55);
      toast('Secret key baru dibuat — perbarui SECRET di Apps Script lalu deploy ulang');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal membuat secret baru', 'err');
    } finally {
      setRotating(false);
    }
  };

  const runTest = async () => {
    if (!trimmedUrl) {
      toast('Tempel URL Web App Apps Script dulu', 'err');
      return;
    }
    if (!SCRIPT_URL_RE.test(trimmedUrl)) {
      toast('URL harus berformat https://script.google.com/macros/s/.../exec', 'err');
      return;
    }
    setTesting(true);
    setTestBanner(null);
    try {
      const res = await api<{ ok: boolean; message: string }>('/admin/gdrive/test', {
        method: 'POST',
        body: JSON.stringify({ gdrive_script_url: trimmedUrl }),
      });
      setTestBanner({ ok: true, text: res.message || 'Terhubung ke Google Apps Script!' });
      feedback('success', 0.6);
      toast('Koneksi Apps Script berhasil!');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Tes koneksi gagal.';
      setTestBanner({ ok: false, text: msg });
      toast(msg, 'err');
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card testID="gdrive-auto-card">
      <div className="flex items-center gap-3 mb-2">
        <div
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-colors ${
            data.gdrive_enabled ? 'bg-[#66806A]' : 'bg-[#2F2F32]'
          }`}
        >
          {data.gdrive_enabled ? (
            <FolderCheck className="w-5 h-5 text-[#F2F2F2]" />
          ) : (
            <HardDrive className="w-5 h-5 text-[#A3A3A3]" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display text-[16px] font-bold text-[#F2F2F2]">
            Auto-Invite Google Drive
          </div>
          <p className="text-[#96969B] text-[12px] leading-[17px]">
            {data.gdrive_enabled
              ? 'Aktif — pembeli konten otomatis diberi akses Viewer & email link.'
              : 'Gratis 24/7 via Google Apps Script — link Drive tetap privat.'}
          </p>
        </div>
      </div>

      <Toggle
        label="Aktifkan auto-invite Drive"
        hint="Buka akses Viewer ke email pembeli memakai akun Google kamu sendiri"
        value={data.gdrive_enabled}
        onChange={(v) => {
          if (v && !SCRIPT_URL_RE.test(data.gdrive_script_url || trimmedUrl)) {
            setShowGuide(true);
            toast('Pasang & simpan URL Web App Apps Script dulu', 'err');
            return;
          }
          void patch(
            {
              gdrive_script_url: urlDirty ? trimmedUrl : undefined,
              gdrive_enabled: v,
            },
            v ? 'Auto-invite Drive diaktifkan' : 'Auto-invite Drive dinonaktifkan',
          );
        }}
        testID="gdrive-enabled-toggle"
      />

      <Toggle
        label="Kirim otomatis saat pembayaran lunas"
        hint="Berjalan setelah NotifyHook auto-approve atau klik Setujui manual"
        value={data.gdrive_auto_send}
        onChange={(v) =>
          void patch(
            { gdrive_auto_send: v },
            v ? 'Pengiriman otomatis aktif' : 'Hanya kirim saat klik tombol manual',
          )
        }
        testID="gdrive-auto-send-toggle"
      />

      <div className="mt-3 pt-3 border-t border-[#28282B]">
        <Field
          label="URL Web App Apps Script"
          value={urlInput}
          onChange={(v) => {
            setUrlInput(v);
            setTestBanner(null);
          }}
          placeholder="https://script.google.com/macros/s/AKfycb.../exec"
          testID="gdrive-script-url-input"
        />
        {!urlLooksValid ? (
          <p className="text-[#D9A3A3] text-[12px] leading-[17px] -mt-2 mb-3">
            Pastikan URL diawali <code>https://script.google.com/macros/s/</code> dan diakhiri{' '}
            <code>/exec</code> (tanpa tambahan parameter).
          </p>
        ) : null}

        <div className="text-[12px] font-semibold text-[#A8A8AD] mb-1.5">
          Secret Key (cocokkan dengan kode Apps Script)
        </div>
        <div className="w-full flex items-center gap-2 bg-[#121213] border border-[#2E2E31] rounded-[14px] px-3.5 py-2.5">
          <span
            data-testid="gdrive-secret-text"
            className="font-mono slashed-zero text-[12px] font-semibold text-[#F2F4F8] flex-1 truncate"
          >
            {data.gdrive_secret}
          </span>
        </div>

        <div className="flex gap-2 mt-2.5">
          <Button
            label={copiedSecret ? 'Tersalin!' : 'Salin Secret'}
            icon={
              copiedSecret ? (
                <Check className="w-[17px] h-[17px]" />
              ) : (
                <Copy className="w-[17px] h-[17px]" />
              )
            }
            variant="ghost"
            onClick={async () => {
              await copyText(data.gdrive_secret);
              setCopiedSecret(true);
              setTimeout(() => setCopiedSecret(false), 1600);
              feedback('success', 0.55);
              toast('Secret key disalin');
            }}
            className="flex-1"
            testID="gdrive-copy-secret-button"
          />
          <Button
            label="Key Baru"
            icon={<RefreshCw className="w-[17px] h-[17px]" />}
            variant="ghost"
            loading={rotating}
            onClick={() => void rotateSecret()}
            className="flex-1"
            testID="gdrive-rotate-secret-button"
          />
        </div>

        <div className="flex gap-2 mt-2.5">
          <Button
            label="Simpan URL"
            icon={<Save className="w-[17px] h-[17px]" />}
            loading={saving}
            disabled={!urlLooksValid}
            onClick={() =>
              void patch(
                { gdrive_script_url: trimmedUrl },
                trimmedUrl ? 'URL Apps Script disimpan' : 'URL Apps Script dikosongkan',
              )
            }
            className="flex-1"
            testID="gdrive-save-url-button"
          />
          <Button
            label="Tes Koneksi"
            icon={<Send className="w-[17px] h-[17px]" />}
            variant="ghost"
            loading={testing}
            onClick={() => void runTest()}
            className="flex-1"
            testID="gdrive-test-button"
          />
        </div>

        {testBanner ? (
          <div
            data-testid="gdrive-test-banner"
            className={`mt-3 rounded-[14px] border px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] leading-[17px] ${
              testBanner.ok
                ? 'bg-[#66806A]/15 border-[#4A6B4F] text-[#B8DFBE]'
                : 'bg-[#8C5A5A]/15 border-[#8C5A5A] text-[#E5B8B8]'
            }`}
          >
            {testBanner.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{testBanner.text}</span>
          </div>
        ) : null}
      </div>

      <div className="mt-3 border-t border-[#28282B] pt-1">
        <button
          type="button"
          data-testid="gdrive-guide-toggle"
          onClick={() => setShowGuide((v) => !v)}
          className="w-full min-h-[44px] flex items-center justify-between text-[13px] font-semibold text-[#F2F4F8] cursor-pointer"
        >
          <span>Panduan & kode Google Apps Script (1× setup)</span>
          {showGuide ? (
            <ChevronUp className="w-4 h-4 text-[#96969B]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#96969B]" />
          )}
        </button>

        <div className="ts-expand" data-open={showGuide ? 'true' : 'false'}>
          <div className="ts-expand-inner">
            <div className="bg-[#121213] border border-[#2E2E31] rounded-[14px] p-3 mb-2 space-y-2.5 text-[12px] leading-[18px] text-[#C7C7CC]">
              <ol className="list-decimal list-inside space-y-1.5">
                <li>
                  Buka <b className="text-[#F2F4F8]">script.google.com</b> dengan akun Google pemilik file Drive, lalu klik <b>New project</b>.
                </li>
                <li>
                  Hapus isi <code>Code.gs</code>, lalu tempel kode di bawah (sudah berisi Secret Key kamu).
                </li>
                <li>
                  Klik <b>Deploy → New deployment → Web app</b>. Atur <b>Execute as: Me</b> dan <b>Who has access: Anyone</b>, lalu klik <b>Deploy</b> dan izinkan akses Drive & Mail.
                </li>
                <li>
                  Salin URL berakhiran <code>/exec</code>, tempel di atas, klik <b>Simpan URL</b> lalu <b>Tes Koneksi</b>.
                </li>
              </ol>

              <div className="relative">
                <pre className="bg-[#18181A] border border-[#2E2E31] rounded-[10px] p-2.5 pr-16 font-mono slashed-zero text-[11px] leading-[16px] text-[#E6E6E8] overflow-x-auto max-h-[240px]">
                  {code}
                </pre>
                <button
                  type="button"
                  data-testid="gdrive-copy-code-button"
                  onClick={async () => {
                    await copyText(code);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 1600);
                    feedback('success', 0.55);
                    toast('Kode Apps Script disalin');
                  }}
                  className="absolute top-2 right-2 min-h-[30px] px-2.5 rounded-[8px] bg-[#2E2E31] text-[#F2F4F8] text-[11px] font-semibold hover:bg-[#3D3D40] inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCode ? 'Disalin' : 'Salin'}</span>
                </button>
              </div>

              <p className="text-[#8E96A4] text-[12px] leading-[17px]">
                Aman & privat: pembeli hanya bisa menerima akses ke file konten yang mereka bayar. Link Drive tidak pernah tampil di halaman publik.
              </p>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
