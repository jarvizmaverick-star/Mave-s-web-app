import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Package,
  RefreshCw,
  Save,
  Share2,
  Upload,
} from 'lucide-react';
import { api, clearToken, copyText, tipLink, uploadQrisFile } from '../api';
import { AutomationCard } from '../components/AutomationCard';
import { BackupCard } from '../components/BackupCard';
import { CloudSyncCard } from '../components/CloudSyncCard';
import { GDriveAutoCard } from '../components/GDriveAutoCard';
import { UiSoundCard } from '../components/UiSoundCard';
import { Button, Card, Field, SectionLabel, Toggle, useToast } from '../components/ui';
import { feedback } from '../sound';
import type { Links, MessageConfig, Settings } from '../types';

export function SettingsScreen({
  refreshSignal = 0,
  onOpenContents,
  onLogout,
}: {
  refreshSignal?: number;
  onOpenContents: () => void;
  onLogout: () => void;
}) {
  const toast = useToast();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [links, setLinks] = useState<Links | null>(null);
  const [name, setName] = useState('');
  const [greeting, setGreeting] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [presets, setPresets] = useState('');
  const [msg, setMsg] = useState<MessageConfig | null>(null);
  const [blocked, setBlocked] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingMsg, setSavingMsg] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [qrisError, setQrisError] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [qrisText, setQrisText] = useState('');
  const [savingQrisText, setSavingQrisText] = useState(false);
  const [curPin, setCurPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const qrisInputRef = useRef<HTMLInputElement | null>(null);

  const hydrate = (s: Settings) => {
    setSettings(s);
    setName(s.creator_name);
    setGreeting(s.greeting);
    setMinAmount(String(s.min_amount));
    setPresets(s.presets.join(', '));
    setMsg(s.message);
    setBlocked(s.message.blocked_words.join(', '));
  };

  const loadAll = useCallback(async () => {
    try {
      const [s, l] = await Promise.all([api<Settings>('/admin/settings'), api<Links>('/admin/links')]);
      hydrate(s);
      setLinks(l);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshSignal]);

  if (!settings || !msg) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-[#F2F2F2]" />
      </div>
    );
  }

  const link = links?.tip_url ?? tipLink();

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const s = await api<Settings>('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          creator_name: name.trim(),
          greeting: greeting.trim(),
          min_amount: Number(minAmount) || 1000,
          presets: presets
            .split(/[,\s]+/)
            .map((x) => Number(x.replace(/\D/g, '')))
            .filter(Boolean),
        }),
      });
      hydrate(s);
      feedback('success', 0.65);
      toast('Profil tersimpan');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan profil', 'err');
    } finally {
      setSavingProfile(false);
    }
  };

  const saveMessage = async () => {
    setSavingMsg(true);
    try {
      const s = await api<Settings>('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          message: {
            ...msg,
            label: msg.label.trim() || 'Pesan',
            blocked_words: blocked
              .split(',')
              .map((w) => w.trim())
              .filter(Boolean),
          },
        }),
      });
      hydrate(s);
      feedback('success', 0.65);
      toast('Pengaturan pesan tersimpan');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan pesan', 'err');
    } finally {
      setSavingMsg(false);
    }
  };

  const handleQrisFile = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const s = await uploadQrisFile<Settings>(file);
      hydrate(s);
      setQrisError('');
      setShowManual(false);
      feedback('success', 0.65);
      toast('QRIS valid & tersimpan');
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Gagal membaca QRIS';
      feedback('error', 0.65);
      setQrisError(m);
      setShowManual(true);
      toast(m, 'err');
    } finally {
      setUploading(false);
      if (qrisInputRef.current) qrisInputRef.current.value = '';
    }
  };

  const saveQrisText = async () => {
    if (!qrisText.trim()) {
      toast('Tempel kode QRIS dulu', 'err');
      return;
    }
    setSavingQrisText(true);
    try {
      const s = await api<Settings>('/admin/qris/text', {
        method: 'POST',
        body: JSON.stringify({ payload: qrisText }),
      });
      hydrate(s);
      setQrisText('');
      setQrisError('');
      setShowManual(false);
      feedback('success', 0.65);
      toast('QRIS valid & tersimpan');
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Kode QRIS tidak valid';
      feedback('error', 0.65);
      setQrisError(m);
      toast(m, 'err');
    } finally {
      setSavingQrisText(false);
    }
  };

  const changePin = async () => {
    if (!/^\d{6}$/.test(curPin) || !/^\d{6}$/.test(newPin)) {
      toast('PIN harus 6 digit angka', 'err');
      return;
    }
    setSavingPin(true);
    try {
      await api('/auth/change-pin', {
        method: 'POST',
        body: JSON.stringify({ current_pin: curPin, new_pin: newPin }),
      });
      setCurPin('');
      setNewPin('');
      feedback('success', 0.65);
      toast('PIN berhasil diganti');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal mengganti PIN', 'err');
    } finally {
      setSavingPin(false);
    }
  };

  const rotateKey = async () => {
    try {
      const s = await api<Settings>('/admin/overlay/rotate-key', { method: 'POST' });
      const l = await api<Links>('/admin/links');
      hydrate(s);
      setLinks(l);
      toast('Key overlay baru dibuat — update URL di Live Studio');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal membuat ulang key', 'err');
    }
  };

  const handleShare = async () => {
    const text = `Kirim tip untuk ${settings.creator_name}: ${link}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Tip untuk ${settings.creator_name}`, text, url: link });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await copyText(link);
    feedback('success', 0.6);
    toast('Link tipping disalin');
  };

  const logout = () => {
    clearToken();
    feedback('toggle_off', 0.6);
    onLogout();
  };

  return (
    <div data-testid="settings-screen" className="min-h-full flex flex-col">
      <header className="sticky top-0 z-20 ts-glass-chrome px-4 pt-5 pb-3 border-b">
        <h1 className="font-display text-[30px] font-extrabold tracking-[-0.6px] text-[#F2F2F2]">
          Pengaturan
        </h1>
      </header>

      <div className="px-4 pb-28">
        <SectionLabel>Bagikan halaman tip</SectionLabel>
        <Card className="flex flex-col items-center gap-2" testID="share-card">
          <div className="bg-[#E8E8E8] rounded-[16px] p-2">
            <img
              src={`/api/qr?data=${encodeURIComponent(link)}&scale=10`}
              alt="QR Tip"
              data-testid="tip-link-qr"
              className="w-[180px] h-[180px] object-contain block"
            />
          </div>
          <div
            data-testid="tip-link-text"
            title={link}
            className="w-full flex items-center gap-2 bg-[#141414] border border-[#2F2F32] rounded-[14px] pl-3.5 pr-1.5 py-1.5 mt-2"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#66806A] shrink-0" />
            <span className="font-mono text-[13px] font-semibold text-[#F2F2F2] flex-1 truncate">
              /tip
            </span>
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              title="Buka halaman tip"
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[10px] text-[12px] font-semibold text-[#D4D4D4] hover:text-white hover:bg-white/10 transition shrink-0"
            >
              <span>Buka</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <p className="text-[#808080] text-[12px] leading-[17px] text-center">
            Satu link untuk Support Me, Content, dan Custom Audio. Aktif 24/7 — pembayaran langsung masuk ke Verifikasi.
          </p>
          <div className="flex gap-2 mt-1 self-stretch">
            <Button
              label="Salin Link"
              icon={<Copy className="w-[18px] h-[18px]" />}
              onClick={async () => {
                await copyText(link);
                feedback('success', 0.6);
                toast('Link tipping disalin');
              }}
              className="flex-1"
              testID="copy-tip-link-button"
            />
            <Button
              label="Bagikan"
              icon={<Share2 className="w-[18px] h-[18px]" />}
              variant="ghost"
              onClick={handleShare}
              className="flex-1"
              testID="share-tip-link-button"
            />
          </div>
        </Card>

        <SectionLabel>Konten berbayar</SectionLabel>
        <Card testID="content-settings-card">
          <p className="text-[#808080] text-[12px] leading-[17px]">
            Jual konten via QRIS, lalu undang email pembeli ke Google Drive.
          </p>
          {links ? (
            <div
              data-testid="content-link-text"
              title={links.content_url}
              className="w-full flex items-center gap-2 bg-[#141414] border border-[#2F2F32] rounded-[14px] pl-3.5 pr-1.5 py-1.5 mt-3"
            >
              <span className="font-mono text-[13px] font-semibold text-[#F2F2F2] flex-1 truncate">
                /konten
              </span>
              <a
                href={links.content_url}
                target="_blank"
                rel="noopener noreferrer"
                title="Buka halaman konten"
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[10px] text-[12px] font-semibold text-[#D4D4D4] hover:text-white hover:bg-white/10 transition shrink-0"
              >
                <span>Buka</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : null}
          <div className="flex gap-2 mt-3">
            <Button
              label="Kelola"
              icon={<Package className="w-[18px] h-[18px]" />}
              onClick={onOpenContents}
              className="flex-1"
              testID="manage-content-button"
            />
            <Button
              label="Salin Link"
              icon={<Copy className="w-[18px] h-[18px]" />}
              variant="ghost"
              onClick={async () => {
                if (!links) return;
                await copyText(links.content_url);
                feedback('success', 0.6);
                toast('Link konten disalin');
              }}
              className="flex-1"
              testID="copy-content-link-button"
            />
          </div>
        </Card>

        <SectionLabel>QRIS pembayaran</SectionLabel>
        <Card testID="qris-card">
          <input
            ref={qrisInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleQrisFile(e.target.files?.[0])}
          />
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                settings.qris_payload ? 'bg-[#66806A]' : 'bg-[#2F2F32]'
              }`}
            >
              {settings.qris_payload ? (
                <Check className="w-5 h-5 text-[#F2F2F2]" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-[#A39171]" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div
                data-testid="qris-status"
                className="font-display text-[16px] font-bold text-[#F2F2F2] truncate"
              >
                {settings.qris_payload
                  ? settings.qris_merchant || 'QRIS aktif'
                  : 'QRIS belum diatur'}
              </div>
              <p className="text-[#808080] text-[12px] leading-[17px]">
                {settings.qris_payload
                  ? 'Nominal otomatis dimasukkan ke QRIS kamu (dinamis).'
                  : 'Upload gambar QRIS statis kamu agar audiens bisa bayar.'}
              </p>
            </div>
          </div>

          <Button
            label={settings.qris_payload ? 'Ganti Gambar QRIS' : 'Upload Gambar QRIS'}
            icon={<Upload className="w-[18px] h-[18px]" />}
            variant={settings.qris_payload ? 'ghost' : 'primary'}
            loading={uploading}
            onClick={() => qrisInputRef.current?.click()}
            className="w-full mt-4"
            testID="upload-qris-button"
          />

          {qrisError ? (
            <div
              data-testid="qris-error"
              className="flex gap-2 items-start mt-3 bg-[#141414] rounded-[12px] border border-[#8C5A5A] p-3"
            >
              <AlertCircle className="w-4 h-4 text-[#D9A3A3] shrink-0 mt-0.5" />
              <span className="text-[#D9A3A3] text-[13px] leading-[18px] flex-1">{qrisError}</span>
            </div>
          ) : null}

          <p className="text-[#808080] text-[12px] leading-[17px] mt-3">
            Tips: pakai screenshot QRIS dari aplikasi merchant (GoPay/ShopeePay/DANA/bank), pastikan
            QR tidak terpotong.
          </p>

          <button
            type="button"
            data-testid="qris-manual-toggle"
            onClick={() => setShowManual((v) => !v)}
            className="min-h-[44px] text-[#F2F2F2] text-[13px] font-semibold underline cursor-pointer"
          >
            {showManual
              ? 'Sembunyikan input manual'
              : 'Gagal baca gambar? Tempel kode QRIS manual'}
          </button>

          {showManual ? (
            <div className="mt-1">
              <Field
                label="Kode QRIS (diawali 000201…)"
                value={qrisText}
                onChange={setQrisText}
                multiline
                testID="qris-text-input"
              />
              <p className="text-[#808080] text-[12px] leading-[17px] mb-3">
                Dapatkan kodenya dengan scan QRIS memakai aplikasi pemindai QR biasa, lalu salin
                teksnya.
              </p>
              <Button
                label="Simpan Kode QRIS"
                icon={<Check className="w-[18px] h-[18px]" />}
                onClick={saveQrisText}
                loading={savingQrisText}
                className="w-full"
                testID="save-qris-text-button"
              />
            </div>
          ) : null}
        </Card>

        <SectionLabel>Otomatisasi tip (NotifyHook)</SectionLabel>
        <AutomationCard refreshSignal={refreshSignal} />

        <SectionLabel>Pengiriman konten (Google Drive)</SectionLabel>
        <GDriveAutoCard refreshSignal={refreshSignal} />

        <SectionLabel>Suara tombol (app & web)</SectionLabel>
        <UiSoundCard refreshSignal={refreshSignal} />

        <SectionLabel>Simpan permanen (cloud)</SectionLabel>
        <CloudSyncCard onRestored={() => void loadAll()} />

        <SectionLabel>Backup & data</SectionLabel>
        <BackupCard onRestored={() => void loadAll()} />

        <SectionLabel>Profil creator</SectionLabel>
        <Card>
          <Field
            label="Nama creator"
            value={name}
            onChange={setName}
            maxLength={40}
            testID="creator-name-input"
          />
          <Field
            label="Sapaan di halaman tip"
            value={greeting}
            onChange={setGreeting}
            maxLength={160}
            multiline
            testID="greeting-input"
          />
          <Field
            label="Minimal tip (Rp)"
            value={minAmount}
            inputMode="numeric"
            onChange={(v) => setMinAmount(v.replace(/\D/g, ''))}
            testID="min-amount-input"
          />
          <Field
            label="Pilihan nominal (pisahkan koma)"
            value={presets}
            onChange={setPresets}
            testID="presets-input"
          />
          <Button
            label="Simpan Profil"
            icon={<Save className="w-[18px] h-[18px]" />}
            onClick={saveProfile}
            loading={savingProfile}
            className="w-full"
            testID="save-profile-button"
          />
        </Card>

        <SectionLabel>Pesan kustom</SectionLabel>
        <Card testID="message-settings-card">
          <Toggle
            label="Izinkan pesan kustom"
            hint="Pesan tampil bersama tip alert setelah diverifikasi"
            value={msg.enabled}
            onChange={(v) => setMsg({ ...msg, enabled: v })}
            testID="message-enabled-toggle"
          />
          {msg.enabled ? (
            <div className="mt-3">
              <Field
                label="Label kolom pesan"
                value={msg.label}
                maxLength={40}
                onChange={(v) => setMsg({ ...msg, label: v })}
                testID="message-label-input"
              />
              <Field
                label="Placeholder"
                value={msg.placeholder}
                maxLength={80}
                onChange={(v) => setMsg({ ...msg, placeholder: v })}
                testID="message-placeholder-input"
              />
              <div className="flex items-center gap-2 min-h-[56px] mb-2">
                <span className="text-[#F2F2F2] text-[15px] font-semibold flex-1">
                  Panjang maksimal
                </span>
                <button
                  type="button"
                  data-testid="message-max-minus"
                  onClick={() => setMsg({ ...msg, max_length: Math.max(20, msg.max_length - 10) })}
                  className="w-[52px] h-[44px] rounded-full border border-[#404040] font-display text-[18px] font-bold text-[#F2F2F2] cursor-pointer"
                >
                  −
                </button>
                <span
                  data-testid="message-max-value"
                  className="font-display text-[16px] font-bold text-[#F2F2F2] min-w-[40px] text-center"
                >
                  {msg.max_length}
                </span>
                <button
                  type="button"
                  data-testid="message-max-plus"
                  onClick={() => setMsg({ ...msg, max_length: Math.min(300, msg.max_length + 10) })}
                  className="w-[52px] h-[44px] rounded-full border border-[#404040] font-display text-[18px] font-bold text-[#F2F2F2] cursor-pointer"
                >
                  +
                </button>
              </div>
              <Field
                label="Minimal tip untuk kirim pesan (Rp, 0 = semua)"
                value={String(msg.min_amount)}
                inputMode="numeric"
                onChange={(v) => setMsg({ ...msg, min_amount: Number(v.replace(/\D/g, '')) || 0 })}
                testID="message-min-input"
              />
              <Field
                label="Kata terlarang (pisahkan koma, otomatis disensor ****)"
                value={blocked}
                onChange={setBlocked}
                testID="message-blocked-input"
              />
            </div>
          ) : null}
          <p className="text-[#808080] text-[12px] leading-[17px] mb-3">
            Atur tampil/tidaknya pesan di overlay lewat tab Overlay → Tip Alert → “Tampilkan pesan”.
          </p>
          <Button
            label="Simpan Pengaturan Pesan"
            icon={<MessageSquare className="w-[18px] h-[18px]" />}
            onClick={saveMessage}
            loading={savingMsg}
            className="w-full"
            testID="save-message-button"
          />
        </Card>

        <SectionLabel>Keamanan</SectionLabel>
        <Card>
          <Field
            label="PIN lama"
            type="password"
            inputMode="numeric"
            value={curPin}
            maxLength={6}
            onChange={(v) => setCurPin(v.replace(/\D/g, ''))}
            testID="current-pin-input"
          />
          <Field
            label="PIN baru (6 digit)"
            type="password"
            inputMode="numeric"
            value={newPin}
            maxLength={6}
            onChange={(v) => setNewPin(v.replace(/\D/g, ''))}
            testID="new-pin-input"
          />
          <Button
            label="Ganti PIN"
            icon={<Lock className="w-[18px] h-[18px]" />}
            onClick={changePin}
            loading={savingPin}
            className="w-full"
            testID="change-pin-button"
          />
          <Button
            label="Buat ulang key overlay"
            icon={<RefreshCw className="w-[18px] h-[18px]" />}
            variant="ghost"
            onClick={rotateKey}
            className="w-full mt-3"
            testID="rotate-overlay-key-button"
          />
        </Card>

        <Button
          label="Kunci Admin"
          icon={<LogOut className="w-[18px] h-[18px]" />}
          variant="danger"
          onClick={logout}
          className="w-full mt-6"
          testID="logout-button"
        />
      </div>
    </div>
  );
}
