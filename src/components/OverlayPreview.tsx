import { mediaUrl, rp } from '../api';
import type { AlertConfig, GoalConfig, QrConfig } from '../types';

const safe = (c: string, fb: string) =>
  /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) ? c : fb;

export function AlertPreview({ cfg, tick }: { cfg: AlertConfig; tick: number }) {
  const sample = {
    name: 'Penonton Setia',
    amount: Math.max(cfg.min_amount, 25000),
    message: 'Semangat live-nya!',
  };
  const parts = cfg.template.split(/(\{name\}|\{amount\}|\{message\})/g);
  const animCls =
    cfg.animation === 'pop'
      ? 'ts-anim-pop'
      : cfg.animation === 'slide'
        ? 'ts-anim-slide'
        : 'ts-anim-fade';
  const idleCls = cfg.idle_anim && cfg.idle_anim !== 'none' ? `ts-idle-${cfg.idle_anim}` : '';
  const showBg = cfg.show_bg !== false;
  const imgSize = Math.min(64, Math.max(28, cfg.image_size * 0.3));

  return (
    <div key={`${tick}-${cfg.animation}-${cfg.idle_anim}`} className={animCls} data-testid="alert-preview">
      <div className={`flex flex-col items-center gap-1.5 ${idleCls}`} data-testid="alert-preview-idle">
        {cfg.image_id ? (
          <img
            src={mediaUrl(cfg.image_id)}
            alt="alert"
            data-testid="alert-preview-image"
            style={{ width: imgSize, height: imgSize }}
            className="object-contain"
          />
        ) : null}
        <div
          data-testid="alert-preview-box"
          className={`px-5 py-3.5 text-center min-w-[200px] max-w-[300px] ${
            showBg ? 'border border-[#404040]' : ''
          }`}
          style={{
            borderRadius: Math.min(cfg.radius, 40) * 0.6,
            background: showBg
              ? `linear-gradient(135deg, ${safe(cfg.bg_from, '#000000')}, ${safe(cfg.bg_to, '#333333')})`
              : 'transparent',
            textShadow: '0 1px 8px rgba(0,0,0,0.75)',
          }}
        >
          <div
            className="font-display text-[26px] font-extrabold leading-none"
            style={{ color: safe(cfg.accent_color, '#FFFFFF') }}
          >
            {rp(sample.amount)}
          </div>
          <div
            className="font-display text-[13px] mt-1 leading-snug"
            style={{ color: safe(cfg.text_color, '#FFFFFF') }}
          >
            {parts.map((p, i) =>
              p === '{name}' ? (
                <strong key={i} className="font-extrabold">
                  {sample.name}
                </strong>
              ) : p === '{amount}' ? (
                rp(sample.amount)
              ) : p === '{message}' ? (
                sample.message
              ) : (
                p
              )
            )}
          </div>
          {cfg.show_message ? (
            <div
              className="text-[11px] mt-1 opacity-85"
              style={{ color: safe(cfg.text_color, '#FFFFFF') }}
            >
              “{sample.message}”
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function GoalPreview({
  cfg,
  current,
  celebrateTick = 0,
}: {
  cfg: GoalConfig;
  current: number;
  celebrateTick?: number;
}) {
  const ms = cfg.milestones.filter((m) => m.amount > 0 && m.amount < cfg.target);
  const pct = cfg.target ? Math.min(100, (current / cfg.target) * 100) : 0;
  const txt = safe(cfg.text_color, '#FFFFFF');

  return (
    <div
      data-testid="goal-preview"
      className="relative p-3.5 w-[280px] border border-[#404040]"
      style={{
        borderRadius: Math.min(cfg.radius, 40) * 0.6,
        background: `linear-gradient(135deg, ${safe(cfg.bg_from, '#000000')}, ${safe(cfg.bg_to, '#2F2F32')})`,
      }}
    >
      <div className="flex justify-between gap-2 items-baseline">
        <span className="font-display text-[15px] font-extrabold truncate" style={{ color: txt }}>
          {cfg.title}
        </span>
        {cfg.show_percent ? (
          <span className="font-display text-[13px] font-semibold shrink-0" style={{ color: txt }}>
            {Math.floor(pct)}%
          </span>
        ) : null}
      </div>

      <div className="relative my-2 flex items-center">
        <div className="w-full h-[10px] rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${Math.max(pct, 2)}%`,
              background: `linear-gradient(90deg, ${safe(cfg.bar_from, '#FFFFFF')}, ${safe(cfg.bar_to, '#888888')})`,
            }}
          />
        </div>
        {ms.map((m, i) => (
          <div
            key={i}
            data-testid={`goal-preview-marker-${i}`}
            className="absolute w-[2px] h-[16px] rounded-[2px] -ml-[1px]"
            style={{
              left: `${(m.amount / cfg.target) * 100}%`,
              backgroundColor: current >= m.amount ? txt : 'rgba(255,255,255,0.35)',
            }}
          />
        ))}
      </div>

      {ms.length > 0 ? (
        <div className="relative h-[14px] mb-1">
          {ms
            .filter((m, i) => i === 0 || (m.amount - ms[i - 1].amount) / cfg.target >= 0.15)
            .map((m, i) => (
              <span
                key={i}
                className="absolute w-[22%] text-center text-[8px] font-semibold truncate"
                style={{
                  color: txt,
                  left: `${Math.min(78, Math.max(0, (m.amount / cfg.target) * 100 - 11))}%`,
                  opacity: current >= m.amount ? 1 : 0.5,
                }}
              >
                {m.label || rp(m.amount)}
              </span>
            ))}
        </div>
      ) : null}

      <div className="text-[11px] opacity-85" style={{ color: txt }}>
        {rp(current)} / {rp(cfg.target)}
      </div>

      {celebrateTick > 0 ? (
        <div
          key={celebrateTick}
          data-testid="goal-preview-celebration"
          className="ts-anim-pop absolute left-1/2 -translate-x-1/2 top-1.5 bg-[#E8E8E8] text-[#0A0A0A] rounded-full px-3.5 py-1.5 flex flex-col items-center shadow-lg whitespace-nowrap"
        >
          <span className="text-[7px] tracking-[1.2px] opacity-60 font-semibold">
            MILESTONE TERCAPAI
          </span>
          <span className="font-display text-[12px] font-extrabold">
            {ms[0]?.label || 'Tes perayaan'}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function QrPreview({ cfg, qrUri }: { cfg: QrConfig; qrUri: string }) {
  const txt = safe(cfg.text_color, '#FFFFFF');
  const size = Math.round(Math.min(110, Math.max(48, cfg.size * 0.2)));
  return (
    <div className={cfg.float_anim ? 'ts-qr-float' : ''}>
      <div
        data-testid="qr-preview"
        className="flex flex-col items-center p-2.5 border border-[#404040] gap-1.5"
        style={{
          borderRadius: Math.min(cfg.radius, 40) * 0.6,
          background: `linear-gradient(135deg, ${safe(cfg.bg_from, '#000000')}, ${safe(cfg.bg_to, '#2A2A2A')})`,
        }}
      >
        <div
          className="font-display text-[13px] font-extrabold max-w-[160px] truncate"
          style={{ color: txt }}
        >
          {cfg.title}
        </div>
        <img
          src={qrUri}
          alt="QR Preview"
          style={{ width: size, height: size }}
          className="rounded-[8px] object-contain"
        />
        {cfg.subtitle ? (
          <div
            className="text-[9px] opacity-75 max-w-[160px] truncate"
            style={{ color: txt }}
          >
            {cfg.subtitle}
          </div>
        ) : null}
        {cfg.show_link ? (
          <div
            data-testid="qr-preview-link"
            className="text-[9px] opacity-55 max-w-[160px] truncate"
            style={{ color: txt }}
          >
            …/tip
          </div>
        ) : null}
      </div>
    </div>
  );
}
