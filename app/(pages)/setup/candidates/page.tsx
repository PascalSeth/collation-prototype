'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Loader2,
  X,
  Upload,
} from 'lucide-react';
import CandidateAvatar from '../../../../components/CandidateAvatar';
import { useEvent } from '../../../../lib/EventContext';

interface CandidateEventLink {
  eventId: string;
  eventName: string;
  ballotPosition: number;
}

interface CandidateItem {
  id: string;
  name: string;
  shortName: string;
  code: string;
  currentRole: string;
  colorHex: string;
  photoUrl: string;
  events: CandidateEventLink[];
}

interface EventOption {
  id: string;
  name: string;
  isActive: boolean;
}

const COLOR_PRESETS = [
  '#10b981',
  '#0284c7',
  '#6366f1',
  '#9333ea',
  '#e11d48',
  '#d97706',
  '#0d9488',
  '#475569',
];

export default function SetupCandidatesPage() {
  const { refreshEvents } = useEvent();

  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'ballot' | 'name'>('ballot');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    id: '',
    name: '',
    shortName: '',
    code: '',
    currentRole: 'NEC Aspirant',
    colorHex: '#10b981',
    photoUrl: '',
    eventId: '',
    ballotPosition: '1',
  });

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback((p) => (p?.text === text ? null : p)), 3500);
  };

  const fetchAll = useCallback(async () => {
    try {
      const [cRes, eRes] = await Promise.all([
        fetch('/api/setup/candidates'),
        fetch('/api/setup/events'),
      ]);
      if (cRes.ok) setCandidates((await cRes.json()) || []);
      if (eRes.ok) setEvents((await eRes.json()) || []);
    } catch (err) {
      console.error('Error loading candidates:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const activeEvent = useMemo(
    () => events.find((e) => e.isActive) || events[0] || null,
    [events]
  );

  const getBallotPos = useCallback(
    (c: CandidateItem): number | null => {
      if (activeEvent) {
        const match = c.events.find((e) => e.eventId === activeEvent.id);
        if (match) return match.ballotPosition;
      }
      return c.events[0]?.ballotPosition ?? null;
    },
    [activeEvent]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...candidates]
      .filter((c) => {
        if (!q) return true;
        const pos = getBallotPos(c);
        return (
          c.name.toLowerCase().includes(q) ||
          c.shortName.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          (pos !== null && (`#${pos}` === q || String(pos) === q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'ballot') {
          const pa = getBallotPos(a) ?? 9999;
          const pb = getBallotPos(b) ?? 9999;
          if (pa !== pb) return pa - pb;
        }
        return a.name.localeCompare(b.name);
      });
  }, [candidates, search, sortBy, getBallotPos]);

  const openModal = (cand?: CandidateItem) => {
    setFormError('');
    if (cand) {
      const link =
        (activeEvent ? cand.events.find((e) => e.eventId === activeEvent.id) : null) ||
        cand.events[0] ||
        null;
      setForm({
        id: cand.id,
        name: cand.name,
        shortName: cand.shortName,
        code: cand.code,
        currentRole: cand.currentRole || '',
        colorHex: cand.colorHex || '#10b981',
        photoUrl: cand.photoUrl || '',
        eventId: link?.eventId || activeEvent?.id || '',
        ballotPosition: String(link?.ballotPosition ?? candidates.length + 1),
      });
    } else {
      const nextNum = candidates.length + 1;
      setForm({
        id: '',
        name: '',
        shortName: '',
        code: `NEC-${String(nextNum).padStart(2, '0')}`,
        currentRole: 'NEC Aspirant',
        colorHex: COLOR_PRESETS[nextNum % COLOR_PRESETS.length],
        photoUrl: '',
        eventId: activeEvent?.id || '',
        ballotPosition: String(nextNum),
      });
    }
    setModalOpen(true);
  };

  const handlePhotoUpload = async (file: File) => {
    const codeForUpload = form.code.trim() || `CAND-${Date.now().toString().slice(-4)}`;
    setUploading(true);
    setFormError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('code', codeForUpload);
      const res = await fetch('/api/setup/candidates/photo', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Photo upload failed.');
        return;
      }
      setForm((f) => ({ ...f, photoUrl: data.photoUrl || data.photoPath || '' }));
    } catch {
      setFormError('Network error uploading photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim() || !form.code.trim()) {
      setFormError('Candidate name and code are required.');
      return;
    }
    const shortName = form.shortName.trim() || form.name.trim().split(/\s+/).slice(0, 2).join(' ');
    const eventLinks = form.eventId
      ? [{ eventId: form.eventId, ballotPosition: Math.max(1, parseInt(form.ballotPosition, 10) || 1) }]
      : [];

    setSaving(true);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch('/api/setup/candidates', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          name: form.name.trim(),
          shortName,
          code: form.code.trim().toUpperCase(),
          currentRole: form.currentRole.trim(),
          colorHex: form.colorHex,
          photoUrl: form.photoUrl.trim(),
          eventLinks,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not save candidate.');
        return;
      }
      setModalOpen(false);
      notify('ok', isEdit ? 'Candidate updated.' : 'Candidate added.');
      await fetchAll();
      await refreshEvents();
    } catch {
      setFormError('Network error saving candidate.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/setup/candidates?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteId(null);
        notify('ok', 'Candidate removed.');
        await fetchAll();
        await refreshEvents();
      } else {
        const d = await res.json();
        notify('err', d.error || 'Failed to delete candidate.');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Candidates</h1>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold tabular-nums">
              {candidates.length}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Contesting candidates, ballot order, codes, and portraits.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openModal()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
        >
          <Plus size={13} />
          <span>Add candidate</span>
        </button>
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

      {/* Search + Sort */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, code, or ballot #..."
            className="w-full pl-8 pr-7 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-slate-900"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200/70 text-xs">
          <button
            type="button"
            onClick={() => setSortBy('ballot')}
            className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
              sortBy === 'ballot' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
            }`}
          >
            Ballot #
          </button>
          <button
            type="button"
            onClick={() => setSortBy('name')}
            className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
              sortBy === 'name' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
            }`}
          >
            A–Z
          </button>
        </div>
      </div>

      {/* Candidate Grid */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 bg-white border border-slate-200/80 rounded-xl text-xs text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading candidates...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center text-xs text-slate-400">
          No candidates match &ldquo;{search}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {filtered.map((c) => {
            const pos = getBallotPos(c);
            return (
              <div
                key={c.id}
                className="bg-white border border-slate-200/80 hover:border-slate-300 rounded-xl p-3 flex items-center justify-between gap-2.5 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative shrink-0">
                    <CandidateAvatar
                      candidate={{
                        name: c.name,
                        shortName: c.shortName,
                        code: c.code,
                        photoUrl: c.photoUrl,
                        colorHex: c.colorHex,
                      }}
                      size="md"
                    />
                    {pos !== null && (
                      <span className="absolute -bottom-1 -right-1 px-1 py-0.2 rounded bg-slate-900 text-white text-[9px] font-bold tabular-nums leading-tight">
                        #{pos}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{c.name}</p>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-slate-500">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: c.colorHex || '#10b981' }}
                      />
                      <span className="font-mono text-slate-600">{c.code}</span>
                      {c.currentRole && <span className="truncate">· {c.currentRole}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {confirmDeleteId === c.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleDelete(c.id)}
                        className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-medium cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1.5 py-1 rounded bg-slate-100 text-slate-600 text-[10px] cursor-pointer"
                      >
                        No
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openModal(c)}
                        aria-label={`Edit ${c.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(c.id)}
                        aria-label={`Delete ${c.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== ADD / EDIT CANDIDATE MODAL ==================== */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                {form.id ? 'Edit candidate' : 'Add candidate'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col min-h-0">
              <div className="overflow-y-auto px-5 py-4 space-y-3.5 text-xs">
                {formError && (
                  <p className="text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                    {formError}
                  </p>
                )}

                {/* Portrait row */}
                <div className="flex items-center gap-3">
                  <CandidateAvatar
                    candidate={{
                      name: form.name || 'Candidate',
                      shortName: form.shortName,
                      code: form.code || 'CD',
                      photoUrl: form.photoUrl,
                      colorHex: form.colorHex,
                    }}
                    size="lg"
                  />
                  <div className="flex-1 space-y-1.5">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePhotoUpload(file);
                      }}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => fileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-slate-400 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        {uploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                        <span>{uploading ? 'Uploading...' : 'Upload photo'}</span>
                      </button>
                      {form.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, photoUrl: '' }))}
                          className="text-[11px] text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400">JPG, PNG, or WebP up to 5 MB</p>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Full name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. REV. ANTHONY MAWUENA KUADEY"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Short ballot name</label>
                    <input
                      value={form.shortName}
                      onChange={(e) => setForm((f) => ({ ...f, shortName: e.target.value }))}
                      placeholder="e.g. Rev. Kuadey"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Code</label>
                    <input
                      required
                      value={form.code}
                      onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                      placeholder="NEC-01"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">Election event</label>
                    <select
                      value={form.eventId}
                      onChange={(e) => setForm((f) => ({ ...f, eventId: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-slate-900"
                    >
                      <option value="">Not assigned</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Ballot #</label>
                    <input
                      type="number"
                      min={1}
                      value={form.ballotPosition}
                      onChange={(e) => setForm((f) => ({ ...f, ballotPosition: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 tabular-nums focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Role / Title</label>
                  <input
                    value={form.currentRole}
                    onChange={(e) => setForm((f) => ({ ...f, currentRole: e.target.value }))}
                    placeholder="e.g. NEC Aspirant"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <span className="block font-medium text-slate-700 mb-1.5">Accent color</span>
                  <div className="flex items-center gap-2">
                    {COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, colorHex: hex }))}
                        className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                          form.colorHex === hex ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3 bg-slate-50/70 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/60 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
                >
                  {saving && <Loader2 size={12} className="animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
