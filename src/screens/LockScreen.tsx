import { useEffect, useState } from 'react';
import { Delete, Loader2 } from 'lucide-react';
import { api, setToken } from '../api';
import { feedback } from '../sound';
import type { AuthStatus } from '../types';

const BG =
  'https://images.unsplash.com/photo-1693648793394-0b76b7eb042e?crop=entropy&cs=srgb&fm=jpg&q=85&w=1200';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    api<AuthStatus>('/auth/status')
      .then((s) => setStatus(s))
      .catch(() => setStatus({ configured: true, source: 'env' }));
  }, []);

  const triggerShake = (msg: string) => {
    feedback('error', 0.65);
    setError(msg);
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    setTimeout(() => setShaking(false), 380);
    setPin('');
  };

  const submit = async (code: string) => {
    if (!status) return;
    if (!status.configured) {
      if (!firstPin) {
        setFirstPin(code);
        setPin('');
        setError('');
        feedback('tap', 0.6);
        return;
      }
      if (code !== firstPin) {
        setFirstPin('');
        triggerShake('Konfirmasi PIN tidak cocok. Ulangi.');
        return;
      }
      setBusy(true);
      try {
        const res = await api<{ access_token: string }>('/auth/setup', {
          method: 'POST',
          body: JSON.stringify({ pin: code }),
        });
        setToken(res.access_token);
        feedback('success', 0.7);
        onUnlocked();
      } catch (e) {
        setFirstPin('');
        triggerShake(e instanceof Error ? e.message : 'Gagal menyimpan PIN');
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const res = await api<{ access_token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ pin: code }),
      });
      setToken(res.access_token);
      feedback('success', 0.7);
      onUnlocked();
    } catch (e) {
      triggerShake(e instanceof Error ? e.message : 'PIN salah');
    } finally {
      setBusy(false);
    }
  };

  const press = (k: string) => {
    if (busy || !status || !k) return;
    feedback('tap', 0.55);
    setError('');
    if (k === 'del') {
      setPin((p) => p.slice(0, -1));
      return;
    }
    const next = (pin + k).slice(0, 6);
    setPin(next);
    if (next.length === 6) {
      void submit(next);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') press(e.key);
      else if (e.key === 'Backspace') press('del');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const isSetup = status && !status.configured;
  const titleText = isSetup
    ? firstPin
      ? 'Ulangi PIN\nadmin kamu.'
      : 'Buat PIN\n6 digit baru.'
    : 'Masukkan\nkode akses.';

  return (
    <div
      data-testid="pin-screen"
      className="relative min-h-[100svh] w-full bg-[#141414] flex flex-col items-center justify-center overflow-x-clip"
    >
      <img
        src={BG}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-75 pointer-events-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(to bottom, rgba(20,20,20,0.28) 0%, rgba(20,20,20,0.52) 32%, rgba(20,20,20,0.82) 68%, #141414 100%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[420px] min-h-[100svh] px-6 pt-12 pb-8 flex flex-col justify-between">
        <div>
          <div className="ts-stage-1 text-[#969BAB] text-[12px] font-semibold tracking-[2px] uppercase">
            TIPSTREAM · ADMIN
          </div>
          <h1 className="ts-stage-2 font-display text-[38px] font-semibold leading-[1.06] text-[#F2F2F2] mt-3 tracking-[-0.03em] whitespace-pre-line">
            {titleText}
          </h1>
          {isSetup ? (
            <p className="text-[#808080] text-[13px] mt-3 leading-relaxed">
              {firstPin
                ? 'Masukkan kembali 6 digit yang sama untuk konfirmasi.'
                : 'Belum ada PIN tersimpan. Atur PIN 6 digit untuk mengamankan dashboard admin.'}
            </p>
          ) : null}
        </div>

        <div className="ts-stage-3 my-8">
          <div
            data-testid="pin-dots"
            className={`flex justify-center items-center gap-4 h-6 ${shaking ? 'ts-shake' : ''}`}
          >
            {!status || busy ? (
              <Loader2 className="w-6 h-6 text-[#F2F2F2] animate-spin" />
            ) : (
              Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={`${i}-${i < pin.length ? 1 : 0}`}
                  className={`w-3.5 h-3.5 rounded-full border-[1.5px] transition-[transform,background-color,border-color,box-shadow] duration-150 ${
                    i < pin.length
                      ? 'bg-[#F5F5F5] border-[#F5F5F5] scale-110 shadow-[0_0_12px_rgba(255,255,255,0.55)] ts-confirm-pulse'
                      : 'bg-transparent border-[#46464A]'
                  }`}
                />
              ))
            )}
          </div>
          <p
            data-testid="pin-error"
            className="text-[#E6B3B8] text-center text-[13px] font-medium min-h-[20px] mt-3"
          >
            {error}
          </p>
        </div>

        <div className="ts-stage-4 grid grid-cols-3 gap-3 max-w-[340px] w-full mx-auto">
          {KEYS.map((k, i) => (
            <button
              key={i}
              type="button"
              disabled={!k || busy || !status}
              data-testid={k ? `pin-key-${k}` : undefined}
              onClick={() => press(k)}
              className={`aspect-[1.35] rounded-[22px] flex items-center justify-center transition-[transform,background-color] duration-150 active:scale-[0.95] ${
                k
                  ? 'ts-glass-card hover:bg-white/[0.11] cursor-pointer'
                  : 'bg-transparent border-transparent pointer-events-none'
              }`}
            >
              {k === 'del' ? (
                <Delete className="w-6 h-6 text-[#F2F2F2]" />
              ) : (
                <span className="font-ui ts-num text-[28px] font-semibold text-[#F2F2F2]">{k}</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
