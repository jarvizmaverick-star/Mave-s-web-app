import { useCallback, useEffect, useRef, useState } from 'react';
import { Inbox, Loader2 } from 'lucide-react';
import { api, rp, rpShort } from '../api';
import { deleteTipFromCloud } from '../cloudSync';
import { TipSheet } from '../components/TipSheet';
import { Chip, useToast } from '../components/ui';
import { auth } from '../firebase';
import { feedback, playSound } from '../sound';
import type { Stats, Tip } from '../types';

const FILTERS = [
  { key: 'pending', label: 'Pending' },
  { key: 'waiting', label: 'Belum klaim' },
  { key: 'approved', label: 'Disetujui' },
  { key: 'rejected', label: 'Ditolak' },
] as const;

type FilterKey = (typeof FILTERS)[number]['key'];

export function VerifyScreen({ refreshSignal }: { refreshSignal: number }) {
  const toast = useToast();
  const [filter, setFilter] = useState<FilterKey>('pending');
  const [tips, setTips] = useState<Tip[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Tip | null>(null);
  const [busy, setBusy] = useState(false);
  const lastPending = useRef<number | null>(null);

  const loadData = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const [t, s] = await Promise.all([
          api<Tip[]>(`/admin/tips?status=${filter}`),
          api<Stats>('/admin/stats'),
        ]);
        setTips(t);
        setStats(s);
        if (lastPending.current !== null && s.pending > lastPending.current) {
          playSound('alert', 0.75);
          toast('Tip baru menunggu verifikasi');
        }
        lastPending.current = s.pending;
      } catch (e) {
        if (!quiet) toast(e instanceof Error ? e.message : 'Gagal memuat data', 'err');
      } finally {
        setLoading(false);
      }
    },
    [filter, toast]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (refreshSignal > 0) void loadData(true);
  }, [refreshSignal, loadData]);

  useEffect(() => {
    const id = setInterval(() => void loadData(true), 4000);
    return () => clearInterval(id);
  }, [loadData]);

  const moveToPending = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await api(`/admin/tips/${selected.id}/move-to-pending`, { method: 'POST' });
      feedback('success', 0.65);
      toast('Dipindahkan ke Kotak Verifikasi');
      setSelected(null);
      await loadData(true);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memindahkan', 'err');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (approve: boolean) => {
    if (!selected) return;
    setBusy(true);
    try {
      await api(`/admin/tips/${selected.id}/${approve ? 'approve' : 'reject'}`, {
        method: 'POST',
      });
      feedback(approve ? 'success' : 'toggle_off', 0.65);
      toast(
        approve
          ? selected.kind === 'content'
            ? 'Disetujui — undang email pembeli ke Google Drive'
            : 'Disetujui — alert dikirim ke overlay'
          : 'Ditolak'
      );
      setSelected(null);
      await loadData(true);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memproses', 'err');
    } finally {
      setBusy(false);
    }
  };

  const removeTip = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const id = selected.id;
      await api(`/admin/tips/${encodeURIComponent(id)}`, { method: 'DELETE' });
      void deleteTipFromCloud(auth.currentUser, id).catch(() => {});
      feedback('toggle_off', 0.6);
      toast('Transaksi dihapus');
      setSelected(null);
      await loadData(true);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus', 'err');
    } finally {
      setBusy(false);
    }
  };

  const goalPct =
    stats && stats.goal_target ? Math.min(100, (stats.goal_current / stats.goal_target) * 100) : 0;

  return (
    <div data-testid="inbox-screen" className="min-h-full flex flex-col">
      <header className="sticky top-0 z-20 ts-glass-chrome px-4 pt-5 border-b">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-[30px] font-extrabold tracking-[-0.6px] text-[#F2F2F2]">
            Kotak Verifikasi
          </h1>
          <div className="inline-flex items-center gap-1.5 border border-[#2F2F32] rounded-full px-2.5 h-7 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-white ts-live-dot" />
            <span className="text-[#808080] text-[10px] tracking-[1.4px] uppercase">REALTIME</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 mt-4">
          <div
            data-testid="stat-pending"
            className="bg-[#171717] rounded-[16px] border border-[#2F2F32] p-3"
          >
            <div className="font-display text-[20px] font-extrabold text-[#F2F2F2]">
              {stats?.pending ?? '–'}
            </div>
            <div className="text-[#808080] text-[11px] mt-0.5">Pending</div>
          </div>
          <div
            data-testid="stat-today"
            className="bg-[#171717] rounded-[16px] border border-[#2F2F32] p-3 min-w-0"
          >
            <div className="font-display text-[20px] font-extrabold text-[#F2F2F2] truncate">
              {stats ? rpShort(stats.today_total) : '–'}
            </div>
            <div className="text-[#808080] text-[11px] mt-0.5 truncate">
              Hari ini · {stats?.today_count ?? 0} tip
            </div>
          </div>
          <div
            data-testid="stat-goal"
            className="bg-[#171717] rounded-[16px] border border-[#2F2F32] p-3"
          >
            <div className="font-display text-[20px] font-extrabold text-[#F2F2F2]">
              {Math.floor(goalPct)}%
            </div>
            <div className="text-[#808080] text-[11px] mt-0.5">Goal</div>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto ts-no-scrollbar ts-rubber ts-scroll-mask py-2.5 -mx-1 px-1">
          {FILTERS.map((f) => (
            <Chip
              key={f.key}
              label={f.label}
              active={filter === f.key}
              onClick={() => setFilter(f.key)}
              testID={`filter-${f.key}`}
            />
          ))}
        </div>
      </header>

      <div className="flex-1 p-4 flex flex-col gap-3 pb-[calc(104px+env(safe-area-inset-bottom))]">
        {loading ? (
          <div className="flex justify-center pt-12">
            <Loader2 className="w-6 h-6 animate-spin text-[#F2F2F2]" />
          </div>
        ) : tips.length === 0 ? (
          <div
            data-testid="inbox-empty"
            className="flex flex-col items-center text-center pt-16 px-6 gap-2"
          >
            <Inbox className="w-10 h-10 text-[#404040]" />
            <div className="font-display text-[18px] font-bold text-[#F2F2F2] mt-2">
              {filter === 'pending'
                ? 'Belum ada mutasi baru'
                : filter === 'waiting'
                  ? 'Tidak ada tip yang belum diklaim'
                  : 'Belum ada data'}
            </div>
            <p className="text-[#808080] text-[13px] leading-[19px]">
              {filter === 'waiting'
                ? 'Tip yang QRIS-nya sudah dibuat tapi audiens belum menekan “Saya sudah bayar”. Kalau mutasinya ada, pindahkan ke verifikasi.'
                : 'Tip yang diklaim audiens akan muncul di sini secara realtime.'}
            </p>
          </div>
        ) : (
          tips.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              data-testid={`tip-card-${item.id}`}
              onClick={() => {
                feedback('tap', 0.5);
                setSelected(item);
              }}
              style={{ animationDelay: `${Math.min(idx, 6) * 35}ms` }}
              className="ts-rise w-full flex items-center gap-3 bg-[#171717] rounded-[24px] border border-[#2F2F32] p-4 text-left hover:border-[#404040] active:scale-[0.98] transition cursor-pointer"
            >
              <div className="w-11 h-11 rounded-full bg-[#2F2F32] flex items-center justify-center shrink-0 font-display text-[18px] font-extrabold text-[#F2F2F2]">
                {item.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-baseline gap-2">
                  <span className="text-[15px] font-bold text-[#F2F2F2] truncate">{item.name}</span>
                  <span className="font-display text-[16px] font-extrabold text-[#F2F2F2] shrink-0">
                    {rp(item.total)}
                  </span>
                </div>
                <div className="text-[#D4D4D4] text-[13px] mt-0.5 truncate">
                  {item.kind === 'content'
                    ? `Konten · ${item.content_title} · ${item.email}`
                    : item.message || 'Tanpa pesan'}
                </div>
                <div className="text-[#808080] text-[11px] mt-1">
                  {new Date(item.claimed_at || item.created_at).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · kode {item.unique_code}
                </div>
              </div>
            </button>
          ))
        )}
      </div>

      <TipSheet
        tip={selected}
        busy={busy}
        onClose={() => setSelected(null)}
        onDecide={decide}
        onMoveToPending={moveToPending}
        onDelete={removeTip}
      />
    </div>
  );
}
