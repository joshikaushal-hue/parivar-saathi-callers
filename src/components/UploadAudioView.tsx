import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  FileAudio,
  FileText,
  Loader2,
  PhoneCall,
  RefreshCw,
  Settings2,
  Smartphone,
  Sparkles,
  Upload,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  AppSettings,
  CALL_QUEUES,
  CallDirection,
  CallQueue,
  CallRecord,
  SUPPORTED_LANGUAGES,
  SpeakerRole,
  TranscriptSegment,
} from '../types';
import {
  analyzeCallLocally,
  detectFlaggedKeywords,
  formatDuration,
} from '../utils/qaAnalyzer';
import { saveAudioBlob } from '../utils/storage';
import {
  SimSyncStatus,
  isNativeAndroid,
  requestSimSyncPermissions,
} from '../utils/simAutoSync';
import { transcribeAudioFile } from '../utils/transcriptionApi';

interface UploadAudioViewProps {
  settings: AppSettings;
  backendConnected: boolean;
  simStatus: SimSyncStatus;
  simScanning: boolean;
  simProgressText: string;
  onRefreshSimStatus: () => Promise<void>;
  onScanSimNow: () => Promise<void>;
  onSyncFromBackend: () => Promise<void>;
  onCallCreated: (call: CallRecord) => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}

function parsePastedTranscript(raw: string, alertKeywords: string[]): TranscriptSegment[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    let speaker: SpeakerRole = idx % 2 === 0 ? 'agent' : 'customer';
    let text = line;

    const match = line.match(
      /^(?:\[[^\]]+\]\s*)?(counsellor|counselor|agent|rep|saathi|caller|patient|customer|client)\s*:\s*(.+)$/i
    );
    if (match) {
      const label = match[1].toLowerCase();
      speaker =
        label === 'caller' ||
        label === 'patient' ||
        label === 'customer' ||
        label === 'client'
          ? 'customer'
          : 'agent';
      text = match[2].trim();
    }

    return {
      id: `imp-${Date.now()}-${idx}`,
      speaker,
      text,
      timestampSec: idx * 10,
      flaggedKeywords: detectFlaggedKeywords(text, alertKeywords),
    };
  });
}

export const UploadAudioView: React.FC<UploadAudioViewProps> = ({
  settings,
  backendConnected,
  simStatus,
  simScanning,
  simProgressText,
  onRefreshSimStatus,
  onScanSimNow,
  onSyncFromBackend,
  onCallCreated,
  onOpenSettings,
  onToast,
}) => {
  const [mode, setMode] = useState<'auto' | 'audio' | 'text'>('auto');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [dragging, setDragging] = useState(false);

  const [callerName, setCallerName] = useState('');
  const [callerPhone, setCallerPhone] = useState('');
  const [callerCity, setCallerCity] = useState('');
  const [ticketId, setTicketId] = useState('');
  const [queue, setQueue] = useState<CallQueue>(settings.defaultQueue);
  const [direction, setDirection] = useState<CallDirection>('inbound');
  const [language, setLanguage] = useState(settings.defaultLanguage || 'auto');
  const [pastedText, setPastedText] = useState('');

  const [isProcessing, setIsProcessing] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const baseBackendUrl = (settings.backendUrl || 'http://localhost:8787').replace(/\/+$/, '');
  const superfoneWebhookUrl = `${baseBackendUrl}/api/webhooks/superfone`;
  const simUploadUrl = `${baseBackendUrl}/api/sim-upload`;
  const termuxCommand = `SERVER_URL="${baseBackendUrl}" API_SECRET="${
    settings.webhookSecret || 'parivar-saathi-secret'
  }" AGENT_NAME="${settings.agentName}" bash sim-autosync.sh`;

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied!`);
    } catch {
      onToast(`Unable to copy ${label}`);
    }
  }

  async function handleSimulateAutoCall(source: 'superfone' | 'sim', lang: 'bn-IN' | 'hi-IN') {
    setIsSimulating(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `${baseBackendUrl}/api/simulate?source=${source}&lang=${encodeURIComponent(lang)}`,
        { method: 'POST' }
      );
      if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
      await onSyncFromBackend();
      onToast(
        `Auto-ingested ${source === 'superfone' ? 'Superfone' : 'Mobile SIM'} (${
          lang === 'bn-IN' ? 'বাংলা' : 'हिन्दी'
        }) call!`
      );
    } catch {
      setErrorMsg(
        `Auto-Sync server not reachable at ${baseBackendUrl}. Start it with "npm run server" or update Backend URL in Settings.`
      );
    } finally {
      setIsSimulating(false);
    }
  }

  function handleFilePicked(file: File | null) {
    setErrorMsg(null);
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setAudioDuration(0);
  }

  const providerReady =
    (settings.provider === 'gemini' && Boolean(settings.geminiApiKey.trim())) ||
    (settings.provider === 'openai' && Boolean(settings.openaiApiKey.trim())) ||
    (settings.provider === 'deepgram' && Boolean(settings.deepgramApiKey.trim()));

  const providerLabel =
    settings.provider === 'gemini'
      ? `Gemini AI (${settings.geminiModel}) — Auto Bengali & Hindi`
      : settings.provider === 'openai'
      ? 'OpenAI Whisper — Auto Language'
      : settings.provider === 'deepgram'
      ? 'Deepgram Nova-2 — Auto Language'
      : 'Local Mode (Add Gemini key in Settings for Auto Bengali/Hindi AI)';

  async function handleTranscribeAudio() {
    if (!selectedFile) {
      setErrorMsg('Please select a call recording first.');
      return;
    }

    setErrorMsg(null);
    setIsProcessing(true);
    setProgressText('Auto-detecting language & preparing audio…');

    try {
      const result = await transcribeAudioFile(
        selectedFile,
        language,
        settings,
        (status) => setProgressText(status)
      );

      const callId = `ps-call-${Date.now()}`;
      await saveAudioBlob(callId, selectedFile);

      const detectedLang = result.detectedLanguage || (language === 'auto' ? 'hi-IN' : language);
      const disposition =
        queue === 'OPD Camp'
          ? 'OPD Camp Booked'
          : queue === 'Clinic Referral'
          ? 'Clinic Referred'
          : result.insights.sentiment === 'positive'
          ? 'Counselling Done'
          : 'Follow-up Scheduled';

      const baseName = selectedFile.name.replace(/\.[^.]+$/, '');
      const record: CallRecord = {
        id: callId,
        title: callerName.trim() ? `${queue} — ${callerName.trim()}` : baseName,
        createdAt: new Date().toISOString(),
        durationSec:
          result.detectedDurationSec ||
          Math.round(audioDuration) ||
          Math.max(30, result.segments.length * 8),
        language: detectedLang,
        direction,
        queue,
        disposition,
        agentName: settings.agentName || 'Counsellor',
        callerName: callerName.trim() || 'Recorded Caller',
        callerPhone: callerPhone.trim(),
        callerCity: callerCity.trim(),
        ticketId: ticketId.trim() || `PS-${String(Date.now()).slice(-4)}`,
        tags: Array.from(
          new Set([
            detectedLang === 'bn-IN'
              ? 'Bengali'
              : detectedLang === 'hi-IN'
              ? 'Hindi'
              : detectedLang,
            queue,
            'Uploaded',
            ...result.insights.detectedKeywords.slice(0, 2),
          ])
        ),
        source: 'upload',
        hasAudio: true,
        audioMimeType: selectedFile.type,
        audioFileName: selectedFile.name,
        segments: result.segments,
        insights: result.insights,
        notes: `Transcribed from ${selectedFile.name} via ${settings.provider.toUpperCase()} (${
          language === 'auto' ? `auto-detected ${detectedLang}` : detectedLang
        }).`,
      };

      onCallCreated(record);
      setSelectedFile(null);
      setCallerName('');
      setCallerPhone('');
      setCallerCity('');
      setTicketId('');
      onToast('Recording transcribed & QA scored!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transcription failed.');
    } finally {
      setIsProcessing(false);
      setProgressText('');
    }
  }

  async function handleSaveAudioOnly() {
    if (!selectedFile) return;
    const callId = `ps-call-${Date.now()}`;
    await saveAudioBlob(callId, selectedFile);
    const segments = pastedText.trim()
      ? parsePastedTranscript(pastedText, settings.alertKeywords)
      : [];
    const insights = analyzeCallLocally(segments, settings);

    const record: CallRecord = {
      id: callId,
      title: callerName.trim()
        ? `${queue} — ${callerName.trim()}`
        : selectedFile.name.replace(/\.[^.]+$/, ''),
      createdAt: new Date().toISOString(),
      durationSec: Math.round(audioDuration) || 60,
      language: language === 'auto' ? 'hi-IN' : language,
      direction,
      queue,
      disposition: 'Follow-up Scheduled',
      agentName: settings.agentName || 'Counsellor',
      callerName: callerName.trim() || 'Recorded Caller',
      callerPhone: callerPhone.trim(),
      callerCity: callerCity.trim(),
      ticketId: ticketId.trim() || `PS-${String(Date.now()).slice(-4)}`,
      tags: [queue, 'Audio File'],
      source: 'upload',
      hasAudio: true,
      audioMimeType: selectedFile.type,
      audioFileName: selectedFile.name,
      segments,
      insights,
      notes: 'Audio saved locally for review or later AI transcription.',
    };

    onCallCreated(record);
    setSelectedFile(null);
    setPastedText('');
    onToast('Audio saved to Parivar Saathi Call Log');
  }

  function handleAnalyzePastedText() {
    if (!pastedText.trim()) {
      setErrorMsg('Paste a call transcript first (e.g. Counsellor: ... / Caller: ...).');
      return;
    }
    setErrorMsg(null);
    const segments = parsePastedTranscript(pastedText, settings.alertKeywords);
    const insights = analyzeCallLocally(segments, settings);
    const hasBengali = /[\u0980-\u09FF]/.test(pastedText);
    const hasHindi = /[\u0900-\u097F]/.test(pastedText);
    const autoLang =
      language !== 'auto' ? language : hasBengali ? 'bn-IN' : hasHindi ? 'hi-IN' : 'hi-IN';

    const record: CallRecord = {
      id: `ps-call-${Date.now()}`,
      title: callerName.trim() ? `${queue} — ${callerName.trim()}` : `${queue} Imported Call`,
      createdAt: new Date().toISOString(),
      durationSec: Math.max(30, segments.length * 10),
      language: autoLang,
      direction,
      queue,
      disposition:
        insights.sentiment === 'positive' ? 'Counselling Done' : 'Follow-up Scheduled',
      agentName: settings.agentName || 'Counsellor',
      callerName: callerName.trim() || 'Imported Caller',
      callerPhone: callerPhone.trim(),
      callerCity: callerCity.trim(),
      ticketId: ticketId.trim() || `PS-${String(Date.now()).slice(-4)}`,
      tags: Array.from(
        new Set([autoLang === 'bn-IN' ? 'Bengali' : 'Hindi', queue, 'Imported'])
      ),
      source: 'upload',
      hasAudio: false,
      segments,
      insights,
      notes: '',
    };
    onCallCreated(record);
    setPastedText('');
    onToast('Transcript imported & QA analyzed!');
  }

  return (
    <>
      {/* 3-Way Sub-Mode Toggle */}
      <div
        className="speaker-toggle"
        style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}
      >
        <button
          type="button"
          className={`speaker-btn ${mode === 'auto' ? 'active-agent' : ''}`}
          style={{ fontSize: 12, padding: '9px 6px' }}
          onClick={() => {
            setMode('auto');
            setErrorMsg(null);
          }}
        >
          <Zap size={14} />
          Auto Sync
        </button>
        <button
          type="button"
          className={`speaker-btn ${mode === 'audio' ? 'active-agent' : ''}`}
          style={{ fontSize: 12, padding: '9px 6px' }}
          onClick={() => {
            setMode('audio');
            setErrorMsg(null);
          }}
        >
          <FileAudio size={14} />
          Upload File
        </button>
        <button
          type="button"
          className={`speaker-btn ${mode === 'text' ? 'active-agent' : ''}`}
          style={{ fontSize: 12, padding: '9px 6px' }}
          onClick={() => {
            setMode('text');
            setErrorMsg(null);
          }}
        >
          <FileText size={14} />
          Paste Text
        </button>
      </div>

      {/* MODE 1: ANDROID SIM AUTO-PICKUP + SUPERFONE SYNC */}
      {mode === 'auto' && (
        <>
          {/* BUILT-IN ANDROID SIM AUTO-PICKUP CARD (No laptop or server needed!) */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div className="card-title">
                <Smartphone size={16} color="#10b981" /> Android SIM Auto-Pickup (Built-In)
              </div>
              <span
                className={`badge ${
                  simStatus.audioStorageGranted ? 'badge-success' : 'badge-warning'
                }`}
              >
                {isNativeAndroid()
                  ? simStatus.audioStorageGranted
                    ? 'Active ✓'
                    : 'Permission Needed'
                  : 'Android APK'}
              </span>
            </div>

            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Turn on your phone’s built-in <strong>Auto Call Recording</strong> once (Samsung,
              Redmi/Xiaomi, OnePlus, Vivo, Oppo). Every time a SIM call finishes, this app
              automatically grabs the recording, detects <strong>Hindi / Bengali</strong> via Gemini
              AI, and saves the transcript under <strong>Calls</strong> — no laptop needed!
            </div>

            {isNativeAndroid() && simStatus.manufacturer && (
              <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>
                Device: <strong>{simStatus.manufacturer} {simStatus.model}</strong> • Watching
                MediaStore + OEM call recording folders
              </div>
            )}

            {isNativeAndroid() && !simStatus.audioStorageGranted ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  const res = await requestSimSyncPermissions();
                  await onRefreshSimStatus();
                  if (res.audioStorageGranted) {
                    onToast('Permissions granted! Scanning SIM recordings…');
                    await onScanSimNow();
                  } else {
                    onToast('Please allow Audio & Phone permissions to auto-pickup SIM calls.');
                  }
                }}
              >
                <Smartphone size={16} />
                Enable Automatic SIM Call Pickup
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={simScanning || !isNativeAndroid()}
                onClick={onScanSimNow}
              >
                {simScanning ? (
                  <>
                    <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
                    {simProgressText || 'Scanning SIM recordings…'}
                  </>
                ) : (
                  <>
                    <RefreshCw size={15} />
                    {isNativeAndroid()
                      ? 'Scan Phone Call Recordings Now'
                      : 'Install Android APK to Auto-Scan SIM Recordings'}
                  </>
                )}
              </button>
            )}

            {isNativeAndroid() && !providerReady && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onOpenSettings}
              >
                <Settings2 size={14} />
                Add Gemini API Key in Settings for Auto Hindi/Bengali
              </button>
            )}
          </div>

          {/* Live Auto-Sync Server Status (for Superfone & Team Sync) */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {backendConnected ? (
                  <Wifi size={17} color="#10b981" />
                ) : (
                  <WifiOff size={17} color="#f59e0b" />
                )}
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                    {backendConnected
                      ? 'Auto-Capture Server Connected'
                      : 'Auto-Capture Server Offline'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {baseBackendUrl} • Auto Hindi/Bengali AI
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onSyncFromBackend}
              >
                <RefreshCw size={13} />
                Sync
              </button>
            </div>

            <div className="info-banner" style={{ marginTop: 2 }}>
              <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                <strong>100% Hands-Free:</strong> Calls from <strong>Superfone</strong> and{' '}
                <strong>Android Mobile SIMs</strong> land automatically, auto-detect{' '}
                <strong>Hindi / Bengali</strong> without manual selection, and appear in your{' '}
                <strong>Calls</strong> tab.
              </span>
            </div>

            {/* One-tap End-to-End Test Triggers */}
            <div className="field-grid">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={isSimulating}
                onClick={() => handleSimulateAutoCall('superfone', 'bn-IN')}
              >
                <PhoneCall size={14} />
                Test Superfone (বাংলা)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isSimulating}
                onClick={() => handleSimulateAutoCall('sim', 'hi-IN')}
              >
                <Smartphone size={14} />
                Test Mobile SIM (हिन्दी)
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="error-banner">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Superfone Auto-Webhook Card */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div className="card-title">
                <PhoneCall size={16} color="var(--primary)" /> 1. Superfone Automatic Capture
              </div>
              <span className="badge badge-success">Zero Clicks</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              In <strong>Superfone Developers / Webhooks</strong> (or Pabbly Connect / Zapier),
              point call-completed events to this webhook URL. When any Superfone call finishes, its
              recording is fetched and auto-transcribed in Hindi or Bengali:
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input" readOnly value={superfoneWebhookUrl} />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => copyText(superfoneWebhookUrl, 'Superfone Webhook URL')}
              >
                <Copy size={14} />
              </button>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Header: <code>X-Webhook-Secret: {settings.webhookSecret || '(none)'}</code>
            </div>
          </div>

          {/* Mobile SIM Automatic Sync Card */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div className="card-title">
                <Smartphone size={16} color="#06b6d4" /> 2. Mobile SIM Automatic Capture (Android)
              </div>
              <span className="badge badge-primary">Auto-Upload</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              1) Turn on your Android phone’s built-in <strong>Auto Call Recording</strong>{' '}
              (Samsung, Redmi/Xiaomi, OnePlus, Vivo, Oppo).
              <br />
              2) Run our included background watcher (<code>android-sim-sync/sim-autosync.sh</code>{' '}
              in Termux or <code>CallRecordingSyncWorker.kt</code> in Android). Every finished SIM
              call automatically uploads here with caller number extracted from the filename:
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="input" readOnly value={simUploadUrl} />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => copyText(simUploadUrl, 'SIM Upload URL')}
              >
                <Copy size={14} />
              </button>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => copyText(termuxCommand, 'Android Termux start command')}
            >
              <Copy size={13} />
              Copy Android Auto-Sync Command
            </button>
          </div>
        </>
      )}

      {/* MODE 2 & 3: MANUAL UPLOAD OR PASTE */}
      {mode === 'audio' && (
        <div className="card" style={{ padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                ACTIVE TRANSCRIPTION ENGINE
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>{providerLabel}</div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSettings}>
              <Settings2 size={14} />
              Configure
            </button>
          </div>
          {!providerReady && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.45 }}>
              Select <strong>Google Gemini AI</strong> in Settings for automatic Bengali + Hindi
              detection on uploaded MP3/WAV/M4A recordings.
            </div>
          )}
        </div>
      )}

      {mode === 'audio' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac,.amr"
            style={{ display: 'none' }}
            onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
          />

          <div
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFilePicked(e.dataTransfer.files?.[0] || null);
            }}
          >
            <Upload size={28} color="var(--primary)" />
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              {selectedFile ? selectedFile.name : 'Tap to choose Superfone or SIM recording'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {selectedFile
                ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB${
                    audioDuration ? ` • ${formatDuration(audioDuration)}` : ''
                  }`
                : 'Auto-detects Hindi & Bengali • Supports MP3, WAV, M4A, AMR, OGG, WebM'}
            </div>
          </div>

          {previewUrl && (
            <audio
              controls
              src={previewUrl}
              style={{ width: '100%', height: 42 }}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur)) setAudioDuration(dur);
              }}
            />
          )}
        </div>
      )}

      {mode === 'text' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="card-title">Paste Hindi / Bengali Call Transcript</div>
          <textarea
            className="textarea"
            style={{ minHeight: 150 }}
            placeholder={`Counsellor: নমস্কার, পরিবার সাথী থেকে বলছি...\nCaller: নমস্কার, আমি কলকাতা OPD ক্যাম্প নিয়ে জানতে চাই...\nCounsellor: নিশ্চয়ই, আমি আপনাকে হোয়াটসঅ্যাপে বিস্তারিত পাঠিয়ে দিচ্ছি।`}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
          />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Auto-detects Bengali vs. Hindi script automatically. Prefix lines with{' '}
            <code>Counsellor:</code> or <code>Caller:</code>.
          </div>
        </div>
      )}

      {mode !== 'auto' && (
        <>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="section-label" style={{ marginBottom: 0 }}>
              Parivar Saathi Caller Details
            </div>
            <div className="field-grid">
              <div className="field">
                <label>Caller / Patient Name</label>
                <input
                  className="input"
                  placeholder="e.g. Ananya Roy"
                  value={callerName}
                  onChange={(e) => setCallerName(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Phone / WhatsApp</label>
                <input
                  className="input"
                  type="tel"
                  placeholder="+91 98..."
                  value={callerPhone}
                  onChange={(e) => setCallerPhone(e.target.value)}
                />
              </div>
              <div className="field">
                <label>City / District</label>
                <input
                  className="input"
                  placeholder="Kolkata, Patna, Siliguri…"
                  value={callerCity}
                  onChange={(e) => setCallerCity(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Case / Lead ID</label>
                <input
                  className="input"
                  placeholder="PS-WB-410"
                  value={ticketId}
                  onChange={(e) => setTicketId(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Language</label>
                <select
                  className="select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Queue / Service</label>
                <select
                  className="select"
                  value={queue}
                  onChange={(e) => setQueue(e.target.value as CallQueue)}
                >
                  {CALL_QUEUES.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label>Call Direction</label>
              <select
                className="select"
                value={direction}
                onChange={(e) => setDirection(e.target.value as CallDirection)}
              >
                <option value="inbound">Inbound</option>
                <option value="outbound">Outbound</option>
              </select>
            </div>
          </div>

          {errorMsg && (
            <div className="error-banner">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === 'audio' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!selectedFile || isProcessing || !providerReady}
                onClick={handleTranscribeAudio}
              >
                {isProcessing ? (
                  <>
                    <Loader2 size={17} style={{ animation: 'spin 1s linear infinite' }} />
                    {progressText || 'Transcribing...'}
                  </>
                ) : (
                  <>
                    <Sparkles size={17} />
                    Auto-Detect Language & Transcribe
                  </>
                )}
              </button>

              {selectedFile && !isProcessing && (
                <button type="button" className="btn btn-secondary" onClick={handleSaveAudioOnly}>
                  Save Audio to Call Log (Transcribe Later)
                </button>
              )}
            </div>
          ) : (
            <button type="button" className="btn btn-primary" onClick={handleAnalyzePastedText}>
              <Sparkles size={17} />
              Import & Run Parivar Saathi QA
            </button>
          )}
        </>
      )}
    </>
  );
};
