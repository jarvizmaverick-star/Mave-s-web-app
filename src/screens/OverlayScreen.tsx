import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Copy, Droplet, ExternalLink, Loader2, Plus, RotateCcw, Save, Trash2, Zap } from 'lucide-react';
import { api, copyText, overlayUrl, tipLink } from '../api';
import { AlertMediaEditor } from '../components/AlertMediaEditor';
import { ColorWheelSheet } from '../components/ColorWheelSheet';
import { AlertPreview, GoalPreview, QrPreview } from '../components/OverlayPreview';
import { Button, Card, Chip, Field, SectionLabel, Stepper, Toggle, useToast } from '../components/ui';
import { feedback } from '../sound';
import type {
  AlertConfig,
  AlignH,
  AlignV,
  GoalConfig,
  Links,
  Milestone,
  QrConfig,
  Settings,
  Stats,
} from '../types';

const BG =
  'https://images.unsplash.com/photo-1635776062360-af423602aff3?crop=entropy&cs=srgb&fm=jpg&q=80&w=900';

const IDLE_ANIMS = [
  { key: 'none', label: 'Diam' },
  { key: 'float', label: 'Melayang' },
  { key: 'pulse', label: 'Denyut' },
  { key: 'bounce', label: 'Mantul' },
  { key: 'shake', label: 'Getar' },
  { key: 'wiggle', label: 'Goyang' },
  { key: 'swing', label: 'Ayun' },
  { key: 'glow', label: 'Bersinar' },
] as const;

const PALETTE = [
  '#000000',
  '#0A0A0A',
  '#242426',
  '#333333',
  '#5C5C5C',
  '#8A8A8A',
  '#BDBDBD',
  '#E8E8E8',
  '#FFFFFF',
];

const H_MAP: Record<AlignH, string> = { left: 'flex-start', center: 'center', right: 'flex-end' };
const V_MAP: Record<AlignV, string> = { top: 'flex-start', center: 'center', bottom: 'flex-end' };
const V_LABEL: Record<AlignV, string> = { top: 'Atas', center: 'Tengah', bottom: 'Bawah' };
const H_LABEL: Record<AlignH, string> = { left: 'kiri', center: 'tengah', right: 'kanan' };

export function OverlayScreen({ refreshSignal }: { refreshSignal: number }) {
  const toast = useToast();
  const [tab, setTab] = useState<'alert' | 'goal' | 'qr'>('alert');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [links, setLinks] = useState<Links | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [alert, setAlert] = useState<AlertConfig | null>(null);
  const [goal, setGoal] = useState<GoalConfig | null>(null);
  const [qr, setQr] = useState<QrConfig | null>(null);
  const [tick, setTick] = useState(0);
  const [celebrateTick, setCelebrateTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [s, l, st] = await Promise.all([
        api<Settings>('/admin/settings'),
        api<Links>('/admin/links'),
        api<Stats>('/admin/stats'),
      ]);
      setSettings(s);
      setLinks(l);
      setStats(st);
      setAlert((prev) => prev ?? s.alert);
      setGoal((prev) => prev ?? s.goal);
      setQr((prev) => prev ?? s.qr);
    } catch {
      // Ignore transient
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (refreshSignal > 0) {
      api<Stats>('/admin/stats').then(setStats).catch(() => {});
    }
  }, [refreshSignal]);

  if (!settings || !alert || !goal || !qr) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-[#F2F2F2]" />
      </div>
    );
  }

  const setA = (p: Partial<AlertConfig>) => setAlert((prev) => (prev ? { ...prev, ...p } : prev));
  const setG = (p: Partial<GoalConfig>) => setGoal((prev) => (prev ? { ...prev, ...p } : prev));
  const setQ = (p: Partial<QrConfig>) => setQr((prev) => (prev ? { ...prev, ...p } : prev));
  const setM = (i: number, p: Partial<Milestone>) =>
    setG({ milestones: goal.milestones.map((m, j) => (j === i ? { ...m, ...p } : m)) });

  const addM = () => {
    const used = new Set(goal.milestones.map((m) => m.amount));
    const step = Math.max(1000, Math.round(goal.target / 10 / 1000) * 1000);
    let amt = step;
    while (used.has(amt) && amt < goal.target) amt += step;
    if (amt >= goal.target) {
      toast('Tidak ada nominal kosong di bawah target', 'err');
      return;
    }
    setG({ milestones: [...goal.milestones, { amount: amt, label: '' }] });
  };

  const qrDark = /^#[0-9a-f]{6}$/i.test(qr.qr_dark) ? qr.qr_dark : '#000000';
  const qrLight = /^#[0-9a-f]{6}$/i.test(qr.qr_light) ? qr.qr_light : '#FFFFFF';
  const qrUri = `/api/qr?scale=8&data=${encodeURIComponent(links?.tip_url ?? tipLink())}&dark=${encodeURIComponent(qrDark)}&light=${encodeURIComponent(qrLight)}`;
  const url =
    (tab === 'alert' ? links?.alert_url : tab === 'goal' ? links?.goal_url : links?.qr_url) ??
    overlayUrl(tab, settings.overlay_key);
  const cur = tab === 'alert' ? alert : tab === 'goal' ? goal : qr;
  const setAlign = (p: { align_h?: AlignH; align_v?: AlignV }) =>
    tab === 'alert' ? setA(p) : tab === 'goal' ? setG(p) : setQ(p);

  const save = async () => {
    setSaving(true);
    try {
      const s = await api<Settings>('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ alert, goal, qr }),
      });
      setSettings(s);
      setGoal(s.goal);
      feedback('success', 0.65);
      toast('Overlay tersimpan — langsung aktif di live');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan overlay', 'err');
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    await copyText(url);
    feedback('success', 0.6);
    toast('URL overlay disalin');
  };

  const test = async () => {
    try {
      await save();
      await api('/admin/overlay/test', { method: 'POST' });
      setTick((t) => t + 1);
      toast('Tes alert dikirim ke overlay');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal kirim tes alert', 'err');
    }
  };

  const celebrate = () => {
    feedback('success', 0.65);
    setCelebrateTick((t) => t + 1);
    setTimeout(() => setCelebrateTick(0), 2600);
  };

  const testCelebrate = async () => {
    try {
      await save();
      await api('/admin/goal/test-celebration', { method: 'POST' });
      celebrate();
      toast('Tes perayaan dikirim ke overlay');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal kirim perayaan', 'err');
    }
  };

  const resetGoal = async () => {
    try {
      await api('/admin/goal/reset', { method: 'POST' });
      const st = await api<Stats>('/admin/stats');
      setStats(st);
      feedback('toggle_off', 0.6);
      toast('Progres goal direset');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal reset goal', 'err');
    }
  };

  const askReset = () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
    if (confirmReset) {
      setConfirmReset(false);
      void resetGoal();
      return;
    }
    setConfirmReset(true);
    resetTimer.current = setTimeout(() => setConfirmReset(false), 4000);
  };

  const goalPct = goal.target ? Math.min(100, ((stats?.goal_current ?? 0) / goal.target) * 100) : 0;

  return (
    <div data-testid="overlay-screen" className="min-h-full flex flex-col">
      <header className="sticky top-0 z-20 ts-glass-chrome px-4 pt-5 pb-3 border-b">
        <h1 className="font-display text-[30px] font-extrabold tracking-[-0.6px] text-[#F2F2F2]">
          Overlay
        </h1>

        <div className="flex bg-[#171717] rounded-full p-1 mt-3 border border-[#2F2F32]">
          {(['alert', 'goal', 'qr'] as const).map((k) => (
            <button
              key={k}
              type="button"
              data-testid={`overlay-tab-${k}`}
              onClick={() => {
                feedback('tap', 0.5);
                setTab(k);
              }}
              className={`flex-1 h-[44px] rounded-full font-display text-[14px] font-bold transition cursor-pointer ${
                tab === k ? 'bg-white text-black' : 'text-[#808080]'
              }`}
            >
              {k === 'alert' ? 'Tip Alert' : k === 'goal' ? 'Goal' : 'QR Code'}
            </button>
          ))}
        </div>

        <button
          type="button"
          data-testid="overlay-preview-canvas"
          onClick={() => (tab === 'goal' ? celebrate() : setTick((t) => t + 1))}
          className="relative w-full aspect-[2/1] mt-3 rounded-[16px] overflow-hidden border border-[#2F2F32] bg-[#0d0d0d] cursor-pointer block text-left"
        >
          <img
            src={BG}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
          />
          <div
            data-testid="overlay-preview-stage"
            className="absolute inset-0 p-3 flex flex-col"
            style={{
              justifyContent: V_MAP[cur.align_v],
              alignItems: H_MAP[cur.align_h],
            }}
          >
            {tab === 'alert' ? (
              <AlertPreview cfg={alert} tick={tick} />
            ) : tab === 'goal' ? (
              <GoalPreview
                cfg={goal}
                current={stats?.goal_current ?? 0}
                celebrateTick={celebrateTick}
              />
            ) : (
              <QrPreview cfg={qr} qrUri={qrUri} />
            )}
          </div>
          <div className="absolute top-2 left-2 bg-black/60 rounded-full px-2 py-1 text-[9px] tracking-[1.4px] text-[#F2F2F2] pointer-events-none">
            LIVE PREVIEW
          </div>
        </button>
      </header>

      <div className="p-4 pb-28">
        <Card className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#808080] text-[12px]">
              Link {tab === 'alert' ? 'Tip Alert' : tab === 'goal' ? 'Goal' : 'QR Code'}
            </span>
            <span className="text-[#808080] text-[11px]">1920×1080 · transparan</span>
          </div>
          <div
            data-testid="overlay-url-text"
            title={url}
            className="w-full flex items-center gap-2 bg-[#141414] border border-[#2F2F32] rounded-[14px] pl-3.5 pr-1.5 py-1.5"
          >
            <span className="font-mono text-[13px] font-semibold text-[#F2F2F2] flex-1 truncate">
              /{tab}?k={settings.overlay_key}
            </span>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              title="Buka overlay"
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[10px] text-[12px] font-semibold text-[#D4D4D4] hover:text-white hover:bg-white/10 transition shrink-0"
            >
              <span>Buka</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <p className="text-[#808080] text-[12px] leading-[17px]">
            Tempel di Live Studio → Add Source → Link.
          </p>
          <div className="flex gap-2 mt-1">
            <Button
              label="Salin URL"
              icon={<Copy className="w-[18px] h-[18px]" />}
              onClick={copy}
              className="flex-1"
              testID="overlay-copy-url-button"
            />
            {tab === 'alert' ? (
              <Button
                label="Tes Alert"
                icon={<Zap className="w-[18px] h-[18px]" />}
                variant="ghost"
                onClick={test}
                className="flex-1"
                testID="overlay-test-alert-button"
              />
            ) : tab === 'goal' ? (
              <Button
                label={confirmReset ? 'Yakin reset?' : 'Reset'}
                icon={<RotateCcw className="w-[18px] h-[18px]" />}
                variant="ghost"
                onClick={askReset}
                className="flex-1"
                testID="overlay-reset-goal-button"
              />
            ) : null}
          </div>
          {tab === 'goal' ? (
            <Button
              label="Tes Perayaan Milestone"
              icon={<Award className="w-[18px] h-[18px]" />}
              variant="ghost"
              onClick={testCelebrate}
              className="w-full mt-2"
              testID="overlay-test-celebration-button"
            />
          ) : null}
        </Card>

        {tab === 'qr' ? (
          <>
            <SectionLabel>Teks</SectionLabel>
            <Card>
              <Field
                label="Judul"
                value={qr.title}
                maxLength={40}
                onChange={(v) => setQ({ title: v })}
                testID="qr-title-input"
              />
              <Field
                label="Subjudul"
                value={qr.subtitle}
                maxLength={60}
                onChange={(v) => setQ({ subtitle: v })}
                testID="qr-subtitle-input"
              />
              <Toggle
                label="Tampilkan link di bawah QR"
                value={qr.show_link}
                onChange={(v) => setQ({ show_link: v })}
                testID="qr-show-link-toggle"
              />
              <Toggle
                label="Animasi melayang"
                hint="Gerak naik-turun halus agar menarik perhatian"
                value={qr.float_anim}
                onChange={(v) => setQ({ float_anim: v })}
                testID="qr-float-toggle"
              />
            </Card>

            <SectionLabel>Desain</SectionLabel>
            <Card>
              <Stepper
                label="Ukuran QR"
                unit="px"
                value={qr.size}
                min={100}
                max={600}
                step={20}
                onChange={(v) => setQ({ size: v })}
                testID="qr-size"
              />
              <ColorField
                label="Gradient awal"
                value={qr.bg_from}
                onChange={(v) => setQ({ bg_from: v })}
                testID="qr-bg-from"
              />
              <ColorField
                label="Gradient akhir"
                value={qr.bg_to}
                onChange={(v) => setQ({ bg_to: v })}
                testID="qr-bg-to"
              />
              <ColorField
                label="Warna teks"
                value={qr.text_color}
                onChange={(v) => setQ({ text_color: v })}
                testID="qr-text-color"
              />
              <ColorField
                label="Warna kotak QR"
                value={qr.qr_dark}
                onChange={(v) => setQ({ qr_dark: v })}
                testID="qr-dark-color"
              />
              <ColorField
                label="Latar QR"
                value={qr.qr_light}
                onChange={(v) => setQ({ qr_light: v })}
                testID="qr-light-color"
              />
              <Stepper
                label="Sudut"
                unit="px"
                value={qr.radius}
                min={0}
                max={48}
                step={4}
                onChange={(v) => setQ({ radius: v })}
                testID="qr-radius"
              />
              <p className="text-[#808080] text-[12px] leading-[17px]">
                Tips: pakai kotak QR gelap di atas latar terang agar mudah di-scan.
              </p>
            </Card>
          </>
        ) : tab === 'alert' ? (
          <>
            <SectionLabel>Teks & Nominal</SectionLabel>
            <Card>
              <Field
                label="Template teks ({name}, {amount}, {message})"
                value={alert.template}
                onChange={(v) => setA({ template: v })}
                testID="alert-template-input"
              />
              <Field
                label="Minimal nominal tampil (Rp)"
                inputMode="numeric"
                value={String(alert.min_amount)}
                onChange={(v) => setA({ min_amount: Number(v.replace(/\D/g, '')) || 0 })}
                testID="alert-min-input"
              />
              <Stepper
                label="Durasi tampil"
                unit="detik"
                value={alert.duration}
                min={2}
                max={30}
                onChange={(v) => setA({ duration: v })}
                testID="alert-duration"
              />
              <Toggle
                label="Tampilkan pesan"
                value={alert.show_message}
                onChange={(v) => setA({ show_message: v })}
                testID="alert-show-message-toggle"
              />
            </Card>

            <AlertMediaEditor alert={alert} setA={setA} />

            <SectionLabel>Animasi</SectionLabel>
            <div className="flex gap-2 overflow-x-auto ts-no-scrollbar">
              {(['pop', 'slide', 'fade'] as const).map((a) => (
                <Chip
                  key={a}
                  label={a === 'pop' ? 'Pop' : a === 'slide' ? 'Slide Up' : 'Fade'}
                  active={alert.animation === a}
                  onClick={() => {
                    setA({ animation: a });
                    setTick((t) => t + 1);
                  }}
                  testID={`alert-anim-${a}`}
                />
              ))}
            </div>

            <SectionLabel>Animasi saat tampil (idle)</SectionLabel>
            <div className="flex gap-2 overflow-x-auto ts-no-scrollbar">
              {IDLE_ANIMS.map((a) => (
                <Chip
                  key={a.key}
                  label={a.label}
                  active={(alert.idle_anim ?? 'none') === a.key}
                  onClick={() => {
                    setA({ idle_anim: a.key });
                    setTick((t) => t + 1);
                  }}
                  testID={`alert-idle-${a.key}`}
                />
              ))}
            </div>
            <p className="text-[#808080] text-[12px] leading-[17px] mt-2">
              Bergerak terus selama alert tampil ({alert.duration} detik), setelah animasi masuk
              selesai.
            </p>

            <SectionLabel>Desain</SectionLabel>
            <Card>
              <div className="text-[#808080] text-[12px]">Latar kotak alert</div>
              <div className="flex bg-[#141414] rounded-full p-1 border border-[#2F2F32] mt-2 mb-4">
                {([true, false] as const).map((on) => (
                  <button
                    key={String(on)}
                    type="button"
                    data-testid={`alert-bg-${on ? 'on' : 'off'}`}
                    onClick={() => {
                      feedback('tap', 0.5);
                      setA({ show_bg: on });
                    }}
                    className={`flex-1 h-[44px] rounded-full font-display text-[13px] font-bold transition cursor-pointer ${
                      (alert.show_bg !== false) === on ? 'bg-white text-black' : 'text-[#808080]'
                    }`}
                  >
                    {on ? 'Dengan background' : 'Tanpa background'}
                  </button>
                ))}
              </div>
              {alert.show_bg !== false ? (
                <>
                  <ColorField
                    label="Gradient awal"
                    value={alert.bg_from}
                    onChange={(v) => setA({ bg_from: v })}
                    testID="alert-bg-from"
                  />
                  <ColorField
                    label="Gradient akhir"
                    value={alert.bg_to}
                    onChange={(v) => setA({ bg_to: v })}
                    testID="alert-bg-to"
                  />
                </>
              ) : (
                <p className="text-[#808080] text-[12px] leading-[17px] mb-4">
                  Teks tampil langsung di atas stream dengan bayangan halus agar tetap terbaca.
                </p>
              )}
              <ColorField
                label="Warna teks"
                value={alert.text_color}
                onChange={(v) => setA({ text_color: v })}
                testID="alert-text-color"
              />
              <ColorField
                label="Warna nominal"
                value={alert.accent_color}
                onChange={(v) => setA({ accent_color: v })}
                testID="alert-accent-color"
              />
              <Stepper
                label="Sudut"
                unit="px"
                value={alert.radius}
                min={0}
                max={48}
                step={4}
                onChange={(v) => setA({ radius: v })}
                testID="alert-radius"
              />
            </Card>
          </>
        ) : (
          <>
            <SectionLabel>Goal & Milestone</SectionLabel>
            <Card>
              <Field
                label="Judul goal"
                value={goal.title}
                onChange={(v) => setG({ title: v })}
                testID="goal-title-input"
              />
              <Field
                label="Target (Rp)"
                inputMode="numeric"
                value={String(goal.target)}
                onChange={(v) => setG({ target: Number(v.replace(/\D/g, '')) || 0 })}
                testID="goal-target-input"
              />
              <Toggle
                label="Tampilkan persentase"
                value={goal.show_percent}
                onChange={(v) => setG({ show_percent: v })}
                testID="goal-percent-toggle"
              />
            </Card>

            <SectionLabel>Milestone</SectionLabel>
            <Card>
              {goal.milestones.map((m, i) => (
                <div
                  key={i}
                  data-testid={`milestone-row-${i}`}
                  className="flex items-center gap-2 mb-3"
                >
                  <div className="w-7 h-7 rounded-full bg-[#2F2F32] flex items-center justify-center shrink-0 font-display text-[13px] font-bold text-[#F2F2F2]">
                    {i + 1}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={m.amount ? String(m.amount) : ''}
                    onChange={(e) =>
                      setM(i, { amount: Number(e.target.value.replace(/\D/g, '')) || 0 })
                    }
                    placeholder="Nominal"
                    data-testid={`milestone-amount-${i}`}
                    className="flex-[0.9] min-w-0 bg-[#121213] border border-[#333336] rounded-[12px] text-[#F2F2F2] placeholder-[#8A8A8F] text-[14px] px-3 h-[44px]"
                  />
                  <input
                    type="text"
                    value={m.label}
                    maxLength={40}
                    onChange={(e) => setM(i, { label: e.target.value })}
                    placeholder="Label (mis. Challenge)"
                    data-testid={`milestone-label-${i}`}
                    className="flex-[1.3] min-w-0 bg-[#121213] border border-[#333336] rounded-[12px] text-[#F2F2F2] placeholder-[#8A8A8F] text-[14px] px-3 h-[44px]"
                  />
                  <button
                    type="button"
                    data-testid={`milestone-remove-${i}`}
                    onClick={() =>
                      setG({ milestones: goal.milestones.filter((_, j) => j !== i) })
                    }
                    className="w-[44px] h-[44px] rounded-full flex items-center justify-center text-[#808080] hover:text-[#D9A3A3] shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {goal.milestones.some((m) => m.amount >= goal.target) ? (
                <p className="text-[#A39171] text-[12px] mb-3">
                  Milestone di atas target akan diabaikan saat disimpan.
                </p>
              ) : null}
              {goal.milestones.length < 8 ? (
                <Button
                  label="Tambah Milestone"
                  icon={<Plus className="w-[18px] h-[18px]" />}
                  variant="ghost"
                  onClick={addM}
                  className="w-full"
                  testID="milestone-add-button"
                />
              ) : null}
              <Toggle
                label="Perayaan otomatis"
                hint="Confetti + banner saat milestone/goal tercapai"
                value={goal.celebrate}
                onChange={(v) => setG({ celebrate: v })}
                testID="goal-celebrate-toggle"
              />
              <Toggle
                label="Suara perayaan"
                value={goal.sound}
                onChange={(v) => setG({ sound: v })}
                testID="goal-sound-toggle"
              />
              <div className="mt-2 mb-3">
                <div className="text-[#F2F2F2] text-[14px] font-semibold mb-0.5">
                  Progres saat ini: {Math.floor(goalPct)}%
                </div>
                <p className="text-[#808080] text-[12px] leading-[17px]">
                  Reset untuk mulai goal & milestone baru dari Rp 0. Riwayat transaksi tetap
                  tersimpan.
                </p>
              </div>
              <Button
                label={confirmReset ? 'Yakin reset goal?' : 'Reset Goal'}
                icon={<RotateCcw className="w-[18px] h-[18px]" />}
                variant="danger"
                onClick={askReset}
                className="w-full"
                testID="milestone-reset-goal-button"
              />
            </Card>

            <SectionLabel>Desain</SectionLabel>
            <Card>
              <ColorField
                label="Gradient awal"
                value={goal.bg_from}
                onChange={(v) => setG({ bg_from: v })}
                testID="goal-bg-from"
              />
              <ColorField
                label="Gradient akhir"
                value={goal.bg_to}
                onChange={(v) => setG({ bg_to: v })}
                testID="goal-bg-to"
              />
              <ColorField
                label="Bar awal"
                value={goal.bar_from}
                onChange={(v) => setG({ bar_from: v })}
                testID="goal-bar-from"
              />
              <ColorField
                label="Bar akhir"
                value={goal.bar_to}
                onChange={(v) => setG({ bar_to: v })}
                testID="goal-bar-to"
              />
              <ColorField
                label="Warna teks"
                value={goal.text_color}
                onChange={(v) => setG({ text_color: v })}
                testID="goal-text-color"
              />
              <Stepper
                label="Sudut"
                unit="px"
                value={goal.radius}
                min={0}
                max={48}
                step={4}
                onChange={(v) => setG({ radius: v })}
                testID="goal-radius"
              />
            </Card>
          </>
        )}

        <SectionLabel>Posisi di layar</SectionLabel>
        <Card>
          <div className="flex items-center gap-4">
            <div
              data-testid="align-grid"
              className="w-[168px] h-[132px] bg-[#141414] rounded-[12px] border border-[#2F2F32] p-1 grid grid-rows-3 gap-0.5 shrink-0"
            >
              {(['top', 'center', 'bottom'] as const).map((vv) => (
                <div key={vv} className="grid grid-cols-3 gap-0.5">
                  {(['left', 'center', 'right'] as const).map((hh) => {
                    const on = hh === cur.align_h && vv === cur.align_v;
                    return (
                      <button
                        key={hh}
                        type="button"
                        data-testid={`align-${vv}-${hh}`}
                        onClick={() => {
                          feedback('tap', 0.45);
                          setAlign({ align_h: hh, align_v: vv });
                        }}
                        className={`rounded-[8px] flex items-center justify-center cursor-pointer transition ${
                          on ? 'bg-[#2F2F32]' : 'hover:bg-white/5'
                        }`}
                      >
                        <span
                          className={`rounded-full transition-all ${
                            on ? 'w-3.5 h-3.5 bg-white' : 'w-2 h-2 bg-[#404040]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="flex-1 min-w-0">
              <div
                data-testid="align-label"
                className="font-display text-[16px] font-bold text-[#F2F2F2]"
              >
                {V_LABEL[cur.align_v]}{' '}
                {cur.align_v === 'center' && cur.align_h === 'center' ? '' : H_LABEL[cur.align_h]}
              </div>
              <p className="text-[#808080] text-[12px] leading-[17px] mt-1">
                Atur posisi overlay di dalam kanvas 1920×1080. Overlay tetap transparan di area
                lain.
              </p>
            </div>
          </div>
        </Card>

        <Button
          label="Simpan Overlay"
          icon={<Save className="w-[18px] h-[18px]" />}
          onClick={save}
          loading={saving}
          className="w-full mt-6"
          testID="overlay-save-button"
        />
      </div>
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  testID: string;
}) {
  const [wheel, setWheel] = useState(false);
  return (
    <div className="mb-4 flex flex-col gap-2">
      <ColorWheelSheet
        visible={wheel}
        value={value}
        label={label}
        onClose={() => setWheel(false)}
        onPick={onChange}
        testID={testID}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[#808080] text-[12px]">{label}</span>
        <div className="flex items-center gap-2 bg-[#141414] rounded-full border border-[#2F2F32] pl-1.5 pr-3 h-9">
          <div
            className="w-6 h-6 rounded-full border border-[#404040]"
            style={{ backgroundColor: /^#[0-9a-f]{6}$/i.test(value) ? value : '#141414' }}
          />
          <input
            type="text"
            value={value}
            maxLength={7}
            data-testid={`${testID}-input`}
            onChange={(e) => {
              const raw = e.target.value.toUpperCase();
              onChange(raw.startsWith('#') ? raw : `#${raw}`);
            }}
            className="bg-transparent text-[#F2F2F2] text-[13px] w-[68px] font-mono rounded"
          />
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto ts-no-scrollbar pb-0.5">
        <button
          type="button"
          data-testid={`${testID}-wheel-button`}
          onClick={() => {
            feedback('tap', 0.45);
            setWheel(true);
          }}
          className="w-[44px] h-[44px] rounded-full shrink-0 flex items-center justify-center cursor-pointer"
          style={{
            background:
              'linear-gradient(135deg, #FF4D4D, #FFD84D, #4DFF88, #4DC3FF, #B34DFF, #FF4DB8)',
          }}
        >
          <div className="w-6 h-6 rounded-full bg-[#141414] flex items-center justify-center">
            <Droplet className="w-3.5 h-3.5 text-[#F2F2F2]" />
          </div>
        </button>
        {PALETTE.map((p) => (
          <button
            key={p}
            type="button"
            data-testid={`${testID}-swatch-${p.slice(1)}`}
            onClick={() => {
              feedback('tap', 0.4);
              onChange(p);
            }}
            className={`w-[44px] h-[44px] rounded-full shrink-0 border cursor-pointer transition ${
              value.toUpperCase() === p
                ? 'border-[2.5px] border-[#808080] scale-95'
                : 'border-[#404040]'
            }`}
            style={{ backgroundColor: p }}
          />
        ))}
      </div>
    </div>
  );
}
