import { useCallback, useEffect, useState } from 'react';
import { Calendar, Loader2, Trash2 } from 'lucide-react';
import { api, rp, rpShort } from '../api';
import { deleteTipFromCloud } from '../cloudSync';
import { TipSheet } from '../components/TipSheet';
import { Chip, useToast } from '../components/ui';
import { auth } from '../firebase';
import { feedback } from '../sound';
import type { MonthDetail, MonthRow, Tip } from '../types';

const MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const monthName = (m: string) => {
  const [y, mm] = m.split('-');
  return `${MONTHS[Number(mm) - 1]} ${y}`;
};
const shortMonth = (m: string) => {
  const [y, mm] = m.split('-');
  return `${MONTHS[Number(mm) - 1].slice(0, 3)} ${y.slice(2)}`;
};
const wib = (iso: string) => new Date(Date.parse(iso) + 7 * 3600 * 1000);

export function HistoryScreen({ refreshSignal }: { refreshSignal: number }) {
  const toast = useToast();
  const [months, setMonths] = useState<MonthRow[]>([]);
  const [loadingMonths, setLoadingMonths] = useState(true);
  const [month, setMonth] = useState<string | null>(null);
  const [status, setStatus] = useState<'approved' | 'rejected'>('approved');
  const [detail, setDetail] = useState<MonthDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [selected, setSelected] = useState<Tip | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmRowId, setConfirmRowId] = useState<string | null>(null);
  const [deletingRowId, setDeletingRowId] = useState<string | null>(null);

  const loadMonths = useCallback(async () => {
    try {
      const data = await api<MonthRow[]>('/admin/history/months');
      setMonths(data);
      setMonth((prev) => {
        if (prev && data.some((m) => m.month === prev)) return prev;
        return data[0]?.month ?? null;
      });
    } catch {
      // Ignore
    } finally {
      setLoadingMonths(false);
    }
  }, []);

  const active = month ?? months[0]?.month ?? null;

  const loadDetail = useCallback(async () => {
    if (!active) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const d = await api<MonthDetail>(`/admin/history?month=${active}&status=${status}`);
      setDetail(d);
    } catch {
      // Ignore
    } finally {
      setLoadingDetail(false);
    }
  }, [active, status]);

  useEffect(() => {
    void loadMonths();
  }, [loadMonths]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (refreshSignal > 0) {
      void loadMonths();
      void loadDetail();
    }
  }, [refreshSignal, loadMonths, loadDetail]);

  const deleteById = async (id: string) => {
    await api(`/admin/tips/${encodeURIComponent(id)}`, { method: 'DELETE' });
    // Remove deleted tip from Cloud immediately so it never resurrects on restore
    void deleteTipFromCloud(auth.currentUser, id).catch(() => {});
  };

  const removeTip = async () => {
    if (!selected) return;
    setDeleting(true);
    try {
      await deleteById(selected.id);
      feedback('toggle_off', 0.6);
      toast('Transaksi dihapus dari riwayat');
      setSelected(null);
      setConfirmRowId(null);
      await loadMonths();
      await loadDetail();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus', 'err');
    } finally {
      setDeleting(false);
    }
  };

  const removeRowTip = async (item: Tip) => {
    if (confirmRowId !== item.id) {
      feedback('tap', 0.45);
      setConfirmRowId(item.id);
      return;
    }
    setDeletingRowId(item.id);
    try {
      await deleteById(item.id);
      feedback('toggle_off', 0.6);
      toast('Transaksi dihapus dari riwayat');
      setConfirmRowId(null);
      if (selected?.id === item.id) setSelected(null);
      await loadMonths();
      await loadDetail();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus', 'err');
    } finally {
      setDeletingRowId(null);
    }
  };

  const row = months.find((m) => m.month === active);

  return (
    <div data-testid="history-screen" className="min-h-full flex flex-col">
      <header className="sticky top-0 z-20 ts-glass-chrome px-4 pt-5 border-b">
        <h1 className="font-display text-[30px] font-extrabold tracking-[-0.6px] text-[#F2F2F2]">
          Riwayat
        </h1>
        {months.length > 0 ? (
          <div className="flex gap-2 overflow-x-auto ts-no-scrollbar ts-rubber ts-scroll-mask mt-3 -mx-1 px-1">
            {months.map((m) => {
              const on = m.month === active;
              return (
                <button
                  key={m.month}
                  type="button"
                  data-testid={`month-${m.month}`}
                  onClick={() => {
                    feedback('tap', 0.5);
                    setMonth(m.month);
                  }}
                  className={`w-[108px] shrink-0 rounded-[16px] border p-3 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 active:scale-[0.96] cursor-pointer ${
                    on
                      ? 'bg-[#F5F5F5] border-[#F5F5F5] text-[#111112] shadow-[0_6px_18px_-6px_rgba(255,255,255,0.3)] ts-confirm-pulse'
                      : 'bg-[#1D1D1F] border-[#2F2F32] text-[#F2F2F2] hover:border-[#46464A]'
                  }`}
                >
                  <div className={`text-[12px] font-semibold ${on ? 'text-black/70' : 'text-[#808080]'}`}>
                    {shortMonth(m.month)}
                  </div>
                  <div className="font-display text-[17px] font-extrabold mt-1 truncate">
                    {rpShort(m.total)}
                  </div>
                  <div className={`text-[11px] mt-0.5 ${on ? 'text-black/60' : 'text-[#808080]'}`}>
                    {m.count} tip
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="flex gap-2 py-2.5 overflow-x-auto ts-no-scrollbar ts-rubber ts-scroll-mask -mx-1 px-1">
          <Chip
            label="Berhasil"
            active={status === 'approved'}
            onClick={() => setStatus('approved')}
            testID="history-filter-approved"
          />
          <Chip
            label={`Ditolak${row ? ` · ${row.rejected}` : ''}`}
            active={status === 'rejected'}
            onClick={() => setStatus('rejected')}
            testID="history-filter-rejected"
          />
        </div>
      </header>

      <div className="flex-1 p-4 flex flex-col gap-2.5 pb-[calc(104px+env(safe-area-inset-bottom))]">
        {loadingMonths || (active && loadingDetail && !detail) ? (
          <div className="flex justify-center pt-12">
            <Loader2 className="w-6 h-6 animate-spin text-[#F2F2F2]" />
          </div>
        ) : !active ? (
          <div
            data-testid="history-empty"
            className="flex flex-col items-center text-center pt-16 px-6 gap-2"
          >
            <Calendar className="w-10 h-10 text-[#404040]" />
            <div className="font-display text-[18px] font-bold text-[#F2F2F2] mt-2">
              Belum ada transaksi
            </div>
            <p className="text-[#808080] text-[13px] leading-[19px]">
              Tip yang sudah kamu verifikasi akan dikelompokkan per bulan di sini.
            </p>
          </div>
        ) : (
          <>
            {detail ? (
              <div
                data-testid="history-summary"
                className="bg-[#171717] rounded-[24px] border border-[#2F2F32] p-4 mb-2"
              >
                <div className="text-[#808080] text-[11px] tracking-[1.4px] uppercase">
                  {monthName(detail.month).toUpperCase()} ·{' '}
                  {status === 'approved' ? 'BERHASIL' : 'DITOLAK'}
                </div>
                <div
                  data-testid="history-month-total"
                  className="font-display text-[34px] font-extrabold text-[#F2F2F2] mt-1 tracking-[-0.6px]"
                >
                  {rp(detail.total)}
                </div>
                <div className="grid grid-cols-[1fr_1fr_1.4fr] gap-2 mt-3">
                  <div className="bg-[#141414] rounded-[12px] p-2.5">
                    <div className="font-display text-[15px] font-bold text-[#F2F2F2]">
                      {detail.count}
                    </div>
                    <div className="text-[#808080] text-[11px] mt-0.5">Transaksi</div>
                  </div>
                  <div className="bg-[#141414] rounded-[12px] p-2.5 min-w-0">
                    <div className="font-display text-[15px] font-bold text-[#F2F2F2] truncate">
                      {rpShort(detail.average)}
                    </div>
                    <div className="text-[#808080] text-[11px] mt-0.5">Rata-rata</div>
                  </div>
                  <div className="bg-[#141414] rounded-[12px] p-2.5 min-w-0">
                    <div className="font-display text-[15px] font-bold text-[#F2F2F2] truncate">
                      {detail.top_supporter?.name ?? '–'}
                    </div>
                    <div className="text-[#808080] text-[11px] mt-0.5">Top supporter</div>
                  </div>
                </div>
              </div>
            ) : null}

            {(detail?.tips ?? []).length === 0 ? (
              <p className="text-[#808080] text-[13px] text-center mt-6">
                Tidak ada transaksi {status === 'approved' ? 'berhasil' : 'ditolak'} bulan ini.
              </p>
            ) : (
              (detail?.tips ?? []).map((item, idx) => {
                const dWib = wib(item.created_at);
                const confirming = confirmRowId === item.id;
                const rowBusy = deletingRowId === item.id;
                return (
                  <div
                    key={item.id}
                    data-testid={`history-item-${item.id}`}
                    style={{ animationDelay: `${Math.min(idx, 6) * 30}ms` }}
                    className="ts-rise w-full flex items-center gap-2 bg-[#171717] rounded-[16px] border border-[#2F2F32] p-2.5 hover:border-[#404040] transition"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        feedback('tap', 0.5);
                        setConfirmRowId(null);
                        setSelected(item);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-3 p-0.5 text-left active:scale-[0.98] transition cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-[12px] bg-[#2F2F32] flex flex-col items-center justify-center shrink-0">
                        <span className="font-display text-[16px] font-extrabold text-[#F2F2F2] leading-[18px]">
                          {dWib.getUTCDate()}
                        </span>
                        <span className="text-[#808080] text-[10px]">
                          {MONTHS[dWib.getUTCMonth()].slice(0, 3)}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-bold text-[#F2F2F2] truncate">
                          {item.name}
                        </div>
                        <div className="text-[#D4D4D4] text-[12px] mt-0.5 truncate">
                          {item.kind === 'content'
                            ? `Konten · ${item.content_title} · ${item.email}`
                            : item.message || 'Tanpa pesan'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-display text-[15px] font-extrabold text-[#F2F2F2]">
                          {rp(item.amount)}
                        </div>
                        <div className="text-[#808080] text-[11px] mt-0.5">
                          {String(dWib.getUTCHours()).padStart(2, '0')}.
                          {String(dWib.getUTCMinutes()).padStart(2, '0')} WIB
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      data-testid={`history-delete-${item.id}`}
                      aria-label={confirming ? 'Konfirmasi hapus transaksi' : 'Hapus transaksi'}
                      disabled={rowBusy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeRowTip(item);
                      }}
                      className={`shrink-0 min-h-[38px] rounded-[11px] border inline-flex items-center justify-center gap-1 text-[11.5px] font-semibold transition cursor-pointer active:scale-[0.95] ${
                        confirming
                          ? 'px-2.5 bg-[#8C5A5A] border-[#A36D6D] text-[#FFF5F5]'
                          : 'w-[38px] bg-[#1F1F22] border-[#323236] text-[#9E9EA4] hover:text-[#F0CACA] hover:border-[#8C5A5A]/70'
                      }`}
                    >
                      {rowBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : confirming ? (
                        <span>Hapus?</span>
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </>
        )}
      </div>

      <TipSheet
        tip={selected}
        busy={deleting}
        onClose={() => setSelected(null)}
        onDecide={() => setSelected(null)}
        onDelete={removeTip}
      />
    </div>
  );
}
