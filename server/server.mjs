import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local .env if present (no external dependencies required)
function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnv(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT || 8787);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const DATA_DIR = path.join(__dirname, 'data');
const AUDIO_DIR = path.join(DATA_DIR, 'audio');
const CALLS_FILE = path.join(DATA_DIR, 'calls.json');

fs.mkdirSync(AUDIO_DIR, { recursive: true });

const ALERT_KEYWORDS = [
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
];

function readCalls() {
  try {
    if (!fs.existsSync(CALLS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(CALLS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCalls(calls) {
  fs.writeFileSync(CALLS_FILE, JSON.stringify(calls, null, 2), 'utf8');
}

function upsertCall(record) {
  const calls = readCalls();
  const idx = calls.findIndex((c) => c.id === record.id);
  if (idx >= 0) {
    calls[idx] = record;
  } else {
    calls.unshift(record);
  }
  writeCalls(calls);
  return record;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Webhook-Secret, X-Api-Secret, X-Caller-Phone, X-Caller-Name, X-Caller-City, X-Agent-Name, X-File-Name, X-Call-Direction, X-Call-Source, X-Queue',
  });
  res.end(JSON.stringify(payload));
}

function readRequestBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large (max 25 MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function checkSecret(req, urlObj) {
  const expected = (process.env.WEBHOOK_SECRET || '').trim();
  if (!expected) return true;
  const provided =
    req.headers['x-webhook-secret'] ||
    req.headers['x-api-secret'] ||
    urlObj.searchParams.get('secret') ||
    '';
  return String(provided).trim() === expected;
}

function detectKeywords(text) {
  const lower = String(text || '').toLowerCase();
  return ALERT_KEYWORDS.filter((kw) => lower.includes(kw.toLowerCase()));
}

/**
 * Extracts caller phone number & optional contact name from common Indian Android call-recorder filenames:
 * - Samsung: "Call recording +919830155210_261209_143022.m4a" or "Call recording Moumita_261209.m4a"
 * - Xiaomi/MIUI: "Moumita(9830155210)_20261209143022.mp3"
 * - OnePlus/Oppo/Vivo: "9830155210_2026-12-09.amr"
 */
function parseAndroidRecordingFilename(fileName) {
  const base = path.basename(fileName || '', path.extname(fileName || ''));
  const phoneMatch = base.match(/(?:\+?91[\s-]?)?[6-9]\d{9}/);
  const phone = phoneMatch ? phoneMatch[0].replace(/\s+/g, '') : '';

  let callerName = '';
  const miuiMatch = base.match(/^([^(_@]+)\(\+?[\d\s-]+\)/);
  if (miuiMatch) {
    callerName = miuiMatch[1].replace(/^Call recording\s*/i, '').trim();
  } else {
    const cleaned = base
      .replace(/^Call\s*recording\s*/i, '')
      .replace(/(?:\+?91[\s-]?)?[6-9]\d{9}/g, '')
      .replace(/[_-]?\d{6,14}/g, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    if (cleaned.length >= 2 && /[a-zA-Z\u0900-\u097F\u0980-\u09FF]/.test(cleaned)) {
      callerName = cleaned;
    }
  }
  return { phone, callerName };
}

function buildLocalFallbackInsights(segments) {
  const agentSegs = segments.filter((s) => s.speaker === 'agent');
  const custSegs = segments.filter((s) => s.speaker === 'customer');
  const agentWords = agentSegs.reduce((n, s) => n + s.text.split(/\s+/).filter(Boolean).length, 0);
  const custWords = custSegs.reduce((n, s) => n + s.text.split(/\s+/).filter(Boolean).length, 0);
  const total = Math.max(1, agentWords + custWords);
  const agentTalkPercent = Math.round((agentWords / total) * 100);
  const detectedKeywords = Array.from(
    new Set(segments.flatMap((s) => s.flaggedKeywords || []))
  );

  return {
    summary:
      segments.length > 0
        ? `Auto-captured Parivar Saathi call (${segments.length} turns).`
        : 'Call audio captured automatically. Configure GEMINI_API_KEY in server/.env to enable automatic Hindi & Bengali transcription.',
    keyPoints:
      segments.length > 0
        ? [`Captured ${segments.length} speaker turns automatically.`]
        : ['Audio stored safely on server — ready for AI transcription.'],
    actionItems: [],
    sentiment: 'neutral',
    sentimentScore: 0,
    qaScore: segments.length > 0 ? 78 : 0,
    qaChecks: [],
    agentTalkPercent,
    customerTalkPercent: 100 - agentTalkPercent,
    detectedKeywords,
    analyzedBy: 'local',
  };
}

/**
 * Automatic Language Detection (Hindi / Bengali / Hinglish / Banglish / English) + Diarization
 */
async function autoTranscribeBuffer(audioBuffer, mimeType, fileName) {
  const provider = (process.env.TRANSCRIPTION_PROVIDER || 'gemini').toLowerCase();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const deepgramKey = (process.env.DEEPGRAM_API_KEY || '').trim();

  if (provider === 'gemini' && geminiKey) {
    return transcribeBufferWithGemini(audioBuffer, mimeType, geminiKey);
  }
  if (provider === 'openai' && openaiKey) {
    return transcribeBufferWithOpenAI(audioBuffer, mimeType, fileName, openaiKey);
  }
  if (provider === 'deepgram' && deepgramKey) {
    return transcribeBufferWithDeepgram(audioBuffer, mimeType, deepgramKey);
  }
  // Fallback: if any key is configured even if provider var differs
  if (geminiKey) return transcribeBufferWithGemini(audioBuffer, mimeType, geminiKey);
  if (openaiKey) return transcribeBufferWithOpenAI(audioBuffer, mimeType, fileName, openaiKey);
  if (deepgramKey) return transcribeBufferWithDeepgram(audioBuffer, mimeType, deepgramKey);

  return {
    detectedLanguage: 'auto',
    segments: [],
    insights: buildLocalFallbackInsights([]),
    statusNote: 'Saved audio (add GEMINI_API_KEY in server/.env for automatic Hindi/Bengali AI transcription).',
  };
}

async function transcribeBufferWithGemini(audioBuffer, mimeType, apiKey) {
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const base64Audio = audioBuffer.toString('base64');

  const prompt = `You are an automatic bilingual (Bengali, Hindi, Hinglish, Banglish, and Indian English) transcription & QA system for Parivar Saathi callers.
1. AUTOMATICALLY DETECT the primary spoken language of the call without needing any language hint. Return "bn-IN" for Bengali/Banglish, "hi-IN" for Hindi/Hinglish, or "en-IN" for English. Handle mid-call switching between Hindi, Bengali, and English seamlessly.
2. Transcribe accurately preserving Bengali (বাংলা) or Hindi (हिन्दी) where spoken.
3. Diarize turns cleanly into "agent" (Parivar Saathi Counsellor) vs "customer" (Caller).
4. Write summary, keyPoints, and actionItems in clear English for supervisors.
Return ONLY valid JSON:
{
  "detectedLanguage": "hi-IN" | "bn-IN" | "en-IN",
  "detectedCity": string,
  "suggestedQueue": "Fertility Counselling" | "OPD Camp" | "Clinic Referral" | "IVF / IUI Inquiry" | "Follow-up Care",
  "suggestedDisposition": "Counselling Done" | "OPD Camp Booked" | "Clinic Referred" | "Follow-up Scheduled" | "WhatsApp Sent" | "Closed",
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

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`,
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
                  mimeType: mimeType || 'audio/mpeg',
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

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini error ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  const raw = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '')
    .replace(/^```json\s*|\s*```$/g, '')
    .trim();
  const parsed = JSON.parse(raw);

  const segments = (parsed.segments || [])
    .filter((s) => s.text && String(s.text).trim())
    .map((s, idx) => {
      const text = String(s.text).trim();
      return {
        id: `auto-seg-${Date.now()}-${idx}`,
        speaker: String(s.speaker || '').toLowerCase() === 'customer' ? 'customer' : 'agent',
        text,
        timestampSec: typeof s.timestampSec === 'number' ? Math.round(s.timestampSec) : idx * 6,
        flaggedKeywords: detectKeywords(text),
      };
    });

  const base = buildLocalFallbackInsights(segments);
  return {
    detectedLanguage: parsed.detectedLanguage || 'hi-IN',
    detectedCity: parsed.detectedCity || '',
    suggestedQueue: parsed.suggestedQueue || process.env.DEFAULT_QUEUE || 'Fertility Counselling',
    suggestedDisposition: parsed.suggestedDisposition || 'Counselling Done',
    segments,
    insights: {
      ...base,
      summary: parsed.summary || base.summary,
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : base.keyPoints,
      actionItems: Array.isArray(parsed.actionItems)
        ? parsed.actionItems.map((t, i) => ({ id: `auto-act-${i}`, text: t, done: false }))
        : [],
      sentiment: parsed.sentiment || 'neutral',
      sentimentScore: typeof parsed.sentimentScore === 'number' ? parsed.sentimentScore : 0,
      qaScore: typeof parsed.qaScore === 'number' ? parsed.qaScore : base.qaScore,
      analyzedBy: 'gemini',
    },
  };
}

async function transcribeBufferWithOpenAI(audioBuffer, mimeType, fileName, apiKey) {
  const form = new FormData();
  const blob = new Blob([audioBuffer], { type: mimeType || 'audio/mpeg' });
  form.append('file', blob, fileName || 'call.mp3');
  form.append('model', 'whisper-1');
  form.append('response_format', 'verbose_json');
  // Intentionally omit "language" so Whisper auto-detects Bengali vs Hindi!

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`OpenAI Whisper error ${res.status}`);
  }

  const data = await res.json();
  const langRaw = String(data.language || '').toLowerCase();
  const detectedLanguage = langRaw.startsWith('ben') || langRaw === 'bn'
    ? 'bn-IN'
    : langRaw.startsWith('hin') || langRaw === 'hi'
    ? 'hi-IN'
    : 'en-IN';

  const rawSegs = Array.isArray(data.segments) ? data.segments : [{ start: 0, text: data.text }];
  const segments = rawSegs
    .filter((s) => s.text && String(s.text).trim())
    .map((s, idx) => {
      const text = String(s.text).trim();
      return {
        id: `wh-auto-${Date.now()}-${idx}`,
        speaker: idx % 2 === 0 ? 'agent' : 'customer',
        text,
        timestampSec: Math.round(s.start || 0),
        flaggedKeywords: detectKeywords(text),
      };
    });

  return {
    detectedLanguage,
    segments,
    insights: { ...buildLocalFallbackInsights(segments), analyzedBy: 'openai' },
    detectedDurationSec: typeof data.duration === 'number' ? Math.round(data.duration) : undefined,
  };
}

async function transcribeBufferWithDeepgram(audioBuffer, mimeType, apiKey) {
  const res = await fetch(
    'https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&diarize=true&utterances=true&detect_language=true',
    {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': mimeType || 'audio/mpeg',
      },
      body: audioBuffer,
    }
  );
  if (!res.ok) throw new Error(`Deepgram error ${res.status}`);
  const data = await res.json();
  const langRaw = data?.results?.channels?.[0]?.detected_language || 'hi';
  const detectedLanguage = langRaw.startsWith('bn')
    ? 'bn-IN'
    : langRaw.startsWith('hi')
    ? 'hi-IN'
    : 'en-IN';

  const utterances = data?.results?.utterances || [];
  const segments = utterances
    .filter((u) => u.transcript && u.transcript.trim())
    .map((u, idx) => {
      const text = u.transcript.trim();
      return {
        id: `dg-auto-${Date.now()}-${idx}`,
        speaker: u.speaker === 0 ? 'agent' : 'customer',
        text,
        timestampSec: Math.round(u.start || 0),
        flaggedKeywords: detectKeywords(text),
      };
    });

  return {
    detectedLanguage,
    segments,
    insights: { ...buildLocalFallbackInsights(segments), analyzedBy: 'deepgram' },
    detectedDurationSec:
      typeof data?.metadata?.duration === 'number'
        ? Math.round(data.metadata.duration)
        : undefined,
  };
}

function guessExtFromMime(mimeType, fileName) {
  const extFromName = path.extname(fileName || '').replace('.', '').toLowerCase();
  if (extFromName) return extFromName;
  if (!mimeType) return 'mp3';
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('webm')) return 'webm';
  if (mimeType.includes('amr')) return 'amr';
  return 'mp3';
}

function getMimeFromExt(ext) {
  const e = ext.toLowerCase();
  if (e === '.html') return 'text/html; charset=utf-8';
  if (e === '.js' || e === '.mjs') return 'application/javascript; charset=utf-8';
  if (e === '.css') return 'text/css; charset=utf-8';
  if (e === '.json' || e === '.webmanifest') return 'application/manifest+json; charset=utf-8';
  if (e === '.svg') return 'image/svg+xml';
  if (e === '.png') return 'image/png';
  if (e === '.ico') return 'image/x-icon';
  if (e === '.wav') return 'audio/wav';
  if (e === '.m4a' || e === '.mp4') return 'audio/mp4';
  if (e === '.ogg') return 'audio/ogg';
  if (e === '.webm') return 'audio/webm';
  if (e === '.amr') return 'audio/amr';
  return 'audio/mpeg';
}

function tryServeStaticPwa(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (!fs.existsSync(DIST_DIR)) return false;

  const cleanPath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(DIST_DIR, '.' + cleanPath);
  if (!resolved.startsWith(DIST_DIR)) return false;

  let target = resolved;
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    // SPA fallback for client routes
    if (pathname.startsWith('/api/')) return false;
    target = path.join(DIST_DIR, 'index.html');
    if (!fs.existsSync(target)) return false;
  }

  const ext = path.extname(target);
  const headers = {
    'Content-Type': getMimeFromExt(ext),
    'Cache-Control': ext === '.html' || target.endsWith('sw.js') ? 'no-cache' : 'public, max-age=31536000',
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
  } else {
    fs.createReadStream(target).pipe(res);
  }
  return true;
}

async function handleSuperfoneWebhook(req, res, urlObj) {
  if (!checkSecret(req, urlObj)) {
    return sendJson(res, 401, { ok: false, error: 'Invalid webhook secret' });
  }

  const rawBody = await readRequestBody(req);
  let payload = {};
  try {
    payload = JSON.parse(rawBody.toString('utf8') || '{}');
  } catch {
    return sendJson(res, 400, { ok: false, error: 'Invalid JSON payload' });
  }

  // Flexible field mapping to handle Superfone direct webhook, Pabbly Connect, or Zapier payloads
  const data = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  const callSid = String(
    data.call_sid || data.call_id || data.callId || data.sid || `sf-${Date.now()}`
  );
  const recordingUrl =
    data.recording_url ||
    data.recordingUrl ||
    data.recording ||
    data.audio_url ||
    data.call_recording_url ||
    '';
  const callerPhone = String(
    data.customer_phone ||
      data.caller_number ||
      data.caller_phone ||
      data.from_number ||
      data.from ||
      data.phone ||
      ''
  ).trim();
  const callerName = String(
    data.customer_name || data.caller_name || data.lead_name || callerPhone || 'Superfone Caller'
  ).trim();
  const agentName = String(
    data.agent_name ||
      data.user_name ||
      data.employee_name ||
      data.user_phone ||
      process.env.DEFAULT_AGENT_NAME ||
      'Parivar Saathi Counsellor'
  ).trim();
  const direction = String(data.direction || data.call_type || 'inbound')
    .toLowerCase()
    .includes('out')
    ? 'outbound'
    : 'inbound';
  const durationSec = Number(data.duration || data.call_duration || data.duration_sec || 0);
  const callerCity = String(data.city || data.caller_city || data.location || '').trim();

  const callId = `sf-${callSid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28) || Date.now()}`;
  let hasAudio = false;
  let audioFileName = '';
  let audioMimeType = 'audio/mpeg';
  let transcription = {
    detectedLanguage: 'auto',
    detectedCity: callerCity,
    suggestedQueue: process.env.DEFAULT_QUEUE || 'Fertility Counselling',
    suggestedDisposition: 'Counselling Done',
    segments: [],
    insights: buildLocalFallbackInsights([]),
  };

  if (recordingUrl && /^https?:\/\//i.test(recordingUrl)) {
    try {
      const audioRes = await fetch(recordingUrl);
      if (audioRes.ok) {
        const arrBuf = await audioRes.arrayBuffer();
        const buf = Buffer.from(arrBuf);
        audioMimeType = audioRes.headers.get('content-type') || 'audio/mpeg';
        const ext = guessExtFromMime(audioMimeType, recordingUrl);
        audioFileName = `${callId}.${ext}`;
        fs.writeFileSync(path.join(AUDIO_DIR, audioFileName), buf);
        hasAudio = true;

        transcription = await autoTranscribeBuffer(buf, audioMimeType, audioFileName);
      }
    } catch (err) {
      transcription.insights.summary = `Superfone call logged, but audio fetch/transcription failed: ${
        err instanceof Error ? err.message : String(err)
      }`;
    }
  }

  const finalLang =
    transcription.detectedLanguage === 'auto' ? 'hi-IN' : transcription.detectedLanguage;
  const langTag = finalLang === 'bn-IN' ? 'Bengali' : finalLang === 'hi-IN' ? 'Hindi' : 'English';

  const record = upsertCall({
    id: callId,
    title: `Superfone — ${callerName}`,
    createdAt: new Date().toISOString(),
    durationSec: transcription.detectedDurationSec || durationSec || 60,
    language: finalLang,
    direction,
    queue: transcription.suggestedQueue || process.env.DEFAULT_QUEUE || 'Fertility Counselling',
    disposition: transcription.suggestedDisposition || 'Counselling Done',
    agentName,
    callerName,
    callerPhone,
    callerCity: callerCity || transcription.detectedCity || '',
    ticketId: `SF-${String(Date.now()).slice(-4)}`,
    tags: ['Superfone', 'Auto-Captured', langTag],
    source: 'superfone',
    hasAudio,
    audioMimeType,
    audioFileName,
    remoteAudioPath: hasAudio ? `/api/calls/${callId}/audio` : undefined,
    segments: transcription.segments || [],
    insights: transcription.insights,
    notes: recordingUrl
      ? `Auto-captured from Superfone webhook (Call ID: ${callSid}).`
      : `Superfone call metadata received (no recording URL in payload).`,
  });

  return sendJson(res, 200, { ok: true, call: record });
}

async function handleSimUpload(req, res, urlObj) {
  if (!checkSecret(req, urlObj)) {
    return sendJson(res, 401, { ok: false, error: 'Invalid API secret' });
  }

  const contentType = String(req.headers['content-type'] || 'audio/mpeg');
  const rawBody = await readRequestBody(req);
  if (!rawBody || rawBody.length === 0) {
    return sendJson(res, 400, { ok: false, error: 'Empty audio body' });
  }

  const fileName = String(
    req.headers['x-file-name'] || urlObj.searchParams.get('filename') || `sim-call-${Date.now()}.m4a`
  );
  const parsedName = parseAndroidRecordingFilename(fileName);

  const callerPhone = String(
    req.headers['x-caller-phone'] || urlObj.searchParams.get('phone') || parsedName.phone || ''
  ).trim();
  const callerName = String(
    req.headers['x-caller-name'] ||
      urlObj.searchParams.get('caller') ||
      parsedName.callerName ||
      callerPhone ||
      'Mobile SIM Caller'
  ).trim();
  const callerCity = String(
    req.headers['x-caller-city'] || urlObj.searchParams.get('city') || ''
  ).trim();
  const agentName = String(
    req.headers['x-agent-name'] ||
      urlObj.searchParams.get('agent') ||
      process.env.DEFAULT_AGENT_NAME ||
      'Ritu Sen'
  ).trim();
  const direction = String(req.headers['x-call-direction'] || 'inbound')
    .toLowerCase()
    .includes('out')
    ? 'outbound'
    : 'inbound';

  // Deduplicate by file SHA-256 hash so background sync never double-uploads the same SIM file!
  const fileHash = crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 12);
  const callId = `sim-${fileHash}`;
  const existing = readCalls().find((c) => c.id === callId);
  if (existing) {
    return sendJson(res, 200, { ok: true, deduplicated: true, call: existing });
  }

  const ext = guessExtFromMime(contentType, fileName);
  const storedFile = `${callId}.${ext}`;
  fs.writeFileSync(path.join(AUDIO_DIR, storedFile), rawBody);

  let transcription;
  try {
    transcription = await autoTranscribeBuffer(rawBody, contentType, fileName);
  } catch (err) {
    transcription = {
      detectedLanguage: 'hi-IN',
      segments: [],
      insights: {
        ...buildLocalFallbackInsights([]),
        summary: `SIM call audio saved, but AI transcription returned an error: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
    };
  }

  const finalLang =
    transcription.detectedLanguage === 'auto' ? 'hi-IN' : transcription.detectedLanguage;
  const langTag = finalLang === 'bn-IN' ? 'Bengali' : finalLang === 'hi-IN' ? 'Hindi' : 'English';

  const record = upsertCall({
    id: callId,
    title: `Mobile SIM — ${callerName}`,
    createdAt: new Date().toISOString(),
    durationSec: transcription.detectedDurationSec || 60,
    language: finalLang,
    direction,
    queue: transcription.suggestedQueue || process.env.DEFAULT_QUEUE || 'Fertility Counselling',
    disposition: transcription.suggestedDisposition || 'Counselling Done',
    agentName,
    callerName,
    callerPhone,
    callerCity: callerCity || transcription.detectedCity || '',
    ticketId: `SIM-${String(Date.now()).slice(-4)}`,
    tags: ['Mobile SIM', 'Auto-Synced', langTag],
    source: 'sim',
    hasAudio: true,
    audioMimeType: contentType,
    audioFileName: storedFile,
    remoteAudioPath: `/api/calls/${callId}/audio`,
    segments: transcription.segments || [],
    insights: transcription.insights,
    notes: `Auto-synced from Android SIM recording (${fileName}).`,
  });

  return sendJson(res, 200, { ok: true, call: record });
}

function handleSimulateIncoming(req, res, urlObj) {
  const source = urlObj.searchParams.get('source') === 'sim' ? 'sim' : 'superfone';
  const lang = urlObj.searchParams.get('lang') === 'hi-IN' ? 'hi-IN' : 'bn-IN';
  const isBengali = lang === 'bn-IN';
  const callId = `${source}-simu-${Date.now()}`;

  const segments = isBengali
    ? [
        {
          id: `${callId}-1`,
          speaker: 'agent',
          timestampSec: 0,
          text: 'নমস্কার! পরিবার সাথী (Parivar Saathi) থেকে বলছি। আমাদের ফ্রি কাউন্সেলিং সম্পূর্ণ গোপনীয়। বলুন কীভাবে সাহায্য করতে পারি?',
          flaggedKeywords: [],
        },
        {
          id: `${callId}-2`,
          speaker: 'customer',
          timestampSec: 11,
          text: 'নমস্কার দিদি, আমরা বর্ধমান থেকে ফোন করছি। আগামী সপ্তাহের OPD ক্যাম্পে নাম লেখাতে চাই, খরচ কত লাগবে?',
          flaggedKeywords: ['খরচ'],
        },
        {
          id: `${callId}-3`,
          speaker: 'agent',
          timestampSec: 24,
          text: 'একদম চিন্তা করবেন না, OPD ক্যাম্পের প্রথম পরামর্শ সম্পূর্ণ ফ্রি। আমি আপনার নাম বুক করে হোয়াটসঅ্যাপে ঠিকানা পাঠিয়ে দিচ্ছি।',
          flaggedKeywords: [],
        },
      ]
    : [
        {
          id: `${callId}-1`,
          speaker: 'agent',
          timestampSec: 0,
          text: 'नमस्ते! परिवार साथी (Parivar Saathi) से बोल रही हूँ। यह free counselling है और आपकी जानकारी पूरी तरह confidential है।',
          flaggedKeywords: [],
        },
        {
          id: `${callId}-2`,
          speaker: 'customer',
          timestampSec: 10,
          text: 'नमस्ते मैडम, मैं लखनऊ से कॉल कर रही हूँ। मुझे IUI और IVF के खर्च और सही डॉक्टर के बारे में जानना था।',
          flaggedKeywords: ['खर्च'],
        },
        {
          id: `${callId}-3`,
          speaker: 'agent',
          timestampSec: 23,
          text: 'मैं आपकी चिंता समझती हूँ। मैं अभी आपके व्हाट्सएप पर लखनऊ OPD camp की तारीख और पूरी जानकारी भेज रही हूँ।',
          flaggedKeywords: [],
        },
      ];

  const base = buildLocalFallbackInsights(segments);
  const record = upsertCall({
    id: callId,
    title: `${source === 'superfone' ? 'Superfone' : 'Mobile SIM'} — ${
      isBengali ? 'Rina Ghosh (Auto বাংলা)' : 'Sunita Verma (Auto हिन्दी)'
    }`,
    createdAt: new Date().toISOString(),
    durationSec: 46,
    language: lang,
    direction: 'inbound',
    queue: 'OPD Camp',
    disposition: 'OPD Camp Booked',
    agentName: process.env.DEFAULT_AGENT_NAME || 'Ritu Sen',
    callerName: isBengali ? 'Rina & Tapas Ghosh' : 'Sunita & Manoj Verma',
    callerPhone: isBengali ? '+91 98320 44118' : '+91 94150 77821',
    callerCity: isBengali ? 'Bardhaman, West Bengal' : 'Lucknow, Uttar Pradesh',
    ticketId: `${source === 'superfone' ? 'SF' : 'SIM'}-${String(Date.now()).slice(-4)}`,
    tags: [
      source === 'superfone' ? 'Superfone' : 'Mobile SIM',
      'Auto-Captured',
      isBengali ? 'Bengali' : 'Hindi',
    ],
    source,
    hasAudio: false,
    segments,
    insights: {
      ...base,
      summary: isBengali
        ? 'Auto-detected Bengali call from Bardhaman inquiring about next week OPD camp & cost. Counsellor reassured free consultation and booked slot via WhatsApp.'
        : 'Auto-detected Hindi call from Lucknow asking about IUI/IVF costs & doctor guidance. Counsellor shared Lucknow OPD camp details on WhatsApp.',
      keyPoints: [
        `Auto-detected language: ${isBengali ? 'Bengali (bn-IN)' : 'Hindi (hi-IN)'}`,
        `Source: ${source === 'superfone' ? 'Superfone Webhook' : 'Android Mobile SIM Auto-Sync'}`,
        'Caller reassured on free OPD consultation and next step shared on WhatsApp.',
      ],
      actionItems: [
        {
          id: `${callId}-act-1`,
          text: isBengali
            ? 'Send Bardhaman OPD camp address & token on WhatsApp'
            : 'Send Lucknow OPD camp date & verified clinic guide on WhatsApp',
          done: false,
        },
      ],
      sentiment: 'positive',
      sentimentScore: 68,
      qaScore: 92,
      analyzedBy: 'local',
    },
    notes: `Simulated automatic ${source} ingestion (auto language detection test).`,
  });

  return sendJson(res, 200, { ok: true, call: record });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/status') {
      const calls = readCalls();
      const hasAiKey = Boolean(
        (process.env.GEMINI_API_KEY || '').trim() ||
          (process.env.OPENAI_API_KEY || '').trim() ||
          (process.env.DEEPGRAM_API_KEY || '').trim()
      );
      return sendJson(res, 200, {
        ok: true,
        service: 'Parivar Saathi Auto-Ingestion Server',
        provider: process.env.TRANSCRIPTION_PROVIDER || 'gemini',
        aiConfigured: hasAiKey,
        autoLanguage: true,
        supportedLanguages: ['hi-IN', 'bn-IN', 'en-IN'],
        totalSyncedCalls: calls.length,
        endpoints: {
          superfoneWebhook: '/api/webhooks/superfone',
          simAutoUpload: '/api/sim-upload',
          callsList: '/api/calls',
        },
      });
    }

    if (req.method === 'GET' && pathname === '/api/calls') {
      return sendJson(res, 200, { ok: true, calls: readCalls() });
    }

    if (req.method === 'POST' && pathname === '/api/webhooks/superfone') {
      return await handleSuperfoneWebhook(req, res, urlObj);
    }

    if (req.method === 'POST' && pathname === '/api/sim-upload') {
      return await handleSimUpload(req, res, urlObj);
    }

    if (req.method === 'POST' && pathname === '/api/simulate') {
      return handleSimulateIncoming(req, res, urlObj);
    }

    // Serve stored call audio
    const audioMatch = pathname.match(/^\/api\/calls\/([^/]+)\/audio$/);
    if (req.method === 'GET' && audioMatch) {
      const callId = decodeURIComponent(audioMatch[1]);
      const call = readCalls().find((c) => c.id === callId);
      if (!call || !call.audioFileName) {
        return sendJson(res, 404, { ok: false, error: 'Audio not found' });
      }
      const filePath = path.join(AUDIO_DIR, path.basename(call.audioFileName));
      if (!fs.existsSync(filePath)) {
        return sendJson(res, 404, { ok: false, error: 'Audio file missing on disk' });
      }
      res.writeHead(200, {
        'Content-Type': call.audioMimeType || getMimeFromExt(path.extname(filePath)),
        'Access-Control-Allow-Origin': '*',
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // Update or delete a synced call
    const callMatch = pathname.match(/^\/api\/calls\/([^/]+)$/);
    if (callMatch) {
      const callId = decodeURIComponent(callMatch[1]);
      if (req.method === 'PATCH') {
        const body = JSON.parse((await readRequestBody(req)).toString('utf8') || '{}');
        const calls = readCalls();
        const idx = calls.findIndex((c) => c.id === callId);
        if (idx < 0) return sendJson(res, 404, { ok: false, error: 'Call not found' });
        calls[idx] = { ...calls[idx], ...body, id: callId };
        writeCalls(calls);
        return sendJson(res, 200, { ok: true, call: calls[idx] });
      }
      if (req.method === 'DELETE') {
        const calls = readCalls();
        const target = calls.find((c) => c.id === callId);
        if (target?.audioFileName) {
          const fp = path.join(AUDIO_DIR, path.basename(target.audioFileName));
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        }
        writeCalls(calls.filter((c) => c.id !== callId));
        return sendJson(res, 200, { ok: true });
      }
    }

    if (!pathname.startsWith('/api/') && tryServeStaticPwa(req, res, pathname)) {
      return;
    }

    return sendJson(res, 404, { ok: false, error: 'Route not found' });
  } catch (err) {
    console.error('Server error:', err);
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Parivar Saathi Auto-Ingestion Server listening on http://localhost:${PORT}`);
  console.log(`  Superfone Webhook : POST http://localhost:${PORT}/api/webhooks/superfone`);
  console.log(`  Android SIM Sync  : POST http://localhost:${PORT}/api/sim-upload`);
  console.log(`  Synced Calls API  : GET  http://localhost:${PORT}/api/calls`);
});
