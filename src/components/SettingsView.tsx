import React, { useState } from 'react';
import {
  Cpu,
  Eye,
  EyeOff,
  Moon,
  Plus,
  RotateCcw,
  ShieldAlert,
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

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div className="card-title">
            <Cpu size={16} color="var(--primary)" /> Transcription & AI Provider
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowKeys((v) => !v)}
          >
            {showKeys ? <EyeOff size={14} /> : <Eye size={14} />}
            {showKeys ? 'Hide' : 'Show'} Keys
          </button>
        </div>

        <div className="field">
          <label>Engine for Uploaded Recordings (Bengali & Hindi)</label>
          <select
            className="select"
            value={settings.provider}
            onChange={(e) => {
              patch({ provider: e.target.value as TranscriptionProvider });
              onToast('Transcription engine updated');
            }}
          >
            <option value="local">Local Built-In (Free Live Hindi/Bengali Speech + Offline QA)</option>
            <option value="gemini">Google Gemini AI (Recommended for Bengali + Hindi Audio)</option>
            <option value="openai">OpenAI Whisper API (Hindi & Bengali Audio)</option>
            <option value="deepgram">Deepgram Nova-2 (Diarized Audio)</option>
          </select>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Keys are saved only on your device and sent directly to your chosen provider.
        </div>

        {settings.provider === 'gemini' && (
          <div className="field-grid stack-xs">
            <div className="field">
              <label>Gemini API Key</label>
              <input
                className="input"
                type={showKeys ? 'text' : 'password'}
                placeholder="AIza..."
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
      </div>

      {/* Superfone & Android SIM Auto-Sync Server */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card-title">Superfone & Mobile SIM Auto-Sync Server</div>
        <div className="field-grid stack-xs">
          <div className="field">
            <label>Backend Server URL</label>
            <input
              className="input"
              placeholder="https://calls.parivarsaathi.com"
              value={settings.backendUrl}
              onChange={(e) => patch({ backendUrl: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Webhook / SIM Secret</label>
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
          Run <code>npm run server</code> locally or host <code>server/server.mjs</code> to receive
          Superfone webhooks and Android SIM recordings automatically.
        </div>
      </div>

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
