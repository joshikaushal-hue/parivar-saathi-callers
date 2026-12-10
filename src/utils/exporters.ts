import { CallRecord } from '../types';
import { formatDuration } from './qaAnalyzer';

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  // On Android APK / mobile browsers, prefer native Share Sheet (WhatsApp, Drive, Save to Files)
  try {
    const file = new File([blob], filename, { type: mimeType });
    const nav = navigator as Navigator & {
      canShare?: (data: { files?: File[] }) => boolean;
      share?: (data: { files?: File[]; title?: string }) => Promise<void>;
    };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      nav.share({ files: [file], title: filename }).catch(() => {
        triggerAnchorDownload(blob, filename);
      });
      return;
    }
  } catch {
    // Fall through to standard download
  }
  triggerAnchorDownload(blob, filename);
}

function triggerAnchorDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeSlug(input: string): string {
  return (input || 'parivar-saathi-call')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
}

function escapeCsv(val: string | number | undefined): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildFormattedTranscriptText(call: CallRecord): string {
  const header = [
    `PARIVAR SAATHI CALL TRANSCRIPT — ${call.title}`,
    `================================================`,
    `Date:         ${new Date(call.createdAt).toLocaleString()}`,
    `Case / ID:    ${call.ticketId || 'N/A'}`,
    `Queue:        ${call.queue} (${call.direction.toUpperCase()})`,
    `Language:     ${call.language}`,
    `Counsellor:   ${call.agentName}`,
    `Caller:       ${call.callerName || 'Unknown'} (${call.callerPhone || 'No phone'})`,
    `City:         ${call.callerCity || 'Not specified'}`,
    `Duration:     ${formatDuration(call.durationSec)}`,
    `Disposition:  ${call.disposition}`,
    `QA Score:     ${call.insights.qaScore}% | Sentiment: ${call.insights.sentiment.toUpperCase()}`,
    ``,
    `SUMMARY`,
    `-------`,
    call.insights.summary,
    ``,
    `ACTION ITEMS`,
    `------------`,
    ...(call.insights.actionItems.length > 0
      ? call.insights.actionItems.map((a) => `[${a.done ? 'x' : ' '}] ${a.text}`)
      : ['None']),
    ``,
    `TRANSCRIPT`,
    `----------`,
  ];

  const body = call.segments.map(
    (s) =>
      `[${formatDuration(s.timestampSec)}] ${s.speaker === 'agent' ? 'COUNSELLOR' : 'CALLER'}: ${
        s.text
      }`
  );

  if (call.notes.trim()) {
    body.push('', 'COUNSELLOR NOTES', '----------------', call.notes.trim());
  }

  return [...header, ...body].join('\n');
}

export function exportCallAsTxt(call: CallRecord) {
  const text = buildFormattedTranscriptText(call);
  downloadFile(text, `${safeSlug(call.ticketId || call.title)}.txt`, 'text/plain;charset=utf-8');
}

export function exportCallAsCsv(call: CallRecord) {
  const rows = [
    ['Timestamp', 'Speaker', 'Text', 'Flagged Keywords'],
    ...call.segments.map((s) => [
      formatDuration(s.timestampSec),
      s.speaker === 'agent' ? 'COUNSELLOR' : 'CALLER',
      s.text,
      (s.flaggedKeywords || []).join('; '),
    ]),
  ];
  const csv = '\uFEFF' + rows.map((r) => r.map(escapeCsv).join(',')).join('\n');
  downloadFile(
    csv,
    `${safeSlug(call.ticketId || call.title)}-transcript.csv`,
    'text/csv;charset=utf-8'
  );
}

export function exportCallAsJson(call: CallRecord) {
  downloadFile(
    JSON.stringify(call, null, 2),
    `${safeSlug(call.ticketId || call.title)}.json`,
    'application/json;charset=utf-8'
  );
}

export function exportAllCallsSummaryCsv(calls: CallRecord[]) {
  const rows = [
    [
      'Call ID',
      'Date',
      'Case ID',
      'Title',
      'Language',
      'Queue',
      'Direction',
      'Counsellor',
      'Caller',
      'Phone / WhatsApp',
      'City / District',
      'Duration',
      'Disposition',
      'Sentiment',
      'QA Score',
      'Counsellor Talk %',
      'Flagged Keywords',
      'Summary',
    ],
    ...calls.map((c) => [
      c.id,
      new Date(c.createdAt).toISOString(),
      c.ticketId,
      c.title,
      c.language,
      c.queue,
      c.direction,
      c.agentName,
      c.callerName,
      c.callerPhone,
      c.callerCity,
      formatDuration(c.durationSec),
      c.disposition,
      c.insights.sentiment,
      c.insights.qaScore,
      c.insights.agentTalkPercent,
      c.insights.detectedKeywords.join('; '),
      c.insights.summary,
    ]),
  ];
  // UTF-8 BOM ensures Hindi & Bengali scripts render cleanly in Microsoft Excel!
  const csv = '\uFEFF' + rows.map((r) => r.map(escapeCsv).join(',')).join('\n');
  downloadFile(
    csv,
    `parivar-saathi-callers-${new Date().toISOString().slice(0, 10)}.csv`,
    'text/csv;charset=utf-8'
  );
}

export async function copyCallTranscript(call: CallRecord): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(buildFormattedTranscriptText(call));
    return true;
  } catch {
    return false;
  }
}
