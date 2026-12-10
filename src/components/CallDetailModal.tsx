import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileJson,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AppSettings,
  CALL_DISPOSITIONS,
  CallDisposition,
  CallRecord,
} from '../types';
import {
  copyCallTranscript,
  exportCallAsCsv,
  exportCallAsJson,
  exportCallAsTxt,
} from '../utils/exporters';
import { analyzeCallLocally, formatDuration } from '../utils/qaAnalyzer';
import { loadAudioBlob } from '../utils/storage';
import { enhanceInsightsWithGemini } from '../utils/transcriptionApi';

interface CallDetailModalProps {
  call: CallRecord;
  settings: AppSettings;
  onClose: () => void;
  onUpdateCall: (updated: CallRecord) => void;
  onDeleteCall: (callId: string) => void;
  onToast: (msg: string) => void;
}

export const CallDetailModal: React.FC<CallDetailModalProps> = ({
  call,
  settings,
  onClose,
  onUpdateCall,
  onDeleteCall,
  onToast,
}) => {
  const [tab, setTab] = useState<'transcript' | 'qa' | 'export'>('transcript');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [reanalyzing, setReanalyzing] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (call.remoteAudioPath && settings.backendUrl.trim()) {
      const base = settings.backendUrl.trim().replace(/\/+$/, '');
      setAudioUrl(`${base}${call.remoteAudioPath}`);
    } else if (call.hasAudio) {
      loadAudioBlob(call.id).then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setAudioUrl(createdUrl);
      });
    } else {
      setAudioUrl(null);
    }
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [call.id, call.hasAudio, call.remoteAudioPath, settings.backendUrl]);

  const visibleSegments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return call.segments;
    return call.segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [call.segments, searchTerm]);

  function seekAudio(sec: number) {
    if (audioRef.current) {
      audioRef.current.currentTime = sec;
      audioRef.current.play().catch(() => {});
    }
  }

  function flipSpeaker(segId: string) {
    const updatedSegments = call.segments.map((s) =>
      s.id === segId ? { ...s, speaker: s.speaker === 'agent' ? 'customer' : 'agent' } : s
    ) as CallRecord['segments'];
    onUpdateCall({
      ...call,
      segments: updatedSegments,
      insights: analyzeCallLocally(updatedSegments, settings),
    });
  }

  function saveSegmentEdit(segId: string) {
    const clean = editDraft.trim();
    if (!clean) return;
    const updatedSegments = call.segments.map((s) =>
      s.id === segId ? { ...s, text: clean } : s
    );
    onUpdateCall({
      ...call,
      segments: updatedSegments,
      insights: analyzeCallLocally(updatedSegments, settings),
    });
    setEditingSegId(null);
    setEditDraft('');
    onToast('Transcript updated');
  }

  function toggleActionItem(actionId: string) {
    const nextItems = call.insights.actionItems.map((item) =>
      item.id === actionId ? { ...item, done: !item.done } : item
    );
    onUpdateCall({
      ...call,
      insights: { ...call.insights, actionItems: nextItems },
    });
  }

  async function handleReanalyze(useGemini: boolean) {
    setReanalyzing(true);
    try {
      const nextInsights = useGemini
        ? await enhanceInsightsWithGemini(call.segments, settings)
        : analyzeCallLocally(call.segments, settings);
      onUpdateCall({ ...call, insights: nextInsights });
      onToast(useGemini ? 'QA insights enhanced with Gemini AI' : 'Local QA insights refreshed');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'QA refresh failed');
    } finally {
      setReanalyzing(false);
    }
  }

  async function handleCopy() {
    const ok = await copyCallTranscript(call);
    onToast(ok ? 'Formatted transcript copied!' : 'Unable to copy to clipboard');
  }

  return (
    <div className="detail-overlay" role="dialog" aria-modal="true" aria-label={call.title}>
      <div className="detail-sheet">
        <div className="detail-header no-print">
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Back to calls">
            <ArrowLeft size={18} />
          </button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 15,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {call.title}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {call.callerName}
              {call.callerCity ? ` • ${call.callerCity}` : ''} • {call.ticketId} •{' '}
              {formatDuration(call.durationSec)}
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={() => {
              if (window.confirm('Delete this call record permanently?')) {
                onDeleteCall(call.id);
              }
            }}
            aria-label="Delete call"
            title="Delete call"
          >
            <Trash2 size={16} color="#f87171" />
          </button>
        </div>

        <div className="sub-tabs no-print">
          <button
            type="button"
            className={`sub-tab ${tab === 'transcript' ? 'active' : ''}`}
            onClick={() => setTab('transcript')}
          >
            Transcript ({call.segments.length})
          </button>
          <button
            type="button"
            className={`sub-tab ${tab === 'qa' ? 'active' : ''}`}
            onClick={() => setTab('qa')}
          >
            QA & Insights ({call.insights.qaScore}%)
          </button>
          <button
            type="button"
            className={`sub-tab ${tab === 'export' ? 'active' : ''}`}
            onClick={() => setTab('export')}
          >
            Export & CRM
          </button>
        </div>

        <div className="main-scroll">
          {audioUrl && (
            <div className="card no-print" style={{ padding: '10px 12px' }}>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                }}
              >
                CALL RECORDING PLAYBACK (tap timestamps to jump)
              </div>
              <audio ref={audioRef} controls src={audioUrl} style={{ width: '100%', height: 40 }} />
            </div>
          )}

          {tab === 'transcript' && (
            <>
              <div style={{ position: 'relative' }} className="no-print">
                <Search
                  size={15}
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
                  style={{ paddingLeft: 34 }}
                  placeholder="Find Hindi, Bengali, or English word in this call…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="card-header" style={{ marginBottom: 0 }}>
                  <div className="card-title">Counsellor & Caller Transcript</div>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    Tap speaker to swap
                  </span>
                </div>

                {visibleSegments.length === 0 ? (
                  <div className="empty-state" style={{ padding: '20px 10px' }}>
                    No transcript segments match your search.
                  </div>
                ) : (
                  visibleSegments.map((seg) => (
                    <div key={seg.id} className={`bubble-wrap ${seg.speaker}`}>
                      <div className="bubble">
                        <div className="bubble-meta">
                          <button
                            type="button"
                            className="speaker-pill-btn"
                            onClick={() => flipSpeaker(seg.id)}
                          >
                            {seg.speaker === 'agent'
                              ? `Counsellor (${call.agentName.split(' ')[0]})`
                              : 'Caller'}{' '}
                            ⇄
                          </button>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <button
                              type="button"
                              style={{ color: 'var(--text-muted)', fontSize: 11 }}
                              onClick={() => seekAudio(seg.timestampSec)}
                              title="Jump audio to timestamp"
                            >
                              {formatDuration(seg.timestampSec)}
                            </button>
                            <button
                              type="button"
                              className="no-print"
                              style={{ color: 'var(--text-muted)' }}
                              onClick={() => {
                                setEditingSegId(seg.id);
                                setEditDraft(seg.text);
                              }}
                              aria-label="Edit segment"
                            >
                              <Edit3 size={13} />
                            </button>
                          </div>
                        </div>

                        {editingSegId === seg.id ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                            <textarea
                              className="textarea"
                              style={{ minHeight: 62 }}
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                            />
                            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setEditingSegId(null)}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => saveSegmentEdit(seg.id)}
                              >
                                <Check size={14} /> Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>{seg.text}</div>
                        )}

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
                  ))
                )}
              </div>
            </>
          )}

          {tab === 'qa' && (
            <>
              <div className="kpi-grid">
                <div className="kpi-card">
                  <span className="kpi-label">Counselling QA Score</span>
                  <span className="kpi-value">{call.insights.qaScore}%</span>
                  <span className="kpi-sub">Analyzed by {call.insights.analyzedBy.toUpperCase()}</span>
                </div>
                <div className="kpi-card">
                  <span className="kpi-label">Caller Sentiment</span>
                  <span className="kpi-value" style={{ textTransform: 'capitalize', fontSize: 20 }}>
                    {call.insights.sentiment}
                  </span>
                  <span className="kpi-sub">Score: {call.insights.sentimentScore} / 100</span>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-title">Listening Ratio</div>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Counsellor {call.insights.agentTalkPercent}% / Caller{' '}
                    {call.insights.customerTalkPercent}%
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill-agent"
                    style={{ width: `${call.insights.agentTalkPercent}%` }}
                  />
                  <div
                    className="progress-fill-customer"
                    style={{ width: `${call.insights.customerTalkPercent}%` }}
                  />
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-title">
                    <Sparkles size={15} color="var(--primary)" /> Call Summary
                  </div>
                  <div style={{ display: 'flex', gap: 6 }} className="no-print">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={reanalyzing}
                      onClick={() => handleReanalyze(false)}
                    >
                      <RefreshCw size={13} /> Refresh
                    </button>
                    {settings.geminiApiKey.trim() && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={reanalyzing}
                        onClick={() => handleReanalyze(true)}
                      >
                        {reanalyzing ? <Loader2 size={13} /> : <Sparkles size={13} />}
                        Gemini AI
                      </button>
                    )}
                  </div>
                </div>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>{call.insights.summary}</p>
                {call.insights.keyPoints.length > 0 && (
                  <ul
                    style={{
                      margin: '10px 0 0',
                      paddingLeft: 18,
                      fontSize: 13,
                      color: 'var(--text-muted)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    {call.insights.keyPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="card">
                <div className="card-title" style={{ marginBottom: 10 }}>
                  Parivar Saathi QA Scorecard
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {call.insights.qaChecks.map((check) => (
                    <div key={check.id} className="qa-check-item">
                      {check.passed ? (
                        <CheckCircle2 size={18} color="#10b981" style={{ flexShrink: 0, marginTop: 1 }} />
                      ) : (
                        <XCircle size={18} color="#f87171" style={{ flexShrink: 0, marginTop: 1 }} />
                      )}
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{check.label}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          {check.detail}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <div className="card-title" style={{ marginBottom: 10 }}>
                  Follow-up Action Items
                </div>
                {call.insights.actionItems.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    No automated follow-up tasks detected.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {call.insights.actionItems.map((item) => (
                      <label
                        key={item.id}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 9,
                          fontSize: 13,
                          cursor: 'pointer',
                          textDecoration: item.done ? 'line-through' : 'none',
                          opacity: item.done ? 0.65 : 1,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => toggleActionItem(item.id)}
                          style={{ marginTop: 3 }}
                        />
                        <span>{item.text}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="field">
                  <label>Call Outcome / Disposition</label>
                  <select
                    className="select"
                    value={call.disposition}
                    onChange={(e) =>
                      onUpdateCall({ ...call, disposition: e.target.value as CallDisposition })
                    }
                  >
                    {CALL_DISPOSITIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Counsellor / Patient Navigation Notes</label>
                  <textarea
                    className="textarea"
                    placeholder="Add OPD camp date, preferred clinic, WhatsApp follow-up, or doctor notes…"
                    value={call.notes}
                    onChange={(e) => onUpdateCall({ ...call, notes: e.target.value })}
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'export' && (
            <>
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="card-title">Export Transcript & QA Report</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  CSV exports include UTF-8 BOM encoding so Hindi (हिन्दी) and Bengali (বাংলা)
                  transcripts open cleanly in Microsoft Excel and Google Sheets.
                </div>

                <button type="button" className="btn btn-primary" onClick={handleCopy}>
                  <Copy size={16} />
                  Copy Formatted Transcript & Summary
                </button>

                <div className="field-grid">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      exportCallAsTxt(call);
                      onToast('Downloaded .TXT transcript');
                    }}
                  >
                    <FileText size={16} />
                    Download .TXT
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      exportCallAsCsv(call);
                      onToast('Downloaded Excel-ready .CSV');
                    }}
                  >
                    <FileSpreadsheet size={16} />
                    Download .CSV
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      exportCallAsJson(call);
                      onToast('Downloaded CRM .JSON payload');
                    }}
                  >
                    <FileJson size={16} />
                    CRM .JSON
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => window.print()}
                  >
                    <Printer size={16} />
                    Print / PDF
                  </button>
                </div>
              </div>

              <div className="card">
                <div className="card-title" style={{ marginBottom: 8 }}>
                  <Download size={15} /> Caller CRM Snapshot
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <div>
                    <strong style={{ color: 'var(--text-muted)' }}>Case / Lead ID:</strong>{' '}
                    {call.ticketId}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-muted)' }}>Counsellor:</strong>{' '}
                    {call.agentName}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-muted)' }}>Caller:</strong>{' '}
                    {call.callerName} {call.callerPhone ? `(${call.callerPhone})` : ''}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-muted)' }}>City / District:</strong>{' '}
                    {call.callerCity || 'Not specified'}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-muted)' }}>Queue / Direction:</strong>{' '}
                    {call.queue} / {call.direction}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-muted)' }}>Language:</strong> {call.language}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text-muted)' }}>Recorded At:</strong>{' '}
                    {new Date(call.createdAt).toLocaleString()}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
