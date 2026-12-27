import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Image as ImageIcon, Loader2, Music, Play, Slash, Trash2, Volume2 } from 'lucide-react';
import { api, mediaUrl, uploadMediaFile } from '../api';
import { feedback } from '../sound';
import type { AlertConfig, MediaItem } from '../types';
import { Button, Card, Chip, SectionLabel, Stepper, Toggle, useToast } from './ui';

export const SOUND_PRESETS = [
  { key: 'milky', label: 'Milky' },
  { key: 'bubble', label: 'Bubble' },
  { key: 'chime', label: 'Chime' },
  { key: 'coin', label: 'Koin' },
  { key: 'sparkle', label: 'Sparkle' },
  { key: 'softbell', label: 'Soft Bell' },
  { key: 'pop', label: 'Pop' },
] as const;

export function AlertMediaEditor({
  alert,
  setA,
}: {
  alert: AlertConfig;
  setA: (p: Partial<AlertConfig>) => void;
}) {
  const toast = useToast();
  const [images, setImages] = useState<MediaItem[]>([]);
  const [audios, setAudios] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<'image' | 'audio' | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const audInputRef = useRef<HTMLInputElement | null>(null);

  const loadMedia = useCallback(async () => {
    try {
      const [imgs, auds] = await Promise.all([
        api<MediaItem[]>('/admin/media?kind=image'),
        api<MediaItem[]>('/admin/media?kind=audio'),
      ]);
      setImages(imgs);
      setAudios(auds);
    } catch {
      // Ignore transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMedia();
    return () => {
      playerRef.current?.pause();
    };
  }, [loadMedia]);

  const play = (key: string, url: string) => {
    try {
      playerRef.current?.pause();
      const au = new Audio(url);
      au.volume = Math.max(0.05, Math.min(1, alert.volume));
      playerRef.current = au;
      au.play().catch(() => toast('Tidak bisa memutar suara', 'err'));
      setPlaying(key);
      setTimeout(() => setPlaying((k) => (k === key ? null : k)), 1500);
    } catch {
      toast('Tidak bisa memutar suara', 'err');
    }
  };

  const handleImageFile = async (file?: File) => {
    if (!file) return;
    setUploading('image');
    try {
      const m = await uploadMediaFile(file);
      setImages((prev) => [m, ...prev]);
      setA({ image_id: m.id });
      feedback('success', 0.65);
      toast('Gambar alert diupload — jangan lupa Simpan');
    } catch (e) {
      feedback('error', 0.65);
      toast(e instanceof Error ? e.message : 'Upload gagal', 'err');
    } finally {
      setUploading(null);
      if (imgInputRef.current) imgInputRef.current.value = '';
    }
  };

  const handleAudioFile = async (file?: File) => {
    if (!file) return;
    setUploading('audio');
    try {
      const m = await uploadMediaFile(file);
      setAudios((prev) => [m, ...prev]);
      setA({ sound_source: 'custom', sound_id: m.id, sound: true });
      feedback('success', 0.65);
      toast('Suara diupload — jangan lupa Simpan');
    } catch (e) {
      feedback('error', 0.65);
      toast(e instanceof Error ? e.message : 'Upload gagal', 'err');
    } finally {
      setUploading(null);
      if (audInputRef.current) audInputRef.current.value = '';
    }
  };

  const askRemove = (m: MediaItem) => {
    if (armTimer.current) clearTimeout(armTimer.current);
    if (armed === m.id) {
      setArmed(null);
      remove(m);
      return;
    }
    setArmed(m.id);
    toast('Tekan sekali lagi untuk menghapus', 'err');
    armTimer.current = setTimeout(() => setArmed(null), 3000);
  };

  const remove = async (m: MediaItem) => {
    try {
      await api(`/admin/media/${m.id}`, { method: 'DELETE' });
      if (m.kind === 'image') {
        setImages((prev) => prev.filter((x) => x.id !== m.id));
        if (alert.image_id === m.id) setA({ image_id: '' });
      } else {
        setAudios((prev) => prev.filter((x) => x.id !== m.id));
        if (alert.sound_id === m.id) setA({ sound_id: '', sound_source: 'preset' });
      }
      feedback('toggle_off', 0.6);
      toast('File dihapus');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menghapus', 'err');
    }
  };

  return (
    <>
      <SectionLabel>Gambar / GIF alert</SectionLabel>
      <Card testID="alert-image-card">
        <input
          ref={imgInputRef}
          type="file"
          accept="image/gif,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => handleImageFile(e.target.files?.[0])}
        />
        <div className="flex gap-2 overflow-x-auto ts-no-scrollbar pb-1">
          <button
            type="button"
            data-testid="alert-image-none"
            onClick={() => {
              feedback('tap', 0.5);
              setA({ image_id: '' });
            }}
            className={`w-[72px] h-[72px] rounded-[16px] border shrink-0 bg-[#141414] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              !alert.image_id ? 'border-white border-2' : 'border-[#2F2F32]'
            }`}
          >
            <Slash className="w-5 h-5 text-[#808080]" />
            <span className="text-[#808080] text-[11px]">Tanpa</span>
          </button>

          {images.map((m) => {
            const on = alert.image_id === m.id;
            return (
              <div
                key={m.id}
                data-testid={`alert-image-${m.id}`}
                onClick={() => {
                  feedback('tap', 0.5);
                  setA({ image_id: m.id });
                }}
                className={`relative w-[72px] h-[72px] rounded-[16px] border shrink-0 bg-[#141414] flex items-center justify-center overflow-hidden cursor-pointer ${
                  on ? 'border-white border-2' : 'border-[#2F2F32]'
                }`}
              >
                <img src={mediaUrl(m.id)} alt={m.name} className="w-16 h-16 object-contain" />
                <button
                  type="button"
                  data-testid={`alert-image-delete-${m.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    askRemove(m);
                  }}
                  className={`absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center text-[#F2F2F2] cursor-pointer ${
                    armed === m.id ? 'bg-[#8C5A5A]' : 'bg-black/70'
                  }`}
                >
                  {armed === m.id ? <Check className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
                </button>
              </div>
            );
          })}
          {loading ? <Loader2 className="w-5 h-5 animate-spin text-[#808080] self-center ml-2" /> : null}
        </div>

        <Button
          label="Upload GIF / PNG / JPG"
          icon={<ImageIcon className="w-[18px] h-[18px]" />}
          variant="ghost"
          loading={uploading === 'image'}
          onClick={() => imgInputRef.current?.click()}
          className="w-full mt-3"
          testID="alert-image-upload-button"
        />

        {alert.image_id ? (
          <div className="mt-1">
            <Stepper
              label="Ukuran gambar"
              value={alert.image_size}
              min={60}
              max={600}
              step={20}
              unit="px"
              onChange={(v) => setA({ image_size: v })}
            />
          </div>
        ) : null}
        <p className="text-[#808080] text-[12px] leading-[17px] mt-2">
          Gambar tampil di atas kotak alert. GIF tetap beranimasi di overlay. Maks 10 MB.
        </p>
      </Card>

      <SectionLabel>Suara alert</SectionLabel>
      <Card testID="alert-sound-card">
        <input
          ref={audInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => handleAudioFile(e.target.files?.[0])}
        />
        <Toggle
          label="Bunyikan suara"
          value={alert.sound}
          onChange={(v) => setA({ sound: v })}
          testID="alert-sound-toggle"
        />
        {alert.sound ? (
          <>
            <div className="flex bg-[#141414] rounded-full p-1 border border-[#2F2F32] mt-1">
              {(['preset', 'custom'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  data-testid={`sound-source-${k}`}
                  onClick={() => {
                    feedback('tap', 0.5);
                    setA({ sound_source: k });
                  }}
                  className={`flex-1 h-[44px] rounded-full font-display text-[13px] font-bold transition cursor-pointer ${
                    alert.sound_source === k ? 'bg-white text-black' : 'text-[#808080]'
                  }`}
                >
                  {k === 'preset' ? 'Bawaan' : 'Upload sendiri'}
                </button>
              ))}
            </div>

            {alert.sound_source === 'preset' ? (
              <div className="flex gap-2 overflow-x-auto ts-no-scrollbar py-3">
                {SOUND_PRESETS.map((p) => (
                  <Chip
                    key={p.key}
                    label={`${playing === p.key ? '♪ ' : ''}${p.label}`}
                    active={alert.sound_preset === p.key}
                    onClick={() => {
                      setA({ sound_preset: p.key });
                      play(p.key, `/api/sounds/${p.key}.wav`);
                    }}
                    testID={`sound-preset-${p.key}`}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-2 mt-3">
                {audios.length === 0 && !loading ? (
                  <p className="text-[#808080] text-[12px]">
                    Belum ada suara. Upload MP3/WAV/OGG/M4A (maks 5 MB).
                  </p>
                ) : null}
                {audios.map((m) => {
                  const on = alert.sound_id === m.id;
                  return (
                    <div
                      key={m.id}
                      data-testid={`sound-custom-${m.id}`}
                      onClick={() => {
                        feedback('tap', 0.5);
                        setA({ sound_id: m.id });
                      }}
                      className={`flex items-center gap-2 rounded-[12px] border pl-3 min-h-[48px] cursor-pointer ${
                        on ? 'border-white' : 'border-[#2F2F32]'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full border shrink-0 ${
                          on ? 'bg-white border-white' : 'border-[#404040]'
                        }`}
                      />
                      <span className="text-[#F2F2F2] text-[14px] flex-1 truncate">{m.name}</span>
                      <button
                        type="button"
                        data-testid={`sound-custom-play-${m.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          play(m.id, mediaUrl(m.id));
                        }}
                        className="w-[44px] h-[44px] flex items-center justify-center text-[#F2F2F2] cursor-pointer"
                      >
                        {playing === m.id ? (
                          <Volume2 className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        data-testid={`sound-custom-delete-${m.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          askRemove(m);
                        }}
                        className="w-[44px] h-[44px] flex items-center justify-center cursor-pointer"
                      >
                        {armed === m.id ? (
                          <Check className="w-4 h-4 text-[#D9A3A3]" />
                        ) : (
                          <Trash2 className="w-4 h-4 text-[#808080]" />
                        )}
                      </button>
                    </div>
                  );
                })}
                <Button
                  label="Upload File Suara"
                  icon={<Music className="w-[18px] h-[18px]" />}
                  variant="ghost"
                  loading={uploading === 'audio'}
                  onClick={() => audInputRef.current?.click()}
                  testID="alert-sound-upload-button"
                />
              </div>
            )}

            <Stepper
              label="Volume"
              value={Math.round(alert.volume * 100)}
              step={10}
              min={10}
              max={100}
              unit="%"
              onChange={(v) => setA({ volume: v / 100 })}
            />
          </>
        ) : null}
      </Card>
    </>
  );
}
