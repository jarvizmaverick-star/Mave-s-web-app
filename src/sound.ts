import type { UiSoundConfig, UiSoundPreset } from './types';

export type UiSoundName = 'toggle_on' | 'toggle_off' | 'tap' | 'alert' | 'success' | 'error';

export const UI_SOUND_PRESETS: { id: UiSoundPreset; label: string; desc: string }[] = [
  { id: 'thock', label: 'Soft Thock', desc: 'Redam hangat ala tombol mekanikal' },
  { id: 'glass', label: 'Glass Tap', desc: 'Ketukan kaca buram yang halus' },
  { id: 'paper', label: 'Paper Tick', desc: 'Klik tipis minimalis & tenang' },
  { id: 'matte', label: 'Pop Matte', desc: 'Sentuhan karet lembut tanpa dengung' },
  { id: 'wood', label: 'Bamboo', desc: 'Ketukan kayu ringan & organik' },
  { id: 'none', label: 'Senyap', desc: 'Tanpa suara saat tombol ditekan' },
];

export const DEFAULT_UI_SOUND: UiSoundConfig = {
  enabled: true,
  source: 'preset',
  preset: 'thock',
  sound_id: '',
  sound_name: '',
  volume: 0.65,
};

let currentConfig: UiSoundConfig = { ...DEFAULT_UI_SOUND };
let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
const customAudioCache = new Map<string, HTMLAudioElement>();

export function setUiSoundConfig(next?: Partial<UiSoundConfig> | null) {
  if (!next) return;
  const preset = UI_SOUND_PRESETS.some((p) => p.id === next.preset)
    ? (next.preset as UiSoundPreset)
    : currentConfig.preset;
  const source = next.source === 'custom' ? 'custom' : next.source === 'preset' ? 'preset' : currentConfig.source;
  const vol = Number(next.volume);
  currentConfig = {
    enabled: typeof next.enabled === 'boolean' ? next.enabled : currentConfig.enabled,
    source,
    preset,
    sound_id: typeof next.sound_id === 'string' ? next.sound_id : currentConfig.sound_id,
    sound_name: typeof next.sound_name === 'string' ? next.sound_name : currentConfig.sound_name,
    volume: Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : currentConfig.volume,
  };
  if (currentConfig.source === 'custom' && currentConfig.sound_id) {
    preloadCustomAudio(currentConfig.sound_id);
  }
}

export function getUiSoundConfig(): UiSoundConfig {
  return { ...currentConfig };
}

function getCtx(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ac: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
  const len = Math.floor(ac.sampleRate * 0.08);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuf = buf;
  return buf;
}

function preloadCustomAudio(id: string) {
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) return;
  const src = `/api/media/${encodeURIComponent(id)}`;
  if (!customAudioCache.has(src)) {
    const el = new Audio(src);
    el.preload = 'auto';
    customAudioCache.set(src, el);
  }
}

function playCustomAudio(id: string, volume: number): boolean {
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) return false;
  try {
    const src = `/api/media/${encodeURIComponent(id)}`;
    let el = customAudioCache.get(src);
    if (!el) {
      el = new Audio(src);
      customAudioCache.set(src, el);
    }
    el.pause();
    el.currentTime = 0;
    el.volume = Math.max(0, Math.min(1, volume));
    el.play().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function playOrganicPreset(preset: UiSoundPreset, name: UiSoundName, volume: number) {
  if (preset === 'none' || volume <= 0.005) return;
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime;
  const v = Math.max(0.01, Math.min(1, volume));
  const pitch = name === 'toggle_on' ? 1.12 : name === 'toggle_off' ? 0.86 : name === 'error' ? 0.72 : 1;

  const noiseHit = (freq: number, q: number, dur: number, gainPeak: number, type: BiquadFilterType = 'bandpass') => {
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq * pitch, t);
    f.Q.setValueAtTime(q, t);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak * v, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(ac.destination);
    src.start(t);
    src.stop(t + dur + 0.01);
  };

  const bodyHit = (f0: number, f1: number, dur: number, gainPeak: number, wave: OscillatorType = 'sine', delay = 0) => {
    const o = ac.createOscillator();
    o.type = wave;
    const st = t + delay;
    o.frequency.setValueAtTime(f0 * pitch, st);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, f1 * pitch), st + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, st);
    g.gain.linearRampToValueAtTime(gainPeak * v, st + 0.0025);
    g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
    o.connect(g);
    g.connect(ac.destination);
    o.start(st);
    o.stop(st + dur + 0.012);
  };

  if (name === 'success') {
    bodyHit(392, 392, 0.09, 0.14, 'triangle', 0);
    bodyHit(523.25, 523.25, 0.16, 0.16, 'sine', 0.055);
    noiseHit(2100, 2.2, 0.025, 0.06, 'bandpass');
    return;
  }
  if (name === 'error') {
    bodyHit(210, 145, 0.09, 0.2, 'triangle', 0);
    noiseHit(520, 1.4, 0.04, 0.09, 'lowpass');
    return;
  }

  switch (preset) {
    case 'thock':
      bodyHit(165, 88, 0.052, 0.34, 'sine');
      noiseHit(720, 2.0, 0.022, 0.22, 'bandpass');
      break;
    case 'glass':
      bodyHit(2150, 1980, 0.042, 0.09, 'sine');
      bodyHit(3480, 3260, 0.026, 0.04, 'sine');
      noiseHit(4200, 3.2, 0.012, 0.06, 'highpass');
      break;
    case 'paper':
      noiseHit(2600, 1.5, 0.015, 0.20, 'highpass');
      bodyHit(320, 220, 0.018, 0.06, 'sine');
      break;
    case 'matte':
      bodyHit(290, 118, 0.042, 0.30, 'sine');
      noiseHit(980, 1.1, 0.014, 0.08, 'lowpass');
      break;
    case 'wood':
      bodyHit(560, 380, 0.044, 0.18, 'triangle');
      noiseHit(1180, 4.2, 0.024, 0.20, 'bandpass');
      break;
  }
}

export function playSound(name: UiSoundName, volumeScale = 1) {
  const cfg = currentConfig;
  if (!cfg.enabled) return;
  const vol = Math.max(0, Math.min(1, cfg.volume * (volumeScale <= 1 ? volumeScale : 1)));
  if (cfg.source === 'custom' && cfg.sound_id && name !== 'success' && name !== 'error') {
    if (playCustomAudio(cfg.sound_id, vol)) return;
  }
  playOrganicPreset(cfg.preset, name, vol);
}

export function previewUiSound(cfg: Pick<UiSoundConfig, 'source' | 'preset' | 'sound_id' | 'volume'>) {
  const vol = Math.max(0.05, Math.min(1, cfg.volume));
  if (cfg.source === 'custom' && cfg.sound_id) {
    if (playCustomAudio(cfg.sound_id, vol)) return;
  }
  playOrganicPreset(cfg.preset, 'tap', vol);
}

export function feedback(name: UiSoundName, volumeScale = 1) {
  playSound(name, volumeScale);
}
