import React, { useMemo } from 'react';
import {
  BarChart3,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Download,
  Languages,
  PhoneCall,
} from 'lucide-react';
import { CallRecord } from '../types';
import { exportAllCallsSummaryCsv } from '../utils/exporters';
import { formatDuration } from '../utils/qaAnalyzer';

interface AnalyticsViewProps {
  calls: CallRecord[];
  onToast: (msg: string) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ calls, onToast }) => {
  const stats = useMemo(() => {
    const total = calls.length;
    if (total === 0) {
      return {
        total: 0,
        avgQa: 0,
        avgDuration: 0,
        bookedOrReferredRate: 0,
        hindiCount: 0,
        bengaliCount: 0,
        otherLangCount: 0,
        sentimentCounts: { positive: 0, neutral: 0, negative: 0, escalation: 0 },
        queueCounts: [] as Array<[string, number]>,
        topKeywords: [] as Array<[string, number]>,
      };
    }

    const avgQa = Math.round(
      calls.reduce((sum, c) => sum + c.insights.qaScore, 0) / total
    );
    const avgDuration = Math.round(
      calls.reduce((sum, c) => sum + c.durationSec, 0) / total
    );
    const bookedOrReferred = calls.filter(
      (c) => c.disposition === 'OPD Camp Booked' || c.disposition === 'Clinic Referred'
    ).length;

    let hindiCount = 0;
    let bengaliCount = 0;
    let otherLangCount = 0;

    const sentimentCounts = { positive: 0, neutral: 0, negative: 0, escalation: 0 };
    const queueMap = new Map<string, number>();
    const kwMap = new Map<string, number>();

    for (const c of calls) {
      if (c.language === 'hi-IN') hindiCount += 1;
      else if (c.language === 'bn-IN') bengaliCount += 1;
      else otherLangCount += 1;

      sentimentCounts[c.insights.sentiment] += 1;
      queueMap.set(c.queue, (queueMap.get(c.queue) || 0) + 1);
      for (const kw of c.insights.detectedKeywords) {
        kwMap.set(kw, (kwMap.get(kw) || 0) + 1);
      }
    }

    return {
      total,
      avgQa,
      avgDuration,
      bookedOrReferredRate: Math.round((bookedOrReferred / total) * 100),
      hindiCount,
      bengaliCount,
      otherLangCount,
      sentimentCounts,
      queueCounts: Array.from(queueMap.entries()).sort((a, b) => b[1] - a[1]),
      topKeywords: Array.from(kwMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8),
    };
  }, [calls]);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800 }}>Parivar Saathi QA Overview</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Hindi & Bengali caller counselling metrics
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={calls.length === 0}
          onClick={() => {
            exportAllCallsSummaryCsv(calls);
            onToast('Exported Parivar Saathi CSV (Excel-ready)');
          }}
        >
          <Download size={14} />
          Export CSV
        </button>
      </div>

      {/* KPI Grid */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <PhoneCall size={13} color="var(--primary)" /> Total Calls
          </span>
          <span className="kpi-value">{stats.total}</span>
          <span className="kpi-sub">
            हिन्दी {stats.hindiCount} • বাংলা {stats.bengaliCount}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <CheckCircle2 size={13} color="#10b981" /> Avg QA Score
          </span>
          <span className="kpi-value">{stats.avgQa}%</span>
          <span className="kpi-sub">Empathy & ethics checks</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Clock size={13} color="#06b6d4" /> Avg Call Time
          </span>
          <span className="kpi-value">{formatDuration(stats.avgDuration)}</span>
          <span className="kpi-sub">Across all queues</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <CalendarCheck2 size={13} color="#f59e0b" /> Camp / Referral
          </span>
          <span className="kpi-value">{stats.bookedOrReferredRate}%</span>
          <span className="kpi-sub">OPD booked or referred</span>
        </div>
      </div>

      {/* Language Distribution */}
      <div className="card">
        <div className="card-title" style={{ marginBottom: 12 }}>
          <Languages size={16} color="var(--accent)" /> Caller Language Split
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(
            [
              ['Hindi (हिन्दी / Hinglish)', stats.hindiCount, '#0d9488'],
              ['Bengali (বাংলা / Banglish)', stats.bengaliCount, '#3b82f6'],
              ['English / Other', stats.otherLangCount, '#64748b'],
            ] as const
          ).map(([label, count, color]) => {
            const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
            return (
              <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span style={{ fontWeight: 600 }}>{label}</span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {count} ({pct}%)
                  </span>
                </div>
                <div className="progress-track">
                  <div style={{ width: `${pct}%`, background: color, height: '100%' }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sentiment Distribution */}
      <div className="card">
        <div className="card-title" style={{ marginBottom: 12 }}>
          <BarChart3 size={16} color="var(--primary)" /> Caller Sentiment Breakdown
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(
            [
              ['Reassured / Positive', stats.sentimentCounts.positive, '#10b981'],
              ['Neutral / Informational', stats.sentimentCounts.neutral, '#64748b'],
              ['Anxious / Concerned', stats.sentimentCounts.negative, '#f59e0b'],
              ['Trust Concern / Escalation', stats.sentimentCounts.escalation, '#ef4444'],
            ] as const
          ).map(([label, count, color]) => {
            const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
            return (
              <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span style={{ fontWeight: 600 }}>{label}</span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {count} ({pct}%)
                  </span>
                </div>
                <div className="progress-track">
                  <div style={{ width: `${pct}%`, background: color, height: '100%' }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Queue Volume */}
      <div className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>
          Calls by Service Queue
        </div>
        {stats.queueCounts.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No calls recorded yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {stats.queueCounts.map(([queue, count]) => {
              const pct = Math.round((count / stats.total) * 100);
              return (
                <div key={queue} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span style={{ fontWeight: 600 }}>{queue}</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {count} calls ({pct}%)
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill-agent" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top Triggered Concerns */}
      <div className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>
          Top Caller Concerns & Alert Terms
        </div>
        {stats.topKeywords.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            No sensitive or alert terms flagged yet.
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {stats.topKeywords.map(([kw, count]) => (
              <span key={kw} className="badge badge-warning" style={{ padding: '5px 10px' }}>
                ⚑ {kw} × {count}
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );
};
