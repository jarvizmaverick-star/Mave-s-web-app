import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  RefreshCw,
  Trash2,
  Webhook,
  Zap,
} from 'lucide-react';
import { api, copyText, rp } from '../api';
import { Button, Card, Field, Toggle, useToast } from './ui';
import { feedback } from '../sound';
import type { AutomationPayload, WebhookLog } from '../types';

const SAMPLE_TEMPLATE = JSON.stringify(
  {
    app: '{package}',
    title: '{title}',
    text: '{text}',
    timestamp: '{timestamp}',
  },
  null,
  2,
);

function formatTimeWib(iso: string): string {
  const d = new Date(Date.parse(iso) + 7 * 3600 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}.${mm}.${ss}`;
}

function logStyle(status: WebhookLog['status']): { label: string; color: string } {
  switch (status) {
    case 'matched':
      return { label: 'Cocok', color: 'text-[#8EC796] border-[#4A6B4F] bg-[#66806A]/15' };
    case 'unmatched':
      return { label: 'Belum cocok', color: 'text-[#D6C39A] border-[#7D6C4A] bg-[#A39171]/15' };
    case 'error':
      return { label: 'Ditolak', color: 'text-[#D9A3A3] border-[#8C5A5A] bg-[#8C5A5A]/15' };
    default:
      return { label: 'Dilewati', color: 'text-[#A3A3A3] border-[#333333] bg-[#1F1F1F]' };
  }
}

export function AutomationCard({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const toast = useToast();
  const [data, setData] = useState<AutomationPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showHmac, setShowHmac] = useState(false);
  const [hmacInput, setHmacInput] = useState('');
  const [savingHmac, setSavingHmac] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<AutomationPayload>('/admin/automation');
      setData(res);
    } catch {
      // Ignore transient error
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  if (!data) {
    return (
      <Card testID="automation-card">
        <div className="flex items-center gap-3 text-[#808080] text-[13px] py-2">
          <Webhook className="w-4 h-4" />
          <span>Memuat pengaturan otomatisasi…</span>
        </div>
      </Card>
    );
  }

  const { automation, webhook_url, logs } = data;
  const shortPath = `/api/webhook/notifyhook?k=${automation.webhook_key}`;

  const update = async (patch: Record<string, unknown>, okToast?: string) => {
    setBusy(true);
    try {
      const res = await api<AutomationPayload>('/admin/automation', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setData(res);
      if (okToast) {
        feedback('success', 0.55);
        toast(okToast);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memperbarui otomatisasi', 'err');
    } finally {
      setBusy(false);
    }
  };

  const rotateKey = async () => {
    setBusy(true);
    try {
      const res = await api<AutomationPayload>('/admin/automation/rotate-key', { method: 'POST' });
      setData(res);
      feedback('success', 0.55);
      toast('Webhook key baru dibuat — update URL di NotifyHook');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal membuat ulang key', 'err');
    } finally {
      setBusy(false);
    }
  };

  const clearLogs = async () => {
    setBusy(true);
    try {
      const res = await api<AutomationPayload>('/admin/automation/clear-logs', { method: 'POST' });
      setData(res);
      toast('Log notifikasi dibersihkan');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal membersihkan log', 'err');
    } finally {
      setBusy(false);
    }
  };

  const saveHmac = async () => {
    if (!hmacInput.trim()) {
      toast('Isi secret HMAC dulu', 'err');
      return;
    }
    setSavingHmac(true);
    try {
      const res = await api<AutomationPayload>('/admin/automation', {
        method: 'PUT',
        body: JSON.stringify({ hmac_secret: hmacInput.trim() }),
      });
      setData(res);
      setHmacInput('');
      feedback('success', 0.55);
      toast('Secret HMAC disimpan');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan secret HMAC', 'err');
    } finally {
      setSavingHmac(false);
    }
  };

  const clearHmac = async () => {
    setSavingHmac(true);
    try {
      const res = await api<AutomationPayload>('/admin/automation', {
        method: 'PUT',
        body: JSON.stringify({ clear_hmac_secret: true }),
      });
      setData(res);
      toast('Secret HMAC dihapus');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus secret HMAC', 'err');
    } finally {
      setSavingHmac(false);
    }
  };

  const runTest = async () => {
    setTesting(true);
    try {
      const res = await api<AutomationPayload & { result: { status: string; note: string } }>(
        '/admin/automation/test',
        { method: 'POST', body: JSON.stringify({}) },
      );
      setData({ automation: res.automation, webhook_url: res.webhook_url, logs: res.logs });
      feedback('success', 0.55);
      toast(res.result.note);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Tes webhook gagal', 'err');
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card testID="automation-card">
      <div className="flex items-center gap-3 mb-2">
        <div
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
            automation.enabled ? 'bg-[#66806A]' : 'bg-[#2F2F32]'
          }`}
        >
          {automation.enabled ? (
            <Zap className="w-5 h-5 text-[#F2F2F2]" />
          ) : (
            <Webhook className="w-5 h-5 text-[#A3A3A3]" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display text-[16px] font-bold text-[#F2F2F2]">
            GoPay Merchant · NotifyHook
          </div>
          <p className="text-[#808080] text-[12px] leading-[17px]">
            {automation.enabled
              ? 'Aktif — pembayaran dengan nominal unik otomatis disetujui.'
              : 'Nonaktif — aktifkan setelah URL dipasang di NotifyHook.'}
          </p>
        </div>
      </div>

      <Toggle
        label="Auto-approve tip masuk"
        hint="Mencocokkan nominal total (termasuk kode unik) dari notifikasi QRIS"
        value={automation.enabled}
        onChange={(v) =>
          void update({ enabled: v }, v ? 'Otomatisasi diaktifkan' : 'Otomatisasi dinonaktifkan')
        }
        testID="automation-enabled-toggle"
      />

      <div
        title={webhook_url}
        className="w-full flex items-center gap-2 bg-[#141414] border border-[#2F2F32] rounded-[14px] pl-3.5 pr-1.5 py-2 mt-2"
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            automation.enabled ? 'bg-[#66806A]' : 'bg-[#525252]'
          }`}
        />
        <span
          data-testid="webhook-url-text"
          className="font-mono text-[12px] font-semibold text-[#F2F2F2] flex-1 truncate"
        >
          {shortPath}
        </span>
      </div>

      <div className="flex gap-2 mt-2.5">
        <Button
          label={copiedUrl ? 'Tersalin!' : 'Salin URL'}
          icon={
            copiedUrl ? (
              <Check className="w-[17px] h-[17px]" />
            ) : (
              <Copy className="w-[17px] h-[17px]" />
            )
          }
          onClick={async () => {
            await copyText(webhook_url);
            setCopiedUrl(true);
            setTimeout(() => setCopiedUrl(false), 1600);
            feedback('success', 0.55);
            toast('URL webhook NotifyHook disalin');
          }}
          className="flex-1"
          testID="copy-webhook-url-button"
        />
        <Button
          label="Key Baru"
          icon={<RefreshCw className="w-[17px] h-[17px]" />}
          variant="ghost"
          loading={busy}
          onClick={() => void rotateKey()}
          className="flex-1"
          testID="rotate-webhook-key-button"
        />
      </div>

      <div className="mt-4 pt-3 border-t border-[#1F1F1F]">
        <div className="text-[12px] font-semibold text-[#A3A3A3] mb-2">Filter aplikasi Android</div>
        <div className="grid grid-cols-2 gap-2">
          {[
            { value: 'gopay_merchant', label: 'GoPay Merchant' },
            { value: 'any', label: 'Semua aplikasi' },
          ].map((opt) => {
            const active = automation.provider === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={busy}
                onClick={() =>
                  void update(
                    { provider: opt.value },
                    opt.value === 'gopay_merchant'
                      ? 'Filter: khusus GoPay Merchant'
                      : 'Filter: terima semua aplikasi',
                  )
                }
                className={`h-10 rounded-[12px] text-[13px] font-semibold border transition cursor-pointer ${
                  active
                    ? 'bg-[#F2F2F2] text-[#111112] border-[#F2F2F2]'
                    : 'bg-[#0A0A0A] text-[#A3A3A3] border-[#2F2F32] hover:text-[#F2F2F2]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="mt-2">
          <Toggle
            label="Cocokkan tip status Menunggu"
            hint="Tetap auto-approve walau pengirim lupa klik “Sudah bayar”"
            value={automation.match_waiting}
            onChange={(v) => void update({ match_waiting: v })}
            testID="automation-match-waiting-toggle"
          />
        </div>
      </div>

      <div className="mt-2 border-t border-[#1F1F1F] pt-1">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="w-full min-h-[42px] flex items-center justify-between text-[13px] font-semibold text-[#F2F2F2] cursor-pointer"
        >
          <span>Panduan setup di NotifyHook</span>
          {showGuide ? (
            <ChevronUp className="w-4 h-4 text-[#808080]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#808080]" />
          )}
        </button>

        {showGuide ? (
          <div className="bg-[#141414] border border-[#2F2F32] rounded-[14px] p-3 mb-2 space-y-2.5 text-[12px] leading-[18px] text-[#B8B8B8]">
            <ol className="list-decimal list-inside space-y-1">
              <li>Buka NotifyHook, beri izin <b>Notification Access</b> di Android.</li>
              <li>Buat rule baru → pilih aplikasi <b>GoPay Merchant</b> (<code>com.gojek.gopaymerchant</code>).</li>
              <li>Method <b>POST</b>, tempel <b>URL Webhook</b> di atas (dari link publik 24/7).</li>
              <li>Content-Type <b>application/json</b>, lalu pakai template JSON ini:</li>
            </ol>
            <div className="relative">
              <pre className="bg-[#121212] border border-[#2F2F32] rounded-[10px] p-2.5 pr-16 font-mono text-[11px] leading-[16px] text-[#E5E5E5] overflow-x-auto">
                {SAMPLE_TEMPLATE}
              </pre>
              <button
                type="button"
                onClick={async () => {
                  await copyText(SAMPLE_TEMPLATE);
                  feedback('success', 0.5);
                  toast('Template JSON disalin');
                }}
                className="absolute top-2 right-2 px-2 py-1 rounded-[8px] bg-[#2F2F32] text-[#F2F2F2] text-[11px] font-semibold hover:bg-[#333333] cursor-pointer"
              >
                Salin
              </button>
            </div>
            <p className="text-[#808080]">
              Tips: jika variabel di versi NotifyHook kamu bernama beda (mis. <code>body</code> atau{' '}
              <code>package_name</code>), server tetap bisa membacanya otomatis.
            </p>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => setShowHmac((v) => !v)}
          className="w-full min-h-[42px] flex items-center justify-between text-[13px] font-semibold text-[#F2F2F2] cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <KeyRound className="w-3.5 h-3.5 text-[#A3A3A3]" />
            <span>HMAC SHA-256 (opsional)</span>
            {automation.has_hmac_secret ? (
              <span className="text-[11px] font-semibold text-[#8EC796]">· Aktif</span>
            ) : null}
          </span>
          {showHmac ? (
            <ChevronUp className="w-4 h-4 text-[#808080]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#808080]" />
          )}
        </button>

        {showHmac ? (
          <div className="mb-2 pt-1">
            <p className="text-[#808080] text-[12px] leading-[17px] mb-2">
              {automation.has_hmac_secret
                ? 'Signature HMAC SHA-256 aktif. Isi di bawah untuk mengganti secret.'
                : 'Opsional: samakan dengan signing secret di NotifyHook untuk verifikasi tambahan.'}
            </p>
            <Field
              label="Secret HMAC SHA-256"
              type="password"
              value={hmacInput}
              onChange={setHmacInput}
              placeholder="Tempel secret yang sama seperti di NotifyHook"
              testID="automation-hmac-input"
            />
            <div className="flex gap-2">
              <Button
                label="Simpan Secret"
                onClick={() => void saveHmac()}
                loading={savingHmac}
                className="flex-1"
              />
              {automation.has_hmac_secret ? (
                <Button
                  label="Hapus"
                  variant="ghost"
                  onClick={() => void clearHmac()}
                  loading={savingHmac}
                />
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="mt-2 flex gap-2">
        <Button
          label="Tes Parser GoPay"
          icon={<CheckCircle2 className="w-[17px] h-[17px]" />}
          variant="ghost"
          loading={testing}
          onClick={() => void runTest()}
          className="flex-1"
          testID="test-automation-button"
        />
        {logs.length > 0 ? (
          <Button
            label="Bersihkan"
            icon={<Trash2 className="w-[16px] h-[16px]" />}
            variant="ghost"
            onClick={() => void clearLogs()}
          />
        ) : null}
      </div>

      {logs.length > 0 ? (
        <div className="mt-3 pt-3 border-t border-[#1F1F1F] space-y-2">
          <div className="text-[12px] font-semibold text-[#A3A3A3]">
            Notifikasi terakhir ({Math.min(logs.length, 6)})
          </div>
          {logs.slice(0, 6).map((item) => {
            const st = logStyle(item.status);
            return (
              <div
                key={item.id}
                className="bg-[#141414] border border-[#222222] rounded-[12px] px-3 py-2 text-[12px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-[8px] border text-[10px] font-semibold ${st.color}`}
                  >
                    {st.label}
                  </span>
                  <span className="font-mono text-[11px] text-[#737373]">
                    {formatTimeWib(item.received_at)} WIB
                  </span>
                </div>
                <div className="text-[#E5E5E5] font-medium mt-1 truncate">
                  {item.amount ? rp(item.amount) + ' · ' : ''}
                  {item.note}
                </div>
                {item.text ? (
                  <div className="text-[#737373] text-[11px] mt-0.5 truncate">{item.text}</div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 pt-3 border-t border-[#1F1F1F] text-[12px] leading-[17px] text-[#808080]">
          Belum ada notifikasi dari NotifyHook yang masuk ke server ini. Pastikan aplikasi sudah di-<b className="text-[#D4D4D4]">Publish</b> dan URL webhook yang dipakai berasal dari link publik (bukan link preview/dev).
        </div>
      )}
    </Card>
  );
}
