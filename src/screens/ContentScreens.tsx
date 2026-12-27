import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  Lock,
  Package,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { api, compressThumbnailToDataUrl, contentThumbSrc, rp, uploadMediaFile } from '../api';
import { DiscountCard } from '../components/DiscountCard';
import { Button, Card, Field, SectionLabel, Toggle, useToast } from '../components/ui';
import { feedback } from '../sound';
import type { ContentItem } from '../types';

export function ContentListScreen({
  onBack,
  onAdd,
  onEdit,
}: {
  onBack: () => void;
  onAdd: () => void;
  onEdit: (id: string) => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dragState, setDragState] = useState<{
    id: string;
    startIdx: number;
    targetIdx: number;
    dy: number;
    rowHeight: number;
  } | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    startIdx: number;
    targetIdx: number;
    startY: number;
    midYs: number[];
    rowHeight: number;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api<ContentItem[]>('/admin/contents');
      setItems(list);
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startDrag = (e: React.PointerEvent, idx: number, itemId: string) => {
    if (items.length < 2) return;
    e.preventDefault();
    e.stopPropagation();
    const container = listRef.current;
    if (!container) return;
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-drag-row]'));
    if (!rows[idx]) return;
    const midYs = rows.map((el) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    const rowHeight = rows[idx].getBoundingClientRect().height + 12;
    dragRef.current = {
      id: itemId,
      startIdx: idx,
      targetIdx: idx,
      startY: e.clientY,
      midYs,
      rowHeight,
    };
    setDragState({ id: itemId, startIdx: idx, targetIdx: idx, dy: 0, rowHeight });
    feedback('tap', 0.45);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }

    const onMove = (ev: PointerEvent) => {
      const st = dragRef.current;
      if (!st) return;
      const dy = ev.clientY - st.startY;
      const centerY = st.midYs[st.startIdx] + dy;
      let nextIdx = st.startIdx;
      for (let i = 0; i < st.midYs.length; i++) {
        if (i < st.startIdx && centerY < st.midYs[i]) nextIdx = Math.min(nextIdx, i);
        if (i > st.startIdx && centerY > st.midYs[i]) nextIdx = Math.max(nextIdx, i);
      }
      st.targetIdx = nextIdx;
      setDragState({
        id: st.id,
        startIdx: st.startIdx,
        targetIdx: nextIdx,
        dy,
        rowHeight: st.rowHeight,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const st = dragRef.current;
      dragRef.current = null;
      setDragState(null);
      if (!st || st.targetIdx === st.startIdx) return;

      const prev = items.slice();
      const next = items.slice();
      const [moved] = next.splice(st.startIdx, 1);
      next.splice(st.targetIdx, 0, moved);
      setItems(next);
      feedback('success', 0.55);

      void api<ContentItem[]>('/admin/contents/reorder', {
        method: 'POST',
        body: JSON.stringify({ ids: next.map((x) => x.id) }),
      })
        .then(() => {
          toast('Urutan konten disimpan');
        })
        .catch((err) => {
          setItems(prev);
          toast(err instanceof Error ? err.message : 'Gagal menyimpan urutan', 'err');
        });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div data-testid="content-list-screen" className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-20 flex items-center gap-2 ts-glass-chrome px-2 pt-4 pb-3 border-b">
        <button
          type="button"
          data-testid="content-list-back"
          onClick={() => {
            feedback('tap', 0.45);
            onBack();
          }}
          className="w-[44px] h-[44px] flex items-center justify-center text-[#F2F2F2] cursor-pointer"
        >
          <ArrowLeft className="w-[22px] h-[22px]" />
        </button>
        <h1 className="font-display text-[26px] font-extrabold text-[#F2F2F2]">Konten</h1>
      </header>

      <div className="flex-1 p-4 pb-[calc(104px+env(safe-area-inset-bottom))] flex flex-col gap-3">
        <DiscountCard contents={items} />
        <div className="flex items-center justify-between gap-2">
          <SectionLabel>{`Daftar konten (${items.length})`}</SectionLabel>
          {items.length > 1 ? (
            <span className="text-[11px] text-[#8E8E93]">Geser ⋮⋮ untuk atur urutan</span>
          ) : null}
        </div>
        {loading ? (
          <div className="flex justify-center pt-12">
            <Loader2 className="w-6 h-6 animate-spin text-[#F2F2F2]" />
          </div>
        ) : items.length === 0 ? (
          <div
            data-testid="content-list-empty"
            className="flex flex-col items-center text-center pt-16 px-8 gap-2"
          >
            <Package className="w-10 h-10 text-[#404040]" />
            <div className="font-display text-[18px] font-bold text-[#F2F2F2] mt-2">
              Belum ada konten
            </div>
            <p className="text-[#808080] text-[13px] leading-[19px]">
              Tambahkan konten berbayar. Link Google Drive hanya terlihat olehmu.
            </p>
          </div>
        ) : (
          <div ref={listRef} className="flex flex-col gap-3">
            {items.map((item, idx) => {
              const isDragging = dragState?.id === item.id;
              let shift = 0;
              if (dragState && !isDragging) {
                if (dragState.targetIdx > dragState.startIdx && idx > dragState.startIdx && idx <= dragState.targetIdx) {
                  shift = -dragState.rowHeight;
                } else if (dragState.targetIdx < dragState.startIdx && idx >= dragState.targetIdx && idx < dragState.startIdx) {
                  shift = dragState.rowHeight;
                }
              }
              return (
                <div
                  key={item.id}
                  data-drag-row
                  data-testid={`content-card-${item.id}`}
                  style={{
                    animationDelay: dragState ? '0ms' : `${Math.min(idx, 6) * 35}ms`,
                    transform: isDragging
                      ? `translate3d(0, ${dragState.dy}px, 0) scale(1.028)`
                      : shift
                        ? `translate3d(0, ${shift}px, 0)`
                        : undefined,
                    transition: isDragging
                      ? 'box-shadow 160ms ease, border-color 160ms ease'
                      : dragState
                        ? 'transform 220ms cubic-bezier(0.22, 1.15, 0.36, 1)'
                        : undefined,
                    zIndex: isDragging ? 20 : undefined,
                  }}
                  className={`${dragState ? '' : 'ts-rise'} relative w-full flex items-center gap-2 bg-[#171717] rounded-[20px] border p-3 text-left ${
                    isDragging
                      ? 'border-white/35 shadow-[0_20px_44px_-12px_rgba(0,0,0,0.85)]'
                      : 'border-[#2F2F32] hover:border-[#404040]'
                  }`}
                >
                  {items.length > 1 ? (
                    <button
                      type="button"
                      data-testid={`content-drag-${item.id}`}
                      aria-label="Geser urutan"
                      onPointerDown={(e) => startDrag(e, idx, item.id)}
                      className="w-7 h-12 -ml-1 flex items-center justify-center rounded-[10px] text-[#6E6E75] hover:text-[#F2F2F2] hover:bg-white/[0.06] touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="w-[18px] h-[18px]" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      if (dragRef.current) return;
                      feedback('tap', 0.5);
                      onEdit(item.id);
                    }}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                  >
                    {contentThumbSrc(item) ? (
                      <img
                        src={contentThumbSrc(item)}
                        alt={item.title}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="w-16 h-16 rounded-[12px] object-cover shrink-0 bg-[#2F2F32]"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-[12px] bg-[#2F2F32] flex items-center justify-center shrink-0">
                        <ImageIcon className="w-5 h-5 text-[#8E8E93]" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="font-display text-[16px] font-extrabold text-[#F2F2F2] truncate">
                        {item.title}
                      </div>
                      <div className="text-[#D4D4D4] text-[13px] mt-0.5 truncate">
                        {item.caption || '—'}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="font-display text-[14px] font-bold text-[#F2F2F2]">
                          {rp(item.price)}
                        </span>
                        {!item.active ? (
                          <span className="text-[#A39171] text-[11px]">Disembunyikan</span>
                        ) : null}
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-[#808080] shrink-0" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-[448px] z-30">
        <Button
          label="Tambah Konten"
          icon={<Plus className="w-[18px] h-[18px]" />}
          onClick={onAdd}
          className="w-full shadow-2xl"
          testID="content-add-button"
        />
      </div>
    </div>
  );
}

export function ContentEditScreen({
  id,
  onBack,
}: {
  id?: string;
  onBack: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState({
    thumbnail_id: '',
    thumbnail_data: '',
    title: '',
    caption: '',
    description: '',
    price: '',
    drive_link: '',
    active: true,
  });
  const [loaded, setLoaded] = useState(!id);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const delTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const thumbInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!id) return;
    api<ContentItem[]>('/admin/contents')
      .then((list) => {
        const hit = list.find((c) => c.id === id);
        if (!hit) {
          setMissing(true);
          return;
        }
        setF({
          thumbnail_id: hit.thumbnail_id,
          thumbnail_data: hit.thumbnail_data || '',
          title: hit.title,
          caption: hit.caption,
          description: hit.description,
          price: String(hit.price),
          drive_link: hit.drive_link,
          active: hit.active,
        });
        setLoaded(true);
      })
      .catch(() => setMissing(true));
  }, [id]);

  const set = (p: Partial<typeof f>) => setF((prev) => ({ ...prev, ...p }));

  const handleThumbFile = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const [compressed, uploaded] = await Promise.all([
        compressThumbnailToDataUrl(file).catch(() => ''),
        uploadMediaFile(file).catch(() => null),
      ]);
      if (!compressed && !uploaded) {
        throw new Error('Upload thumbnail gagal');
      }
      set({
        thumbnail_id: uploaded ? uploaded.id : f.thumbnail_id,
        thumbnail_data: compressed || f.thumbnail_data,
      });
      feedback('success', 0.65);
    } catch (e) {
      feedback('error', 0.65);
      toast(e instanceof Error ? e.message : 'Upload thumbnail gagal', 'err');
    } finally {
      setUploading(false);
      if (thumbInputRef.current) thumbInputRef.current.value = '';
    }
  };

  const save = async () => {
    const price = Number(f.price.replace(/\D/g, ''));
    if (!f.title.trim()) {
      toast('Judul wajib diisi', 'err');
      return;
    }
    if (price < 1000) {
      toast('Harga minimal Rp 1.000', 'err');
      return;
    }
    if (!/^https?:\/\//i.test(f.drive_link.trim())) {
      toast('Link Google Drive harus diawali https://', 'err');
      return;
    }
    setSaving(true);
    try {
      await api(id ? `/admin/contents/${id}` : '/admin/contents', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...f,
          title: f.title.trim(),
          caption: f.caption.trim(),
          description: f.description.trim(),
          drive_link: f.drive_link.trim(),
          price,
        }),
      });
      feedback('success', 0.65);
      toast(id ? 'Konten diperbarui' : 'Konten ditambahkan');
      onBack();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan konten', 'err');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!id) return;
    if (delTimer.current) clearTimeout(delTimer.current);
    if (!confirmDel) {
      setConfirmDel(true);
      delTimer.current = setTimeout(() => setConfirmDel(false), 3000);
      return;
    }
    try {
      await api(`/admin/contents/${id}`, { method: 'DELETE' });
      feedback('toggle_off', 0.6);
      toast('Konten dihapus');
      onBack();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus', 'err');
    }
  };

  return (
    <div data-testid="content-edit-screen" className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-20 flex items-center gap-2 ts-glass-chrome px-2 pt-4 pb-3 border-b">
        <button
          type="button"
          data-testid="content-edit-back"
          onClick={() => {
            feedback('tap', 0.45);
            onBack();
          }}
          className="w-[44px] h-[44px] flex items-center justify-center text-[#F2F2F2] cursor-pointer"
        >
          <ArrowLeft className="w-[22px] h-[22px]" />
        </button>
        <h1 className="font-display text-[24px] font-extrabold text-[#F2F2F2]">
          {id ? 'Edit Konten' : 'Konten Baru'}
        </h1>
      </header>

      <div className="p-4 pb-16">
        {missing ? (
          <p data-testid="content-missing" className="text-[#808080] text-[13px]">
            Konten tidak ditemukan atau sudah dihapus.
          </p>
        ) : !loaded ? (
          <div className="flex justify-center pt-12">
            <Loader2 className="w-6 h-6 animate-spin text-[#F2F2F2]" />
          </div>
        ) : (
          <>
            <input
              ref={thumbInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleThumbFile(e.target.files?.[0])}
            />
            <button
              type="button"
              data-testid="content-thumb-button"
              onClick={() => thumbInputRef.current?.click()}
              className="w-full aspect-[16/10] rounded-[20px] overflow-hidden border border-[#2F2F32] bg-[#171717] flex items-center justify-center cursor-pointer"
            >
              {contentThumbSrc(f) ? (
                <img
                  src={contentThumbSrc(f)}
                  alt="Thumbnail"
                  data-testid="content-thumb-image"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-[#8E8E93]">
                  {uploading ? (
                    <Loader2 className="w-7 h-7 animate-spin" />
                  ) : (
                    <ImageIcon className="w-7 h-7" />
                  )}
                  <span className="text-[12px]">
                    {uploading ? 'Mengupload…' : 'Tap untuk upload thumbnail'}
                  </span>
                </div>
              )}
            </button>
            {contentThumbSrc(f) ? (
              <Button
                label="Hapus thumbnail"
                icon={<X className="w-[18px] h-[18px]" />}
                variant="ghost"
                onClick={() => set({ thumbnail_id: '', thumbnail_data: '' })}
                className="w-full mt-2"
                testID="content-thumb-remove"
              />
            ) : null}

            <SectionLabel>Info publik</SectionLabel>
            <Card>
              <Field
                label="Judul"
                value={f.title}
                maxLength={80}
                onChange={(v) => set({ title: v })}
                testID="content-title-input"
              />
              <Field
                label="Caption"
                value={f.caption}
                maxLength={140}
                onChange={(v) => set({ caption: v })}
                testID="content-caption-input"
              />
              <Field
                label="Deskripsi"
                value={f.description}
                maxLength={2000}
                multiline
                onChange={(v) => set({ description: v })}
                testID="content-description-input"
              />
              <Field
                label="Harga (Rp)"
                value={f.price}
                inputMode="numeric"
                onChange={(v) => set({ price: v.replace(/\D/g, '') })}
                testID="content-price-input"
              />
              <Toggle
                label="Tampilkan di halaman publik"
                value={f.active}
                onChange={(v) => set({ active: v })}
                testID="content-active-toggle"
              />
            </Card>

            <SectionLabel>Rahasia (hanya kamu)</SectionLabel>
            <Card>
              <Field
                label="Link Google Drive"
                value={f.drive_link}
                onChange={(v) => set({ drive_link: v })}
                placeholder="https://drive.google.com/..."
                testID="content-drive-input"
              />
              <div className="flex gap-1.5 items-start text-[#808080] text-[12px] leading-[17px]">
                <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Tidak pernah ditampilkan ke publik. Dipakai saat kamu mengundang email pembeli.
                </span>
              </div>
            </Card>

            <Button
              label="Simpan Konten"
              icon={<Save className="w-[18px] h-[18px]" />}
              onClick={save}
              loading={saving}
              className="w-full mt-6"
              testID="content-save-button"
            />
            {id ? (
              <Button
                label={confirmDel ? 'Yakin hapus konten?' : 'Hapus Konten'}
                icon={<Trash2 className="w-[18px] h-[18px]" />}
                variant="danger"
                onClick={remove}
                className="w-full mt-3"
                testID="content-delete-button"
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
