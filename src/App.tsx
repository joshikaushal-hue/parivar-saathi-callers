import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  Headphones,
  History,
  Mic,
  Settings,
  Zap,
} from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { CallDetailModal } from './components/CallDetailModal';
import { CallHistoryView } from './components/CallHistoryView';
import { LiveCallView } from './components/LiveCallView';
import { SettingsView } from './components/SettingsView';
import { UploadAudioView } from './components/UploadAudioView';
import { createSampleCalls } from './data/sampleCalls';
import { AppSettings, CallRecord } from './types';
import {
  SimSyncStatus,
  getSimSyncStatus,
  isNativeAndroid,
  scanAndImportNewSimRecordings,
  subscribeToAndroidCallEnd,
} from './utils/simAutoSync';
import {
  clearAllAudioBlobs,
  deleteAudioBlob,
  isSeeded,
  loadCalls,
  loadSettings,
  markSeeded,
  saveCalls,
  saveSettings,
} from './utils/storage';

type TabId = 'live' | 'upload' | 'history' | 'analytics' | 'settings';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('live');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const [calls, setCalls] = useState<CallRecord[]>(() => {
    const existing = loadCalls();
    if (existing.length > 0 || isSeeded()) {
      return existing;
    }
    const seeded = createSampleCalls();
    saveCalls(seeded);
    markSeeded();
    return seeded;
  });

  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [backendConnected, setBackendConnected] = useState(false);
  const [simStatus, setSimStatus] = useState<SimSyncStatus>({
    available: false,
    audioStorageGranted: false,
    phoneStateGranted: false,
  });
  const [simScanning, setSimScanning] = useState(false);
  const [simProgressText, setSimProgressText] = useState('');
  const simScanningRef = useRef(false);

  const [toast, setToast] = useState<string | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const knownServerIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const refreshSimStatus = useCallback(async () => {
    const st = await getSimSyncStatus();
    setSimStatus(st);
  }, []);

  const runSimAutoScan = useCallback(
    async (silent = false) => {
      if (!isNativeAndroid() || simScanningRef.current) return;
      simScanningRef.current = true;
      setSimScanning(true);
      setSimProgressText('Checking SIM recordings…');
      try {
        const res = await scanAndImportNewSimRecordings(
          settingsRef.current,
          (msg) => setSimProgressText(msg),
          3
        );
        if (res.importedCalls.length > 0) {
          setCalls((prev) => {
            const next = [...res.importedCalls, ...prev].sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
            saveCalls(next);
            return next;
          });
          showToast(
            res.importedCalls.length === 1
              ? `SIM call auto-transcribed: ${res.importedCalls[0].callerName}`
              : `${res.importedCalls.length} SIM calls auto-transcribed!`
          );
        } else if (!silent) {
          if (res.errors.length > 0) {
            showToast(res.errors[0]);
          } else {
            showToast(
              res.scannedCount > 0
                ? `All ${res.scannedCount} recent SIM recordings are already synced!`
                : 'No new call recordings found yet. Turn on Auto Call Recording in your Phone app.'
            );
          }
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Unable to scan recordings');
        }
      } finally {
        simScanningRef.current = false;
        setSimScanning(false);
        setSimProgressText('');
      }
    },
    [showToast]
  );

  // Automatic Android SIM Call-End Listener + App Resume Scanner
  useEffect(() => {
    if (!isNativeAndroid()) return;
    let cleanupListener = () => {};

    refreshSimStatus().then(() => {
      runSimAutoScan(true);
    });

    subscribeToAndroidCallEnd(() => {
      showToast('Phone call ended — picking up SIM recording…');
      runSimAutoScan(false);
    }).then((unsub) => {
      cleanupListener = unsub;
    });

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshSimStatus();
        runSimAutoScan(true);
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        runSimAutoScan(true);
      }
    }, 20000);

    return () => {
      cleanupListener();
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(pollId);
    };
  }, [refreshSimStatus, runSimAutoScan, showToast]);

  // Automatic background sync with Superfone & central backend server (when configured)
  const syncFromBackend = useCallback(async () => {
    const base = (settings.backendUrl || '').trim().replace(/\/+$/, '');
    if (!base) {
      setBackendConnected(false);
      return;
    }
    try {
      const res = await fetch(`${base}/api/calls`, { method: 'GET' });
      if (!res.ok) {
        setBackendConnected(false);
        return;
      }
      const data = await res.json();
      setBackendConnected(true);
      const remoteCalls: CallRecord[] = Array.isArray(data.calls) ? data.calls : [];
      if (remoteCalls.length === 0) return;

      let newlyArrived = 0;
      setCalls((prev) => {
        const map = new Map(prev.map((c) => [c.id, c]));
        for (const rc of remoteCalls) {
          if (!map.has(rc.id) && !knownServerIdsRef.current.has(rc.id)) {
            newlyArrived += 1;
          }
          knownServerIdsRef.current.add(rc.id);
          map.set(rc.id, rc);
        }
        const merged = Array.from(map.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        saveCalls(merged);
        return merged;
      });

      if (newlyArrived > 0) {
        showToast(
          newlyArrived === 1
            ? 'New Superfone call synced automatically!'
            : `${newlyArrived} new calls synced automatically!`
        );
      }
    } catch {
      setBackendConnected(false);
    }
  }, [settings.backendUrl, showToast]);

  useEffect(() => {
    syncFromBackend();
    const timer = window.setInterval(syncFromBackend, 12000);
    return () => window.clearInterval(timer);
  }, [syncFromBackend]);

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const handleCallCreated = useCallback(
    (record: CallRecord) => {
      setCalls((prev) => {
        const next = [record, ...prev];
        saveCalls(next);
        return next;
      });
      setSelectedCallId(record.id);
      setActiveTab('history');
      showToast('Call saved & QA report generated!');
    },
    [showToast]
  );

  const handleUpdateCall = useCallback(
    (updated: CallRecord) => {
      setCalls((prev) => {
        const next = prev.map((c) => (c.id === updated.id ? updated : c));
        saveCalls(next);
        return next;
      });
      if ((updated.source === 'superfone' || updated.source === 'sim') && settings.backendUrl) {
        const base = settings.backendUrl.trim().replace(/\/+$/, '');
        fetch(`${base}/api/calls/${encodeURIComponent(updated.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updated),
        }).catch(() => {});
      }
    },
    [settings.backendUrl]
  );

  const handleDeleteCall = useCallback(
    (callId: string) => {
      setCalls((prev) => {
        const next = prev.filter((c) => c.id !== callId);
        saveCalls(next);
        return next;
      });
      deleteAudioBlob(callId).catch(() => {});
      if (settings.backendUrl) {
        const base = settings.backendUrl.trim().replace(/\/+$/, '');
        fetch(`${base}/api/calls/${encodeURIComponent(callId)}`, { method: 'DELETE' }).catch(
          () => {}
        );
      }
      setSelectedCallId(null);
      showToast('Call deleted');
    },
    [settings.backendUrl, showToast]
  );

  const handleResetSamples = useCallback(() => {
    const samples = createSampleCalls();
    setCalls((prev) => {
      const nonSample = prev.filter((c) => !c.id.startsWith('call-sample-'));
      const next = [...samples, ...nonSample];
      saveCalls(next);
      return next;
    });
    showToast('Loaded Bengali & Hindi Parivar Saathi sample calls');
  }, [showToast]);

  const handleClearAllCalls = useCallback(() => {
    setCalls([]);
    saveCalls([]);
    clearAllAudioBlobs().catch(() => {});
    setSelectedCallId(null);
    showToast('All calls cleared');
  }, [showToast]);

  async function handleInstallPwa() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === 'accepted') {
      showToast('Parivar Saathi Callers installed to your home screen!');
    }
    setInstallEvent(null);
  }

  const selectedCall = selectedCallId
    ? calls.find((c) => c.id === selectedCallId) || null
    : null;

  return (
    <div className="app-shell">
      <header className="top-bar no-print">
        <div className="brand">
          <div className="brand-icon">
            <Headphones size={19} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">Parivar Saathi</div>
            <div className="brand-sub">
              {settings.teamName} • {settings.agentName} • v1.2
            </div>
          </div>
        </div>

        <div className="top-bar-actions">
          {installEvent && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleInstallPwa}
              title="Install on phone"
            >
              <Download size={13} />
              Install
            </button>
          )}

          <div className={`status-pill ${isRecording || simScanning ? 'live' : ''}`}>
            {(isRecording || simScanning) && <span className="pulse-dot" />}
            {isRecording
              ? 'LIVE'
              : simScanning
              ? 'SIM SYNC'
              : simStatus.audioStorageGranted
              ? 'SIM AUTO'
              : backendConnected
              ? 'AUTO SYNC'
              : settings.provider.toUpperCase()}
          </div>
        </div>
      </header>

      <main className="main-scroll">
        {activeTab === 'live' && (
          <LiveCallView
            settings={settings}
            onCallSaved={handleCallCreated}
            onRecordingStateChange={setIsRecording}
            onToast={showToast}
          />
        )}

        {activeTab === 'upload' && (
          <UploadAudioView
            settings={settings}
            backendConnected={backendConnected}
            simStatus={simStatus}
            simScanning={simScanning}
            simProgressText={simProgressText}
            onRefreshSimStatus={refreshSimStatus}
            onScanSimNow={() => runSimAutoScan(false)}
            onSyncFromBackend={syncFromBackend}
            onCallCreated={handleCallCreated}
            onOpenSettings={() => setActiveTab('settings')}
            onToast={showToast}
          />
        )}

        {activeTab === 'history' && (
          <CallHistoryView
            calls={calls}
            onSelectCall={(call) => setSelectedCallId(call.id)}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView calls={calls} onToast={showToast} />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onResetSamples={handleResetSamples}
            onClearAllCalls={handleClearAllCalls}
            onToast={showToast}
          />
        )}
      </main>

      <nav className="bottom-nav no-print" aria-label="Primary Navigation">
        <button
          type="button"
          className={`nav-btn ${activeTab === 'live' ? 'active' : ''}`}
          onClick={() => setActiveTab('live')}
        >
          <Mic size={20} />
          <span>Live</span>
        </button>

        <button
          type="button"
          className={`nav-btn ${activeTab === 'upload' ? 'active' : ''}`}
          onClick={() => setActiveTab('upload')}
        >
          <Zap size={20} />
          <span>Auto Sync</span>
        </button>

        <button
          type="button"
          className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <History size={20} />
          <span>Calls</span>
          {calls.length > 0 && <span className="nav-badge">{calls.length}</span>}
        </button>

        <button
          type="button"
          className={`nav-btn ${activeTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          <BarChart3 size={20} />
          <span>QA Stats</span>
        </button>

        <button
          type="button"
          className={`nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={20} />
          <span>Settings</span>
        </button>
      </nav>

      {selectedCall && (
        <CallDetailModal
          call={selectedCall}
          settings={settings}
          onClose={() => setSelectedCallId(null)}
          onUpdateCall={handleUpdateCall}
          onDeleteCall={handleDeleteCall}
          onToast={showToast}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
