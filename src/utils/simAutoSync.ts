import { Capacitor, registerPlugin } from '@capacitor/core';
import { AppSettings, CallRecord } from '../types';
import { analyzeCallLocally } from './qaAnalyzer';
import { saveAudioBlob } from './storage';
import { transcribeAudioFile } from './transcriptionApi';

export interface SimSyncStatus {
  available: boolean;
  audioStorageGranted: boolean;
  phoneStateGranted: boolean;
  sdkInt?: number;
  manufacturer?: string;
  model?: string;
}

export interface NativeRecordingMeta {
  id: string;
  fingerprint: string;
  name: string;
  filePath: string;
  contentUri: string;
  size: number;
  lastModified: number;
  mimeType: string;
  durationSec: number;
  parsedPhone: string;
  parsedCallerName: string;
}

interface SimCallSyncPluginInterface {
  getStatus(): Promise<SimSyncStatus>;
  requestAllPermissions(): Promise<SimSyncStatus>;
  scanRecordings(options?: {
    lookbackHours?: number;
    limit?: number;
  }): Promise<{ recordings: NativeRecordingMeta[]; totalFound: number; scannedAt: number }>;
  readRecordingBase64(options: {
    contentUri?: string;
    filePath?: string;
  }): Promise<{ base64: string; size: number }>;
  addListener(
    eventName: 'callEnded',
    listenerFunc: (data: { timestamp: number }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const SimCallSync = registerPlugin<SimCallSyncPluginInterface>('SimCallSync');

const PROCESSED_KEY = 'parivarsaathi_sim_processed_v1';

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function loadProcessedFingerprints(): Set<string> {
  try {
    const raw = localStorage.getItem(PROCESSED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export function markFingerprintProcessed(fp: string): void {
  const set = loadProcessedFingerprints();
  set.add(fp);
  // Keep latest 500 fingerprints
  const arr = Array.from(set).slice(-500);
  try {
    localStorage.setItem(PROCESSED_KEY, JSON.stringify(arr));
  } catch {
    // ignore storage quota errors
  }
}

export async function getSimSyncStatus(): Promise<SimSyncStatus> {
  if (!isNativeAndroid()) {
    return {
      available: false,
      audioStorageGranted: false,
      phoneStateGranted: false,
    };
  }
  try {
    return await SimCallSync.getStatus();
  } catch {
    return {
      available: false,
      audioStorageGranted: false,
      phoneStateGranted: false,
    };
  }
}

export async function requestSimSyncPermissions(): Promise<SimSyncStatus> {
  if (!isNativeAndroid()) {
    return { available: false, audioStorageGranted: false, phoneStateGranted: false };
  }
  return SimCallSync.requestAllPermissions();
}

export async function subscribeToAndroidCallEnd(
  callback: () => void
): Promise<() => void> {
  if (!isNativeAndroid()) return () => {};
  try {
    const handle = await SimCallSync.addListener('callEnded', () => {
      callback();
    });
    return () => {
      handle.remove().catch(() => {});
    };
  } catch {
    return () => {};
  }
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/mp4' });
}

export interface SimScanSummary {
  scannedCount: number;
  importedCalls: CallRecord[];
  errors: string[];
}

export async function scanAndImportNewSimRecordings(
  settings: AppSettings,
  onProgress?: (msg: string) => void,
  maxPerRun = 3
): Promise<SimScanSummary> {
  const importedCalls: CallRecord[] = [];
  const errors: string[] = [];

  if (!isNativeAndroid()) {
    return { scannedCount: 0, importedCalls, errors };
  }

  const status = await getSimSyncStatus();
  if (!status.audioStorageGranted) {
    return {
      scannedCount: 0,
      importedCalls,
      errors: ['Allow Audio Storage permission first to scan SIM call recordings.'],
    };
  }

  onProgress?.('Scanning phone call recordings…');
  const { recordings } = await SimCallSync.scanRecordings({
    lookbackHours: 72,
    limit: 20,
  });

  const processed = loadProcessedFingerprints();
  const pending = recordings.filter((r) => !processed.has(r.fingerprint)).slice(0, maxPerRun);

  const aiReady =
    (settings.provider === 'gemini' && Boolean(settings.geminiApiKey.trim())) ||
    (settings.provider === 'openai' && Boolean(settings.openaiApiKey.trim())) ||
    (settings.provider === 'deepgram' && Boolean(settings.deepgramApiKey.trim()));

  for (const rec of pending) {
    try {
      onProgress?.(`Importing ${rec.name}…`);
      const { base64 } = await SimCallSync.readRecordingBase64({
        contentUri: rec.contentUri,
        filePath: rec.filePath,
      });

      const blob = base64ToBlob(base64, rec.mimeType);
      const file = new File([blob], rec.name, { type: rec.mimeType || 'audio/mp4' });
      const callId = `sim-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await saveAudioBlob(callId, blob);

      let segments: CallRecord['segments'] = [];
      let insights = analyzeCallLocally([], settings);
      let detectedLang = settings.defaultLanguage === 'auto' ? 'hi-IN' : settings.defaultLanguage;
      let durationSec = rec.durationSec || 60;
      let note = `Auto-captured from Android SIM recording (${rec.name}).`;

      if (aiReady) {
        try {
          onProgress?.(`Auto-transcribing ${rec.name} (Hindi/Bengali)…`);
          const aiRes = await transcribeAudioFile(file, 'auto', settings, onProgress);
          segments = aiRes.segments;
          insights = aiRes.insights;
          if (aiRes.detectedLanguage) detectedLang = aiRes.detectedLanguage;
          if (aiRes.detectedDurationSec) durationSec = aiRes.detectedDurationSec;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'AI transcription failed';
          errors.push(`${rec.name}: ${msg}`);
          note = `SIM recording saved, but AI transcription failed: ${msg}`;
        }
      } else {
        note =
          'SIM recording captured automatically! Add your Gemini API key in Settings to auto-transcribe Hindi & Bengali.';
      }

      const callerDisplay = rec.parsedCallerName || rec.parsedPhone || 'Mobile SIM Caller';
      const langTag =
        detectedLang === 'bn-IN' ? 'Bengali' : detectedLang === 'hi-IN' ? 'Hindi' : 'English';

      const record: CallRecord = {
        id: callId,
        title: `Mobile SIM — ${callerDisplay}`,
        createdAt: new Date(rec.lastModified || Date.now()).toISOString(),
        durationSec,
        language: detectedLang,
        direction: 'inbound',
        queue: settings.defaultQueue,
        disposition:
          insights.sentiment === 'positive' ? 'Counselling Done' : 'Follow-up Scheduled',
        agentName: settings.agentName || 'Counsellor',
        callerName: callerDisplay,
        callerPhone: rec.parsedPhone || '',
        callerCity: '',
        ticketId: `SIM-${String(Date.now()).slice(-4)}`,
        tags: Array.from(
          new Set(['Mobile SIM', 'Auto-Captured', langTag, ...insights.detectedKeywords.slice(0, 2)])
        ),
        source: 'sim',
        hasAudio: true,
        audioMimeType: rec.mimeType,
        audioFileName: rec.name,
        segments,
        insights,
        notes: note,
      };

      markFingerprintProcessed(rec.fingerprint);
      importedCalls.push(record);
    } catch (err) {
      errors.push(`${rec.name}: ${err instanceof Error ? err.message : 'Read error'}`);
    }
  }

  return {
    scannedCount: recordings.length,
    importedCalls,
    errors,
  };
}
