'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Loader2, Check, X } from 'lucide-react';

interface SystemSettingsState {
  systemName: string;
  supportEmail: string;
  allowSMSEntry: boolean;
  requirePhotoUpload: boolean;
  autoFlagOvervoting: boolean;
  resultsLocked: boolean;
  pinExpiry: string;
  maxLoginAttempts: string;
  sessionTimeout: string;
  maintenanceMode: boolean;
  debugLogging: boolean;
}

const DEFAULT_SETTINGS: SystemSettingsState = {
  systemName: 'NDC Results Collation Portal',
  supportEmail: '',
  allowSMSEntry: false,
  requirePhotoUpload: false,
  autoFlagOvervoting: true,
  resultsLocked: false,
  pinExpiry: '24',
  maxLoginAttempts: '5',
  sessionTimeout: '60',
  maintenanceMode: false,
  debugLogging: false,
};

function Switch({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className={`w-9 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer ${
        checked ? 'bg-slate-900' : 'bg-slate-200'
      }`}
    >
      <span
        className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-2xs transition-all ${
          checked ? 'left-4.5' : 'left-0.5'
        }`}
      />
    </button>
  );
}

export default function SetupSystemPage() {
  const [settings, setSettings] = useState<SystemSettingsState>(DEFAULT_SETTINGS);
  const [initial, setInitial] = useState<SystemSettingsState>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/setup/system');
      if (res.ok) {
        const data = await res.json();
        const merged: SystemSettingsState = {
          ...DEFAULT_SETTINGS,
          ...data,
        };
        setSettings(merged);
        setInitial(merged);
      }
    } catch (err) {
      console.error('Error loading system settings:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const isDirty = JSON.stringify(settings) !== JSON.stringify(initial);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/setup/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (res.ok) {
        setInitial(settings);
        setFeedback({ type: 'ok', text: 'System settings saved.' });
      } else {
        const d = await res.json();
        setFeedback({ type: 'err', text: d.error || 'Could not save settings.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error saving settings.' });
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key: keyof SystemSettingsState) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 bg-white border border-slate-200/80 rounded-xl text-xs text-slate-400">
        <Loader2 size={16} className="animate-spin" />
        <span>Loading settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-3xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">System settings</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Global submission rules, security parameters, and portal controls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isDirty && (
            <button
              type="button"
              disabled={saving}
              onClick={() => setSettings(initial)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            disabled={saving || !isDirty}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            <span>Save changes</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Submission Rules */}
      <section className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100">
          <h2 className="text-xs font-semibold text-slate-900">Submission &amp; Collation Rules</h2>
        </div>
        <div className="divide-y divide-slate-100">
          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900">Lock results submissions</p>
              <p className="text-[11px] text-slate-500">
                Block new pink sheet submissions and revisions from non-Super Admin accounts.
              </p>
            </div>
            <Switch checked={settings.resultsLocked} onChange={() => toggle('resultsLocked')} />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900">Require pink sheet photo</p>
              <p className="text-[11px] text-slate-500">
                Require at least one uploaded photo of the signed pink sheet before submission.
              </p>
            </div>
            <Switch checked={settings.requirePhotoUpload} onChange={() => toggle('requirePhotoUpload')} />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900">Auto-flag over-voting</p>
              <p className="text-[11px] text-slate-500">
                Automatically raise a critical incident if total votes cast exceed max voters in album.
              </p>
            </div>
            <Switch checked={settings.autoFlagOvervoting} onChange={() => toggle('autoFlagOvervoting')} />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900">Allow SMS backup entry</p>
              <p className="text-[11px] text-slate-500">
                Permit agents to mark submissions received via offline SMS fallback.
              </p>
            </div>
            <Switch checked={settings.allowSMSEntry} onChange={() => toggle('allowSMSEntry')} />
          </div>
        </div>
      </section>

      {/* General */}
      <section className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100">
          <h2 className="text-xs font-semibold text-slate-900">General</h2>
        </div>
        <div className="divide-y divide-slate-100">
          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-900">Portal name</p>
              <p className="text-[11px] text-slate-500">Displayed in portal headers and emails.</p>
            </div>
            <input
              value={settings.systemName}
              onChange={(e) => setSettings((p) => ({ ...p, systemName: e.target.value }))}
              className="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-900">Support email</p>
              <p className="text-[11px] text-slate-500">Helpdesk contact shown to field agents.</p>
            </div>
            <input
              type="email"
              value={settings.supportEmail}
              onChange={(e) => setSettings((p) => ({ ...p, supportEmail: e.target.value }))}
              placeholder="support@ndc.gh"
              className="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
            />
          </div>
        </div>
      </section>

      {/* Security & Diagnostics */}
      <section className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100">
          <h2 className="text-xs font-semibold text-slate-900">Security &amp; Diagnostics</h2>
        </div>
        <div className="divide-y divide-slate-100">
          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900">Session timeout (minutes)</p>
              <p className="text-[11px] text-slate-500">Idle duration before requiring fresh sign-in.</p>
            </div>
            <input
              type="number"
              min={5}
              value={settings.sessionTimeout}
              onChange={(e) => setSettings((p) => ({ ...p, sessionTimeout: e.target.value }))}
              className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-right tabular-nums focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900">Max login attempts</p>
              <p className="text-[11px] text-slate-500">Failed attempts before temporary lock.</p>
            </div>
            <input
              type="number"
              min={1}
              value={settings.maxLoginAttempts}
              onChange={(e) => setSettings((p) => ({ ...p, maxLoginAttempts: e.target.value }))}
              className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-right tabular-nums focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900">Maintenance mode</p>
              <p className="text-[11px] text-slate-500">Temporarily restrict portal access to admins only.</p>
            </div>
            <Switch checked={settings.maintenanceMode} onChange={() => toggle('maintenanceMode')} />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900">Verbose audit logging</p>
              <p className="text-[11px] text-slate-500">Log extended system diagnostics for API activity.</p>
            </div>
            <Switch checked={settings.debugLogging} onChange={() => toggle('debugLogging')} />
          </div>
        </div>
      </section>
    </div>
  );
}
