export type SpeakerRole = 'agent' | 'customer';

export type CallDirection = 'inbound' | 'outbound';

export type CallQueue =
  | 'Fertility Counselling'
  | 'OPD Camp'
  | 'Clinic Referral'
  | 'IVF / IUI Inquiry'
  | 'Follow-up Care';

export type CallDisposition =
  | 'Counselling Done'
  | 'OPD Camp Booked'
  | 'Clinic Referred'
  | 'Follow-up Scheduled'
  | 'WhatsApp Sent'
  | 'Closed';

export type SentimentLabel = 'positive' | 'neutral' | 'negative' | 'escalation';

export type TranscriptionProvider = 'local' | 'gemini' | 'openai' | 'deepgram';

export interface TranscriptSegment {
  id: string;
  speaker: SpeakerRole;
  text: string;
  timestampSec: number;
  confidence?: number;
  flaggedKeywords?: string[];
}

export interface QACheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface CallInsights {
  summary: string;
  keyPoints: string[];
  actionItems: { id: string; text: string; done: boolean }[];
  sentiment: SentimentLabel;
  sentimentScore: number; // -100 to +100
  qaScore: number; // 0 to 100
  qaChecks: QACheckItem[];
  agentTalkPercent: number;
  customerTalkPercent: number;
  detectedKeywords: string[];
  analyzedBy: 'local' | 'gemini' | 'openai' | 'deepgram';
}

export interface CallRecord {
  id: string;
  title: string;
  createdAt: string; // ISO string
  durationSec: number;
  language: string;
  direction: CallDirection;
  queue: CallQueue;
  disposition: CallDisposition;
  agentName: string;
  callerName: string;
  callerPhone: string;
  callerCity: string;
  ticketId: string;
  tags: string[];
  source: 'live' | 'upload' | 'sample' | 'superfone' | 'sim';
  hasAudio: boolean;
  audioMimeType?: string;
  audioFileName?: string;
  remoteAudioPath?: string;
  segments: TranscriptSegment[];
  insights: CallInsights;
  notes: string;
}

export interface AppSettings {
  agentName: string;
  teamName: string;
  defaultLanguage: string;
  defaultQueue: CallQueue;
  provider: TranscriptionProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  deepgramApiKey: string;
  backendUrl: string;
  webhookSecret: string;
  alertKeywords: string[];
  requiredPhrases: string[];
  autoSwitchSpeakerOnPause: boolean;
  theme: 'dark' | 'light';
}

export const PRIMARY_LANGUAGES = [
  { code: 'auto', short: 'Auto (HI/BN)', label: 'Auto-Detect (Hindi / Bengali / English)' },
  { code: 'hi-IN', short: 'हिन्दी', label: 'Hindi (हिन्दी / Hinglish)' },
  { code: 'bn-IN', short: 'বাংলা', label: 'Bengali (বাংলা / Banglish)' },
] as const;

export const SUPPORTED_LANGUAGES = [
  { code: 'auto', label: 'Auto-Detect (Hindi / Bengali / English) — Recommended' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी / Hinglish) — Primary' },
  { code: 'bn-IN', label: 'Bengali (বাংলা / Banglish) — Primary' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'or-IN', label: 'Odia (ଓଡ଼ିଆ)' },
  { code: 'as-IN', label: 'Assamese (অসমীয়া)' },
  { code: 'mr-IN', label: 'Marathi (मराठी)' },
  { code: 'gu-IN', label: 'Gujarati (ગુજરાતી)' },
  { code: 'pa-IN', label: 'Punjabi (ਪੰਜਾਬੀ)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)' },
] as const;

export const CALL_QUEUES: CallQueue[] = [
  'Fertility Counselling',
  'OPD Camp',
  'Clinic Referral',
  'IVF / IUI Inquiry',
  'Follow-up Care',
];

export const CALL_DISPOSITIONS: CallDisposition[] = [
  'Counselling Done',
  'OPD Camp Booked',
  'Clinic Referred',
  'Follow-up Scheduled',
  'WhatsApp Sent',
  'Closed',
];

function detectDefaultBackendUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    // Inside Capacitor Android APK, origin is https://localhost (no local server)
    if (window.location.protocol === 'https:' && window.location.hostname === 'localhost') {
      return '';
    }
    // When running Vite dev server on :5173, backend is on :8787; otherwise same origin!
    if (window.location.port === '5173') {
      return `${window.location.protocol}//${window.location.hostname}:8787`;
    }
    return window.location.origin;
  }
  return 'http://localhost:8787';
}

export const DEFAULT_SETTINGS: AppSettings = {
  agentName: 'Ritu Sen',
  teamName: 'Parivar Saathi Callers',
  defaultLanguage: 'auto',
  defaultQueue: 'Fertility Counselling',
  provider: 'gemini',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiApiKey: '',
  deepgramApiKey: '',
  backendUrl: detectDefaultBackendUrl(),
  webhookSecret: 'parivar-saathi-secret',
  alertKeywords: [
    'guarantee',
    '100%',
    'kharch',
    'cost',
    'expensive',
    'taka',
    'miscarriage',
    'pain',
    'scam',
    'fake',
    'cancel',
    'complaint',
    'खर्च',
    'गारंटी',
    'খরচ',
    'টাকা',
    'সমস্যা',
  ],
  requiredPhrases: [
    'parivar saathi',
    'confidential',
    'free',
  ],
  autoSwitchSpeakerOnPause: false,
  theme: 'dark',
};
