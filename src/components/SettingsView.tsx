import React, { useState } from 'react';
import {
  Cpu,
  Eye,
  EyeOff,
  Moon,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppSettings,
  CALL_QUEUES,
  CallQueue,
  SUPPORTED_LANGUAGES,
  TranscriptionProvider,
} from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onResetSamples: () => void;
  onClearAllCalls: () => void;
  onToast: (msg: string) => void;
}

const PROVIDERS: Array<{ id: TranscriptionProvider; label: string; hint: string }> = [
  { id: 'gemini', label: 'Gemini AI ★', hint: 'Best for Auto Hindi & Bengali' },
  { id: 'local', label: 'Local Free', hint: 'Browser live mic only' },
  { id: 'openai', label: 'Whisper', hint: 'OpenAI Audio API' },
  { id: 'deepgram', label: 'Deepgram', hint: 'Nova-2 Diarization' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onResetSamples,
  onClearAllCalls,
  onToast,
}) => {
  const [showKeys, setShowKeys] = useState(false);
  const [newKeyword, setNewKeyword] = useState('');
  const [newPhrase, setNewPhrase] = useState('');

  function patch(partial: Partial<AppSettings>) {
    onUpdateSettings({ ...settings, ...partial });
  }

  function addAlertKeyword(e: React.FormEvent) {
    e.preventDefault();
    const clean = newKeyword.trim().toLowerCase();
    if (!clean) return;
    if (!settings.alertKeywords.includes(clean)) {
      patch({ alertKeywords: [...settings.alertKeywords, clean] });
    }
    setNewKeyword('');
  }

  function addRequiredPhrase(e: React.FormEvent) {
    e.preventDefault();
    const clean = newPhrase.trim().toLowerCase();
    if (!clean) return;
    if (!settings.requiredPhrases.includes(clean)) {
      patch({ requiredPhrases: [...settings.requiredPhrases, clean] });
    }
    setNewPhrase('');
  }

  return (
    <>
      {/* TOP CARD: AI Transcription Engine & Gemini Key (immediately visible!) */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div className="card-title">
            <Cpu size={16} color="var(--primary)" /> AI Transcription (Hindi & Bengali)
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowKeys((v) => !v)}
          >
            {showKeys ? <EyeOff size={14} /> : <Eye size={14} />}
            {showKeys ? 'Hide' : 'Show'}
          </button>
        </div>

        <div className="field-grid">
          {PROVIDERS.map((p) => {
            const active = settings.provider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  patch({ provider: p.id });
                  onToast(`Selected ${p.label}`);
                }}
                style={{
                  textAlign: 'left',
                  padding: '9px 11px',
                  borderRadius: 11,
                  border: active ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                  background: active ? 'var(--primary-soft)' : 'var(--bg-input)',
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700 }}>{p.label}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  {p.hint}
                </div>
              </button>
            );
          })}
        </div>

        {settings.provider === 'gemini' && (
          <div className="field-grid stack-xs">
            <div className="field">
              <label>Gemini API Key (free at aistudio.google.com/apikey)</label>
              <input
                className="input"
                type={showKeys ? 'text' : 'password'}
                placeholder="Paste AIza... key here"
                value={settings.geminiApiKey}
                onChange={(e) => patch({ geminiApiKey: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Gemini Model</label>
              <input
                className="input"
                value={settings.geminiModel}
                onChange={(e) => patch({ geminiModel: e.target.value })}
              />
            </div>
          </div>
        )}

        {settings.provider === 'openai' && (
          <div className="field">
            <label>OpenAI API Key</label>
            <input
              className="input"
              type={showKeys ? 'text' : 'password'}
              placeholder="sk-..."
              value={settings.openaiApiKey}
              onChange={(e) => patch({ openaiApiKey: e.target.value })}
            />
          </div>
        )}

        {settings.provider === 'deepgram' && (
          <div className="field">
            <label>Deepgram API Key</label>
            <input
              className="input"
              type={showKeys ? 'text' : 'password'}
              placeholder="dg_..."
              value={settings.deepgramApiKey}
              onChange={(e) => patch({ deepgramApiKey: e.target.value })}
            />
          </div>
        )}

        {settings.provider === 'local' && (
          <div className="info-banner">
            <Sparkles size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Tap <strong>Gemini AI ★</strong> above and paste your free Gemini key to enable{' '}
              <strong>automatic Hindi & Bengali transcription</strong> for SIM call recordings!
            </span>
          </div>
        )}
      </div>

      {/* Counsellor & Helpline Profile */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card-title">Counsellor & Helpline Profile</div>
        <div className="field-grid stack-xs">
          <div className="field">
            <label>Counsellor / Agent Name</label>
            <input
              className="input"
              value={settings.agentName}
              onChange={(e) => patch({ agentName: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Helpline / Team Name</label>
            <input
              className="input"
              value={settings.teamName}
              onChange={(e) => patch({ teamName: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Default Call Language</label>
            <select
              className="select"
              value={settings.defaultLanguage}
              onChange={(e) => patch({ defaultLanguage: e.target.value })}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Default Queue</label>
            <select
              className="select"
              value={settings.defaultQueue}
              onChange={(e) => patch({ defaultQueue: e.target.value as CallQueue })}
            >
              {CALL_QUEUES.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            paddingTop: 4,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          <span>Auto-alternate Counsellor / Caller after each pause</span>
          <input
            type="checkbox"
            checked={settings.autoSwitchSpeakerOnPause}
            onChange={(e) => patch({ autoSwitchSpeakerOnPause: e.target.checked })}
          />
        </label>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }}>
          <span style={{ fontSize: 13 }}>Appearance Theme</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => patch({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          >
            {settings.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            {settings.theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
          </button>
        </div>
      </div>

      {/* Superfone & Cloud Sync Server (Optional) */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card-title">Superfone & Central Sync Server (Optional)</div>
        <div className="field-grid stack-xs">
          <div className="field">
            <label>Backend Server URL</label>
            <input
              className="input"
              placeholder="https://parivar-saathi-callers.onrender.com"
              value={settings.backendUrl}
              onChange={(e) => patch({ backendUrl: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Webhook / Sync Secret</label>
            <input
              className="input"
              type={showKeys ? 'text' : 'password'}
              placeholder="parivar-saathi-secret"
              value={settings.webhookSecret}
              onChange={(e) => patch({ webhookSecret: e.target.value })}
            />
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Leave blank for standalone phone-only SIM transcription, or enter your Render / Wi-Fi
          server URL to sync Superfone calls automatically.
        </div>
      </div>

      {/* Compliance & QA Keywords */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card-title">
          <ShieldAlert size={16} color="#f59e0b" /> Sensitive / Alert Keywords (EN / HI / BN)
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {settings.alertKeywords.map((kw) => (
            <span key={kw} className="badge badge-warning" style={{ padding: '4px 9px' }}>
              {kw}
              <button
                type="button"
                onClick={() =>
                  patch({ alertKeywords: settings.alertKeywords.filter((k) => k !== kw) })
                }
                aria-label={`Remove ${kw}`}
                style={{ display: 'inline-flex' }}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
        <form onSubmit={addAlertKeyword} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="Add Hindi, Bengali, or English alert word…"
            value={newKeyword}
            onChange={(e) => setNewKeyword(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary">
            <Plus size={16} />
          </button>
        </form>

        <div className="section-label" style={{ marginTop: 6, marginBottom: 0 }}>
          Required Counsellor Script Phrases
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {settings.requiredPhrases.map((phrase) => (
            <span key={phrase} className="badge badge-primary" style={{ padding: '4px 9px' }}>
              {phrase}
              <button
                type="button"
                onClick={() =>
                  patch({ requiredPhrases: settings.requiredPhrases.filter((p) => p !== phrase) })
                }
                aria-label={`Remove ${phrase}`}
                style={{ display: 'inline-flex' }}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
        <form onSubmit={addRequiredPhrase} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="Add required phrase (e.g. parivar saathi)…"
            value={newPhrase}
            onChange={(e) => setNewPhrase(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary">
            <Plus size={16} />
          </button>
        </form>
      </div>

      {/* Storage & Samples */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card-title">Storage & Sample Calls</div>
        <div className="field-grid stack-xs">
          <button type="button" className="btn btn-secondary" onClick={onResetSamples}>
            <RotateCcw size={15} />
            Load Bengali & Hindi Samples
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              if (window.confirm('Clear all saved calls and audio recordings from this device?')) {
                onClearAllCalls();
              }
            }}
          >
            <Trash2 size={15} />
            Clear All Calls
          </button>
        </div>
      </div>
    </>
  );
};
