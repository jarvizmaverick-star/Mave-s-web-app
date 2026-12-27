import { useEffect, useState } from 'react';
import { Check, Percent, Save, Tag } from 'lucide-react';
import { api, contentThumbSrc, rp } from '../api';
import { Button, Card, Field, Toggle, useToast } from './ui';
import { feedback } from '../sound';
import type { ContentItem, DiscountConfig, Settings } from '../types';

const DEFAULT_DISCOUNT: DiscountConfig = {
  enabled: false,
  title: 'Promo Spesial!',
  description: 'Klaim potongan harga untuk konten pilihan sekarang.',
  discount_type: 'percent',
  value: 20,
  scope: 'all',
  content_ids: [],
  button_label: 'Klaim Diskon',
};

function calcDiscounted(item: ContentItem, d: DiscountConfig): number {
  if (!d.enabled || d.value <= 0) return item.price;
  const hit =
    d.scope === 'all'
      ? true
      : d.scope === 'single'
        ? d.content_ids[0] === item.id
        : d.content_ids.includes(item.id);
  if (!hit) return item.price;
  const rawCut =
    d.discount_type === 'percent'
      ? Math.round((item.price * Math.min(95, d.value)) / 100)
      : Math.round(d.value);
  return Math.max(1000, item.price - Math.min(rawCut, Math.max(0, item.price - 1000)));
}

export function DiscountCard({ contents }: { contents: ContentItem[] }) {
  const toast = useToast();
  const [disc, setDisc] = useState<DiscountConfig>(DEFAULT_DISCOUNT);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<Settings>('/admin/settings')
      .then((s) => {
        if (s.discount) setDisc({ ...DEFAULT_DISCOUNT, ...s.discount });
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  if (!loaded) return null;

  const set = (patch: Partial<DiscountConfig>) => setDisc((prev) => ({ ...prev, ...patch }));

  const toggleContent = (id: string) => {
    feedback('tap', 0.4);
    if (disc.scope === 'single') {
      set({ content_ids: [id] });
      return;
    }
    const exists = disc.content_ids.includes(id);
    set({
      content_ids: exists
        ? disc.content_ids.filter((x) => x !== id)
        : [...disc.content_ids, id],
    });
  };

  const changeScope = (scope: DiscountConfig['scope']) => {
    feedback('tap', 0.4);
    if (scope === 'single') {
      set({ scope, content_ids: disc.content_ids.slice(0, 1) });
    } else {
      set({ scope });
    }
  };

  const save = async () => {
    if (disc.enabled && disc.value <= 0) {
      toast('Isi nilai diskon lebih dari 0', 'err');
      return;
    }
    if (disc.enabled && disc.scope !== 'all' && disc.content_ids.length === 0) {
      toast('Pilih minimal 1 konten target diskon', 'err');
      return;
    }
    setSaving(true);
    try {
      const updated = await api<Settings>('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          discount: {
            ...disc,
            title: disc.title.trim() || 'Promo Spesial!',
            description: disc.description.trim(),
            button_label: disc.button_label.trim() || 'Klaim Diskon',
          },
        }),
      });
      if (updated.discount) setDisc({ ...DEFAULT_DISCOUNT, ...updated.discount });
      feedback('success', 0.6);
      toast(disc.enabled ? 'Diskon konten aktif & tersimpan' : 'Pengaturan diskon tersimpan');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan diskon', 'err');
    } finally {
      setSaving(false);
    }
  };

  const activeTargets = contents.filter((c) => {
    if (disc.scope === 'all') return c.active;
    if (disc.scope === 'single') return disc.content_ids[0] === c.id;
    return disc.content_ids.includes(c.id);
  });

  const badgeText =
    disc.discount_type === 'percent' ? `DISKON ${disc.value || 0}%` : `HEMAT ${rp(disc.value || 0)}`;

  return (
    <Card testID="discount-settings-card">
      <div className="flex items-center gap-3 mb-2">
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
            disc.enabled ? 'bg-[#F2F2F2] text-[#111112]' : 'bg-[#2F2F32] text-[#A3A3A3]'
          }`}
        >
          <Tag className="w-[18px] h-[18px]" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display text-[16px] font-bold text-[#F2F2F2]">
            Diskon & Pengumuman
          </div>
          <p className="text-[#808080] text-[12px] leading-[17px]">
            Tampil sebagai banner kecil + tombol klaim di atas halaman tip & konten.
          </p>
        </div>
      </div>

      <Toggle
        label="Aktifkan diskon konten"
        hint="Audiens klik tombol klaim untuk memakai harga promo"
        value={disc.enabled}
        onChange={(v) => set({ enabled: v })}
        testID="discount-enabled-toggle"
      />

      <div className="mt-2 space-y-1">
        <Field
          label="Judul pengumuman"
          value={disc.title}
          maxLength={60}
          onChange={(v) => set({ title: v })}
          placeholder="Promo Spesial Live!"
          testID="discount-title-input"
        />
        <Field
          label="Keterangan singkat"
          value={disc.description}
          maxLength={140}
          onChange={(v) => set({ description: v })}
          placeholder="Klaim potongan harga untuk konten pilihan."
          testID="discount-desc-input"
        />
        <Field
          label="Teks tombol klaim"
          value={disc.button_label}
          maxLength={28}
          onChange={(v) => set({ button_label: v })}
          placeholder="Klaim Diskon"
          testID="discount-btn-label-input"
        />
      </div>

      <div className="mt-2">
        <div className="text-[12px] font-semibold text-[#A3A3A3] mb-2">Jenis potongan</div>
        <div className="grid grid-cols-2 gap-2 mb-3">
          {[
            { value: 'percent' as const, label: 'Persen (%)' },
            { value: 'fixed' as const, label: 'Nominal (Rp)' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() =>
                set({
                  discount_type: opt.value,
                  value: opt.value === 'percent' ? Math.min(95, disc.value || 20) : disc.value || 10000,
                })
              }
              className={`h-10 rounded-[12px] text-[13px] font-semibold border transition cursor-pointer ${
                disc.discount_type === opt.value
                  ? 'bg-[#F2F2F2] text-[#111112] border-[#F2F2F2]'
                  : 'bg-[#0A0A0A] text-[#A3A3A3] border-[#2F2F32] hover:text-[#F2F2F2]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <Field
          label={disc.discount_type === 'percent' ? 'Besar diskon (%)' : 'Potongan harga (Rp)'}
          value={String(disc.value || '')}
          inputMode="numeric"
          onChange={(v) => {
            const num = Number(v.replace(/\D/g, '')) || 0;
            set({ value: disc.discount_type === 'percent' ? Math.min(95, num) : num });
          }}
          testID="discount-value-input"
        />
      </div>

      <div className="mt-2">
        <div className="text-[12px] font-semibold text-[#A3A3A3] mb-2">Target konten</div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { value: 'single' as const, label: 'Satu' },
            { value: 'multiple' as const, label: 'Beberapa' },
            { value: 'all' as const, label: 'Semua' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => changeScope(opt.value)}
              className={`h-10 rounded-[12px] text-[12px] font-semibold border transition cursor-pointer ${
                disc.scope === opt.value
                  ? 'bg-[#F2F2F2] text-[#111112] border-[#F2F2F2]'
                  : 'bg-[#0A0A0A] text-[#A3A3A3] border-[#2F2F32] hover:text-[#F2F2F2]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {disc.scope !== 'all' ? (
          contents.length === 0 ? (
            <p className="text-[#808080] text-[12px] mt-3">
              Tambahkan konten dulu untuk memilih target diskon.
            </p>
          ) : (
            <div className="mt-3 space-y-2 max-h-[240px] overflow-y-auto pr-0.5">
              {contents.map((item) => {
                const selected =
                  disc.scope === 'single'
                    ? disc.content_ids[0] === item.id
                    : disc.content_ids.includes(item.id);
                const after = calcDiscounted(item, { ...disc, enabled: true });
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleContent(item.id)}
                    className={`w-full flex items-center gap-2.5 p-2.5 rounded-[14px] border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-[#222222] border-[#F2F2F2]'
                        : 'bg-[#0B0B0B] border-[#2F2F32] hover:border-[#404040]'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[#F2F2F2] border-[#F2F2F2] text-[#111112]'
                          : 'border-[#525252]'
                      }`}
                    >
                      {selected ? <Check className="w-3 h-3" strokeWidth={3} /> : null}
                    </div>
                    {contentThumbSrc(item) ? (
                      <img
                        src={contentThumbSrc(item)}
                        alt={item.title}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="w-9 h-9 rounded-[8px] object-cover shrink-0 bg-[#2F2F32]"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-[8px] bg-[#2F2F32] flex items-center justify-center shrink-0">
                        <Percent className="w-3.5 h-3.5 text-[#808080]" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-bold text-[#F2F2F2] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#A3A3A3] flex items-center gap-1.5">
                        <span className={selected ? 'line-through text-[#6E6E6E]' : ''}>
                          {rp(item.price)}
                        </span>
                        {selected ? (
                          <span className="font-semibold text-[#8EC796]">{rp(after)}</span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : null}
      </div>

      {/* Compact preview of top announcement bar */}
      <div className="mt-4 bg-[#0A0A0A] border border-[#2F2F2F] rounded-[16px] p-3">
        <div className="text-[10px] uppercase tracking-[0.14em] text-[#737373] mb-1.5">
          Preview banner pengumuman
        </div>
        <div className="flex items-center gap-2.5">
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-bold text-[#F2F2F2] flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-[#F2F2F2] text-[#111112] text-[10px] font-extrabold">
                {badgeText}
              </span>
              <span className="truncate">{disc.title || 'Promo Spesial!'}</span>
            </div>
            <div className="text-[11px] text-[#A3A3A3] truncate mt-0.5">
              {disc.scope === 'all'
                ? `Semua konten (${activeTargets.length})`
                : activeTargets.length === 1
                  ? `Khusus: ${activeTargets[0].title}`
                  : `${activeTargets.length} konten dipilih`}
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-full bg-[#F2F2F2] text-[#111112] text-[11px] font-extrabold shrink-0">
            {disc.button_label || 'Klaim Diskon'}
          </span>
        </div>
      </div>

      <Button
        label="Simpan Diskon"
        icon={<Save className="w-[17px] h-[17px]" />}
        onClick={() => void save()}
        loading={saving}
        className="w-full mt-4"
        testID="save-discount-button"
      />
    </Card>
  );
}
