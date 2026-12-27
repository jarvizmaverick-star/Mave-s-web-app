import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Cloud, CloudDownload, CloudUpload, Loader2, LogOut } from 'lucide-react';
import {
  getCloudMeta,
  pullBackupFromCloud,
  pushBackupToCloud,
  type CloudMeta,
} from '../cloudSync';
import { CREATOR_EMAIL, auth, googleProvider } from '../firebase';
import { feedback } from '../sound';
import { Button, Card, useToast } from './ui';

function fmtTime(d?: Date | null): string {
  if (!d) return 'Belum pernah';
  try {
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function CloudSyncCard({ onRestored }: { onRestored?: () => void }) {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [meta, setMeta] = useState<CloudMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<'save' | 'restore' | null>(null);

  const loadMeta = useCallback(async (u: User | null) => {
    if (!u || !u.emailVerified || u.email !== CREATOR_EMAIL) {
      setMeta(null);
      return;
    }
    setLoading(true);
    try {
      const m = await getCloudMeta(u);
      setMeta(m);
    } catch {
      // Ignore silent check errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      void loadMeta(u);
    });
  }, [loadMeta]);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified || cred.user.email !== CREATOR_EMAIL) {
        await signOut(auth);
        toast(`Gunakan akun Google ${CREATOR_EMAIL}`, 'err');
        return;
      }
      feedback('success', 0.55);
      toast('Cloud backup terhubung');
      await loadMeta(cred.user);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal masuk Google';
      if (!msg.includes('popup-closed-by-user')) {
        toast('Gagal terhubung ke Google Cloud', 'err');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePush = async () => {
    if (!user) return;
    setBusy('save');
    try {
      const res = await pushBackupToCloud(user, { force: true });
      if (res.meta) setMeta(res.meta);
      feedback('success', 0.6);
      toast('Semua setting & data disimpan ke Cloud');
    } catch {
      toast('Gagal menyimpan ke Cloud', 'err');
    } finally {
      setBusy(null);
    }
  };

  const handlePull = async () => {
    if (!user) return;
    setBusy('restore');
    try {
      const res = await pullBackupFromCloud(user);
      if (!res.restored) {
        toast('Belum ada backup tersimpan di Cloud', 'err');
        return;
      }
      if (res.meta) setMeta(res.meta);
      feedback('success', 0.6);
      toast('Data & setting dipulihkan dari Cloud');
      onRestored?.();
    } catch {
      toast('Gagal memulihkan dari Cloud', 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setMeta(null);
    toast('Koneksi Cloud diputus');
  };

  const isCreator = Boolean(user && user.emailVerified && user.email === CREATOR_EMAIL);

  return (
    <Card testID="cloud-sync-card">
      <div className="flex items-start gap-3">
        <div
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
            isCreator ? 'bg-[#66806A]' : 'bg-[#2F2F32]'
          }`}
        >
          <Cloud className="w-5 h-5 text-[#F2F2F2]" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display text-[16px] font-bold text-[#F2F2F2]">
            {isCreator ? 'Cloud Backup Aktif' : 'Simpan Permanen (Cloud)'}
          </div>
          <p className="text-[#808080] text-[12px] leading-[17px] mt-0.5">
            {isCreator
              ? `Terhubung ke ${user?.email}. Otomatis tersimpan tiap ada perubahan & pulih otomatis saat server reset.`
              : 'Hubungkan akun Google kamu supaya semua setting, QRIS, konten, order audio, dan riwayat tidak pernah hilang lagi.'}
          </p>
        </div>
      </div>

      {isCreator ? (
        <div className="mt-3 space-y-3">
          <div className="bg-[#141414] border border-[#2F2F32] rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px]">
            <span className="text-[#808080]">Terakhir disimpan</span>
            <span className="text-[#F2F2F2] font-semibold flex items-center gap-1.5">
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              {meta?.updatedAt ? fmtTime(meta.updatedAt) : 'Belum pernah'}
            </span>
          </div>
          {meta ? (
            <div className="text-[#808080] text-[11px] px-1">
              {meta.tipCount} tip · {meta.contentCount} konten · {meta.audioOrderCount} audio ·{' '}
              {meta.consultCount} konsul · {meta.testimonialCount} testimoni
            </div>
          ) : null}
          <div className="flex gap-2">
            <Button
              label="Simpan Cloud"
              icon={<CloudUpload className="w-[17px] h-[17px]" />}
              onClick={() => void handlePush()}
              loading={busy === 'save'}
              disabled={busy !== null}
              className="flex-1"
              testID="cloud-push-button"
            />
            <Button
              label="Pulihkan"
              icon={<CloudDownload className="w-[17px] h-[17px]" />}
              variant="ghost"
              onClick={() => void handlePull()}
              loading={busy === 'restore'}
              disabled={busy !== null}
              className="flex-1"
              testID="cloud-pull-button"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full h-9 text-[#808080] hover:text-[#EAEAEA] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Putuskan Cloud</span>
          </button>
        </div>
      ) : (
        <Button
          label="Hubungkan Google Cloud"
          icon={<Cloud className="w-[18px] h-[18px]" />}
          onClick={() => void handleLogin()}
          loading={loading}
          className="w-full mt-4"
          testID="cloud-connect-button"
        />
      )}
    </Card>
  );
}
