'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Loader2,
  X,
  Check,
  Search,
  Users,
  MapPin,
  Calendar,
} from 'lucide-react';
import { useEvent } from '../../../../lib/EventContext';

interface EventCandidateLink {
  id: string;
  name: string;
  shortName: string;
  code: string;
  ballotPosition: number;
}

interface ElectionEventItem {
  id: string;
  name: string;
  type: string;
  date: string;
  status: 'Active' | 'Upcoming' | 'Completed' | 'Archived';
  totalCenters: number;
  systemTotalCenters?: number;
  excludedStationCodes: string[];
  reportingCenters?: number;
  totalCandidates: number;
  totalRegions: number;
  isActive: boolean;
  scope: string;
  registeredMembers: number;
  description: string;
  candidates: EventCandidateLink[];
}

interface EventTypeItem {
  id: string;
  code: string;
  name: string;
  description: string;
  badgeStyle: string;
  scopeLevel: string;
  eventsCount: number;
}

interface AllCandidateItem {
  id: string;
  name: string;
  shortName: string;
  code: string;
}

interface CenterOption {
  id: string;
  code: string;
  name: string;
  stationNo: number | null;
  regionName: string;
  registeredVoters: number;
}

export default function SetupEventsPage() {
  const { refreshEvents } = useEvent();

  const [tab, setTab] = useState<'events' | 'types'>('events');
  const [events, setEvents] = useState<ElectionEventItem[]>([]);
  const [eventTypes, setEventTypes] = useState<EventTypeItem[]>([]);
  const [allCandidates, setAllCandidates] = useState<AllCandidateItem[]>([]);
  const [allCenters, setAllCenters] = useState<CenterOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Event Add/Edit Modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);
  const [eventFormError, setEventFormError] = useState('');
  const [eventForm, setEventForm] = useState({
    id: '',
    name: '',
    type: '',
    date: new Date().toISOString().split('T')[0],
    status: 'Upcoming' as ElectionEventItem['status'],
    scope: 'NATIONAL',
    registeredMembers: '7577',
    description: '',
  });

  // Ballot Lineup Modal
  const [ballotEvent, setBallotEvent] = useState<ElectionEventItem | null>(null);
  const [ballotSelection, setBallotSelection] = useState<Record<string, number>>({});
  const [ballotSearch, setBallotSearch] = useState('');
  const [savingBallot, setSavingBallot] = useState(false);

  // Participating Centres Scope Modal
  const [scopeEvent, setScopeEvent] = useState<ElectionEventItem | null>(null);
  const [excludedCodes, setExcludedCodes] = useState<Set<string>>(new Set());
  const [scopeSearch, setScopeSearch] = useState('');
  const [savingScope, setSavingScope] = useState(false);

  // Event Type Modal
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [savingType, setSavingType] = useState(false);
  const [typeFormError, setTypeFormError] = useState('');
  const [typeForm, setTypeForm] = useState({
    id: '',
    name: '',
    scopeLevel: 'NATIONAL',
    description: '',
  });

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback((p) => (p?.text === text ? null : p)), 3500);
  };

  const fetchAll = useCallback(async () => {
    try {
      const [evRes, typeRes, candRes, cenRes] = await Promise.all([
        fetch('/api/setup/events'),
        fetch('/api/setup/event-types'),
        fetch('/api/setup/candidates'),
        fetch('/api/setup/centers?includeExcluded=true'),
      ]);
      if (evRes.ok) setEvents((await evRes.json()) || []);
      if (typeRes.ok) setEventTypes((await typeRes.json()) || []);
      if (candRes.ok) setAllCandidates((await candRes.json()) || []);
      if (cenRes.ok) setAllCenters((await cenRes.json()) || []);
    } catch (err) {
      console.error('Error loading events setup:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Event CRUD
  const openEventModal = (ev?: ElectionEventItem) => {
    setEventFormError('');
    if (ev) {
      setEventForm({
        id: ev.id,
        name: ev.name,
        type: ev.type || eventTypes[0]?.name || '',
        date: ev.date,
        status: ev.status,
        scope: ev.scope || 'NATIONAL',
        registeredMembers: String(ev.registeredMembers || 0),
        description: ev.description || '',
      });
    } else {
      setEventForm({
        id: '',
        name: '',
        type: eventTypes[0]?.name || '',
        date: new Date().toISOString().split('T')[0],
        status: 'Upcoming',
        scope: 'NATIONAL',
        registeredMembers: String(allCenters.reduce((s, c) => s + (c.registeredVoters || 0), 0)),
        description: '',
      });
    }
    setEventModalOpen(true);
  };

  const saveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setEventFormError('');
    if (!eventForm.name.trim() || !eventForm.type || !eventForm.date) {
      setEventFormError('Name, event type, and date are required.');
      return;
    }
    setSavingEvent(true);
    try {
      const isEdit = Boolean(eventForm.id);
      const res = await fetch('/api/setup/events', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: eventForm.id } : {}),
          name: eventForm.name.trim(),
          type: eventForm.type,
          date: eventForm.date,
          status: eventForm.status,
          scope: eventForm.scope,
          registeredMembers: parseInt(eventForm.registeredMembers, 10) || 0,
          description: eventForm.description.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEventFormError(data.error || 'Could not save event.');
        return;
      }
      setEventModalOpen(false);
      notify('ok', isEdit ? 'Event updated.' : 'Event created.');
      await fetchAll();
      await refreshEvents();
    } catch {
      setEventFormError('Network error saving event.');
    } finally {
      setSavingEvent(false);
    }
  };

  const toggleActiveEvent = async (ev: ElectionEventItem) => {
    setBusyId(ev.id);
    try {
      const res = await fetch('/api/setup/events', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ev.id, isActive: !ev.isActive }),
      });
      if (res.ok) {
        notify('ok', ev.isActive ? `${ev.name} deactivated.` : `${ev.name} is now active.`);
        await fetchAll();
        await refreshEvents();
      } else {
        const d = await res.json();
        notify('err', d.error || 'Could not update status.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const deleteEvent = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/setup/events?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteId(null);
        notify('ok', 'Event deleted.');
        await fetchAll();
        await refreshEvents();
      } else {
        const d = await res.json();
        notify('err', d.error || 'Could not delete event.');
      }
    } finally {
      setBusyId(null);
    }
  };

  // Ballot Lineup Modal
  const openBallotModal = (ev: ElectionEventItem) => {
    const map: Record<string, number> = {};
    ev.candidates.forEach((c) => {
      map[c.id] = c.ballotPosition;
    });
    setBallotSelection(map);
    setBallotSearch('');
    setBallotEvent(ev);
  };

  const toggleBallotCandidate = (candId: string) => {
    setBallotSelection((prev) => {
      const next = { ...prev };
      if (next[candId] !== undefined) {
        delete next[candId];
      } else {
        const maxPos = Object.values(next).reduce((m, v) => Math.max(m, v), 0);
        next[candId] = maxPos + 1;
      }
      return next;
    });
  };

  const saveBallotLineup = async () => {
    if (!ballotEvent) return;
    setSavingBallot(true);
    try {
      const candidateLinks = Object.entries(ballotSelection).map(([candidateId, ballotPosition]) => ({
        candidateId,
        ballotPosition,
      }));
      const res = await fetch('/api/setup/events/candidates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: ballotEvent.id, candidateLinks }),
      });
      if (res.ok) {
        setBallotEvent(null);
        notify('ok', `Saved ${candidateLinks.length} ballot candidates.`);
        await fetchAll();
        await refreshEvents();
      } else {
        notify('err', 'Failed to update ballot lineup.');
      }
    } finally {
      setSavingBallot(false);
    }
  };

  // Participating Centres Scope Modal
  const openScopeModal = (ev: ElectionEventItem) => {
    setExcludedCodes(new Set(ev.excludedStationCodes || []));
    setScopeSearch('');
    setScopeEvent(ev);
  };

  const saveCenterScope = async () => {
    if (!scopeEvent) return;
    setSavingScope(true);
    try {
      const excludedArr = Array.from(excludedCodes);
      const participating = Math.max(0, allCenters.length - excludedArr.length);
      const res = await fetch('/api/setup/events', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: scopeEvent.id,
          name: scopeEvent.name,
          type: scopeEvent.type,
          date: scopeEvent.date,
          status: scopeEvent.status,
          scope: scopeEvent.scope,
          registeredMembers: scopeEvent.registeredMembers,
          description: scopeEvent.description,
          totalVotingCenters: participating,
          excludedStationCodes: excludedArr,
        }),
      });
      if (res.ok) {
        setScopeEvent(null);
        notify('ok', `Updated participating centres (${participating}/${allCenters.length}).`);
        await fetchAll();
        await refreshEvents();
      } else {
        notify('err', 'Failed to update centre scope.');
      }
    } finally {
      setSavingScope(false);
    }
  };

  // Event Types CRUD
  const openTypeModal = (t?: EventTypeItem) => {
    setTypeFormError('');
    if (t) {
      setTypeForm({
        id: t.id,
        name: t.name,
        scopeLevel: t.scopeLevel || 'NATIONAL',
        description: t.description || '',
      });
    } else {
      setTypeForm({ id: '', name: '', scopeLevel: 'NATIONAL', description: '' });
    }
    setTypeModalOpen(true);
  };

  const saveType = async (e: React.FormEvent) => {
    e.preventDefault();
    setTypeFormError('');
    if (!typeForm.name.trim()) {
      setTypeFormError('Type name is required.');
      return;
    }
    setSavingType(true);
    try {
      const isEdit = Boolean(typeForm.id);
      const res = await fetch('/api/setup/event-types', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: typeForm.id } : {}),
          name: typeForm.name.trim(),
          scopeLevel: typeForm.scopeLevel,
          description: typeForm.description.trim(),
          badgeStyle: 'bg-slate-100 text-slate-700 border-slate-200',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTypeFormError(data.error || 'Could not save event type.');
        return;
      }
      setTypeModalOpen(false);
      notify('ok', isEdit ? 'Event type updated.' : 'Event type created.');
      await fetchAll();
    } catch {
      setTypeFormError('Network error saving event type.');
    } finally {
      setSavingType(false);
    }
  };

  const deleteType = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/setup/event-types?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) {
        setConfirmDeleteId(null);
        notify('ok', 'Event type deleted.');
        await fetchAll();
      } else {
        notify('err', data.error || 'Cannot delete event type.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredBallotCandidates = useMemo(() => {
    const q = ballotSearch.trim().toLowerCase();
    return [...allCandidates]
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q))
      .sort((a, b) => {
        const pa = ballotSelection[a.id] ?? 9999;
        const pb = ballotSelection[b.id] ?? 9999;
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name);
      });
  }, [allCandidates, ballotSearch, ballotSelection]);

  const filteredScopeCenters = useMemo(() => {
    const q = scopeSearch.trim().toLowerCase();
    return allCenters.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.regionName.toLowerCase().includes(q) ||
        (c.stationNo && String(c.stationNo).includes(q))
    );
  }, [allCenters, scopeSearch]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Events</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure election events, active status, ballot lineup, and participating voting centres.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200/70 text-xs">
            <button
              type="button"
              onClick={() => setTab('events')}
              className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                tab === 'events' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Events ({events.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('types')}
              className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                tab === 'types' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Types ({eventTypes.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => (tab === 'events' ? openEventModal() : openTypeModal())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
          >
            <Plus size={13} />
            <span>{tab === 'events' ? 'New event' : 'New type'}</span>
          </button>
        </div>
      </div>

      {/* Feedback */}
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

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 bg-white border border-slate-200/80 rounded-xl text-xs text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading events...</span>
        </div>
      ) : tab === 'events' ? (
        events.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center space-y-2">
            <p className="text-xs font-semibold text-slate-800">No election events configured</p>
            <button
              type="button"
              onClick={() => openEventModal()}
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer"
            >
              Create first event
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="bg-white border border-slate-200/80 rounded-xl p-4 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-semibold text-slate-900">{ev.name}</h2>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          ev.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : ev.status === 'Completed'
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {ev.status}
                      </span>
                      {ev.type && (
                        <span className="text-[11px] text-slate-500">{ev.type}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-500 flex-wrap tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={11} className="text-slate-400" /> {ev.date}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users size={11} className="text-slate-400" /> {ev.totalCandidates} candidates
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={11} className="text-slate-400" /> {ev.totalCenters} centres
                      </span>
                      <span>{ev.registeredMembers.toLocaleString()} max voters</span>
                    </div>

                    {ev.description && (
                      <p className="text-xs text-slate-500 pt-0.5">{ev.description}</p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      disabled={busyId === ev.id}
                      onClick={() => toggleActiveEvent(ev)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                        ev.isActive
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {ev.isActive ? 'Active' : 'Set active'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openBallotModal(ev)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      Ballot ({ev.totalCandidates})
                    </button>

                    <button
                      type="button"
                      onClick={() => openScopeModal(ev)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      Centres ({ev.totalCenters})
                    </button>

                    <button
                      type="button"
                      onClick={() => openEventModal(ev)}
                      aria-label="Edit event"
                      className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                    >
                      <Pencil size={12} />
                    </button>

                    {confirmDeleteId === ev.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === ev.id}
                          onClick={() => deleteEvent(ev.id)}
                          className="px-2 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-medium cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-[11px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ev.id)}
                        aria-label="Delete event"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        /* Event Types Tab */
        <div className="bg-white border border-slate-200/80 rounded-xl divide-y divide-slate-100">
          {eventTypes.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-400">No event types configured.</p>
          ) : (
            eventTypes.map((t) => (
              <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">{t.name}</span>
                    <span className="text-[10px] font-mono text-slate-400">{t.scopeLevel}</span>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      · {t.eventsCount} {t.eventsCount === 1 ? 'event' : 'events'}
                    </span>
                  </div>
                  {t.description && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{t.description}</p>}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openTypeModal(t)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil size={13} />
                  </button>
                  {confirmDeleteId === t.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => deleteType(t.id)}
                        className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-medium cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded bg-slate-100 text-slate-600 text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(t.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== CREATE / EDIT EVENT MODAL ==================== */}
      {eventModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !savingEvent && setEventModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                {eventForm.id ? 'Edit event' : 'New event'}
              </h2>
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={saveEvent} className="flex flex-col min-h-0">
              <div className="overflow-y-auto px-5 py-4 space-y-3.5 text-xs">
                {eventFormError && (
                  <p className="text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                    {eventFormError}
                  </p>
                )}

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Event name</label>
                  <input
                    required
                    value={eventForm.name}
                    onChange={(e) => setEventForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. NDC 2026 National Executive Elections"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Event type</label>
                    <select
                      required
                      value={eventForm.type}
                      onChange={(e) => setEventForm((f) => ({ ...f, type: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-slate-900"
                    >
                      <option value="">Select type...</option>
                      {eventTypes.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Election date</label>
                    <input
                      required
                      type="date"
                      value={eventForm.date}
                      onChange={(e) => setEventForm((f) => ({ ...f, date: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Status</label>
                    <select
                      value={eventForm.status}
                      onChange={(e) =>
                        setEventForm((f) => ({ ...f, status: e.target.value as ElectionEventItem['status'] }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-slate-900"
                    >
                      <option value="Active">Active</option>
                      <option value="Upcoming">Upcoming</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Max voters in album</label>
                    <input
                      type="number"
                      min={0}
                      value={eventForm.registeredMembers}
                      onChange={(e) => setEventForm((f) => ({ ...f, registeredMembers: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900 tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={eventForm.description}
                    onChange={(e) => setEventForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="Optional notes"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900 resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3 bg-slate-50/70 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/60 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEvent}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
                >
                  {savingEvent && <Loader2 size={12} className="animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== BALLOT LINEUP MODAL ==================== */}
      {ballotEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !savingBallot && setBallotEvent(null)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">Ballot lineup</h2>
                <p className="text-[11px] text-slate-400 truncate">
                  {ballotEvent.name} · {Object.keys(ballotSelection).length} selected
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBallotEvent(null)}
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-slate-100">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={ballotSearch}
                  onChange={(e) => setBallotSearch(e.target.value)}
                  placeholder="Filter candidates..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {filteredBallotCandidates.map((c) => {
                const pos = ballotSelection[c.id];
                const selected = pos !== undefined;
                return (
                  <div
                    key={c.id}
                    className={`px-5 py-2 flex items-center justify-between gap-2 text-xs ${
                      selected ? 'bg-slate-50/70' : ''
                    }`}
                  >
                    <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleBallotCandidate(c.id)}
                        className="rounded border-slate-300 text-slate-900"
                      />
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">{c.code}</span>
                      <span className="font-medium text-slate-800 truncate">{c.name}</span>
                    </label>
                    {selected && (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] text-slate-400">#</span>
                        <input
                          type="number"
                          min={1}
                          value={pos}
                          onChange={(e) =>
                            setBallotSelection((prev) => ({
                              ...prev,
                              [c.id]: Math.max(1, parseInt(e.target.value, 10) || 1),
                            }))
                          }
                          className="w-12 px-1.5 py-0.5 rounded border border-slate-200 text-center text-xs tabular-nums"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 bg-slate-50/70 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBallotEvent(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingBallot}
                onClick={saveBallotLineup}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
              >
                {savingBallot && <Loader2 size={12} className="animate-spin" />}
                <span>Save lineup</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PARTICIPATING CENTRES MODAL ==================== */}
      {scopeEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !savingScope && setScopeEvent(null)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Participating centres</h2>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {allCenters.length - excludedCodes.size} of {allCenters.length} included
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScopeEvent(null)}
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-slate-100 flex items-center gap-2">
              <div className="relative flex-1">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={scopeSearch}
                  onChange={(e) => setScopeSearch(e.target.value)}
                  placeholder="Search centre or region..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={() => setExcludedCodes(new Set())}
                className="text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
              >
                Select all
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {filteredScopeCenters.map((c) => {
                const included = !excludedCodes.has(c.code);
                return (
                  <label
                    key={c.code}
                    className="px-5 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={included}
                        onChange={() => {
                          setExcludedCodes((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.code)) next.delete(c.code);
                            else next.add(c.code);
                            return next;
                          });
                        }}
                        className="rounded border-slate-300 text-slate-900"
                      />
                      <span className="text-[10px] font-semibold text-slate-400 tabular-nums w-10 shrink-0">
                        {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')}` : c.code}
                      </span>
                      <span className="font-medium text-slate-800 truncate">{c.name}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">{c.regionName}</span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 bg-slate-50/70 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setScopeEvent(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingScope}
                onClick={saveCenterScope}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
              >
                {savingScope ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                <span>Save scope</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== EVENT TYPE MODAL ==================== */}
      {typeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !savingType && setTypeModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                {typeForm.id ? 'Edit event type' : 'New event type'}
              </h2>
              <button
                type="button"
                onClick={() => setTypeModalOpen(false)}
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={saveType} className="p-5 space-y-3.5 text-xs">
              {typeFormError && (
                <p className="text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                  {typeFormError}
                </p>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Name</label>
                <input
                  required
                  value={typeForm.name}
                  onChange={(e) => setTypeForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. National Congress"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Scope</label>
                <select
                  value={typeForm.scopeLevel}
                  onChange={(e) => setTypeForm((f) => ({ ...f, scopeLevel: e.target.value }))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-slate-900"
                >
                  <option value="NATIONAL">National</option>
                  <option value="REGIONAL">Regional</option>
                  <option value="CONSTITUENCY">Constituency</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <input
                  value={typeForm.description}
                  onChange={(e) => setTypeForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Optional"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTypeModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingType}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-medium cursor-pointer"
                >
                  {savingType && <Loader2 size={12} className="animate-spin" />}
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
