import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Calendar, Inbox, Layers, Mic, Settings } from 'lucide-react';
import { api } from './api';
import {
  getCloudMeta,
  getLocalCloudState,
  looksLikeFreshLocalSettings,
  pullBackupFromCloud,
  pushBackupToCloud,
} from './cloudSync';
import { ToastProvider, useToast } from './components/ui';
import { CREATOR_EMAIL, auth } from './firebase';
import { AudioAdminScreen } from './screens/AudioAdminScreen';
import { ContentEditScreen, ContentListScreen } from './screens/ContentScreens';
import { HistoryScreen } from './screens/HistoryScreen';
import { LockScreen } from './screens/LockScreen';
import { OverlayScreen } from './screens/OverlayScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { VerifyScreen } from './screens/VerifyScreen';
import { feedback, setUiSoundConfig } from './sound';
import type { AppRoute, Settings as AppSettings, UiSoundConfig } from './types';

class CloudErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Terjadi kesalahan' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#141414] text-[#F2F2F2] flex items-center justify-center p-6">
          <div className="max-w-[380px] w-full bg-[#171717] border border-[#2F2F32] rounded-[24px] p-6 text-center space-y-3">
            <h2 className="font-display text-[20px] font-extrabold">Terjadi kendala</h2>
            <p className="text-[#808080] text-[13px] leading-relaxed">
              Muat ulang halaman untuk melanjutkan. Data kamu tetap aman.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-11 px-6 rounded-full bg-white text-black font-display text-[14px] font-bold cursor-pointer"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function CloudSyncBridge({
  unlocked,
  refreshSignal,
  onRestored,
}: {
  unlocked: boolean;
  refreshSignal: number;
  onRestored: () => void;
}) {
  const toast = useToast();
  const [cloudUser, setCloudUser] = useState<User | null>(auth.currentUser);
  const bootCheckedRef = useRef<string | null>(null);
  const bootReadyRef = useRef(false);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      if (u && u.emailVerified && u.email === CREATOR_EMAIL) {
        setCloudUser(u);
      } else {
        setCloudUser(null);
        bootCheckedRef.current = null;
        bootReadyRef.current = false;
        retryCountRef.current = 0;
        if (retryTimerRef.current) {
          clearTimeout(retryTimerRef.current);
          retryTimerRef.current = null;
        }
      }
    });
  }, []);

  // Auto-restore reliably when unlocked:
  // - If this server instance has NEVER synced to Cloud (cloudSyncedAt empty) and a Cloud backup exists, always pull
  // - If local settings look fresh or Cloud has a strictly newer backup and local isn't dirty, pull from Cloud
  // - Never allow auto-save to fire until this boot check completes
  useEffect(() => {
    if (!unlocked || !cloudUser) return;
    if (bootCheckedRef.current === cloudUser.uid) return;
    bootCheckedRef.current = cloudUser.uid;
    bootReadyRef.current = false;
    (async () => {
      try {
        const [meta, localState, localSettings] = await Promise.all([
          getCloudMeta(cloudUser),
          getLocalCloudState(),
          api<AppSettings>('/admin/settings'),
        ]);
        if (!meta) {
          await pushBackupToCloud(cloudUser, { force: true });
          bootReadyRef.current = true;
          retryCountRef.current = 0;
          return;
        }
        const cloudMs = meta.updatedAt ? meta.updatedAt.getTime() : 0;
        const syncedMs = localState.cloudSyncedAt ? Date.parse(localState.cloudSyncedAt) : 0;
        const localModMs = localState.localModifiedAt ? Date.parse(localState.localModifiedAt) : 0;
        const neverSyncedToCloud = !localState.cloudSyncedAt;
        const looksFresh = looksLikeFreshLocalSettings(localSettings, localState.contentCount);
        const missingContents = localState.contentCount === 0 && meta.contentCount > 0;
        const cloudIsNewer = cloudMs > syncedMs + 1000 && localModMs <= syncedMs + 1000;

        if (neverSyncedToCloud || looksFresh || missingContents || cloudIsNewer) {
          const res = await pullBackupFromCloud(cloudUser);
          if (res.restored) {
            toast('Progress & pengaturan dipulihkan otomatis dari Cloud');
            onRestored();
          }
          bootReadyRef.current = true;
          retryCountRef.current = 0;
          return;
        }

        // Local has newer unsynced edits and Cloud didn't advance — push them up
        if (localModMs > syncedMs + 1000 && cloudMs <= syncedMs + 1000) {
          await pushBackupToCloud(cloudUser, { force: true, syncDeletes: true });
        }
        bootReadyRef.current = true;
        retryCountRef.current = 0;
      } catch {
        // Keep app usable if Cloud is transiently unreachable, retry briefly without overwriting Cloud
        bootReadyRef.current = false;
        if (retryCountRef.current < 3) {
          retryCountRef.current += 1;
          bootCheckedRef.current = null;
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            setRetryTick((t) => t + 1);
          }, 4000);
        }
      }
    })();
  }, [unlocked, cloudUser, onRestored, toast, retryTick]);

  // Debounced auto-save when SSE signals changes (only AFTER boot check succeeded)
  useEffect(() => {
    if (!unlocked || !cloudUser || !bootReadyRef.current) return;
    if (refreshSignal === 0) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void pushBackupToCloud(cloudUser).catch(() => {
        // Ignore transient background save failure
      });
    }, 2500);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [unlocked, cloudUser, refreshSignal]);

  return null;
}

type TabKey = 'verify' | 'overlay' | 'audio' | 'history' | 'settings';

const TABS: { key: TabKey; label: string; Icon: typeof Inbox }[] = [
  { key: 'verify', label: 'Verifikasi', Icon: Inbox },
  { key: 'overlay', label: 'Overlay', Icon: Layers },
  { key: 'audio', label: 'Audio', Icon: Mic },
  { key: 'history', label: 'Riwayat', Icon: Calendar },
  { key: 'settings', label: 'Pengaturan', Icon: Settings },
];

export default function App() {
  const [unlocked, setUnlocked] = useState(false);
  const [route, setRoute] = useState<AppRoute>({ name: 'tabs', tab: 'verify' });
  const [refreshSignal, setRefreshSignal] = useState(0);

  useEffect(() => {
    fetch('/api/public/ui-sound')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Partial<UiSoundConfig> | null) => {
        if (d) setUiSoundConfig(d);
      })
      .catch(() => {});
  }, [refreshSignal]);

  useEffect(() => {
    if (!unlocked) return;
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/stream');
      const bump = () => setRefreshSignal((n) => n + 1);
      es.addEventListener('tips', bump);
      es.addEventListener('goal', bump);
      es.addEventListener('settings', bump);
      es.addEventListener('contents', bump);
      es.addEventListener('webhook', bump);
      es.addEventListener('audio', bump);
    } catch {
      // Fallback polling stays active in screens
    }
    return () => {
      es?.close();
    };
  }, [unlocked]);

  return (
    <CloudErrorBoundary>
      <ToastProvider>
        <CloudSyncBridge
          unlocked={unlocked}
          refreshSignal={refreshSignal}
          onRestored={() => setRefreshSignal((n) => n + 1)}
        />
        {!unlocked ? (
        <LockScreen
          onUnlocked={() => {
            setRoute({ name: 'tabs', tab: 'verify' });
            setUnlocked(true);
          }}
        />
      ) : (
        <div className="min-h-[100svh] w-full ts-ambient-bg flex justify-center overflow-x-clip">
          <div aria-hidden="true" className="ts-ambient-layer" />
          <main className="relative z-[1] w-full max-w-[480px] min-h-[100svh] sm:border-x border-white/[0.08] flex flex-col">
            {route.name === 'content-list' ? (
              <ContentListScreen
                onBack={() => setRoute({ name: 'tabs', tab: 'settings' })}
                onAdd={() => setRoute({ name: 'content-edit' })}
                onEdit={(id) => setRoute({ name: 'content-edit', id })}
              />
            ) : route.name === 'content-edit' ? (
              <ContentEditScreen
                id={route.id}
                onBack={() => setRoute({ name: 'content-list' })}
              />
            ) : (
              <>
                <div key={route.tab} className="flex-1 min-w-0 ts-mask-reveal">
                  {route.tab === 'verify' ? (
                    <VerifyScreen refreshSignal={refreshSignal} />
                  ) : route.tab === 'overlay' ? (
                    <OverlayScreen refreshSignal={refreshSignal} />
                  ) : route.tab === 'audio' ? (
                    <AudioAdminScreen refreshSignal={refreshSignal} />
                  ) : route.tab === 'history' ? (
                    <HistoryScreen refreshSignal={refreshSignal} />
                  ) : (
                    <SettingsScreen
                      refreshSignal={refreshSignal}
                      onOpenContents={() => setRoute({ name: 'content-list' })}
                      onLogout={() => setUnlocked(false)}
                    />
                  )}
                </div>

                <nav
                  data-testid="bottom-tab-bar"
                  className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[480px] z-30 ts-glass-chrome border-t px-2 pt-2 pb-[max(12px,env(safe-area-inset-bottom))]"
                >
                  <div className="grid grid-cols-5 gap-1">
                    {TABS.map(({ key, label, Icon }) => {
                      const active = route.tab === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          data-testid={`tab-${key}`}
                          onClick={() => {
                            feedback('tap', 0.45);
                            setRoute({ name: 'tabs', tab: key });
                          }}
                          className={`flex flex-col items-center justify-center gap-1 min-h-[52px] py-1.5 rounded-[14px] transition-[color,background-color,transform] duration-150 active:scale-[0.95] cursor-pointer min-w-0 ${
                            active
                              ? 'text-[#F5F5F5] ts-glass-lens'
                              : 'text-[#9A9A9F] hover:text-[#EAEAEF]'
                          }`}
                        >
                          <span key={`${key}-${active ? 'on' : 'off'}`} className={active ? 'ts-icon-swap' : 'inline-flex'}>
                            <Icon className="w-[20px] h-[20px] shrink-0" strokeWidth={active ? 2.4 : 1.9} />
                          </span>
                          <span
                            className={`font-ui text-[11.5px] leading-none whitespace-nowrap ${
                              active ? 'font-bold' : 'font-medium'
                            }`}
                          >
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </nav>
              </>
            )}
          </main>
        </div>
        )}
      </ToastProvider>
    </CloudErrorBoundary>
  );
}
