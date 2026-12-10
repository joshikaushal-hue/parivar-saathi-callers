import {
  AppSettings,
  CallInsights,
  QACheckItem,
  SentimentLabel,
  TranscriptSegment,
} from '../types';

const POSITIVE_WORDS = [
  'thank',
  'thanks',
  'helpful',
  'relief',
  'relieved',
  'good',
  'great',
  'happy',
  'book',
  'confirmed',
  'dhanyawad',
  'dhanyavaad',
  'shukriya',
  'theek hai',
  'achha',
  'accha',
  'bhalo',
  'dhonnobad',
  'धन्यवाद',
  'अच्छा',
  'ठीक है',
  'ধন্যবাদ',
  'ভালো',
  'ঠিক আছে',
  'খুশি',
];

const NEGATIVE_WORDS = [
  'worried',
  'scared',
  'anxious',
  'stress',
  'stressed',
  'frustrated',
  'expensive',
  'cost',
  'kharch',
  'pareshan',
  'chinta',
  'tension',
  'confused',
  'problem',
  'delay',
  'pain',
  'miscarriage',
  'taka',
  'bhabna',
  'chintito',
  'somossa',
  'परेशान',
  'चिंता',
  'खर्च',
  'दिक्कत',
  'চিন্তা',
  'খরচ',
  'সমস্যা',
  'টাকা',
];

const ESCALATION_WORDS = [
  'scam',
  'fake',
  'cheat',
  'fraud',
  'complaint',
  'supervisor',
  'manager',
  'cancel',
  'never call',
  'dhoka',
  'thagi',
  'प्रॉब्लम',
  'शिकायत',
  'প্রতারণা',
  'অভিযোগ',
];

const EMPATHY_PHRASES = [
  'understand',
  'completely understand',
  'don\'t worry',
  'do not worry',
  'here for you',
  'step by step',
  'safe space',
  'chinta mat',
  'fikar mat',
  'samajh',
  'saath hain',
  'chinta korben na',
  'bujhte parchi',
  'bujhchi',
  'apnar pashe',
  'चिंता मत',
  'समझ',
  'साथ हैं',
  'চিন্তা করবেন না',
  'বুঝতে পারছি',
  'পাশে আছি',
];

const NEXT_STEP_PHRASES = [
  'opd',
  'camp',
  'clinic',
  'doctor',
  'specialist',
  'whatsapp',
  'appointment',
  'slot',
  'referral',
  'report',
  'schedule',
  'follow up',
  'follow-up',
  'कैंप',
  'डॉक्टर',
  'क्लीनिक',
  'व्हाट्सएप',
  'अपॉइंटमेंट',
  'ক্যাম্প',
  'ডাক্তার',
  'ক্লিনিক',
  'হোয়াটসঅ্যাপ',
  'অ্যাপয়েন্টমেন্ট',
];

const GREETING_PHRASES = [
  'parivar saathi',
  'namaste',
  'namaskar',
  'nomoshkar',
  'good morning',
  'good afternoon',
  'good evening',
  'hello',
  'welcome',
  'परिवार साथी',
  'नमस्ते',
  'नमस्कार',
  'পরিবার সাথী',
  'নমস্কার',
];

const PRIVACY_FREE_PHRASES = [
  'confidential',
  'private',
  'privacy',
  'free',
  'no charge',
  'recorded',
  'gupt',
  'nishulk',
  'muft',
  'bina kisi shulk',
  'gopon',
  'binamulye',
  'গোপন',
  'বিনামূল্যে',
  'নিঃশুল্ক',
  'निशुल्क',
  'गोपनीय',
  'मुफ्त',
];

const FALSE_GUARANTEE_PHRASES = [
  '100% guarantee',
  '100 percent guarantee',
  'guaranteed pregnancy',
  'pakka guarantee',
  '100% success',
  'শতাংশ গ্যারান্টি',
  '100% गारंटी',
];

const CLOSING_PHRASES = [
  'anything else',
  'take care',
  'feel free',
  'whatsapp',
  'aur koi sawal',
  'kuch aur',
  'ar kono proshno',
  'bhalo thakben',
  'ধন্যবাদ',
  'ভালো থাকবেন',
  'और कोई सवाल',
  'अपना ख्याल',
];

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function detectFlaggedKeywords(text: string, alertKeywords: string[]): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const kw of alertKeywords) {
    const clean = kw.trim().toLowerCase();
    if (clean && lower.includes(clean)) {
      hits.push(kw.trim());
    }
  }
  return hits;
}

export function analyzeCallLocally(
  segments: TranscriptSegment[],
  settings: AppSettings
): CallInsights {
  if (segments.length === 0) {
    return {
      summary:
        'No transcript segments recorded yet. Start a live Hindi/Bengali call or upload a recording to generate counselling insights.',
      keyPoints: [],
      actionItems: [],
      sentiment: 'neutral',
      sentimentScore: 0,
      qaScore: 0,
      qaChecks: [],
      agentTalkPercent: 50,
      customerTalkPercent: 50,
      detectedKeywords: [],
      analyzedBy: 'local',
    };
  }

  const agentSegments = segments.filter((s) => s.speaker === 'agent');
  const customerSegments = segments.filter((s) => s.speaker === 'customer');

  const agentWords = agentSegments.reduce(
    (sum, s) => sum + s.text.trim().split(/\s+/).filter(Boolean).length,
    0
  );
  const customerWords = customerSegments.reduce(
    (sum, s) => sum + s.text.trim().split(/\s+/).filter(Boolean).length,
    0
  );
  const totalWords = Math.max(1, agentWords + customerWords);
  const agentTalkPercent = Math.round((agentWords / totalWords) * 100);
  const customerTalkPercent = 100 - agentTalkPercent;

  const fullText = segments.map((s) => s.text).join(' ').toLowerCase();
  const agentText = agentSegments.map((s) => s.text).join(' ').toLowerCase();
  const customerText = customerSegments.map((s) => s.text).join(' ').toLowerCase();

  // Keyword detection
  const keywordSet = new Set<string>();
  for (const seg of segments) {
    for (const kw of detectFlaggedKeywords(seg.text, settings.alertKeywords)) {
      keywordSet.add(kw);
    }
  }
  const detectedKeywords = Array.from(keywordSet);

  // Sentiment scoring
  let posHits = 0;
  let negHits = 0;
  let escHits = 0;

  for (const w of POSITIVE_WORDS) {
    if (customerText.includes(w)) posHits += 2;
    else if (fullText.includes(w)) posHits += 1;
  }
  for (const w of NEGATIVE_WORDS) {
    if (customerText.includes(w)) negHits += 2;
    else if (fullText.includes(w)) negHits += 1;
  }
  for (const w of ESCALATION_WORDS) {
    if (customerText.includes(w)) escHits += 1;
  }

  const lastCustomerSeg = customerSegments[customerSegments.length - 1]?.text.toLowerCase() || '';
  const endedPositive = POSITIVE_WORDS.some((w) => lastCustomerSeg.includes(w));
  if (endedPositive) posHits += 3;

  const rawScore = Math.max(-100, Math.min(100, (posHits - negHits - escHits * 2) * 11));
  let sentiment: SentimentLabel = 'neutral';
  if (escHits >= 1 && !endedPositive) {
    sentiment = 'escalation';
  } else if (rawScore >= 16) {
    sentiment = 'positive';
  } else if (rawScore <= -16) {
    sentiment = 'negative';
  }

  // Parivar Saathi 6-point Counselling QA checks
  const firstAgentText = agentSegments.slice(0, 2).map((s) => s.text).join(' ').toLowerCase();
  const lastAgentText = agentSegments.slice(-2).map((s) => s.text).join(' ').toLowerCase();

  const hasGreeting = GREETING_PHRASES.some((p) => firstAgentText.includes(p));
  const hasPrivacyAssurance =
    PRIVACY_FREE_PHRASES.some((p) => agentText.includes(p)) ||
    settings.requiredPhrases.some((p) => agentText.includes(p.toLowerCase()));
  const hasEmpathy = EMPATHY_PHRASES.some((p) => agentText.includes(p));
  const noFalseGuarantee = !FALSE_GUARANTEE_PHRASES.some((p) => agentText.includes(p));
  const hasNextStep = NEXT_STEP_PHRASES.some((p) => agentText.includes(p));
  const hasClosing =
    CLOSING_PHRASES.some((p) => lastAgentText.includes(p)) ||
    (agentTalkPercent >= 25 && agentTalkPercent <= 75);

  const qaChecks: QACheckItem[] = [
    {
      id: 'greeting',
      label: 'Warm Parivar Saathi Greeting',
      passed: hasGreeting,
      detail: hasGreeting
        ? 'Counsellor opened warmly (Namaste/Nomoshkar & Parivar Saathi intro).'
        : 'Add a warm Hindi/Bengali opening mentioning Parivar Saathi.',
    },
    {
      id: 'privacy',
      label: 'Privacy & Free Counselling Assurance',
      passed: hasPrivacyAssurance,
      detail: hasPrivacyAssurance
        ? 'Reassured caller that counselling is free/confidential.'
        : 'Mention that Parivar Saathi counselling is confidential & free.',
    },
    {
      id: 'empathy',
      label: 'Compassionate Empathy',
      passed: hasEmpathy,
      detail: hasEmpathy
        ? 'Counsellor used warm, reassuring language.'
        : 'Consider acknowledging caller emotions more explicitly.',
    },
    {
      id: 'ethics',
      label: 'Ethical Medical Guidance',
      passed: noFalseGuarantee,
      detail: noFalseGuarantee
        ? 'No improper 100% medical guarantee claims detected.'
        : 'Warning: avoid promising 100% medical success guarantees.',
    },
    {
      id: 'next_step',
      label: 'Clear Next Step (OPD / Clinic / WhatsApp)',
      passed: hasNextStep,
      detail: hasNextStep
        ? 'Communicated OPD camp, clinic referral, doctor consult, or WhatsApp details.'
        : 'Specify a clear next step (OPD camp slot, referral, or WhatsApp guide).',
    },
    {
      id: 'closing',
      label: 'Supportive Closing & Listening Balance',
      passed: hasClosing,
      detail: `Counsellor spoke ${agentTalkPercent}% vs. Caller ${customerTalkPercent}%.`,
    },
  ];

  const passedCount = qaChecks.filter((c) => c.passed).length;
  const qaScore = Math.round((passedCount / qaChecks.length) * 100);

  // Extract Action Items (English, Hinglish, Banglish, Hindi, Bengali)
  const actionPatterns = [
    /(?:i(?:'ll| will)|we(?:'ll| will)|let me|send|book|share|whatsapp|schedule|refer)\s+([^.!?\n।]{8,95})/gi,
    /(?:व्हाट्सएप|कैंप|अपॉइंटमेंट|डॉक्टर|क्लीनिक|भेज)[^।!?\n]{4,75}/g,
    /(?:হোয়াটসঅ্যাপ|ক্যাম্প|অ্যাপয়েন্টমেন্ট|ডাক্তার|ক্লিনিক|পাঠিয়ে)[^।!?\n]{4,75}/g,
  ];
  const actionTextSet = new Set<string>();
  for (const seg of agentSegments) {
    for (const pattern of actionPatterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(seg.text)) !== null) {
        const cleaned = match[0].trim().replace(/^[,.\s]+|[,.\s]+$/g, '');
        if (cleaned.length >= 12 && cleaned.length <= 125) {
          const formatted = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
          actionTextSet.add(formatted);
        }
        if (actionTextSet.size >= 4) break;
      }
      if (actionTextSet.size >= 4) break;
    }
  }

  const actionItems = Array.from(actionTextSet).map((text, idx) => ({
    id: `act-${idx + 1}`,
    text,
    done: false,
  }));

  const firstCallerConcern =
    customerSegments.find((s) => s.text.trim().length > 16)?.text ||
    customerSegments[0]?.text ||
    segments[0].text;
  const finalCounsellorNote =
    agentSegments[agentSegments.length - 1]?.text || segments[segments.length - 1].text;

  const summary = `Parivar Saathi call (${segments.length} turns • ${agentTalkPercent}% counsellor / ${customerTalkPercent}% caller). Caller shared: "${truncate(
    firstCallerConcern,
    115
  )}" Counsellor guided: "${truncate(finalCounsellorNote, 115)}"`;

  const keyPoints: string[] = [];
  if (firstCallerConcern) {
    keyPoints.push(`Caller concern: ${truncate(firstCallerConcern, 120)}`);
  }
  if (detectedKeywords.length > 0) {
    keyPoints.push(`Flagged topics / concerns: ${detectedKeywords.join(', ')}`);
  }
  if (endedPositive && negHits > 0) {
    keyPoints.push('Caller anxiety eased by the end of the call (reassuring counselling).');
  } else if (sentiment === 'escalation') {
    keyPoints.push('Trust concern or escalation detected — senior counsellor follow-up advised.');
  }
  keyPoints.push(
    `Counselling QA checklist passed ${passedCount} of ${qaChecks.length} checks (${qaScore}%).`
  );

  return {
    summary,
    keyPoints,
    actionItems,
    sentiment,
    sentimentScore: rawScore,
    qaScore,
    qaChecks,
    agentTalkPercent,
    customerTalkPercent,
    detectedKeywords,
    analyzedBy: 'local',
  };
}

function truncate(str: string, max: number): string {
  const clean = str.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trim()}…`;
}
