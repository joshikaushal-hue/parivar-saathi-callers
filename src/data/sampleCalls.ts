import { CallRecord, DEFAULT_SETTINGS, TranscriptSegment } from '../types';
import { analyzeCallLocally, detectFlaggedKeywords } from '../utils/qaAnalyzer';

function enrichSegments(
  raw: Array<{ speaker: 'agent' | 'customer'; timestampSec: number; text: string }>
): TranscriptSegment[] {
  return raw.map((item, idx) => ({
    id: `ps-sample-seg-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    speaker: item.speaker,
    timestampSec: item.timestampSec,
    text: item.text,
    flaggedKeywords: detectFlaggedKeywords(item.text, DEFAULT_SETTINGS.alertKeywords),
  }));
}

export function createSampleCalls(): CallRecord[] {
  const now = Date.now();

  const bengaliCall = enrichSegments([
    {
      speaker: 'agent',
      timestampSec: 0,
      text: 'নমস্কার! পরিবার সাথী (Parivar Saathi) থেকে আমি রিতু বলছি। আমাদের এই ফ্রি কাউন্সেলিং সম্পূর্ণ গোপনীয় (confidential)। বলুন, কীভাবে সাহায্য করতে পারি?',
    },
    {
      speaker: 'customer',
      timestampSec: 12,
      text: 'নমস্কার দিদি, আমরা হাওড়া থেকে বলছি। প্রায় ৪ বছর ধরে চেষ্টা করছি কিন্তু কনসিভ হচ্ছে না। IVF-এর খরচ (taka) নিয়ে খুব চিন্তায় আছি।',
    },
    {
      speaker: 'agent',
      timestampSec: 25,
      text: 'আমি আপনার চিন্তা বুঝতে পারছি, একদম চিন্তা করবেন না। সবার জন্য IVF দরকার হয় না—ডাক্তার রিপোর্ট দেখে সাধারণ ওষুধ বা IUI দিয়েও শুরু করতে পারেন।',
    },
    {
      speaker: 'customer',
      timestampSec: 41,
      text: 'তাহলে কি কলকাতা বা হাওড়ার কাছে আপনাদের কোনো ফ্রি OPD ক্যাম্প আছে যেখানে আমরা দুজনে গিয়ে রিপোর্ট দেখাতে পারি?',
    },
    {
      speaker: 'agent',
      timestampSec: 54,
      text: 'হ্যাঁ, এই রবিবার সকাল ১০টায় হাওড়া ময়দানের কাছে আমাদের ফ্রি OPD ক্যাম্প আছে। আমি আপনার নাম বুক করে হোয়াটসঅ্যাপে লোকেশন ও টোকেন নম্বর পাঠিয়ে দিচ্ছি।',
    },
    {
      speaker: 'customer',
      timestampSec: 72,
      text: 'অনেক ধন্যবাদ দিদি, কথা বলে মনটা অনেক হালকা হলো।',
    },
    {
      speaker: 'agent',
      timestampSec: 81,
      text: 'ধন্যবাদ! আর কোনো প্রশ্ন থাকলে নির্দ্বিধায় হোয়াটসঅ্যাপে জানাবেন। ভালো থাকবেন।',
    },
  ]);

  const hindiCall = enrichSegments([
    {
      speaker: 'agent',
      timestampSec: 0,
      text: 'नमस्ते! परिवार साथी (Parivar Saathi) से मैं रितु बोल रही हूँ। यह बिल्कुल free counselling है और आपकी जानकारी पूरी तरह confidential रहती है। बताइए मैं आपकी क्या सहायता कर सकती हूँ?',
    },
    {
      speaker: 'customer',
      timestampSec: 13,
      text: 'नमस्ते मैडम, मैं पटना से पूजा बोल रही हूँ। पिछले 3 साल से हम ट्राई कर रहे हैं, और पहले दो बार अलग-अलग क्लीनिक में बहुत खर्च हो गया लेकिन सही जानकारी नहीं मिली।',
    },
    {
      speaker: 'agent',
      timestampSec: 28,
      text: 'मैं आपकी परेशानी पूरी तरह समझ सकती हूँ पूजा जी, आप चिंता मत कीजिए। परिवार साथी में हम बिना किसी दबाव के आपकी पुरानी रिपोर्ट्स समझकर ethical और verified fertility clinic का referral देते हैं।',
    },
    {
      speaker: 'customer',
      timestampSec: 45,
      text: 'क्या आप मुझे पटना में किसी भरोसेमंद लेडी डॉक्टर से मिलवा सकती हैं? मेरे पास पिछले महीने की AMH और अल्ट्रासाउंड रिपोर्ट है।',
    },
    {
      speaker: 'agent',
      timestampSec: 59,
      text: 'जी बिल्कुल! आप व्हाट्सएप पर अपनी रिपोर्ट्स भेज दीजिए, मैं आज ही हमारे पटना के verified specialist clinic में आपकी अपॉइंटमेंट और फीस की पूरी जानकारी शेयर कर दूँगी।',
    },
    {
      speaker: 'customer',
      timestampSec: 76,
      text: 'बहुत धन्यवाद मैडम, मैं अभी रिपोर्ट्स व्हाट्सएप कर रही हूँ।',
    },
    {
      speaker: 'agent',
      timestampSec: 84,
      text: 'धन्यवाद पूजा जी! और कोई सवाल हो तो कभी भी कॉल कीजिएगा। अपना ख्याल रखिए।',
    },
  ]);

  const siliguriFollowup = enrichSegments([
    {
      speaker: 'agent',
      timestampSec: 0,
      text: 'Nomoshkar! Parivar Saathi theke Ritu bolchi. Aapni last Sunday Siliguri OPD camp-e esechilen, tai follow-up call korlam—apnar experience kemon chilo?',
    },
    {
      speaker: 'customer',
      timestampSec: 12,
      text: 'Nomoshkar didi, doctor khub bhalo bhabe sob bujhiye diyechen. Uni husband-er ekta test ar amar hormone blood test korte bolechen, kintu cost niye ektu confusion ache.',
    },
    {
      speaker: 'agent',
      timestampSec: 27,
      text: 'Chinta korben na, ami bujhte parchi. Ami ekhoni apnar WhatsApp-e amader partner diagnostic lab-er transparent rate list pathiye dichi jate kono hidden charge na thake.',
    },
    {
      speaker: 'customer',
      timestampSec: 44,
      text: 'Accha didi, report ele ki ami abar apnader free counselling-e kotha bolte parbo?',
    },
    {
      speaker: 'agent',
      timestampSec: 53,
      text: 'Ekdom! Report ashlei WhatsApp-e share korben, amra next step guide korbo. Bhalo thakben!',
    },
  ]);

  return [
    {
      id: 'call-sample-bn-1',
      title: 'OPD Camp Inquiry — Suman & Moumita Das (বাংলা)',
      createdAt: new Date(now - 1000 * 60 * 28).toISOString(),
      durationSec: 89,
      language: 'bn-IN',
      direction: 'inbound',
      queue: 'OPD Camp',
      disposition: 'OPD Camp Booked',
      agentName: 'Ritu Sen',
      callerName: 'Suman & Moumita Das',
      callerPhone: '+91 98301 55210',
      callerCity: 'Howrah, West Bengal',
      ticketId: 'PS-WB-408',
      tags: ['Bengali', 'OPD Camp', 'Howrah'],
      source: 'sample',
      hasAudio: false,
      segments: bengaliCall,
      insights: analyzeCallLocally(bengaliCall, DEFAULT_SETTINGS),
      notes: 'Booked Sunday 10 AM Howrah Maidan free OPD camp. Sent WhatsApp location pin.',
    },
    {
      id: 'call-sample-hi-2',
      title: 'Fertility Clinic Referral — Pooja Devi (हिन्दी)',
      createdAt: new Date(now - 1000 * 60 * 115).toISOString(),
      durationSec: 92,
      language: 'hi-IN',
      direction: 'inbound',
      queue: 'Clinic Referral',
      disposition: 'Clinic Referred',
      agentName: 'Ritu Sen',
      callerName: 'Pooja & Arvind Singh',
      callerPhone: '+91 94310 66219',
      callerCity: 'Patna, Bihar',
      ticketId: 'PS-BR-512',
      tags: ['Hindi', 'Clinic Referral', 'Patna'],
      source: 'sample',
      hasAudio: false,
      segments: hindiCall,
      insights: analyzeCallLocally(hindiCall, DEFAULT_SETTINGS),
      notes: 'Caller sharing AMH & ultrasound reports on WhatsApp. Prefers female specialist in Patna.',
    },
    {
      id: 'call-sample-bn-3',
      title: 'Post-OPD Follow-up — Debasish Roy (Banglish)',
      createdAt: new Date(now - 1000 * 60 * 260).toISOString(),
      durationSec: 61,
      language: 'bn-IN',
      direction: 'outbound',
      queue: 'Follow-up Care',
      disposition: 'WhatsApp Sent',
      agentName: 'Ritu Sen',
      callerName: 'Debasish & Soma Roy',
      callerPhone: '+91 97330 41892',
      callerCity: 'Siliguri, West Bengal',
      ticketId: 'PS-WB-389',
      tags: ['Bengali', 'Follow-up Care', 'Siliguri'],
      source: 'sample',
      hasAudio: false,
      segments: siliguriFollowup,
      insights: analyzeCallLocally(siliguriFollowup, DEFAULT_SETTINGS),
      notes: 'Shared transparent diagnostic lab rate card on WhatsApp. Follow up next Wednesday.',
    },
  ];
}
