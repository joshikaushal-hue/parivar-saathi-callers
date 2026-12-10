import {
  AppSettings,
  CallInsights,
  SentimentLabel,
  SpeakerRole,
  TranscriptSegment,
} from '../types';
import { analyzeCallLocally, detectFlaggedKeywords } from './qaAnalyzer';

export interface CloudTranscriptionResult {
  segments: TranscriptSegment[];
  insights: CallInsights;
  detectedDurationSec?: number;
  detectedLanguage?: string;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio file.'));
    reader.readAsDataURL(blob);
  });
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function transcribeAudioFile(
  file: File,
  language: string,
  settings: AppSettings,
  onProgress?: (status: string) => void
): Promise<CloudTranscriptionResult> {
  if (settings.provider === 'gemini') {
    if (!settings.geminiApiKey.trim()) {
      throw new Error('Add your Gemini API key in Settings to transcribe Bengali/Hindi recordings with Gemini.');
    }
    return transcribeWithGemini(file, language, settings, onProgress);
  }

  if (settings.provider === 'openai') {
    if (!settings.openaiApiKey.trim()) {
      throw new Error('Add your OpenAI API key in Settings to transcribe with Whisper.');
    }
    return transcribeWithOpenAI(file, language, settings, onProgress);
  }

  if (settings.provider === 'deepgram') {
    if (!settings.deepgramApiKey.trim()) {
      throw new Error('Add your Deepgram API key in Settings to transcribe with Deepgram.');
    }
    return transcribeWithDeepgram(file, language, settings, onProgress);
  }

  throw new Error(
    'Local mode supports free live Hindi & Bengali microphone transcription. For uploaded MP3/WAV/M4A recordings, pick Gemini AI (best for Bengali + Hindi code-switching), Whisper, or Deepgram in Settings.'
  );
}

async function transcribeWithGemini(
  file: File,
  language: string,
  settings: AppSettings,
  onProgress?: (status: string) => void
): Promise<CloudTranscriptionResult> {
  if (file.size > 19 * 1024 * 1024) {
    throw new Error('Audio file exceeds 19 MB inline Gemini limit. Compress to MP3/M4A or use Deepgram/Whisper.');
  }

  onProgress?.('Encoding call audio for Gemini AI...');
  const base64Audio = await blobToBase64(file);
  const mimeType = file.type || 'audio/mp3';
  const model = settings.geminiModel || 'gemini-2.5-flash';

  onProgress?.(`Transcribing Hindi/Bengali call with ${model}...`);

  const languageInstruction =
    language === 'auto'
      ? 'AUTOMATICALLY DETECT whether the speakers are using Bengali (বাংলা/Banglish), Hindi (हिन्दी/Hinglish), or English — including mid-call language switching — and return detectedLanguage as "bn-IN", "hi-IN", or "en-IN".'
      : `Transcribe this call recording accurately (primary language hint: ${language}).`;

  const prompt = `You are a bilingual (Bengali, Hindi, Hinglish, Banglish, and Indian English) call-center transcription & QA specialist for Parivar Saathi callers.
${languageInstruction} Preserve natural Bengali (বাংলা) or Hindi (हिन्दी) script where spoken, and handle Bengali-English or Hindi-English code-switching accurately.
Separate turns cleanly into speaker "agent" (Parivar Saathi Counsellor) vs "customer" (Caller).
Write the summary, keyPoints, and actionItems in clear English so supervisors can scan them quickly.
Return ONLY valid JSON matching this exact schema (no markdown fences):
{
  "detectedLanguage": "hi-IN" | "bn-IN" | "en-IN",
  "segments": [
    { "speaker": "agent" | "customer", "timestampSec": number, "text": string }
  ],
  "summary": string,
  "keyPoints": string[],
  "actionItems": string[],
  "sentiment": "positive" | "neutral" | "negative" | "escalation",
  "sentimentScore": number,
  "qaScore": number
}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(settings.geminiApiKey.trim())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: base64Audio,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Gemini API error (${response.status}): ${errBody.slice(0, 220)}`);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawText.replace(/^```json\s*|\s*```$/g, '').trim();

  let parsed: {
    detectedLanguage?: string;
    segments?: Array<{ speaker?: string; timestampSec?: number; text?: string }>;
    summary?: string;
    keyPoints?: string[];
    actionItems?: string[];
    sentiment?: SentimentLabel;
    sentimentScore?: number;
    qaScore?: number;
  };
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Gemini returned unexpected output. Please retry or check the model in Settings.');
  }

  const segments: TranscriptSegment[] = (parsed.segments || [])
    .filter((s) => s.text && s.text.trim().length > 0)
    .map((s, idx) => {
      const speaker: SpeakerRole =
        String(s.speaker || '').toLowerCase() === 'customer' ? 'customer' : 'agent';
      const text = String(s.text || '').trim();
      return {
        id: makeId(`seg-${idx}`),
        speaker,
        text,
        timestampSec:
          typeof s.timestampSec === 'number' ? Math.max(0, Math.round(s.timestampSec)) : idx * 6,
        flaggedKeywords: detectFlaggedKeywords(text, settings.alertKeywords),
      };
    });

  const localBaseline = analyzeCallLocally(segments, settings);
  const insights: CallInsights = {
    ...localBaseline,
    summary: parsed.summary || localBaseline.summary,
    keyPoints:
      Array.isArray(parsed.keyPoints) && parsed.keyPoints.length > 0
        ? parsed.keyPoints
        : localBaseline.keyPoints,
    actionItems:
      Array.isArray(parsed.actionItems) && parsed.actionItems.length > 0
        ? parsed.actionItems.map((t, i) => ({ id: `gem-act-${i}`, text: t, done: false }))
        : localBaseline.actionItems,
    sentiment: parsed.sentiment || localBaseline.sentiment,
    sentimentScore:
      typeof parsed.sentimentScore === 'number'
        ? parsed.sentimentScore
        : localBaseline.sentimentScore,
    qaScore: typeof parsed.qaScore === 'number' ? parsed.qaScore : localBaseline.qaScore,
    analyzedBy: 'gemini',
  };

  return {
    segments,
    insights,
    detectedLanguage: parsed.detectedLanguage || (language === 'auto' ? 'hi-IN' : language),
  };
}

async function transcribeWithOpenAI(
  file: File,
  language: string,
  settings: AppSettings,
  onProgress?: (status: string) => void
): Promise<CloudTranscriptionResult> {
  onProgress?.('Uploading audio to OpenAI Whisper...');
  const formData = new FormData();
  formData.append('file', file);
  formData.append('model', 'whisper-1');
  formData.append('response_format', 'verbose_json');
  if (language !== 'auto') {
    const langCode = language.split('-')[0];
    if (langCode) formData.append('language', langCode);
  }

  const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.openaiApiKey.trim()}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`OpenAI Whisper error (${response.status}): ${errBody.slice(0, 220)}`);
  }

  onProgress?.('Analyzing Parivar Saathi QA & sentiment...');
  const data = await response.json();
  const rawSegments: Array<{ start?: number; text?: string }> = Array.isArray(data.segments)
    ? data.segments
    : [{ start: 0, text: data.text || '' }];

  const segments: TranscriptSegment[] = rawSegments
    .filter((s) => s.text && s.text.trim())
    .map((s, idx) => {
      const text = String(s.text || '').trim();
      return {
        id: makeId(`wh-${idx}`),
        speaker: idx % 2 === 0 ? 'agent' : 'customer',
        text,
        timestampSec: Math.round(s.start || 0),
        flaggedKeywords: detectFlaggedKeywords(text, settings.alertKeywords),
      };
    });

  const insights = {
    ...analyzeCallLocally(segments, settings),
    analyzedBy: 'openai' as const,
  };

  const rawLang = String(data.language || '').toLowerCase();
  const detectedLanguage =
    rawLang.startsWith('ben') || rawLang === 'bn'
      ? 'bn-IN'
      : rawLang.startsWith('hin') || rawLang === 'hi'
      ? 'hi-IN'
      : language === 'auto'
      ? 'en-IN'
      : language;

  return {
    segments,
    insights,
    detectedDurationSec: typeof data.duration === 'number' ? Math.round(data.duration) : undefined,
    detectedLanguage,
  };
}

async function transcribeWithDeepgram(
  file: File,
  language: string,
  settings: AppSettings,
  onProgress?: (status: string) => void
): Promise<CloudTranscriptionResult> {
  onProgress?.('Streaming audio to Deepgram Nova-2 with speaker diarization...');
  const langQuery =
    language === 'auto'
      ? 'detect_language=true'
      : `language=${encodeURIComponent(language.split('-')[0] || 'hi')}`;
  const url = `https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&diarize=true&utterances=true&${langQuery}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Token ${settings.deepgramApiKey.trim()}`,
      'Content-Type': file.type || 'audio/mpeg',
    },
    body: file,
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Deepgram API error (${response.status}): ${errBody.slice(0, 220)}`);
  }

  onProgress?.('Formatting diarized turns and running QA checks...');
  const data = await response.json();
  const utterances: Array<{
    speaker?: number;
    start?: number;
    transcript?: string;
    confidence?: number;
  }> = data?.results?.utterances || [];

  const segments: TranscriptSegment[] =
    utterances.length > 0
      ? utterances
          .filter((u) => u.transcript && u.transcript.trim())
          .map((u, idx) => {
            const text = String(u.transcript || '').trim();
            return {
              id: makeId(`dg-${idx}`),
              speaker: u.speaker === 0 ? 'agent' : 'customer',
              text,
              timestampSec: Math.round(u.start || 0),
              confidence: u.confidence,
              flaggedKeywords: detectFlaggedKeywords(text, settings.alertKeywords),
            };
          })
      : ([
          {
            id: makeId('dg-0'),
            speaker: 'agent' as SpeakerRole,
            text: String(data?.results?.channels?.[0]?.alternatives?.[0]?.transcript || ''),
            timestampSec: 0,
            flaggedKeywords: [] as string[],
          },
        ] as TranscriptSegment[]).filter((s) => s.text.length > 0);

  const insights = {
    ...analyzeCallLocally(segments, settings),
    analyzedBy: 'deepgram' as const,
  };

  const dgLang = String(data?.results?.channels?.[0]?.detected_language || '').toLowerCase();
  const detectedLanguage = dgLang.startsWith('bn')
    ? 'bn-IN'
    : dgLang.startsWith('hi')
    ? 'hi-IN'
    : language === 'auto'
    ? 'hi-IN'
    : language;

  return {
    segments,
    insights,
    detectedDurationSec:
      typeof data?.metadata?.duration === 'number'
        ? Math.round(data.metadata.duration)
        : undefined,
    detectedLanguage,
  };
}

export async function enhanceInsightsWithGemini(
  segments: TranscriptSegment[],
  settings: AppSettings
): Promise<CallInsights> {
  if (!settings.geminiApiKey.trim()) {
    return analyzeCallLocally(segments, settings);
  }

  const transcriptText = segments
    .map(
      (s) =>
        `[${s.timestampSec}s] ${s.speaker === 'agent' ? 'COUNSELLOR' : 'CALLER'}: ${s.text}`
    )
    .join('\n');

  const model = settings.geminiModel || 'gemini-2.5-flash';
  const prompt = `Analyze this Parivar Saathi fertility counselling & patient-navigation transcript (may be in Hindi, Bengali, Hinglish, Banglish, or English) and return ONLY valid JSON in clear English:
{
  "summary": "2-3 sentence empathetic & factual call summary for CRM",
  "keyPoints": ["bullet 1", "bullet 2", "bullet 3"],
  "actionItems": ["concrete follow-up task 1 (e.g. send OPD camp location on WhatsApp)"],
  "sentiment": "positive" | "neutral" | "negative" | "escalation",
  "sentimentScore": -100 to 100,
  "qaScore": 0 to 100
}

Transcript:
${transcriptText}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(settings.geminiApiKey.trim())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini QA analysis failed (${response.status})`);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawText.replace(/^```json\s*|\s*```$/g, '').trim();
  const parsed = JSON.parse(cleaned);
  const local = analyzeCallLocally(segments, settings);

  return {
    ...local,
    summary: parsed.summary || local.summary,
    keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : local.keyPoints,
    actionItems: Array.isArray(parsed.actionItems)
      ? parsed.actionItems.map((text: string, idx: number) => ({
          id: `ai-act-${idx}`,
          text,
          done: false,
        }))
      : local.actionItems,
    sentiment: parsed.sentiment || local.sentiment,
    sentimentScore:
      typeof parsed.sentimentScore === 'number' ? parsed.sentimentScore : local.sentimentScore,
    qaScore: typeof parsed.qaScore === 'number' ? parsed.qaScore : local.qaScore,
    analyzedBy: 'gemini',
  };
}
