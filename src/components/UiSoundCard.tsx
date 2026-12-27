import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Music, Play, Save, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import { api, uploadMediaFile } from '../api';
import { DEFAULT_UI_SOUND, previewUiSound, setUiSoundConfig, UI_SOUND_PRESETS } from '../sound';
import type { MediaItem, Settings, UiSoundConfig } from '../types';
import { Button, Card, Toggle, useToast } from './ui';

export function UiSoundCard({ refreshSignal = 0 }: { refreshSignal?: number }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [cfg, setCfg] = useState<UiSoundConfig>({ ...DEFAULT_UI_SOUND });
  const [audios, setAudios] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [armedId, setArmedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([
        api<Settings>('/admin/settings'),
        api<MediaItem[]>('/admin/media?kind=audio').catch(() => [] as MediaItem[]),
      ]);
      if (s.ui_sound) {
        setCfg({ ...DEFAULT_UI_SOUND, ...s.ui_sound });
        setUiSoundConfig(s.ui_sound);
      }
      setAudios(m);
    } catch {
      // keep local defaults
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      if (armTimer.current) clearTimeout(armTimer.current);
    };
  }, [load, refreshSignal]);

  const update = (patch: Partial<UiSoundConfig>) => {
    setCfg((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = async (nextCfg?: UiSoundConfig) => {
    const payload = nextCfg || cfg;
    setSaving(true);
    try {
      const res = await api<Settings>('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ ui_sound: payload }),
      });
      const saved = res.ui_sound ? { ...DEFAULT_UI_SOUND, ...res.ui_sound } : payload;
      setCfg(saved);
      setUiSoundConfig(saved);
      previewUiSound(saved);
      toast('Suara tombol disimpan untuk app & web');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Gagal menyimpan suara tombol', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const item = await uploadMediaFile(file);
      if (item.kind !== 'audio') {
        toast('Pilih file audio (MP3, WAV, OGG, atau M4A)', 'err');
        return;
      }
      setAudios((prev) => [item, ...prev.filter((x) => x.id !== item.id)]);
      const next: UiSoundConfig = {
        ...cfg,
        enabled: true,
        source: 'custom',
        sound_id: item.id,
        sound_name: item.name,
      };
      setCfg(next);
      previewUiSound(next);
      toast('Suara diimport — tekan Simpan Suara untuk menerapkan');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Upload suara gagal', 'err');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const askDelete = (item: MediaItem) => {
    if (armTimer.current) clearTimeout(armTimer.current);
    if (armedId === item.id) {
      setArmedId(null);
      void (async () => {
        try {
          await api(`/admin/media/${item.id}`, { method: 'DELETE' });
          setAudios((prev) => prev.filter((x) => x.id !== item.id));
          if (cfg.sound_id === item.id) {
            const next: UiSoundConfig = {
              ...cfg,
              source: 'preset',
              sound_id: '',
              sound_name: '',
            };
            setCfg(next);
            setUiSoundConfig(next);
          }
          toast('File suara dihapus');
        } catch (e) {
          toast(e instanceof Error ? e.message : 'Gagal menghapus file', 'err');
        }
      })();
      return;
    }
    setArmedId(item.id);
    toast('Tekan hapus sekali lagi untuk konfirmasi', 'err');
    armTimer.current = setTimeout(() => setArmedId(null), 3000);
  };

  if (loading) {
    return (
      <Card testID="ui-sound-card">
        <div className="flex items-center gap-3 text-[#8E8E93] text-[13px] py-2">
          <Volume2 className="w-4 h-4" />
          <span>Memuat pengaturan suara tombol…</span>
        </div>
      </Card>
    );
  }

  return (
    <Card testID="ui-sound-card">
      <div className="flex items-center gap-3 mb-2">
        <div className="w-11 h-11 rounded-full ts-glass-lens flex items-center justify-center shrink-0">
          {cfg.enabled && cfg.preset !== 'none' ? (
            <Volume2 className="w-5 h-5 text-[#F2F2F2]" />
          ) : (
            <VolumeX className="w-5 h-5 text-[#8E8E93]" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display text-[16px] font-bold text-[#F2F2F2]">
            Suara Tombol (App & Web)
          </div>
          <p className="text-[#96969B] text-[12px] leading-[17px]">
            Pilih tekstur suara organik atau import audio sendiri — otomatis sinkron ke /tip.
          </p>
        </div>
      </div>

      <Toggle
        label="Aktifkan suara tombol"
        hint="Berlaku di dashboard creator dan halaman web publik"
        value={cfg.enabled}
        onChange={(v) => {
          update({ enabled: v });
          if (v) previewUiSound(cfg);
        }}
        testID="ui-sound-enabled-toggle"
      />

      <div className="mt-3 pt-3 border-t border-white/[0.08]">
        <div className="text-[12px] font-semibold text-[#A8A8AD] mb-2">
          Preset Suara Organik
        </div>
        <div className="grid grid-cols-2 gap-2">
          {UI_SOUND_PRESETS.map((p) => {
            const active = cfg.source === 'preset' && cfg.preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                data-testid={`ui-sound-preset-${p.id}`}
                onClick={() => {
                  const next: UiSoundConfig = { ...cfg, source: 'preset', preset: p.id };
                  setCfg(next);
                  previewUiSound(next);
                }}
                className={`rounded-[14px] px-3 py-2.5 text-left transition-[transform,background-color,border-color] duration-150 active:scale-[0.97] cursor-pointer ${
                  active
                    ? 'ts-btn-primary border border-white/80 text-[#111112]'
                    : 'ts-glass-ghost text-[#EAEAEF]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-ui text-[13px] font-bold whitespace-nowrap">{p.label}</span>
                  {active ? <Check className="w-3.5 h-3.5 shrink-0" /> : null}
                </div>
                <div
                  className={`text-[11px] leading-[14px] mt-0.5 ${
                    active ? 'text-[#3F3F42]' : 'text-[#8E8E93]'
                  }`}
                >
                  {p.desc}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 pt-3 border-t border-white/[0.08]">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="text-[12px] font-semibold text-[#A8A8AD]">
              Import Suara Sendiri
            </div>
            <span className="text-[11px] text-[#8E8E93]">MP3/WAV/OGG/M4A · maks 5 MB</span>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/m4a,audio/x-m4a,audio/*"
            className="hidden"
            onChange={(e) => void handleUpload(e.target.files?.[0])}
          />
          <Button
            label={uploading ? 'Mengupload…' : 'Import File Suara'}
            icon={<Upload className="w-[17px] h-[17px]" />}
            variant="ghost"
            loading={uploading}
            onClick={() => fileRef.current?.click()}
            className="w-full"
            testID="ui-sound-import-button"
          />

          {audios.length > 0 ? (
            <div className="mt-2.5 space-y-1.5 max-h-[180px] overflow-y-auto pr-0.5">
              {audios.map((m) => {
                const selected = cfg.source === 'custom' && cfg.sound_id === m.id;
                const armed = armedId === m.id;
                return (
                  <div
                    key={m.id}
                    className={`flex items-center gap-2 rounded-[12px] px-3 py-2 border transition-colors ${
                      selected
                        ? 'bg-white/[0.12] border-white/35 text-[#F5F5F5]'
                        : 'bg-black/25 border-white/[0.08] text-[#D4D4D6]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const next: UiSoundConfig = {
                          ...cfg,
                          enabled: true,
                          source: 'custom',
                          sound_id: m.id,
                          sound_name: m.name,
                        };
                        setCfg(next);
                        previewUiSound(next);
                      }}
                      className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <Music className="w-3.5 h-3.5 shrink-0 text-[#A8A8AD]" />
                      <span className="text-[12.5px] font-medium truncate">{m.name}</span>
                      {selected ? (
                        <Check className="w-3.5 h-3.5 shrink-0 ml-auto text-[#F5F5F5]" />
                      ) : null}
                    </button>
                    <button
                      type="button"
                      aria-label="Hapus file suara"
                      onClick={() => askDelete(m)}
                      className={`p-1.5 rounded-[8px] cursor-pointer shrink-0 transition-colors ${
                        armed
                          ? 'bg-[#9B5D63]/35 text-[#F2D5D8]'
                          : 'text-[#8E8E93] hover:text-[#E6B3B8]'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11.5px] text-[#8E8E93] mt-2 leading-[16px]">
              Tip: gunakan suara klik pendek (di bawah 0,3 detik) supaya terasa responsif.
            </p>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-white/[0.08]">
          <div className="flex items-center justify-between text-[12px] mb-1.5">
            <span className="font-semibold text-[#A8A8AD]">Volume Suara</span>
            <span className="font-mono ts-num text-[#F2F2F2] font-semibold">
              {Math.round(cfg.volume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={100}
            step={5}
            data-testid="ui-sound-volume-slider"
            value={Math.round(cfg.volume * 100)}
            onChange={(e) => update({ volume: Number(e.target.value) / 100 })}
            className="w-full accent-[#F2F2F2] cursor-pointer h-2"
          />
        </div>

        <div className="flex gap-2 mt-4">
          <Button
            label="Tes Suara"
            icon={<Play className="w-[17px] h-[17px]" />}
            variant="ghost"
            onClick={() => previewUiSound(cfg)}
            className="flex-1"
            testID="ui-sound-test-button"
          />
          <Button
            label="Simpan Suara"
            icon={<Save className="w-[17px] h-[17px]" />}
            loading={saving}
            onClick={() => void handleSave()}
            className="flex-[1.35]"
            testID="ui-sound-save-button"
          />
        </div>
      </div>
    </Card>
  );
}
