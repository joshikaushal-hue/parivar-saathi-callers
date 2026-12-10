import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  Languages,
  MapPin,
  Mic,
  Pause,
  PhoneIncoming,
  PhoneOutgoing,
  Play,
  Plus,
  Sparkles,
  Square,
  User,
  Wand2,
} from 'lucide-react';
import {
  AppSettings,
  CALL_QUEUES,
  CallDirection,
  CallQueue,
  CallRecord,
  PRIMARY_LANGUAGES,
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
import { transcribeAudioFile } from '../utils/transcriptionApi';

interface LiveCallViewProps {
  settings: AppSettings;
  onCallSaved: (call: CallRecord) => void;
  onRecordingStateChange: (isRecording: boolean) => void;
  onToast: (msg: string) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const DEMO_SCRIPTS: Record<
  'hi-IN' | 'bn-IN',
  {
    callerName: string;
    callerPhone: string;
    callerCity: string;
    ticketId: string;
    queue: CallQueue;
    lines: Array<{ speaker: SpeakerRole; text: string }>;
  }
> = {
  'bn-IN': {
    callerName: 'Suman & Moumita Das',
    callerPhone: '+91 98301 55210',
    callerCity: 'Howrah, West Bengal',
    ticketId: 'PS-WB-408',
    queue: 'OPD Camp',
    lines: [
      {
        speaker: 'agent',
        text: 'নমস্কার! পরিবার সাথী (Parivar Saathi) থেকে আমি রিতু বলছি। আমাদের এই ফ্রি কাউন্সেলিং সম্পূর্ণ গোপনীয় (confidential)। বলুন, কীভাবে সাহায্য করতে পারি?',
      },
      {
        speaker: 'customer',
        text: 'নমস্কার দিদি, আমরা ৩ বছর ধরে চেষ্টা করছি কিন্তু এখনও কনসিভ হচ্ছে না। IVF-এর খরচ নিয়ে আমরা খুব চিন্তিত।',
      },
      {
        speaker: 'agent',
        text: 'আমি আপনার চিন্তা বুঝতে পারছি, একদম চিন্তা করবেন না। প্রথমেই IVF লাগে না—ডাক্তার রিপোর্ট দেখে IUI বা ওষুধের মাধ্যমেও সমাধান দিতে পারেন।',
      },
      {
        speaker: 'customer',
        text: 'তাহলে কি কলকাতা বা হাওড়ায় আপনাদের কোনো ফ্রি OPD ক্যাম্প আছে যেখানে ডাক্তার দেখাতে পারি?',
      },
      {
        speaker: 'agent',
        text: 'হ্যাঁ, এই রবিবার সল্টলেক ও হাওড়ায় আমাদের ফ্রি OPD ক্যাম্প আছে। আমি আপনার নাম বুক করে হোয়াটসঅ্যাপে লোকেশন ও সময় পাঠিয়ে দিচ্ছি।',
      },
      {
        speaker: 'customer',
        text: 'অনেক ধন্যবাদ দিদি, এখন অনেকটা নিশ্চিন্ত লাগছে।',
      },
      {
        speaker: 'agent',
        text: 'ধন্যবাদ! আর কোনো প্রশ্ন থাকলে নির্দ্বিধায় হোয়াটসঅ্যাপে মেসেজ করবেন। ভালো থাকবেন।',
      },
    ],
  },
  'hi-IN': {
    callerName: 'Neha & Rajesh Kumar',
    callerPhone: '+91 94310 66219',
    callerCity: 'Patna, Bihar',
    ticketId: 'PS-BR-512',
    queue: 'Fertility Counselling',
    lines: [
      {
        speaker: 'agent',
        text: 'नमस्ते! परिवार साथी (Parivar Saathi) से मैं रितु बोल रही हूँ। यह free counselling है और आपकी सारी बातें पूरी तरह confidential रहती हैं। बताइए मैं आपकी क्या मदद कर सकती हूँ?',
      },
      {
        speaker: 'customer',
        text: 'नमस्ते मैडम, हमारी शादी को 4 साल हो गए हैं। हमें सही डॉक्टर चुनने और IVF के खर्च को लेकर बहुत चिंता हो रही है।',
      },
      {
        speaker: 'agent',
        text: 'मैं आपकी परेशानी पूरी तरह समझ सकती हूँ, आप चिंता मत कीजिए। हम step by step आपकी पुरानी रिपोर्ट्स समझकर आपको सही और भरोसेमंद fertility clinic से जोड़ते हैं।',
      },
      {
        speaker: 'customer',
        text: 'क्या पटना में आपके पास कोई OPD camp या भरोसेमंद डॉक्टर का referral मिल सकता है?',
      },
      {
        speaker: 'agent',
        text: 'जी बिल्कुल! मैं अभी आपके व्हाट्सएप पर पटना के हमारे अगले OPD camp की जानकारी और एक verified clinic referral भेज रही हूँ।',
      },
      {
        speaker: 'customer',
        text: 'बहुत धन्यवाद मैडम, आपसे बात करके बहुत अच्छा लगा।',
      },
      {
        speaker: 'agent',
        text: 'धन्यवाद! और कोई सवाल हो तो कभी भी कॉल या व्हाट्सएप कीजिएगा। अपना ख्याल रखिए।',
      },
    ],
  },
};

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const LiveCallView: React.FC<LiveCallViewProps> = ({
  settings,
  onCallSaved,
  onRecordingStateChange,
  onToast,
}) => {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [activeSpeaker, setActiveSpeaker] = useState<SpeakerRole>('agent');
  const activeSpeakerRef = useRef<SpeakerRole>('agent');

  const [elapsedSec, setElapsedSec] = useState(0);
  const elapsedRef = useRef(0);

  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [interimText, setInterimText] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [micWarning, setMicWarning] = useState<string | null>(null);
  const [isDemoRunning, setIsDemoRunning] = useState(false);

  // Parivar Saathi Caller Metadata
  const [metaOpen, setMetaOpen] = useState(false);
  const [callerName, setCallerName] = useState('');
  const [callerPhone, setCallerPhone] = useState('');
  const [callerCity, setCallerCity] = useState('');
  const [ticketId, setTicketId] = useState('');
  const [queue, setQueue] = useState<CallQueue>(settings.defaultQueue);
  const [direction, setDirection] = useState<CallDirection>('inbound');
  const [language, setLanguage] = useState(settings.defaultLanguage);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const demoTimerRef = useRef<number | null>(null);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  useEffect(() => {
    activeSpeakerRef.current = activeSpeaker;
  }, [activeSpeaker]);

  useEffect(() => {
    elapsedRef.current = elapsedSec;
  }, [elapsedSec]);

  useEffect(() => {
    onRecordingStateChange(status === 'recording');
  }, [status, onRecordingStateChange]);

  useEffect(() => {
    if (status !== 'recording') return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [segments, interimText]);

  useEffect(() => {
    return () => {
      stopAllEngines();
      if (demoTimerRef.current) window.clearTimeout(demoTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const liveAlerts = useMemo(() => {
    const found = new Set<string>();
    for (const seg of segments) {
      for (const kw of seg.flaggedKeywords || []) {
        found.add(kw);
      }
    }
    return Array.from(found);
  }, [segments]);

  const complianceProgress = useMemo(() => {
    const agentText = segments
      .filter((s) => s.speaker === 'agent')
      .map((s) => s.text.toLowerCase())
      .join(' ');
    return settings.requiredPhrases.map((phrase) => ({
      phrase,
      done: agentText.includes(phrase.toLowerCase()),
    }));
  }, [segments, settings.requiredPhrases]);

  function switchLanguageLive(nextLang: string) {
    setLanguage(nextLang);
    if (status === 'recording' && !isDemoRunning && recognitionRef.current) {
      stopSpeechRecognition();
      window.setTimeout(() => {
        startSpeechRecognition(nextLang);
      }, 150);
    }
    const found = PRIMARY_LANGUAGES.find((l) => l.code === nextLang);
    onToast(`Switched speech language to ${found ? found.short : nextLang}`);
  }

  function drawWaveform(simulated = false) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    const bars = 42;
    const barGap = 4;
    const barWidth = Math.max(3, (width - barGap * (bars - 1)) / bars);

    let data: Uint8Array | null = null;
    if (!simulated && analyserRef.current) {
      data = new Uint8Array(analyserRef.current.frequencyBinCount);
      analyserRef.current.getByteFrequencyData(data);
    }

    const now = Date.now() / 160;
    for (let i = 0; i < bars; i++) {
      let amplitude = 0.08;
      if (data) {
        const bin = Math.floor((i / bars) * (data.length * 0.65));
        amplitude = Math.max(0.08, data[bin] / 255);
      } else if (simulated) {
        amplitude = Math.max(
          0.12,
          Math.abs(Math.sin(now + i * 0.45) * Math.cos(now * 0.6 + i * 0.18))
        );
      }
      const barH = Math.max(5, amplitude * (height - 12));
      const x = i * (barWidth + barGap);
      const y = (height - barH) / 2;

      ctx.fillStyle = activeSpeakerRef.current === 'agent' ? '#0d9488' : '#3b82f6';
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 3);
      ctx.fill();
    }

    animFrameRef.current = window.requestAnimationFrame(() => drawWaveform(simulated));
  }

  function stopWaveform() {
    if (animFrameRef.current !== null) {
      window.cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function appendSegment(text: string, speaker: SpeakerRole, confidence?: number) {
    const clean = text.trim();
    if (!clean) return;
    const flagged = detectFlaggedKeywords(clean, settings.alertKeywords);
    const seg: TranscriptSegment = {
      id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      speaker,
      text: clean,
      timestampSec: elapsedRef.current,
      confidence,
      flaggedKeywords: flagged,
    };
    setSegments((prev) => [...prev, seg]);
    if (settings.autoSwitchSpeakerOnPause) {
      setActiveSpeaker((prev) => (prev === 'agent' ? 'customer' : 'agent'));
    }
  }

  function startSpeechRecognition(langOverride?: string) {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicWarning(
        'Live Speech-to-Text API is unavailable in this browser (use Chrome on Android/Desktop or Safari iOS). Audio recording & manual notes still work, or try the Hindi/Bengali Demo.'
      );
      return;
    }

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    const requestedLang = langOverride || language;
    // Web Speech API requires an explicit locale; use hi-IN for live preview when in 'auto' mode,
    // and run full auto-language AI transcription on the recorded audio on save when AI is configured.
    recognition.lang = requestedLang === 'auto' ? 'hi-IN' : requestedLang;

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) {
          appendSegment(transcript, activeSpeakerRef.current, result[0]?.confidence);
        } else {
          interim += transcript;
        }
      }
      setInterimText(interim);
    };

    recognition.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setMicWarning('Microphone permission denied. Please allow mic access in browser settings.');
        shouldKeepListeningRef.current = false;
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setMicWarning(`Speech recognition notice: ${ev.error}`);
      }
    };

    recognition.onend = () => {
      setInterimText('');
      if (shouldKeepListeningRef.current) {
        try {
          recognition.start();
        } catch {
          // ignore
        }
      }
    };

    recognitionRef.current = recognition;
    shouldKeepListeningRef.current = true;
    try {
      recognition.start();
    } catch {
      // ignore
    }
  }

  function stopSpeechRecognition() {
    shouldKeepListeningRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setInterimText('');
  }

  async function startRecording() {
    setMicWarning(null);
    if (isDemoRunning) stopDemoSimulation();

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        mediaStreamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          source.connect(analyser);
          audioContextRef.current = ctx;
          analyserRef.current = analyser;
          drawWaveform(false);
        }

        if (typeof MediaRecorder !== 'undefined') {
          const mimeCandidates = [
            'audio/webm;codecs=opus',
            'audio/webm',
            'audio/mp4',
            'audio/ogg',
          ];
          const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
          const recorder = chosenMime
            ? new MediaRecorder(stream, { mimeType: chosenMime })
            : new MediaRecorder(stream);

          audioChunksRef.current = [];
          recorder.ondataavailable = (e) => {
            if (e.data.size > 0) audioChunksRef.current.push(e.data);
          };
          recorder.start(1000);
          mediaRecorderRef.current = recorder;
        }
      } else {
        setMicWarning('Microphone capture API unavailable (HTTPS required on mobile devices).');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to access microphone';
      setMicWarning(`Mic error: ${msg}. You can still add lines manually or run a Hindi/Bengali Demo.`);
      drawWaveform(true);
    }

    startSpeechRecognition();
    setStatus('recording');
    onToast(`Live transcription started (${language})`);
  }

  function pauseRecording() {
    stopSpeechRecognition();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.pause();
      } catch {
        // ignore
      }
    }
    stopWaveform();
    setStatus('paused');
  }

  function resumeRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      try {
        mediaRecorderRef.current.resume();
      } catch {
        // ignore
      }
    }
    startSpeechRecognition();
    drawWaveform(!analyserRef.current);
    setStatus('recording');
  }

  function stopAllEngines(): Promise<Blob | null> {
    stopSpeechRecognition();
    stopWaveform();

    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current;
      const cleanupStream = () => {
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        if (audioContextRef.current) {
          audioContextRef.current.close().catch(() => {});
          audioContextRef.current = null;
          analyserRef.current = null;
        }
        mediaRecorderRef.current = null;
      };

      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = () => {
          const mime = recorder.mimeType || 'audio/webm';
          const blob =
            audioChunksRef.current.length > 0
              ? new Blob(audioChunksRef.current, { type: mime })
              : null;
          audioChunksRef.current = [];
          cleanupStream();
          resolve(blob);
        };
        try {
          recorder.stop();
        } catch {
          cleanupStream();
          resolve(null);
        }
      } else {
        cleanupStream();
        resolve(null);
      }
    });
  }

  async function finishAndSaveCall() {
    if (isDemoRunning) stopDemoSimulation();
    const audioBlob = await stopAllEngines();
    setStatus('idle');

    if (segments.length === 0 && !audioBlob) {
      onToast('No transcript or audio captured yet.');
      return;
    }

    const callId = `ps-call-${Date.now()}`;
    let hasAudio = false;
    if (audioBlob && audioBlob.size > 0) {
      await saveAudioBlob(callId, audioBlob);
      hasAudio = true;
    }

    let finalSegments = segments;
    let finalInsights = analyzeCallLocally(segments, settings);
    let finalLanguage = language === 'auto' ? 'hi-IN' : language;

    const aiReady =
      (settings.provider === 'gemini' && Boolean(settings.geminiApiKey.trim())) ||
      (settings.provider === 'openai' && Boolean(settings.openaiApiKey.trim())) ||
      (settings.provider === 'deepgram' && Boolean(settings.deepgramApiKey.trim()));

    if (audioBlob && audioBlob.size > 0 && aiReady && language === 'auto') {
      try {
        onToast('Auto-detecting Hindi/Bengali & transcribing with AI…');
        const audioFile = new File([audioBlob], `${callId}.webm`, {
          type: audioBlob.type || 'audio/webm',
        });
        const aiResult = await transcribeAudioFile(audioFile, 'auto', settings);
        if (aiResult.segments.length > 0) {
          finalSegments = aiResult.segments;
          finalInsights = aiResult.insights;
        }
        if (aiResult.detectedLanguage) {
          finalLanguage = aiResult.detectedLanguage;
        }
      } catch (err) {
        console.warn('Auto AI post-transcription skipped:', err);
      }
    }

    const defaultTitle = callerName.trim()
      ? `${queue} — ${callerName.trim()}`
      : `${queue} (${finalLanguage === 'bn-IN' ? 'বাংলা' : finalLanguage === 'hi-IN' ? 'हिन्दी' : 'EN'})`;

    const disposition =
      queue === 'OPD Camp'
        ? 'OPD Camp Booked'
        : queue === 'Clinic Referral'
        ? 'Clinic Referred'
        : finalInsights.sentiment === 'positive'
        ? 'Counselling Done'
        : 'Follow-up Scheduled';

    const record: CallRecord = {
      id: callId,
      title: defaultTitle,
      createdAt: new Date().toISOString(),
      durationSec: Math.max(elapsedSec, finalSegments.length * 8),
      language: finalLanguage,
      direction,
      queue,
      disposition,
      agentName: settings.agentName || 'Counsellor',
      callerName: callerName.trim() || 'Parivar Saathi Caller',
      callerPhone: callerPhone.trim(),
      callerCity: callerCity.trim(),
      ticketId: ticketId.trim() || `PS-${String(Date.now()).slice(-4)}`,
      tags: Array.from(
        new Set([
          finalLanguage === 'bn-IN' ? 'Bengali' : finalLanguage === 'hi-IN' ? 'Hindi' : finalLanguage,
          queue,
          ...finalInsights.detectedKeywords.slice(0, 2),
        ])
      ),
      source: 'live',
      hasAudio,
      audioMimeType: audioBlob?.type,
      segments: finalSegments,
      insights: finalInsights,
      notes: '',
    };

    onCallSaved(record);
    setSegments([]);
    setElapsedSec(0);
    setCallerName('');
    setCallerPhone('');
    setCallerCity('');
    setTicketId('');
    setMicWarning(null);
  }

  function startDemoSimulation(demoLang: 'hi-IN' | 'bn-IN') {
    const preset = DEMO_SCRIPTS[demoLang];
    setMicWarning(null);
    setSegments([]);
    setElapsedSec(0);
    setLanguage(demoLang);
    setCallerName(preset.callerName);
    setCallerPhone(preset.callerPhone);
    setCallerCity(preset.callerCity);
    setTicketId(preset.ticketId);
    setQueue(preset.queue);
    setStatus('recording');
    setIsDemoRunning(true);
    drawWaveform(true);
    onToast(
      demoLang === 'bn-IN'
        ? 'Simulating Bengali Parivar Saathi call...'
        : 'Simulating Hindi Parivar Saathi call...'
    );

    let step = 0;
    const runNext = () => {
      if (step >= preset.lines.length) {
        setIsDemoRunning(false);
        stopWaveform();
        setStatus('paused');
        onToast('Demo finished — tap "End & Save" to view QA report!');
        return;
      }
      const line = preset.lines[step];
      setActiveSpeaker(line.speaker);
      activeSpeakerRef.current = line.speaker;

      const words = line.text.split(' ');
      setInterimText(words.slice(0, Math.min(6, words.length)).join(' ') + '…');
      demoTimerRef.current = window.setTimeout(() => {
        setInterimText('');
        appendSegment(line.text, line.speaker, 0.96);
        step += 1;
        demoTimerRef.current = window.setTimeout(runNext, 1650);
      }, 900);
    };

    demoTimerRef.current = window.setTimeout(runNext, 500);
  }

  function stopDemoSimulation() {
    if (demoTimerRef.current) {
      window.clearTimeout(demoTimerRef.current);
      demoTimerRef.current = null;
    }
    setIsDemoRunning(false);
    setInterimText('');
  }

  function handleAddManualTurn(e: React.FormEvent) {
    e.preventDefault();
    if (!manualInput.trim()) return;
    appendSegment(manualInput, activeSpeaker);
    setManualInput('');
  }

  function toggleSegmentSpeaker(id: string) {
    setSegments((prev) =>
      prev.map((seg) =>
        seg.id === id
          ? { ...seg, speaker: seg.speaker === 'agent' ? 'customer' : 'agent' }
          : seg
      )
    );
  }

  return (
    <>
      {/* Collapsible Caller Intake Strip */}
      <div className="card" style={{ padding: '11px 14px' }}>
        <button
          type="button"
          onClick={() => setMetaOpen((v) => !v)}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <span className="badge badge-primary">{queue}</span>
            <span className="badge badge-muted">
              {direction === 'inbound' ? (
                <PhoneIncoming size={11} />
              ) : (
                <PhoneOutgoing size={11} />
              )}
              {direction === 'inbound' ? 'Inbound' : 'Outbound'}
            </span>
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              {callerName.trim() || 'Add Caller / City / Case ID'}
            </span>
            {callerCity.trim() && (
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <MapPin size={11} /> {callerCity}
              </span>
            )}
          </div>
          {metaOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {metaOpen && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="field-grid">
              <div className="field">
                <label>Caller / Patient Name</label>
                <input
                  className="input"
                  placeholder="e.g. Moumita Das"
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
                  placeholder="Kolkata, Patna, Howrah…"
                  value={callerCity}
                  onChange={(e) => setCallerCity(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Case / Lead ID</label>
                <input
                  className="input"
                  placeholder="PS-WB-408"
                  value={ticketId}
                  onChange={(e) => setTicketId(e.target.value)}
                />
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
            <div className="field">
              <label>All Supported Languages</label>
              <select
                className="select"
                value={language}
                onChange={(e) => switchLanguageLive(e.target.value)}
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Hero Recorder & Instant Hindi / Bengali Switcher */}
      <div className="recorder-hero">
        {/* Instant Primary Language Switcher (Hindi / Bengali / English) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Languages size={15} color="var(--accent)" />
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)' }}>
              CALL LANGUAGE
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {PRIMARY_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                className={`chip ${language === lang.code ? 'active' : ''}`}
                style={{ padding: '5px 11px', fontSize: 12 }}
                onClick={() => switchLanguageLive(lang.code)}
              >
                {lang.short}
              </button>
            ))}
          </div>
        </div>

        <div className="recorder-top-row">
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
              {status === 'recording'
                ? isDemoRunning
                  ? 'SIMULATING PARIVAR SAATHI CALL'
                  : 'LIVE TRANSCRIPTION ACTIVE'
                : status === 'paused'
                ? 'CALL PAUSED'
                : 'READY FOR NEXT CALLER'}
            </div>
            <div className="timer-display">{formatDuration(elapsedSec)}</div>
          </div>

          {status === 'idle' && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => startDemoSimulation('bn-IN')}
                title="Preview Bengali Parivar Saathi call"
              >
                <Wand2 size={13} />
                বাংলা Demo
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => startDemoSimulation('hi-IN')}
                title="Preview Hindi Parivar Saathi call"
              >
                <Wand2 size={13} />
                हिन्दी Demo
              </button>
            </div>
          )}
        </div>

        <canvas
          ref={canvasRef}
          width={640}
          height={54}
          className="waveform-canvas"
          aria-label="Live audio waveform"
        />

        {/* One-tap Counsellor / Caller Switcher */}
        <div className="speaker-toggle" role="group" aria-label="Active Speaker">
          <button
            type="button"
            className={`speaker-btn ${activeSpeaker === 'agent' ? 'active-agent' : ''}`}
            onClick={() => setActiveSpeaker('agent')}
          >
            <Headphones size={16} />
            Counsellor
          </button>
          <button
            type="button"
            className={`speaker-btn ${activeSpeaker === 'customer' ? 'active-customer' : ''}`}
            onClick={() => setActiveSpeaker('customer')}
          >
            <User size={16} />
            Caller
          </button>
        </div>

        {/* Primary Action Controls */}
        {status === 'idle' ? (
          <button type="button" className="btn btn-primary" onClick={startRecording}>
            <Mic size={18} />
            Start Live{' '}
            {language === 'auto'
              ? 'Auto (हिन्दी/বাংলা)'
              : language === 'bn-IN'
              ? 'বাংলা'
              : language === 'hi-IN'
              ? 'हिन्दी'
              : ''}{' '}
            Call Transcription
          </button>
        ) : (
          <div className="record-controls">
            {status === 'recording' ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  if (isDemoRunning) stopDemoSimulation();
                  pauseRecording();
                }}
              >
                <Pause size={17} />
                Pause
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={resumeRecording}>
                <Play size={17} />
                Resume
              </button>
            )}

            <button type="button" className="btn btn-danger" onClick={finishAndSaveCall}>
              <Square size={16} />
              End & Save Call
            </button>
          </div>
        )}
      </div>

      {/* Live Sensitive Topic / Alert Strip */}
      {liveAlerts.length > 0 && (
        <div className="alert-banner">
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <strong>Sensitive / Alert Term:</strong>
          {liveAlerts.map((kw) => (
            <span key={kw} className="badge badge-danger">
              {kw}
            </span>
          ))}
        </div>
      )}

      {settings.requiredPhrases.length > 0 && (
        <div className="chip-row" aria-label="Live script compliance">
          {complianceProgress.map((item) => (
            <span
              key={item.phrase}
              className={`badge ${item.done ? 'badge-success' : 'badge-muted'}`}
            >
              <CheckCircle2 size={12} />
              {item.phrase}
            </span>
          ))}
        </div>
      )}

      {micWarning && (
        <div className="error-banner">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{micWarning}</span>
        </div>
      )}

      {!speechSupported && !micWarning && (
        <div className="info-banner">
          <Sparkles size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            Tip: Use Chrome (Android/Desktop) or Safari (iOS) for instant built-in Hindi & Bengali
            live speech recognition, or upload recorded calls in the <strong>Upload</strong> tab.
          </span>
        </div>
      )}

      {/* Live Transcript Feed */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div className="card-title">
            Live Transcript
            <span className="badge badge-muted">{segments.length} turns</span>
          </div>
          {segments.length > 0 && (
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Tap speaker pill to flip
            </span>
          )}
        </div>

        <div className="transcript-feed">
          {segments.length === 0 && !interimText ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <Mic size={28} style={{ opacity: 0.45 }} />
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Ready for Parivar Saathi Call</div>
              <div style={{ fontSize: 12.5, maxWidth: 340 }}>
                Select <strong>हिन्दी</strong> or <strong>বাংলা</strong> above, tap{' '}
                <strong>Start Live Call Transcription</strong>, and toggle{' '}
                <strong>Counsellor / Caller</strong> as speakers alternate — or try{' '}
                <strong>বাংলা Demo</strong> / <strong>हिन्दी Demo</strong>.
              </div>
            </div>
          ) : (
            <>
              {segments.map((seg) => (
                <div key={seg.id} className={`bubble-wrap ${seg.speaker}`}>
                  <div className="bubble">
                    <div className="bubble-meta">
                      <button
                        type="button"
                        className="speaker-pill-btn"
                        onClick={() => toggleSegmentSpeaker(seg.id)}
                        title="Tap to switch Counsellor / Caller"
                      >
                        {seg.speaker === 'agent' ? 'Counsellor' : 'Caller'} ⇄
                      </button>
                      <span>{formatDuration(seg.timestampSec)}</span>
                    </div>
                    <div>{seg.text}</div>
                    {seg.flaggedKeywords && seg.flaggedKeywords.length > 0 && (
                      <div className="bubble-flags">
                        {seg.flaggedKeywords.map((kw) => (
                          <span key={kw} className="badge badge-warning">
                            ⚑ {kw}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {interimText && (
                <div className={`bubble-wrap ${activeSpeaker}`}>
                  <div className="bubble interim">
                    <div className="bubble-meta">
                      <span className="speaker-pill-btn">
                        {activeSpeaker === 'agent' ? 'Counsellor' : 'Caller'} (listening…)
                      </span>
                    </div>
                    <div>{interimText}</div>
                  </div>
                </div>
              )}
              <div ref={feedEndRef} />
            </>
          )}
        </div>

        {/* Manual / Fallback Quick-Add Turn */}
        <form onSubmit={handleAddManualTurn} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder={`Add ${activeSpeaker === 'agent' ? 'Counsellor' : 'Caller'} line (Hindi / Bengali / English)…`}
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary" aria-label="Add transcript turn">
            <Plus size={17} />
          </button>
        </form>
      </div>
    </>
  );
};
