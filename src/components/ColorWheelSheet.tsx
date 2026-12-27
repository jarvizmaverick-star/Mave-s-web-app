import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { Button } from './ui';
import { feedback } from '../sound';

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : 'FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export function ColorWheelSheet({
  visible,
  value,
  label,
  onClose,
  onPick,
  testID,
}: {
  visible: boolean;
  value: string;
  label: string;
  onClose: () => void;
  onPick: (hex: string) => void;
  testID: string;
}) {
  const start = /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : '#FFFFFF';
  const [hsv, setHsv] = useState(() => hexToHsv(start));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragging = useRef(false);

  useEffect(() => {
    if (visible) {
      setHsv(hexToHsv(start));
    }
  }, [visible, start]);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const r = size / 2;
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - r;
        const dy = y - r;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= r) {
          let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (angle < 0) angle += 360;
          const sat = Math.min(1, dist / r);
          const hex = hsvToHex(angle, sat, 1);
          const idx = (y * size + x) * 4;
          img.data[idx] = parseInt(hex.slice(1, 3), 16);
          img.data[idx + 1] = parseInt(hex.slice(3, 5), 16);
          img.data[idx + 2] = parseInt(hex.slice(5, 7), 16);
          img.data[idx + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [visible]);

  if (!visible) return null;

  const hex = hsvToHex(hsv.h, hsv.s, hsv.v);
  const pickFromPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const dx = clientX - rect.left - cx;
    const dy = clientY - rect.top - cy;
    const dist = Math.min(cx, Math.sqrt(dx * dx + dy * dy));
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle < 0) angle += 360;
    setHsv((prev) => ({ ...prev, h: angle, s: dist / cx }));
  };

  const thumbRad = (hsv.h * Math.PI) / 180;
  const thumbX = 50 + Math.cos(thumbRad) * hsv.s * 48;
  const thumbY = 50 + Math.sin(thumbRad) * hsv.s * 48;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        data-testid={`${testID}-wheel-backdrop`}
        onClick={onClose}
        className="absolute inset-0 bg-black/48 backdrop-blur-[9px]"
      />
      <div
        data-testid={`${testID}-wheel-sheet`}
        className="ts-rise relative w-full max-w-[480px] ts-glass-sheet border-b-0 rounded-t-[26px] px-6 pt-3 pb-6"
      >
        <div className="w-10 h-1 rounded-full bg-[#404040] mx-auto mb-4" />
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-[20px] font-extrabold text-[#F2F2F2]">{label}</h3>
          <span
            data-testid={`${testID}-wheel-hex`}
            className="font-display text-[15px] font-bold text-[#808080]"
          >
            {hex}
          </span>
        </div>

        <div className="flex flex-col items-center gap-4">
          <div
            className="relative w-[224px] h-[224px] rounded-full overflow-hidden touch-none select-none cursor-crosshair border border-[#404040]"
            onPointerDown={(e) => {
              dragging.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              pickFromPoint(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!dragging.current) return;
              pickFromPoint(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              dragging.current = false;
            }}
          >
            <canvas ref={canvasRef} width={224} height={224} className="w-full h-full block" />
            <div
              className="w-6 h-6 rounded-full border-2 border-white shadow-lg pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${thumbX}%`,
                top: `${thumbY}%`,
                backgroundColor: hsvToHex(hsv.h, hsv.s, 1),
              }}
            />
          </div>

          <div className="w-full">
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(hsv.v * 100)}
              onChange={(e) => setHsv((prev) => ({ ...prev, v: Number(e.target.value) / 100 }))}
              className="w-full h-6 rounded-full appearance-none cursor-pointer border border-[#2F2F32]"
              style={{
                background: `linear-gradient(to right, #000000, ${hsvToHex(hsv.h, hsv.s, 1)})`,
              }}
            />
          </div>

          <div className="w-full flex h-9 rounded-[12px] overflow-hidden border border-[#2F2F32]">
            <div className="flex-1" style={{ backgroundColor: start }} />
            <div className="flex-1" style={{ backgroundColor: hex }} />
          </div>
        </div>

        <p className="text-[#808080] text-[12px] text-center mt-3">
          Putar roda untuk warna, geser slider untuk terang/gelap.
        </p>

        <div className="flex gap-3 mt-5">
          <Button
            label="Batal"
            variant="ghost"
            onClick={onClose}
            className="flex-1"
            testID={`${testID}-wheel-cancel`}
          />
          <Button
            label="Pakai Warna"
            icon={<Check className="w-[18px] h-[18px]" />}
            onClick={() => {
              feedback('success', 0.65);
              onPick(hex);
              onClose();
            }}
            className="flex-[1.4]"
            testID={`${testID}-wheel-apply`}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
