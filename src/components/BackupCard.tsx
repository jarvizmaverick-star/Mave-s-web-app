import { useRef, useState } from 'react';
import { Download, Loader2, ShieldCheck, Upload } from 'lucide-react';
import { getToken } from '../api';
import { Button, Card, useToast } from './ui';
import { feedback } from '../sound';

export function BackupCard({ onRestored }: { onRestored: () => void }) {
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleExport = async () => {
    setExporting(true);
    try {
      const headers = new Headers();
      const token = getToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      const res = await fetch('/api/admin/backup', { headers });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err?.detail === 'string' ? err.detail : 'Gagal membuat backup');
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `tipstream-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      feedback('success', 0.55);
      toast('Backup JSON berhasil diunduh');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal membuat backup', 'err');
    } finally {
      setExporting(false);
    }
  };

  const handleImport = async (file?: File) => {
    if (!file) return;
    setImporting(true);
    try {
      const rawText = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new Error('File backup bukan JSON yang valid');
      }
      const headers = new Headers({ 'Content-Type': 'application/json' });
      const token = getToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      const res = await fetch('/api/admin/backup/restore', {
        method: 'POST',
        headers,
        body: JSON.stringify(parsed),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.detail === 'string' ? data.detail : 'Gagal memulihkan backup');
      }
      feedback('success', 0.6);
      toast(`Backup dipulihkan (${data.tips_count ?? 0} riwayat tip)`);
      onRestored();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal memulihkan backup', 'err');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Card testID="backup-card">
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => void handleImport(e.target.files?.[0])}
      />
      <div className="flex items-center gap-3 mb-3">
        <div className="w-11 h-11 rounded-full bg-[#2F2F32] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5 text-[#8EC796]" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display text-[16px] font-bold text-[#F2F2F2]">
            Backup & Pulihkan Data
          </div>
          <p className="text-[#808080] text-[12px] leading-[17px]">
            Simpan semua kustomisasi overlay, QRIS, pengaturan NotifyHook, konten, dan riwayat tip.
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          label={exporting ? 'Mengunduh…' : 'Export Backup'}
          icon={exporting ? <Loader2 className="w-[17px] h-[17px] animate-spin" /> : <Download className="w-[17px] h-[17px]" />}
          onClick={() => void handleExport()}
          disabled={exporting || importing}
          className="flex-1"
          testID="export-backup-button"
        />
        <Button
          label={importing ? 'Memulihkan…' : 'Import Backup'}
          icon={importing ? <Loader2 className="w-[17px] h-[17px] animate-spin" /> : <Upload className="w-[17px] h-[17px]" />}
          variant="ghost"
          onClick={() => fileRef.current?.click()}
          disabled={exporting || importing}
          className="flex-1"
          testID="import-backup-button"
        />
      </div>

      <p className="text-[#737373] text-[11px] leading-[16px] mt-2.5">
        Unduh backup sebelum republish jika kamu mengubah kustomisasi langsung dari link publik 24/7.
      </p>
    </Card>
  );
}
