import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Folder,
  Hash,
  Inbox,
  Mail,
  Package,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { api, copyText, rp } from '../api';
import { feedback } from '../sound';
import type { ContentItem, Tip } from '../types';
import { Button, useToast } from './ui';

const STATUS_LABEL: Record<Tip['status'], string> = {
  waiting: 'Belum bayar',
  pending: 'Menunggu verifikasi',
  approved: 'Berhasil',
  rejected: 'Ditolak',
};

const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function wibLabel(iso: string) {
  const d = new Date(Date.parse(iso) + 7 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}.${p(d.getUTCMinutes())} WIB`;
}

export function TipSheet({
  tip,
  onClose,
  onDecide,
  busy,
  onMoveToPending,
  onDelete,
}: {
  tip: Tip | null;
  onClose: () => void;
  onDecide: (approve: boolean) => void;
  busy: boolean;
  onMoveToPending?: () => void;
  onDelete?: () => void;
}) {
  const toast = useToast();
  const [confirmReject, setConfirmReject] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [driveLink, setDriveLink] = useState<string>('');
  const [inviting, setInviting] = useState(false);
  const [driveStatus, setDriveStatus] = useState<Tip['gdrive_status']>(undefined);
  const [driveError, setDriveError] = useState<string>('');

  useEffect(() => {
    setConfirmReject(false);
    setConfirmDelete(false);
    setDriveLink('');
    setInviting(false);
    setDriveStatus(tip?.gdrive_status);
    setDriveError(tip?.gdrive_error || '');
    if (tip?.kind === 'content' && tip.content_id) {
      api<ContentItem[]>('/admin/contents')
        .then((list) => {
          const hit = list.find((c) => c.id === tip.content_id);
          if (hit?.drive_link) setDriveLink(hit.drive_link);
        })
        .catch(() => {});
    }
  }, [tip?.id, tip?.kind, tip?.content_id, tip?.gdrive_status, tip?.gdrive_error]);

  const sendDriveInvite = async (force: boolean) => {
    if (!tip) return;
    setInviting(true);
    try {
      const res = await api<{
        ok: boolean;
        already_shared?: boolean;
        tip: Tip;
      }>(`/admin/tips/${tip.id}/invite-drive`, {
        method: 'POST',
        body: JSON.stringify({ force }),
      });
      setDriveStatus(res.tip?.gdrive_status || 'sent');
      setDriveError('');
      feedback('success', 0.6);
      toast(
        res.already_shared
          ? 'Pembeli sudah punya akses & email pengingat dikirim!'
          : 'Akses Google Drive & email terkirim!',
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal mengirim akses Drive';
      setDriveStatus('failed');
      setDriveError(msg);
      toast(msg, 'err');
    } finally {
      setInviting(false);
    }
  };

  if (!tip) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        data-testid="tip-sheet-backdrop"
        onClick={onClose}
        className="absolute inset-0 bg-black/48 backdrop-blur-[9px]"
      />
      <div
        data-testid="tip-sheet"
        className="ts-rise relative w-full max-w-[480px] max-h-[90svh] overflow-y-auto ts-glass-sheet border-b-0 rounded-t-[26px] px-6 pt-3 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        <div className="w-10 h-1 rounded-full bg-[#404040] mx-auto mb-4 shrink-0" />
        <div className="text-[#808080] text-[11px] tracking-[1.6px] uppercase">
          TRANSFER DIHARAPKAN (CEK MUTASI)
        </div>
        <div
          data-testid="tip-sheet-total"
          className="font-display text-[40px] font-extrabold text-[#F2F2F2] mt-1 tracking-[-0.8px] leading-tight"
        >
          {rp(tip.total)}
        </div>
        <div className="flex items-center gap-1.5 mt-1 text-[#808080] text-[13px]">
          <Hash className="w-3.5 h-3.5" />
          <span>
            {tip.kind === 'content' ? 'Harga' : 'Tip'} {rp(tip.amount)} + kode unik{' '}
            {tip.unique_code}
          </span>
        </div>

        <div className="bg-[#141414] border border-[#2F2F32] rounded-[16px] p-4 mt-4 flex flex-col gap-2.5">
          {tip.kind === 'content' ? (
            <div
              data-testid="tip-sheet-content-info"
              className="flex flex-col gap-2 pb-2.5 border-b border-[#2F2F32]"
            >
              <span className="inline-flex items-center gap-1 self-start bg-white text-black rounded-full px-2 py-0.5 text-[10px] font-bold tracking-[1px]">
                <Package className="w-3 h-3" /> PEMBELIAN KONTEN
              </span>
              <div
                data-testid="tip-sheet-content-title"
                className="font-display text-[16px] font-extrabold text-[#F2F2F2]"
              >
                {tip.content_title}
              </div>
              <button
                type="button"
                data-testid="tip-sheet-copy-email"
                onClick={async () => {
                  await copyText(tip.email || '');
                  feedback('success', 0.6);
                  toast('Email disalin');
                }}
                className="flex items-center gap-2 min-h-[44px] rounded-[12px] border border-[#2F2F32] px-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 text-[#F2F2F2] shrink-0" />
                <span
                  data-testid="tip-sheet-email"
                  className="text-[14px] font-semibold text-[#F2F2F2] flex-1 truncate"
                >
                  {tip.email}
                </span>
                <Copy className="w-3.5 h-3.5 text-[#808080] shrink-0" />
              </button>
              {driveLink ? (
                <a
                  data-testid="tip-sheet-open-drive"
                  href={driveLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 min-h-[44px] rounded-[12px] border border-[#2F2F32] px-3 text-left hover:bg-white/5"
                >
                  <Folder className="w-3.5 h-3.5 text-[#F2F2F2] shrink-0" />
                  <span className="text-[14px] font-semibold text-[#F2F2F2] flex-1 truncate">
                    Buka Google Drive (manual)
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#808080] shrink-0" />
                </a>
              ) : null}
              {tip.status === 'approved' ? (
                <div className="flex flex-col gap-2 pt-1">
                  {driveStatus === 'sent' ? (
                    <div
                      data-testid="tip-sheet-drive-sent"
                      className="flex items-center gap-2 text-[12px] text-[#B8DFBE] bg-[#66806A]/15 border border-[#4A6B4F] rounded-[10px] px-3 py-2"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Akses Google Drive sudah dikirim ke email pembeli.</span>
                    </div>
                  ) : driveStatus === 'failed' ? (
                    <div
                      data-testid="tip-sheet-drive-failed"
                      className="flex items-start gap-2 text-[12px] text-[#E5B8B8] bg-[#8C5A5A]/15 border border-[#8C5A5A] rounded-[10px] px-3 py-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{driveError || 'Gagal mengirim akses Google Drive.'}</span>
                    </div>
                  ) : null}
                  <Button
                    label={
                      driveStatus === 'sent'
                        ? 'Kirim Ulang Akses Drive'
                        : 'Kirim Akses Drive Otomatis'
                    }
                    icon={<Send className="w-[17px] h-[17px]" />}
                    variant={driveStatus === 'sent' ? 'ghost' : 'primary'}
                    loading={inviting}
                    onClick={() => void sendDriveInvite(driveStatus === 'sent')}
                    className="w-full"
                    testID="tip-sheet-send-drive-button"
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          <Row label={tip.kind === 'content' ? 'Pembeli' : 'Pengirim'} value={tip.name} />
          <Row
            label={tip.claimed_at ? 'Waktu klaim' : 'QRIS dibuat'}
            value={wibLabel(tip.claimed_at || tip.created_at)}
          />
          <Row label="Status" value={STATUS_LABEL[tip.status]} />
          {tip.message ? (
            <p className="text-[#EAEAEA] text-[14px] leading-5 mt-1">“{tip.message}”</p>
          ) : null}
        </div>

        <div className="flex gap-3 mt-6">
          {tip.status === 'waiting' && onMoveToPending ? (
            <>
              <Button
                label={confirmReject ? 'Yakin tolak?' : 'Tolak'}
                variant="danger"
                icon={<X className="w-[18px] h-[18px]" />}
                onClick={() => (confirmReject ? onDecide(false) : setConfirmReject(true))}
                disabled={busy}
                className="flex-1"
                testID="tip-reject-button"
              />
              <Button
                label="Pindah ke Verifikasi"
                icon={<Inbox className="w-[18px] h-[18px]" />}
                onClick={onMoveToPending}
                loading={busy}
                className="flex-[1.5]"
                testID="tip-move-to-pending-button"
              />
            </>
          ) : tip.status === 'pending' || tip.status === 'waiting' ? (
            <>
              <Button
                label={confirmReject ? 'Yakin tolak?' : 'Tolak'}
                variant="danger"
                icon={<X className="w-[18px] h-[18px]" />}
                onClick={() => (confirmReject ? onDecide(false) : setConfirmReject(true))}
                disabled={busy}
                className="flex-1"
                testID="tip-reject-button"
              />
              <Button
                label="Setujui"
                variant="primary"
                icon={<Check className="w-[18px] h-[18px]" />}
                onClick={() => onDecide(true)}
                loading={busy}
                className="flex-[1.4]"
                testID="tip-approve-button"
              />
            </>
          ) : onDelete ? (
            <>
              <Button
                label="Tutup"
                variant="ghost"
                onClick={onClose}
                className="flex-1"
                testID="tip-sheet-close"
              />
              <Button
                label={confirmDelete ? 'Yakin hapus?' : 'Hapus'}
                variant="danger"
                icon={<Trash2 className="w-[18px] h-[18px]" />}
                loading={busy}
                onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
                className="flex-[1.2]"
                testID="tip-delete-button"
              />
            </>
          ) : (
            <Button
              label="Tutup"
              variant="ghost"
              onClick={onClose}
              className="w-full"
              testID="tip-sheet-close"
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <span className="text-[#808080]">{label}</span>
      <span className="text-[#F2F2F2] font-semibold truncate">{value}</span>
    </div>
  );
}
