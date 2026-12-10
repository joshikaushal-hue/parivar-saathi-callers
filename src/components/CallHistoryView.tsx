import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  FileAudio,
  MapPin,
  PhoneIncoming,
  PhoneOutgoing,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { CALL_QUEUES, CallQueue, CallRecord, SentimentLabel } from '../types';
import { formatDuration } from '../utils/qaAnalyzer';

interface CallHistoryViewProps {
  calls: CallRecord[];
  onSelectCall: (call: CallRecord) => void;
}

const QUEUE_FILTERS: Array<'All' | CallQueue> = ['All', ...CALL_QUEUES];

function sentimentBadgeClass(sentiment: SentimentLabel): string {
  switch (sentiment) {
    case 'positive':
      return 'badge-success';
    case 'escalation':
    case 'negative':
      return 'badge-danger';
    default:
      return 'badge-muted';
  }
}

function qaBadgeClass(score: number): string {
  if (score >= 80) return 'badge-success';
  if (score >= 55) return 'badge-warning';
  return 'badge-danger';
}

function langBadgeLabel(code: string): string {
  if (code === 'auto') return 'Auto';
  if (code === 'bn-IN') return 'বাংলা';
  if (code === 'hi-IN') return 'हिन्दी';
  if (code === 'en-IN') return 'EN';
  return code;
}

function sourceBadgeLabel(source: CallRecord['source']): string | null {
  if (source === 'superfone') return 'Superfone';
  if (source === 'sim') return 'Mobile SIM';
  return null;
}

export const CallHistoryView: React.FC<CallHistoryViewProps> = ({ calls, onSelectCall }) => {
  const [query, setQuery] = useState('');
  const [queueFilter, setQueueFilter] = useState<'All' | CallQueue>('All');
  const [langFilter, setLangFilter] = useState<'all' | 'hi-IN' | 'bn-IN'>('all');
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return calls.filter((c) => {
      if (queueFilter !== 'All' && c.queue !== queueFilter) return false;
      if (langFilter !== 'all' && c.language !== langFilter) return false;
      if (
        onlyFlagged &&
        c.insights.detectedKeywords.length === 0 &&
        c.insights.sentiment !== 'escalation'
      ) {
        return false;
      }
      if (!q) return true;
      const inMeta =
        c.title.toLowerCase().includes(q) ||
        c.callerName.toLowerCase().includes(q) ||
        c.callerPhone.toLowerCase().includes(q) ||
        c.callerCity.toLowerCase().includes(q) ||
        c.ticketId.toLowerCase().includes(q) ||
        c.agentName.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q));
      if (inMeta) return true;
      return c.segments.some((s) => s.text.toLowerCase().includes(q));
    });
  }, [calls, query, queueFilter, langFilter, onlyFlagged]);

  return (
    <>
      {/* Full-Text Search Bar */}
      <div style={{ position: 'relative' }}>
        <Search
          size={16}
          style={{
            position: 'absolute',
            left: 12,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)',
          }}
        />
        <input
          className="input"
          style={{ paddingLeft: 36, paddingRight: query ? 36 : 12 }}
          placeholder="Search caller, city, Case ID, Hindi/Bengali words…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            style={{
              position: 'absolute',
              right: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
            aria-label="Clear search"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Language & Alert Quick Filter Row */}
      <div className="chip-row">
        <button
          type="button"
          className={`chip ${langFilter === 'all' ? 'active' : ''}`}
          onClick={() => setLangFilter('all')}
        >
          All Languages
        </button>
        <button
          type="button"
          className={`chip ${langFilter === 'hi-IN' ? 'active' : ''}`}
          onClick={() => setLangFilter('hi-IN')}
        >
          हिन्दी Hindi
        </button>
        <button
          type="button"
          className={`chip ${langFilter === 'bn-IN' ? 'active' : ''}`}
          onClick={() => setLangFilter('bn-IN')}
        >
          বাংলা Bengali
        </button>
        <button
          type="button"
          className={`chip ${onlyFlagged ? 'active' : ''}`}
          onClick={() => setOnlyFlagged((v) => !v)}
        >
          ⚑ Flagged Terms
        </button>
      </div>

      {/* Queue Filter Chips */}
      <div className="chip-row">
        {QUEUE_FILTERS.map((q) => (
          <button
            key={q}
            type="button"
            className={`chip ${queueFilter === q ? 'active' : ''}`}
            onClick={() => setQueueFilter(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '0 2px' }}>
        Showing <strong>{filtered.length}</strong> of {calls.length} Parivar Saathi calls
      </div>

      {filtered.length === 0 ? (
        <div className="card empty-state">
          <Sparkles size={28} style={{ opacity: 0.45 }} />
          <div style={{ fontSize: 14, fontWeight: 700 }}>No matching calls</div>
          <div style={{ fontSize: 12.5 }}>
            Try clearing filters or record a new Hindi/Bengali call in the Live tab.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((call) => (
            <button
              key={call.id}
              type="button"
              className="call-item"
              onClick={() => onSelectCall(call)}
            >
              <div className="call-item-top">
                <div style={{ minWidth: 0 }}>
                  <div className="call-item-title">{call.title}</div>
                  <div className="call-item-meta" style={{ marginTop: 4 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {call.direction === 'inbound' ? (
                        <PhoneIncoming size={12} />
                      ) : (
                        <PhoneOutgoing size={12} />
                      )}
                      {call.callerName}
                    </span>
                    {call.callerCity && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        • <MapPin size={11} /> {call.callerCity}
                      </span>
                    )}
                    {call.ticketId && <span>• {call.ticketId}</span>}
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      • <Clock size={11} /> {formatDuration(call.durationSec)}
                    </span>
                  </div>
                </div>

                <span className={`badge ${qaBadgeClass(call.insights.qaScore)}`}>
                  QA {call.insights.qaScore}%
                </span>
              </div>

              <div className="call-item-preview">{call.insights.summary}</div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                {sourceBadgeLabel(call.source) && (
                  <span className="badge badge-success">{sourceBadgeLabel(call.source)}</span>
                )}
                <span className="badge badge-primary">{langBadgeLabel(call.language)}</span>
                <span className="badge badge-muted">{call.queue}</span>
                <span className={`badge ${sentimentBadgeClass(call.insights.sentiment)}`}>
                  {call.insights.sentiment}
                </span>
                <span className="badge badge-muted">{call.disposition}</span>
                {call.hasAudio && (
                  <span className="badge badge-muted">
                    <FileAudio size={11} /> Audio
                  </span>
                )}
                {call.insights.detectedKeywords.length > 0 && (
                  <span className="badge badge-warning">
                    <AlertTriangle size={11} /> {call.insights.detectedKeywords.slice(0, 2).join(', ')}
                  </span>
                )}
                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-soft)' }}>
                  {new Date(call.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );
};
