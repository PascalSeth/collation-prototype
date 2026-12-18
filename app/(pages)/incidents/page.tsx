'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Search,
  Plus,
  RefreshCw,
  Loader2,
  X,
  Phone,
  Mail,
  FileWarning,
  Check,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { ROLE_LABELS, isSupervisorOrAbove, isAgentOrObserver } from '../../../lib/rbac';

interface AuditTrailItem {
  id: string;
  action: string;
  actionLabel: string;
  beforeValue?: string;
  afterValue?: string;
  reason: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
    role: string;
    email: string;
  };
}

interface IncidentItem {
  id: string;
  stationId: string;
  stationCode: string;
  stationName: string;
  stationNo: number | null;
  centreNo: number | null;
  registeredVoters: number;
  constituency: string;
  regionId: string;
  regionCode: string;
  region: string;
  pinkSheetId: string | null;
  pinkSheetStatus: string | null;
  totalVotesCast: number | null;
  overVotingFlag: boolean;
  isAutoFlag: boolean;
  issue: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  status: 'PENDING' | 'INVESTIGATING' | 'UNDER_REVIEW' | 'BLOCKED' | 'RESOLVED';
  notes: string;
  reportedBy: {
    id: string;
    name: string;
    role: string;
    email: string;
    phone?: string;
  };
  createdAt: string;
  updatedAt: string;
  auditTrail: AuditTrailItem[];
}

interface CenterOption {
  id: string;
  code: string;
  name: string;
  stationNo: number | null;
  registeredVoters: number;
  regionId: string;
  regionName: string;
  regionCode: string;
}

interface RegionSummary {
  id: string;
  code: string;
  name: string;
  centers: number;
}

interface UserProfile {
  id: string;
  name: string;
  role: string;
  email: string;
  assignedRegionId?: string | null;
  assignedRegionName?: string | null;
  assignedStationCode?: string;
  assignedStationName?: string;
}

function formatRelative(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getSeverityMeta(sev: IncidentItem['severity']) {
  if (sev === 'CRITICAL') {
    return { dot: 'bg-red-500', pill: 'bg-red-50 text-red-700', label: 'Critical' };
  }
  if (sev === 'WARNING') {
    return { dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800', label: 'Warning' };
  }
  return { dot: 'bg-blue-500', pill: 'bg-blue-50 text-blue-700', label: 'Info' };
}

function getStatusMeta(status: IncidentItem['status']) {
  switch (status) {
    case 'PENDING':
      return { label: 'Open', pill: 'bg-amber-50 text-amber-800' };
    case 'INVESTIGATING':
      return { label: 'Investigating', pill: 'bg-blue-50 text-blue-700' };
    case 'UNDER_REVIEW':
      return { label: 'HQ Review', pill: 'bg-violet-50 text-violet-700' };
    case 'BLOCKED':
      return { label: 'Held', pill: 'bg-red-50 text-red-700' };
    case 'RESOLVED':
      return { label: 'Resolved', pill: 'bg-emerald-50 text-emerald-700' };
    default:
      return { label: status, pill: 'bg-slate-100 text-slate-600' };
  }
}

export default function IncidentsPage() {
  const { selectedEvent } = useEvent();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [centers, setCenters] = useState<CenterOption[]>([]);
  const [regions, setRegions] = useState<RegionSummary[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Simple filters
  const [tab, setTab] = useState<'OPEN' | 'ALL' | 'RESOLVED'>('OPEN');
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');

  // Slide-over Detail Drawer
  const [activeId, setActiveId] = useState<string | null>(null);
  const [invStatus, setInvStatus] = useState<IncidentItem['status']>('INVESTIGATING');
  const [invNotes, setInvNotes] = useState('');
  const [updatingCase, setUpdatingCase] = useState(false);
  const [caseError, setCaseError] = useState('');

  // Log Incident Modal (with searchable Voting Centre combobox)
  const [showLogModal, setShowLogModal] = useState(false);
  const [submittingLog, setSubmittingLog] = useState(false);
  const [logError, setLogError] = useState('');
  const [centreQuery, setCentreQuery] = useState('');
  const [centreMenuOpen, setCentreMenuOpen] = useState(false);
  const centrePickerRef = useRef<HTMLDivElement | null>(null);
  const [form, setForm] = useState<{
    stationCode: string;
    issue: string;
    severity: IncidentItem['severity'];
    notes: string;
  }>({
    stationCode: '',
    issue: '',
    severity: 'WARNING',
    notes: '',
  });

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canInvestigate = isSupervisorOrAbove(profile?.role);
  const isRegCoord = profile?.role === 'REGIONAL_COORD';
  const isLockedToCenter = isAgentOrObserver(profile?.role) && Boolean(profile?.assignedStationCode);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const fetchAll = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const qs = selectedEvent?.id ? `?eventId=${selectedEvent.id}` : '';
        const [profRes, incRes, cenRes, regRes] = await Promise.all([
          fetch('/api/auth/profile'),
          fetch(`/api/incidents${qs}`),
          fetch(`/api/setup/centers${qs}`),
          fetch('/api/setup/regions'),
        ]);

        if (profRes.ok) {
          const prof: UserProfile = await profRes.json();
          setProfile(prof);
          if (prof.role === 'REGIONAL_COORD' && prof.assignedRegionId) {
            setRegionFilter(prof.assignedRegionId);
          }
          if (prof.assignedStationCode) {
            setForm((prev) =>
              prev.stationCode ? prev : { ...prev, stationCode: prof.assignedStationCode || '' }
            );
          }
        }
        if (incRes.ok) setIncidents((await incRes.json()) || []);
        if (cenRes.ok) setCenters((await cenRes.json()) || []);
        if (regRes.ok) setRegions((await regRes.json()) || []);
      } catch (err) {
        console.error('Error loading incidents:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedEvent?.id]
  );

  useEffect(() => {
    fetchAll();
    const interval = window.setInterval(() => fetchAll(false), 12000);
    const onRefresh = () => fetchAll(false);
    window.addEventListener('incident-updated', onRefresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('incident-updated', onRefresh);
    };
  }, [fetchAll]);

  useEffect(() => {
    if (!centreMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (centrePickerRef.current && !centrePickerRef.current.contains(e.target as Node)) {
        setCentreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [centreMenuOpen]);

  const scopedRegions = useMemo(() => {
    if (isRegCoord && profile?.assignedRegionId) {
      return regions.filter((r) => r.id === profile.assignedRegionId);
    }
    return regions;
  }, [regions, isRegCoord, profile?.assignedRegionId]);

  const scopedCenters = useMemo(() => {
    if (isRegCoord && profile?.assignedRegionId) {
      return centers.filter((c) => c.regionId === profile.assignedRegionId);
    }
    return centers;
  }, [centers, isRegCoord, profile?.assignedRegionId]);

  const counts = useMemo(() => {
    const open = incidents.filter((i) => i.status !== 'RESOLVED').length;
    const critical = incidents.filter((i) => i.severity === 'CRITICAL' && i.status !== 'RESOLVED').length;
    const resolved = incidents.filter((i) => i.status === 'RESOLVED').length;
    return { open, critical, resolved, all: incidents.length };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (tab === 'OPEN' && inc.status === 'RESOLVED') return false;
      if (tab === 'RESOLVED' && inc.status !== 'RESOLVED') return false;
      if (regionFilter !== 'ALL' && inc.regionId !== regionFilter) return false;
      if (!q) return true;
      const psLabel = inc.stationNo ? `ps #${String(inc.stationNo).padStart(2, '0')} ps${inc.stationNo}` : '';
      return (
        inc.issue.toLowerCase().includes(q) ||
        inc.notes.toLowerCase().includes(q) ||
        inc.stationName.toLowerCase().includes(q) ||
        inc.region.toLowerCase().includes(q) ||
        inc.reportedBy.name.toLowerCase().includes(q) ||
        psLabel.includes(q)
      );
    });
  }, [incidents, tab, regionFilter, search]);

  const activeIncident = useMemo(
    () => (activeId ? incidents.find((i) => i.id === activeId) || null : null),
    [incidents, activeId]
  );

  const openDrawer = (inc: IncidentItem) => {
    setActiveId(inc.id);
    setInvStatus(inc.status === 'PENDING' ? 'INVESTIGATING' : inc.status);
    setInvNotes('');
    setCaseError('');
  };

  const selectedModalCenter = useMemo(
    () => scopedCenters.find((c) => c.code === form.stationCode) || null,
    [scopedCenters, form.stationCode]
  );

  const filteredModalCenters = useMemo(() => {
    const q = centreQuery.trim().toLowerCase();
    if (!q) return scopedCenters;
    return scopedCenters.filter((c) => {
      const psStr = c.stationNo ? `ps #${String(c.stationNo).padStart(2, '0')} ps${c.stationNo} ${c.stationNo}` : '';
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.regionName.toLowerCase().includes(q) ||
        psStr.includes(q)
      );
    });
  }, [scopedCenters, centreQuery]);

  const openLogModal = () => {
    setLogError('');
    setCentreQuery('');
    setCentreMenuOpen(false);
    if (profile?.assignedStationCode) {
      setForm((p) => ({ ...p, stationCode: profile.assignedStationCode || '' }));
    }
    setShowLogModal(true);
  };

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLogError('');
    if (!form.issue.trim()) {
      setLogError('Enter a brief summary of the incident.');
      return;
    }
    setSubmittingLog(true);
    try {
      const res = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stationCode: form.stationCode || profile?.assignedStationCode || '',
          issue: form.issue.trim(),
          severity: form.severity,
          notes: form.notes.trim(),
          reportedById: profile?.id,
          eventId: selectedEvent?.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLogError(data.error || 'Could not log incident.');
        return;
      }
      setShowLogModal(false);
      setForm({
        stationCode: profile?.assignedStationCode || '',
        issue: '',
        severity: 'WARNING',
        notes: '',
      });
      showToast('ok', 'Incident logged.');
      await fetchAll();
      window.dispatchEvent(new CustomEvent('incident-updated'));
    } catch {
      setLogError('Network error while logging incident.');
    } finally {
      setSubmittingLog(false);
    }
  };

  const handleUpdateCase = async (e: React.FormEvent, overrideStatus?: IncidentItem['status'], overrideNotes?: string) => {
    e.preventDefault();
    if (!activeIncident) return;
    setCaseError('');
    const nextStatus = overrideStatus || invStatus;
    const nextNotes = (overrideNotes ?? invNotes).trim();
    if (!nextNotes) {
      setCaseError('Add a brief note explaining this update.');
      return;
    }
    setUpdatingCase(true);
    try {
      const res = await fetch('/api/incidents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeIncident.id,
          status: nextStatus,
          notes: nextNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCaseError(data.error || 'Could not update incident.');
        return;
      }
      setInvNotes('');
      showToast('ok', `Updated to ${getStatusMeta(nextStatus).label}.`);
      await fetchAll();
      window.dispatchEvent(new CustomEvent('incident-updated'));
    } catch {
      setCaseError('Network error updating incident.');
    } finally {
      setUpdatingCase(false);
    }
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto font-sans">
      {/* ==================== 1. CLEAN HEADER ==================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-950 tracking-tight">Incidents &amp; Flags</h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {counts.open} open · {counts.resolved} resolved · {scopedCenters.length || 31} voting centres monitored
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openLogModal}
            className="h-9 px-3.5 bg-[#006B3F] hover:bg-[#005532] text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-1.5 transition-colors border-0 cursor-pointer"
          >
            <Plus size={14} />
            <span>Log Incident</span>
          </button>
          <button
            type="button"
            onClick={() => fetchAll(true)}
            disabled={refreshing}
            aria-label="Refresh incidents"
            className="w-9 h-9 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Feedback Toast */}
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-70 hover:opacity-100 border-0 bg-transparent cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* ==================== 2. QUIET 3-STAT SUMMARY STRIP ==================== */}
      <section className="bg-white border border-slate-200/80 rounded-2xl shadow-xs p-4 sm:p-5 grid grid-cols-3 gap-4 tabular-nums">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Open</p>
          <p className={`text-2xl font-black mt-1 leading-none ${counts.open > 0 ? 'text-amber-600' : 'text-slate-950'}`}>
            {counts.open}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-slate-400">Critical</p>
          <p className={`text-2xl font-black mt-1 leading-none ${counts.critical > 0 ? 'text-red-600' : 'text-slate-950'}`}>
            {counts.critical}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-slate-400">Resolved</p>
          <p className="text-2xl font-black text-emerald-700 mt-1 leading-none">{counts.resolved}</p>
        </div>
      </section>

      {/* ==================== 3. CLEAN INCIDENTS LIST CARD ==================== */}
      <section className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
        {/* Minimal Toolbar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center bg-slate-100/90 p-1 rounded-xl self-start">
            {(
              [
                { id: 'OPEN', label: `Open (${counts.open})` },
                { id: 'ALL', label: `All (${counts.all})` },
                { id: 'RESOLVED', label: `Resolved (${counts.resolved})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border-0 cursor-pointer ${
                  tab === t.id ? 'bg-white text-slate-950 shadow-2xs' : 'bg-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-52">
              <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search incident or centre..."
                className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:outline-none text-xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 border-0 bg-transparent p-0 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {!isRegCoord && (
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer max-w-[140px]"
              >
                <option value="ALL">All Regions</option>
                {scopedRegions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* List Body */}
        {loading ? (
          <div className="py-20 flex items-center justify-center gap-2 text-slate-400 text-xs">
            <Loader2 size={16} className="animate-spin text-emerald-700" />
            <span>Loading incidents...</span>
          </div>
        ) : filteredIncidents.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {filteredIncidents.map((inc) => {
              const sev = getSeverityMeta(inc.severity);
              const st = getStatusMeta(inc.status);
              return (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => openDrawer(inc)}
                  className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-3 cursor-pointer bg-transparent border-0"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${sev.dot}`} />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                        {inc.issue}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {inc.stationName || 'General / National'}
                        {inc.region ? ` · ${inc.region}` : ''} · {formatRelative(inc.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${st.pill}`}>
                      {st.label}
                    </span>
                    <ChevronRight size={14} className="text-slate-300" />
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="py-16 px-4 text-center space-y-2">
            <ShieldCheck size={24} className="mx-auto text-emerald-500" />
            <p className="text-sm font-bold text-slate-800">
              {tab === 'OPEN' ? 'All centres clear' : 'No matching incidents'}
            </p>
            <p className="text-xs text-slate-400">
              {tab === 'OPEN'
                ? 'There are no open incidents or over-voting flags right now.'
                : 'Try adjusting your search or region filter.'}
            </p>
          </div>
        )}
      </section>

      {/* ==================== 4. SLIDE-OVER INCIDENT DETAIL DRAWER ==================== */}
      {activeIncident && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-950/40 backdrop-blur-[1px]"
          onClick={() => setActiveId(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-none max-h-[90dvh] sm:max-h-full sm:h-full shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getSeverityMeta(activeIncident.severity).pill}`}>
                    {getSeverityMeta(activeIncident.severity).label}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getStatusMeta(activeIncident.status).pill}`}>
                    {getStatusMeta(activeIncident.status).label}
                  </span>
                </div>
                <h2 className="text-base font-extrabold text-slate-950 mt-1.5 leading-snug">
                  {activeIncident.issue}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {activeIncident.stationName || 'General / National'}
                  {activeIncident.region ? ` · ${activeIncident.region}` : ''} · {formatRelative(activeIncident.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveId(null)}
                aria-label="Close incident details"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 border-0 bg-transparent cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Linked Over-voting Alert */}
              {activeIncident.pinkSheetId && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200/80 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-red-800 min-w-0">
                    <FileWarning size={15} className="shrink-0" />
                    <span className="font-semibold truncate">
                      {activeIncident.overVotingFlag && activeIncident.totalVotesCast !== null
                        ? `${activeIncident.totalVotesCast.toLocaleString()} cast vs ${activeIncident.registeredVoters.toLocaleString()} album max`
                        : 'Linked Pink Sheet'}
                    </span>
                  </div>
                  <Link
                    href="/pink-sheets"
                    className="inline-flex items-center gap-1 text-red-700 font-bold hover:underline shrink-0"
                  >
                    Open <ExternalLink size={11} />
                  </Link>
                </div>
              )}

              {/* Reporter & Notes */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-slate-400 font-medium">Reported by</p>
                    <p className="text-xs font-bold text-slate-900 mt-0.5">
                      {activeIncident.reportedBy.name}{' '}
                      <span className="font-normal text-slate-400">
                        · {ROLE_LABELS[activeIncident.reportedBy.role] || activeIncident.reportedBy.role}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {activeIncident.reportedBy.phone && (
                      <a
                        href={`tel:${activeIncident.reportedBy.phone}`}
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300"
                        title="Call reporter"
                      >
                        <Phone size={13} />
                      </a>
                    )}
                    {activeIncident.reportedBy.email && (
                      <a
                        href={`mailto:${activeIncident.reportedBy.email}`}
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900"
                        title="Email reporter"
                      >
                        <Mail size={13} />
                      </a>
                    )}
                  </div>
                </div>

                {activeIncident.notes && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl p-3 leading-relaxed">
                    {activeIncident.notes}
                  </p>
                )}
              </div>

              {/* Supervisor Status Update */}
              {canInvestigate && (
                <form
                  onSubmit={(e) => handleUpdateCase(e)}
                  className="pt-4 border-t border-slate-100 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-900">Update Status</p>
                    {activeIncident.status !== 'RESOLVED' && (
                      <button
                        type="button"
                        disabled={updatingCase}
                        onClick={(e) =>
                          handleUpdateCase(
                            e as unknown as React.FormEvent,
                            'RESOLVED',
                            invNotes.trim() || 'Reviewed and resolved.'
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-900 bg-transparent border-0 cursor-pointer"
                      >
                        <CheckCircle2 size={13} /> Quick Resolve
                      </button>
                    )}
                  </div>

                  {caseError && (
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {caseError}
                    </p>
                  )}

                  <select
                    value={invStatus}
                    onChange={(e) => setInvStatus(e.target.value as IncidentItem['status'])}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-900"
                  >
                    <option value="INVESTIGATING">Investigating</option>
                    <option value="UNDER_REVIEW">Escalate to HQ Review</option>
                    <option value="BLOCKED">Hold Centre Results</option>
                    <option value="RESOLVED">Resolved</option>
                  </select>

                  <textarea
                    rows={2}
                    value={invNotes}
                    onChange={(e) => setInvNotes(e.target.value)}
                    placeholder="Add brief remarks..."
                    className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:outline-none text-xs text-slate-800"
                  />

                  <button
                    type="submit"
                    disabled={updatingCase}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold border-0 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    {updatingCase && <Loader2 size={13} className="animate-spin" />}
                    <span>Save Update</span>
                  </button>
                </form>
              )}

              {/* Activity Timeline */}
              {activeIncident.auditTrail.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  <p className="text-xs font-bold text-slate-900">History</p>
                  <div className="space-y-2">
                    {activeIncident.auditTrail.map((log) => (
                      <div key={log.id} className="text-xs bg-slate-50/80 rounded-xl p-3 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-800">{log.actionLabel || log.action}</span>
                          <span className="text-[10px] text-slate-400">{formatRelative(log.createdAt)}</span>
                        </div>
                        {log.reason && <p className="text-slate-600">{log.reason}</p>}
                        <p className="text-[10px] text-slate-400">By {log.user.name}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 5. CLEAN LOG INCIDENT MODAL ==================== */}
      {showLogModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !submittingLog && setShowLogModal(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-extrabold text-slate-900">Log Incident</h2>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 border-0 bg-transparent cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleLogSubmit} className="p-5 space-y-4 text-xs">
              {logError && (
                <p className="text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 font-medium">
                  {logError}
                </p>
              )}

              {/* Voting Centre (locked for agents assigned to a specific centre; searchable combobox otherwise) */}
              <div ref={centrePickerRef} className="relative">
                <label className="block font-semibold text-slate-700 mb-1.5">Voting Centre</label>
                {isLockedToCenter ? (
                  <div className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-800">
                    <span className="truncate">
                      {profile?.assignedStationName || profile?.assignedStationCode}
                    </span>
                    <span className="text-[10px] font-medium text-slate-400 shrink-0 ml-2">Designated</span>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={
                          centreMenuOpen
                            ? centreQuery
                            : selectedModalCenter
                            ? `${selectedModalCenter.stationNo ? `PS #${String(selectedModalCenter.stationNo).padStart(2, '0')} · ` : ''}${selectedModalCenter.name}`
                            : ''
                        }
                        onFocus={() => {
                          setCentreMenuOpen(true);
                          setCentreQuery('');
                        }}
                        onChange={(e) => {
                          setCentreQuery(e.target.value);
                          setCentreMenuOpen(true);
                        }}
                        placeholder="Search centre, PS #, or region (optional)..."
                        className="w-full h-9 pl-8 pr-7 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:outline-none text-xs"
                      />
                      {form.stationCode && !centreMenuOpen && (
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, stationCode: '' }))}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 border-0 bg-transparent p-0 cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    {centreMenuOpen && (
                      <div className="absolute left-0 right-0 mt-1 z-20 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setForm((f) => ({ ...f, stationCode: '' }));
                            setCentreMenuOpen(false);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between text-xs text-slate-600 cursor-pointer bg-transparent border-0"
                        >
                          <span>General / National (no specific centre)</span>
                          {!form.stationCode && <Check size={12} className="text-emerald-600" />}
                        </button>
                        {filteredModalCenters.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setForm((f) => ({ ...f, stationCode: c.code }));
                              setCentreMenuOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer bg-transparent border-0"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')} · ` : ''}
                                {c.name}
                              </p>
                              <p className="text-[10px] text-slate-400">{c.regionName}</p>
                            </div>
                            {form.stationCode === c.code && <Check size={12} className="text-emerald-600 shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">What happened?</label>
                <input
                  required
                  value={form.issue}
                  onChange={(e) => setForm((f) => ({ ...f, issue: e.target.value }))}
                  placeholder="e.g. Delayed opening of ballot box"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:outline-none text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Severity</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'INFO', label: 'Info', active: 'bg-blue-600 text-white border-blue-600' },
                      { id: 'WARNING', label: 'Warning', active: 'bg-amber-500 text-white border-amber-500' },
                      { id: 'CRITICAL', label: 'Critical', active: 'bg-red-600 text-white border-red-600' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, severity: s.id }))}
                      className={`py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        form.severity === s.id
                          ? s.active
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Details (optional)</label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Any additional context or names..."
                  className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:outline-none text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold border-0 bg-transparent cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingLog}
                  className="px-4 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005532] disabled:opacity-50 text-white font-bold border-0 cursor-pointer inline-flex items-center gap-1.5"
                >
                  {submittingLog && <Loader2 size={13} className="animate-spin" />}
                  <span>Submit Report</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
