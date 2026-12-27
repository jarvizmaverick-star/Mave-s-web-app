import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Save,
  Star,
  Trash2,
} from 'lucide-react';
import { api, copyText, rp } from '../api';
import { Button, Card, SectionLabel, Toggle, useToast } from '../components/ui';
import { feedback } from '../sound';
import type {
  AudioAdminPayload,
  AudioConfig,
  AudioOrder,
  AudioTestimonial,
} from '../types';

type SubTab = 'orders' | 'testimonials' | 'caption';

const STATUS_META: Record<
  AudioOrder['status'],
  { label: string; cls: string }
> = {
  awaiting_payment: {
    label: 'Belum bayar',
    cls: 'border-[#5C4E38] text-[#D8C39E] bg-[#A39171]/10',
  },
  queue: {
    label: 'Antrean',
    cls: 'border-[#404040] text-[#E5E5E5] bg-white/5',
  },
  progress: {
    label: 'Diproses',
    cls: 'border-[#5A6E8C] text-[#B8CCE8] bg-[#5A6E8C]/15',
  },
  done: {
    label: 'Selesai',
    cls: 'border-[#4F6B54] text-[#B8D8BD] bg-[#66806A]/15',
  },
};

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function CompactRow({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  inputMode,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  type?: string;
}) {
  const cls =
    'w-full bg-[#121213] border border-[#333336] focus:border-[#8E8E93] rounded-[12px] text-[#F2F2F2] placeholder-[#8A8A8F] text-[13px] px-3 py-2 transition-colors';
  return (
    <label className="block py-2 border-b border-[#222] last:border-b-0">
      <span className="block text-[#808080] text-[11px] font-medium tracking-[0.2px] mb-1">
        {label}
      </span>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={3}
          className={`${cls} resize-y min-h-[68px] leading-snug`}
        />
      ) : (
        <input
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={cls}
        />
      )}
    </label>
  );
}

export function AudioAdminScreen({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const toast = useToast();
  const [data, setData] = useState<AudioAdminPayload | null>(null);
  const [tab, setTab] = useState<SubTab>('orders');
  const [draft, setDraft] = useState<AudioConfig | null>(null);
  const [limitsText, setLimitsText] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingOpen, setSavingOpen] = useState(false);
  const [driveDrafts, setDriveDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async (syncDraft = false) => {
    try {
      const res = await api<AudioAdminPayload>('/admin/audio');
      setData(res);
      setDriveDrafts((prev) => {
        const next = { ...prev };
        for (const o of res.orders) {
          if (next[o.id] === undefined) next[o.id] = o.drive_link || '';
        }
        return next;
      });
      if (syncDraft || !draft) {
        setDraft(res.config);
        setLimitsText((res.config.limits || []).join('\n'));
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memuat data audio', 'err');
    }
  }, [draft, toast]);

  useEffect(() => {
    void load(false);
  }, [refreshSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const audioUrl = `${window.location.origin}/tip#audio`;

  const toggleOpen = async (open: boolean) => {
    if (!data) return;
    setSavingOpen(true);
    try {
      const updated = await api<AudioConfig>('/admin/audio/config', {
        method: 'PUT',
        body: JSON.stringify({ ...data.config, open }),
      });
      setData((prev) => (prev ? { ...prev, config: updated } : prev));
      setDraft((prev) => (prev ? { ...prev, open: updated.open } : updated));
      toast(open ? 'Order Custom Audio dibuka' : 'Order Custom Audio ditutup');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal mengubah status', 'err');
    } finally {
      setSavingOpen(false);
    }
  };

  const updateOrderStatus = async (order: AudioOrder, status: AudioOrder['status']) => {
    setBusyId(order.id);
    try {
      const dl = (driveDrafts[order.id] ?? order.drive_link ?? '').trim();
      if (dl && !/^https?:\/\//i.test(dl)) {
        toast('Link Drive harus diawali http:// atau https://', 'err');
        return;
      }
      const updated = await api<AudioOrder>(`/admin/audio/orders/${encodeURIComponent(order.id)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, drive_link: dl }),
      });
      setData((prev) =>
        prev
          ? { ...prev, orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)) }
          : prev,
      );
      setDriveDrafts((prev) => ({ ...prev, [updated.id]: updated.drive_link || '' }));
      feedback('success', 0.55);
      toast(`Status diubah ke ${STATUS_META[updated.status].label}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal update order', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const saveDriveOnly = async (order: AudioOrder) => {
    await updateOrderStatus(order, order.status);
  };

  const deleteOrder = async (id: string) => {
    if (confirmDelete !== `order:${id}`) {
      setConfirmDelete(`order:${id}`);
      return;
    }
    setBusyId(id);
    try {
      await api(`/admin/audio/orders/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setData((prev) => (prev ? { ...prev, orders: prev.orders.filter((o) => o.id !== id) } : prev));
      setConfirmDelete(null);
      toast('Order dihapus');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus order', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const toggleTestimonial = async (t: AudioTestimonial) => {
    setBusyId(t.id);
    try {
      const updated = await api<AudioTestimonial>(
        `/admin/audio/testimonials/${encodeURIComponent(t.id)}/toggle`,
        { method: 'POST' },
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              testimonials: prev.testimonials.map((x) => (x.id === updated.id ? updated : x)),
            }
          : prev,
      );
      toast(updated.visible ? 'Testimoni ditampilkan' : 'Testimoni disembunyikan');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal mengubah testimoni', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const deleteTestimonial = async (id: string) => {
    if (confirmDelete !== `testi:${id}`) {
      setConfirmDelete(`testi:${id}`);
      return;
    }
    setBusyId(id);
    try {
      await api(`/admin/audio/testimonials/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setData((prev) =>
        prev ? { ...prev, testimonials: prev.testimonials.filter((x) => x.id !== id) } : prev,
      );
      setConfirmDelete(null);
      toast('Testimoni dihapus');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus testimoni', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const saveConfig = async () => {
    if (!draft) return;
    setSavingConfig(true);
    try {
      const payload: AudioConfig = {
        ...draft,
        open: data?.config.open ?? draft.open,
        limits: limitsText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
      };
      const updated = await api<AudioConfig>('/admin/audio/config', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setData((prev) => (prev ? { ...prev, config: updated } : prev));
      setDraft(updated);
      setLimitsText((updated.limits || []).join('\n'));
      feedback('success', 0.65);
      toast('Caption & harga tersimpan');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan caption', 'err');
    } finally {
      setSavingConfig(false);
    }
  };

  const setField = <K extends keyof AudioConfig>(key: K, value: AudioConfig[K]) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  if (!data) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-[#F2F2F2]" />
      </div>
    );
  }

  const activeQueueCount = data.orders.filter(
    (o) => o.status === 'queue' || o.status === 'progress',
  ).length;

  return (
    <div data-testid="audio-admin-screen" className="min-h-full flex flex-col">
      <header className="sticky top-0 z-20 ts-glass-chrome px-4 pt-5 pb-3 border-b">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-[30px] font-extrabold tracking-[-0.6px] text-[#F2F2F2]">
            Custom Audio
          </h1>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                await copyText(audioUrl);
                feedback('success', 0.5);
                toast('Link Custom Audio disalin');
              }}
              className="h-9 px-3 rounded-full border border-[#333] text-[#E5E5E5] text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-white/5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Salin</span>
            </button>
            <a
              href={audioUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3 rounded-full bg-white text-black text-[12px] font-bold inline-flex items-center gap-1.5"
            >
              <span>Buka</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      <div className="px-4 pb-28 pt-4">
        <Card className="py-2">
          <div className={savingOpen ? 'opacity-60 pointer-events-none' : ''}>
            <Toggle
              label="Order Dibuka"
              hint={
                data.config.open
                  ? `Aktif · ${activeQueueCount} antrean berjalan`
                  : 'Ditutup sementara di halaman /tip'
              }
              value={data.config.open}
              onChange={(v) => void toggleOpen(v)}
              testID="audio-open-toggle"
            />
          </div>
        </Card>

        <div className="grid grid-cols-3 gap-1 bg-[#121212] border border-[#242424] rounded-full p-1 mt-4">
          {(
            [
              { key: 'orders', label: `Antrean (${data.orders.length})` },
              { key: 'testimonials', label: `Testi (${data.testimonials.length})` },
              { key: 'caption', label: 'Caption' },
            ] as { key: SubTab; label: string }[]
          ).map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                data-testid={`audio-subtab-${t.key}`}
                onClick={() => {
                  feedback('tap', 0.45);
                  setConfirmDelete(null);
                  setTab(t.key);
                }}
                className={`h-9 rounded-full font-display text-[11px] font-bold transition cursor-pointer truncate px-1 ${
                  active ? 'bg-white text-black' : 'text-[#808080] hover:text-[#EAEAEA]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'orders' ? (
          <div className="mt-4 flex flex-col gap-3">
            {data.orders.length === 0 ? (
              <Card className="py-10 text-center">
                <p className="text-[#808080] text-[13px]">Belum ada pesanan Custom Audio.</p>
              </Card>
            ) : (
              data.orders.map((o) => {
                const st = STATUS_META[o.status];
                const isBusy = busyId === o.id;
                const confirming = confirmDelete === `order:${o.id}`;
                return (
                  <Card key={o.id} className="space-y-3" testID={`audio-order-${o.id}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              o.rating === 'NSFW'
                                ? 'border-[#8C5A5A] text-[#E6B3B3] bg-[#8C5A5A]/15'
                                : 'border-[#3A3A3A] text-[#E5E5E5] bg-white/5'
                            }`}
                          >
                            {o.rating}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${st.cls}`}>
                            {st.label}
                          </span>
                          {o.is_8d ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-[#444] text-[#D4D4D4]">
                              8D
                            </span>
                          ) : null}
                        </div>
                        <div className="font-display text-[17px] font-extrabold text-[#F2F2F2] mt-1.5">
                          {rp(o.total)}
                        </div>
                        <div className="text-[#808080] text-[12px]">
                          {o.pkg_label} · {o.minutes} mnt · {o.format} · {o.style === 'script' ? 'Script' : 'Improv'}
                        </div>
                      </div>
                      <span className="text-[#666] text-[11px] shrink-0">{fmtDate(o.created_at)}</span>
                    </div>

                    <div className="bg-[#0B0B0B] border border-[#222] rounded-[14px] p-3 space-y-2 text-[12px]">
                      {o.name ? (
                        <div>
                          <span className="text-[#666]">Panggilan: </span>
                          <span className="text-[#EAEAEA] font-medium">{o.name}</span>
                        </div>
                      ) : null}
                      <div>
                        <span className="text-[#666]">Tema: </span>
                        <span className="text-[#F2F2F2] whitespace-pre-wrap">{o.theme}</span>
                      </div>
                      {o.script ? (
                        <div>
                          <span className="text-[#666]">Script: </span>
                          <span className="text-[#D4D4D4] whitespace-pre-wrap">{o.script}</span>
                        </div>
                      ) : null}
                      {o.avoid ? (
                        <div>
                          <span className="text-[#A37B7B]">Hindari: </span>
                          <span className="text-[#E6C3C3] whitespace-pre-wrap">{o.avoid}</span>
                        </div>
                      ) : null}
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#1E1E1E]">
                        <div className="min-w-0 truncate">
                          <span className="text-[#666] uppercase text-[10px] font-semibold mr-1">
                            {o.channel}:
                          </span>
                          <span className="text-[#EAEAEA] font-mono text-[12px]">{o.contact}</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await copyText(o.contact);
                            toast('Kontak disalin');
                          }}
                          className="text-[#BDBDBD] hover:text-white p-1 rounded cursor-pointer shrink-0"
                          title="Salin kontak"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        value={driveDrafts[o.id] ?? o.drive_link ?? ''}
                        onChange={(e) =>
                          setDriveDrafts((prev) => ({ ...prev, [o.id]: e.target.value }))
                        }
                        placeholder="Link Google Drive (opsional)"
                        className="flex-1 min-w-0 bg-[#121213] border border-[#333336] focus:border-[#8E8E93] rounded-[12px] text-[#F2F2F2] placeholder-[#8A8A8F] text-[12px] px-3 py-2"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void saveDriveOnly(o)}
                        className="h-[36px] w-[36px] rounded-[12px] border border-[#333] flex items-center justify-center text-[#EAEAEA] hover:bg-white/5 cursor-pointer shrink-0 disabled:opacity-40"
                        title="Simpan link Drive"
                      >
                        <Save className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {o.status !== 'progress' && o.status !== 'done' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateOrderStatus(o, 'progress')}
                          className="flex-1 h-9 rounded-full bg-white text-black font-display text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Mulai</span>
                        </button>
                      ) : null}
                      {o.status !== 'done' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateOrderStatus(o, 'done')}
                          className="flex-1 h-9 rounded-full border border-[#4F6B54] bg-[#66806A]/20 text-[#D7EEDB] font-display text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Selesai</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateOrderStatus(o, 'queue')}
                          className="flex-1 h-9 rounded-full border border-[#333] text-[#D4D4D4] font-display text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                        >
                          <span>Kembalikan ke Antrean</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void deleteOrder(o.id)}
                        className={`h-9 px-3 rounded-full border text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                          confirming
                            ? 'border-[#B85C5C] bg-[#8C5A5A]/30 text-[#FFD6D6]'
                            : 'border-[#333] text-[#A0A0A0] hover:text-[#E6B3B3]'
                        }`}
                        title="Hapus order"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {confirming ? <span>Yakin?</span> : null}
                      </button>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        ) : null}

        {tab === 'testimonials' ? (
          <div className="mt-4 flex flex-col gap-3">
            {data.testimonials.length === 0 ? (
              <Card className="py-10 text-center">
                <Star className="w-6 h-6 text-[#555] mx-auto mb-2" />
                <p className="text-[#808080] text-[13px]">Belum ada testimoni masuk.</p>
              </Card>
            ) : (
              data.testimonials.map((t) => {
                const isBusy = busyId === t.id;
                const confirming = confirmDelete === `testi:${t.id}`;
                return (
                  <Card key={t.id} className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3.5 h-3.5 ${
                                i < t.rating
                                  ? 'fill-white text-white'
                                  : 'text-[#3A3A3A]'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="font-display text-[14px] font-bold text-[#F2F2F2] mt-1">
                          {t.name}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          t.visible
                            ? 'border-[#4F6B54] text-[#B8D8BD] bg-[#66806A]/15'
                            : 'border-[#3A3A3A] text-[#808080]'
                        }`}
                      >
                        {t.visible ? 'Tampil' : 'Tersembunyi'}
                      </span>
                    </div>
                    <p className="text-[#D4D4D4] text-[13px] leading-relaxed whitespace-pre-wrap">
                      “{t.message}”
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void toggleTestimonial(t)}
                        className="flex-1 h-9 rounded-full border border-[#333] text-[#EAEAEA] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-white/5 cursor-pointer disabled:opacity-40"
                      >
                        {t.visible ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Sembunyikan</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Tampilkan</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void deleteTestimonial(t.id)}
                        className={`h-9 px-3 rounded-full border text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                          confirming
                            ? 'border-[#B85C5C] bg-[#8C5A5A]/30 text-[#FFD6D6]'
                            : 'border-[#333] text-[#A0A0A0] hover:text-[#E6B3B3]'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {confirming ? <span>Yakin?</span> : null}
                      </button>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        ) : null}

        {tab === 'caption' && draft ? (
          <div>
            <SectionLabel>Harga & estimasi</SectionLabel>
            <Card className="py-2">
              <CompactRow
                label="Raw Audio per 5 menit (Rp)"
                inputMode="numeric"
                value={String(draft.raw_price_per_5)}
                onChange={(v) =>
                  setField('raw_price_per_5', Number(v.replace(/\D/g, '')) || 0)
                }
              />
              <CompactRow
                label="Full SFX per 5 menit (Rp)"
                inputMode="numeric"
                value={String(draft.sfx_price_per_5)}
                onChange={(v) =>
                  setField('sfx_price_per_5', Number(v.replace(/\D/g, '')) || 0)
                }
              />
              <CompactRow
                label="Add-on 8D Audio flat (Rp)"
                inputMode="numeric"
                value={String(draft.d8_price_flat)}
                onChange={(v) =>
                  setField('d8_price_flat', Number(v.replace(/\D/g, '')) || 0)
                }
              />
              <CompactRow
                label="Maks hari per order"
                inputMode="numeric"
                value={String(draft.max_days_per_order)}
                onChange={(v) =>
                  setField('max_days_per_order', Math.max(1, Number(v.replace(/\D/g, '')) || 1))
                }
              />
              <CompactRow
                label="Catatan estimasi"
                value={draft.eta_note}
                onChange={(v) => setField('eta_note', v)}
                placeholder="1–3 hari kerja"
              />
            </Card>

            <SectionLabel>Judul & deskripsi opsi</SectionLabel>
            <Card className="py-2">
              <CompactRow
                label="Judul utama"
                value={draft.hero_title}
                onChange={(v) => setField('hero_title', v)}
              />
              <CompactRow
                label="Subjudul singkat"
                value={draft.hero_sub}
                onChange={(v) => setField('hero_sub', v)}
              />
              <CompactRow
                label="Caption SFW"
                value={draft.sfw_desc}
                onChange={(v) => setField('sfw_desc', v)}
              />
              <CompactRow
                label="Caption NSFW (18+)"
                value={draft.nsfw_desc}
                onChange={(v) => setField('nsfw_desc', v)}
              />
              <CompactRow
                label="Caption Raw Audio"
                value={draft.raw_desc}
                onChange={(v) => setField('raw_desc', v)}
              />
              <CompactRow
                label="Caption Full SFX"
                value={draft.sfx_desc}
                onChange={(v) => setField('sfx_desc', v)}
              />
              <CompactRow
                label="Caption 8D Audio"
                value={draft.d8_desc}
                onChange={(v) => setField('d8_desc', v)}
              />
              <CompactRow
                label="Arahan kolom tema"
                value={draft.theme_hint}
                onChange={(v) => setField('theme_hint', v)}
              />
              <CompactRow
                label="Catatan hak guna"
                value={draft.rights_note}
                onChange={(v) => setField('rights_note', v)}
              />
            </Card>

            <SectionLabel>Kontak konsul (Discord & Email) & batasan</SectionLabel>
            <Card className="py-2">
              <CompactRow
                label="Link / username Discord"
                value={draft.discord_url}
                onChange={(v) => setField('discord_url', v)}
                placeholder="https://discord.gg/... atau @username"
              />
              <CompactRow
                label="Email kontak"
                type="email"
                value={draft.contact_email}
                onChange={(v) => setField('contact_email', v)}
                placeholder="nama@email.com"
              />
              <CompactRow
                label="Batasan (1 baris = 1 poin)"
                value={limitsText}
                onChange={setLimitsText}
                multiline
              />
            </Card>

            <Button
              label="Simpan Caption"
              icon={<Save className="w-[18px] h-[18px]" />}
              onClick={() => void saveConfig()}
              loading={savingConfig}
              className="w-full mt-5"
              testID="save-audio-config-button"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
