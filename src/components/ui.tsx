import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Minus, Plus } from 'lucide-react';
import { feedback } from '../sound';

export function Button({
  label,
  onClick,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  className = '',
  type = 'button',
  testID,
}: {
  label: string;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  icon?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
  testID?: string;
}) {
  const [pulse, setPulse] = useState(0);
  const base =
    'inline-flex items-center justify-center gap-2 min-h-[50px] px-5 rounded-full font-ui text-[15px] font-bold tracking-[0.1px] whitespace-nowrap transition-[transform,opacity,background-color,box-shadow] duration-150 active:scale-[0.96] disabled:opacity-45 disabled:pointer-events-none cursor-pointer select-none';
  const styles =
    variant === 'primary'
      ? 'ts-btn-primary text-[#111112]'
      : variant === 'danger'
        ? 'ts-btn-danger border border-[#9B5D63]/70 text-[#F2D5D8] hover:bg-[#9B5D63]/22'
        : 'ts-glass-ghost text-[#EAEAEF]';
  const pulseCls = pulse ? 'ts-confirm-pulse' : '';

  return (
    <button
      key={pulse ? `b-${pulse}` : 'b-0'}
      type={type}
      data-testid={testID}
      disabled={disabled || loading}
      onClick={() => {
        feedback('tap', 0.55);
        setPulse((n) => n + 1);
        onClick?.();
      }}
      className={`${base} ${styles} ${pulseCls} ${className}`}
    >
      {loading ? (
        <span key="spin" className="ts-icon-swap">
          <Loader2 className="w-[18px] h-[18px] animate-spin" />
        </span>
      ) : icon ? (
        <span key="ico" className="ts-icon-swap">
          {icon}
        </span>
      ) : null}
      <span>{label}</span>
    </button>
  );
}

export function Toggle({
  value,
  onChange,
  label,
  hint,
  testID,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  testID?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testID}
      onClick={() => {
        feedback(value ? 'toggle_off' : 'toggle_on', 0.65);
        onChange(!value);
      }}
      className="w-full flex items-center gap-3 min-h-[56px] text-left cursor-pointer"
    >
      <div className="flex-1 min-w-0">
        <div className="text-[#F2F2F2] text-[15px] font-semibold leading-snug">{label}</div>
        {hint ? <div className="text-[#808080] text-[12px] mt-0.5 leading-snug">{hint}</div> : null}
      </div>
      <div
        className={`w-[48px] h-[28px] rounded-full p-[3px] transition-colors shrink-0 ${
          value ? 'bg-white' : 'bg-[#2F2F32]'
        }`}
      >
        <div
          className={`w-[22px] h-[22px] rounded-full transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            value ? 'translate-x-[20px] bg-black' : 'translate-x-0 bg-[#8E8E93]'
          }`}
        />
      </div>
    </button>
  );
}

export function Card({
  children,
  className = '',
  testID,
}: {
  children: React.ReactNode;
  className?: string;
  testID?: string;
}) {
  return (
    <div
      data-testid={testID}
      className={`ts-glass-card rounded-[22px] p-4 ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return (
    <h3 className="font-display text-[#ABABB0] text-[12px] font-semibold tracking-[0.12em] uppercase mt-7 mb-2.5 pb-1.5 border-b border-[#242426]">
      {children}
    </h3>
  );
}

export function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  maxLength,
  type = 'text',
  inputMode,
  testID,
  className = '',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  type?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  testID?: string;
  className?: string;
}) {
  const inputCls =
    'w-full ts-glass-input rounded-[14px] text-[#F2F2F2] placeholder-[#7E7E84] text-[14.5px] px-4 py-3 transition-colors';
  return (
    <div className={`mb-3 ${className}`}>
      <label className="block text-[#9C9CA1] text-[12px] font-medium mb-1.5">{label}</label>
      {multiline ? (
        <textarea
          data-testid={testID}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          className={`${inputCls} min-h-[88px] resize-none`}
        />
      ) : (
        <input
          data-testid={testID}
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          className={`${inputCls} min-h-[50px]`}
        />
      )}
    </div>
  );
}

export function Chip({
  label,
  active,
  onClick,
  testID,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  testID?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testID}
      onClick={() => {
        feedback('tap', 0.5);
        onClick();
      }}
      className={`min-h-[42px] px-4 rounded-full font-ui text-[13.5px] font-semibold whitespace-nowrap shrink-0 transition-[transform,background-color,border-color,box-shadow] duration-150 active:scale-[0.95] cursor-pointer ${
        active
          ? 'ts-btn-primary border border-white/80 text-[#111112] ts-confirm-pulse'
          : 'ts-glass-ghost text-[#E6E6E8]'
      }`}
    >
      {label}
    </button>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max = 100,
  unit = '',
  testID,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  testID?: string;
}) {
  return (
    <div className="flex items-center gap-3 min-h-[56px]">
      <span className="text-[#F2F2F2] text-[15px] font-semibold flex-1">{label}</span>
      <button
        type="button"
        data-testid={testID ? `${testID}-minus` : undefined}
        onClick={() => {
          feedback('tap', 0.45);
          onChange(Math.max(min, value - step));
        }}
        className="w-[44px] h-[44px] rounded-full ts-glass-ghost flex items-center justify-center text-[#F2F2F2] active:scale-[0.94] cursor-pointer"
      >
        <Minus className="w-[18px] h-[18px]" />
      </button>
      <span
        data-testid={testID ? `${testID}-value` : undefined}
        className="text-[#F2F2F2] font-display text-[15px] font-bold min-w-[70px] text-center"
      >
        {value}
        {unit ? ` ${unit}` : ''}
      </span>
      <button
        type="button"
        data-testid={testID ? `${testID}-plus` : undefined}
        onClick={() => {
          feedback('tap', 0.45);
          onChange(Math.min(max, value + step));
        }}
        className="w-[44px] h-[44px] rounded-full ts-glass-ghost flex items-center justify-center text-[#F2F2F2] active:scale-[0.94] cursor-pointer"
      >
        <Plus className="w-[18px] h-[18px]" />
      </button>
    </div>
  );
}

// ---------- Toast ----------
type ToastState = { id: number; text: string; kind: 'ok' | 'err' };
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err') => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), text, kind });
    timer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast ? (
        <div
          key={toast.id}
          data-testid="toast-message"
          className="ts-enter fixed top-3 left-1/2 z-[100] w-[calc(100%-32px)] max-w-[440px] flex items-center gap-2.5 bg-[#EAECEF] text-[#121213] rounded-[16px] px-4 py-3.5 shadow-[0_14px_34px_-10px_rgba(0,0,0,0.75)] pointer-events-none"
        >
          {toast.kind === 'ok' ? (
            <span key="ok" className="ts-icon-swap">
              <CheckCircle2 className="w-[18px] h-[18px] text-[#121213] shrink-0" />
            </span>
          ) : (
            <span key="err" className="ts-icon-swap">
              <AlertCircle className="w-[18px] h-[18px] text-[#9B5D63] shrink-0" />
            </span>
          )}
          <span className="text-[14px] font-semibold flex-1 leading-snug">{toast.text}</span>
        </div>
      ) : null}
    </ToastCtx.Provider>
  );
}
