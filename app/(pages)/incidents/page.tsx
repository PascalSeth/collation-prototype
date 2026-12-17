'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Search,
  Plus,
  RefreshCw,
  Loader2,
  X,
  Flame,
  History,
  User,
  Phone,
  Mail,
  ArrowRight,
  FileWarning,
  Ban,
  Send,
  ExternalLink,
  Check,
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { ROLE_LABELS, isAgentOrObserver, isSupervisorOrAbove } from '../../../lib/rbac';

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

const REMARK_PRESETS = [
  'Contacted centre agent & verified physical pink sheet figures.',
  'Escalated to National HQ Legal & Collation Desk for directive.',
  'Re-count completed with EC Returning Officer; numbers reconciled.',
  'Centre results placed on hold pending formal recount.',
];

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

function IntegrityRing({ pct, tone, size = 54 }: { pct: number; tone: 'emerald' | 'amber' | 'red'; size?: number }) {
  const stroke = 4.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(100, Math.max(0, pct)) / 100) * circ;
  const strokeColor = tone === 'red' ? '#f87171' : tone === 'amber' ? '#fbbf24' : '#34d399';
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <span className="absolute text-[11px] font-black text-white tabular-nums">{pct}%</span>
    </div>
  );
}

function severityStyles(sev: IncidentItem['severity']) {
  if (sev === 'CRITICAL') {
    return {
      borderLeft: 'border-l-red-500',
      badge: 'bg-red-50 text-red-700 border-red-200',
      dot: 'bg-red-500',
      label: 'Critical',
    };
  }
  if (sev === 'WARNING') {
    return {
      borderLeft: 'border-l-amber-500',
      badge: 'bg-amber-50 text-amber-800 border-amber-200',
      dot: 'bg-amber-500',
      label: 'Warning',
    };
  }
  return {
    borderLeft: 'border-l-sky-500',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
    dot: 'bg-sky-500',
    label: 'Info',
  };
}

function statusMeta(status: IncidentItem['status']) {
  switch (status) {
    case 'PENDING':
      return { label: 'Unchecked', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'INVESTIGATING':
      return { label: 'Investigating', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'UNDER_REVIEW':
      return { label: 'HQ Review', cls: 'bg-violet-50 text-violet-700 border-violet-200' };
    case 'BLOCKED':
      return { label: 'Centre Held', cls: 'bg-red-50 text-red-700 border-red-200' };
    case 'RESOLVED':
      return { label: 'Resolved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    default:
      return { label: status, cls: 'bg-slate-50 text-slate-700 border-slate-200' };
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

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'ACTIVE' | 'CRITICAL' | 'RESOLVED'>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'AUTO' | 'FIELD'>('ALL');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');

  // Case Dossier selection (always shown on desktop right pane; opens bottom-sheet on mobile)
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDossierOpen, setMobileDossierOpen] = useState(false);

  // Investigation form inside Dossier
  const [invStatus, setInvStatus] = useState<IncidentItem['status']>('INVESTIGATING');
  const [invNotes, setInvNotes] = useState('');
  const [updatingCase, setUpdatingCase] = useState(false);
  const [caseError, setCaseError] = useState('');
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);

  // Log Incident Modal
  const [showLogModal, setShowLogModal] = useState(false);
  const [submittingLog, setSubmittingLog] = useState(false);
  const [logError, setLogError] = useState('');
  const [centreQuery, setCentreQuery] = useState('');
  const [centreMenuOpen, setCentreMenuOpen] = useState(false);
  const [centreHighlight, setCentreHighlight] = useState(0);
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

  const isFieldObserver = isAgentOrObserver(profile?.role);
  const canInvestigate = isSupervisorOrAbove(profile?.role);
  const isRegCoord = profile?.role === 'REGIONAL_COORD';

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
            setForm((prev) => (prev.stationCode ? prev : { ...prev, stationCode: prof.assignedStationCode || '' }));
          }
        }
        if (incRes.ok) {
          const incData: IncidentItem[] = (await incRes.json()) || [];
          setIncidents(incData);
        }
        if (cenRes.ok) {
          const cenData: CenterOption[] = (await cenRes.json()) || [];
          setCenters(cenData);
        }
        if (regRes.ok) {
          const regData: RegionSummary[] = (await regRes.json()) || [];
          setRegions(regData);
        }
      } catch (err) {
        console.error('Error loading incidents desk:', err);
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

  // Scoped regions & centres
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

  // Summary metrics
  const metrics = useMemo(() => {
    const pending = incidents.filter((i) => i.status === 'PENDING').length;
    const activeReview = incidents.filter(
      (i) => i.status === 'INVESTIGATING' || i.status === 'UNDER_REVIEW' || i.status === 'BLOCKED'
    ).length;
    const resolved = incidents.filter((i) => i.status === 'RESOLVED').length;
    const openCritical = incidents.filter((i) => i.severity === 'CRITICAL' && i.status !== 'RESOLVED').length;
    const openTotal = pending + activeReview;

    const flaggedCenterIds = new Set(
      incidents.filter((i) => i.status !== 'RESOLVED' && i.stationId).map((i) => i.stationId)
    );
    const delegatesAtRisk = scopedCenters
      .filter((c) => flaggedCenterIds.has(c.id))
      .reduce((s, c) => s + (c.registeredVoters || 0), 0);
    const totalCentres = scopedCenters.length || 31;
    const cleanCentres = Math.max(0, totalCentres - flaggedCenterIds.size);
    const integrityPct = Math.round((cleanCentres / totalCentres) * 100);

    const heroTone: 'emerald' | 'amber' | 'red' =
      openCritical > 0 ? 'red' : openTotal > 0 ? 'amber' : 'emerald';

    return {
      pending,
      activeReview,
      resolved,
      openCritical,
      openTotal,
      cleanCentres,
      totalCentres,
      delegatesAtRisk,
      integrityPct,
      heroTone,
    };
  }, [incidents, scopedCenters]);

  // 16-Region Alert Radar
  const regionRadar = useMemo(() => {
    return scopedRegions.map((reg) => {
      const regOpen = incidents.filter((i) => i.regionId === reg.id && i.status !== 'RESOLVED');
      const hasCrit = regOpen.some((i) => i.severity === 'CRITICAL');
      const hasWarn = regOpen.length > 0;
      return {
        ...reg,
        openCount: regOpen.length,
        hasCrit,
        hasWarn,
      };
    });
  }, [scopedRegions, incidents]);

  // Filtered incidents list
  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (regionFilter !== 'ALL' && inc.regionId !== regionFilter) return false;
      if (sourceFilter === 'AUTO' && !inc.isAutoFlag) return false;
      if (sourceFilter === 'FIELD' && inc.isAutoFlag) return false;

      if (statusFilter === 'PENDING' && inc.status !== 'PENDING') return false;
      if (
        statusFilter === 'ACTIVE' &&
        inc.status !== 'INVESTIGATING' &&
        inc.status !== 'UNDER_REVIEW' &&
        inc.status !== 'BLOCKED'
      ) {
        return false;
      }
      if (statusFilter === 'CRITICAL' && !(inc.severity === 'CRITICAL' && inc.status !== 'RESOLVED')) {
        return false;
      }
      if (statusFilter === 'RESOLVED' && inc.status !== 'RESOLVED') return false;

      if (!q) return true;
      const psLabel = inc.stationNo ? `ps #${String(inc.stationNo).padStart(2, '0')} ps${inc.stationNo}` : '';
      return (
        inc.issue.toLowerCase().includes(q) ||
        inc.notes.toLowerCase().includes(q) ||
        inc.stationName.toLowerCase().includes(q) ||
        inc.stationCode.toLowerCase().includes(q) ||
        inc.region.toLowerCase().includes(q) ||
        inc.reportedBy.name.toLowerCase().includes(q) ||
        psLabel.includes(q)
      );
    });
  }, [incidents, regionFilter, sourceFilter, statusFilter, search]);

  // Keep selectedIncident synced with filtered list on desktop
  const selectedIncident = useMemo(() => {
    if (selectedId) {
      const exact = incidents.find((i) => i.id === selectedId);
      if (exact) return exact;
    }
    return filteredIncidents[0] || null;
  }, [incidents, filteredIncidents, selectedId]);

  const openCase = (inc: IncidentItem, openSheetOnMobile = true) => {
    setSelectedId(inc.id);
    setInvStatus(inc.status === 'PENDING' ? 'INVESTIGATING' : inc.status);
    setInvNotes('');
    setCaseError('');
    if (openSheetOnMobile) setMobileDossierOpen(true);
  };

  // Close searchable centre dropdown on outside click
  useEffect(() => {
    if (!centreMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (centrePickerRef.current && !centrePickerRef.current.contains(e.target as Node)) {
        setCentreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [centreMenuOpen]);

  // Searchable Voting Centre list for Log Modal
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
        c.regionCode.toLowerCase().includes(q) ||
        psStr.includes(q)
      );
    });
  }, [scopedCenters, centreQuery]);

  const openLogModal = () => {
    setLogError('');
    setCentreQuery('');
    setCentreMenuOpen(false);
    setCentreHighlight(0);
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
      showToast('ok', 'Incident logged and pushed to HQ triage queue.');
      await fetchAll();
      if (data.id) setSelectedId(data.id);
      window.dispatchEvent(new CustomEvent('incident-updated'));
    } catch {
      setLogError('Network error while submitting incident report.');
    } finally {
      setSubmittingLog(false);
    }
  };

  const handleInvestigationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIncident) return;
    setCaseError('');
    if (!invNotes.trim()) {
      setCaseError('Enter brief supervisory remarks for the audit log.');
      return;
    }
    setUpdatingCase(true);
    try {
      const res = await fetch('/api/incidents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedIncident.id,
          status: invStatus,
          notes: invNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCaseError(data.error || 'Failed to record supervisory action.');
        return;
      }
      setInvNotes('');
      showToast('ok', `Case updated to ${statusMeta(invStatus).label}`);
      await fetchAll();
      window.dispatchEvent(new CustomEvent('incident-updated'));
    } catch {
      setCaseError('Network error updating case.');
    } finally {
      setUpdatingCase(false);
    }
  };

  const handleQuickResolve = async (inc: IncidentItem) => {
    setQuickBusyId(inc.id);
    try {
      const res = await fetch('/api/incidents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: inc.id,
          status: 'RESOLVED',
          notes: 'Verified and cleared via triage quick-resolve.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Could not resolve incident.');
      } else {
        showToast('ok', `Cleared: ${inc.issue.slice(0, 42)}`);
        await fetchAll();
        window.dispatchEvent(new CustomEvent('incident-updated'));
      }
    } catch {
      showToast('err', 'Network error resolving incident.');
    } finally {
      setQuickBusyId(null);
    }
  };

  const heroGradient =
    metrics.heroTone === 'red'
      ? 'from-[#450a0a] via-[#7f1d1d] to-slate-900'
      : metrics.heroTone === 'amber'
      ? 'from-[#451a03] via-[#78350f] to-slate-900'
      : 'from-[#06381c] via-[#0a4a26] to-slate-900';

  const selectedRegionName = scopedRegions.find((r) => r.id === regionFilter)?.name || '';

  // Reusable Dossier Renderer (used in desktop right pane AND mobile bottom-sheet)
  const renderDossierContent = (inc: IncidentItem) => {
    const sev = severityStyles(inc.severity);
    const st = statusMeta(inc.status);
    const psTag = inc.stationNo ? `PS #${String(inc.stationNo).padStart(2, '0')}` : inc.stationCode || 'General';
    const overDelta =
      inc.overVotingFlag && inc.totalVotesCast !== null && inc.registeredVoters > 0
        ? inc.totalVotesCast - inc.registeredVoters
        : null;

    return (
      <div className="space-y-3.5 text-[11px]">
        {/* Case Summary Card */}
        <div className={`rounded-xl border border-slate-200/90 border-l-4 ${sev.borderLeft} bg-white p-3 space-y-2`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${sev.badge}`}>
                {sev.label}
              </span>
              <span className={`px-2 py-0.5 rounded-full border text-[9px] font-extrabold ${st.cls}`}>
                {st.label}
              </span>
              {inc.isAutoFlag && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-extrabold">
                  <Flame size={9} /> Auto-Flag
                </span>
              )}
            </div>
            <span className="text-[10px] text-slate-400 font-medium tabular-nums">
              {formatRelative(inc.createdAt)}
            </span>
          </div>

          <h3 className="text-xs sm:text-sm font-black text-slate-900 leading-snug">{inc.issue}</h3>

          {/* Centre & Region Context */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-slate-100 text-[10px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-black tabular-nums shrink-0">
                {psTag}
              </span>
              <span className="font-bold text-slate-800 truncate">
                {inc.stationName || 'General / National'}
              </span>
              {inc.region && (
                <span className="text-slate-500 truncate">· {inc.region}</span>
              )}
            </div>
            {inc.registeredVoters > 0 && (
              <span className="text-[9px] font-bold text-slate-500 tabular-nums shrink-0">
                {inc.registeredVoters.toLocaleString()} max album
              </span>
            )}
          </div>

          {/* Linked Over-voting Pink Sheet Alert */}
          {inc.pinkSheetId && (
            <div
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[10px] ${
                inc.overVotingFlag
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <FileWarning size={12} className="shrink-0" />
                <span className="font-bold truncate tabular-nums">
                  {inc.overVotingFlag && overDelta !== null
                    ? `Over-voting: ${inc.totalVotesCast?.toLocaleString()} cast vs ${inc.registeredVoters.toLocaleString()} max (+${overDelta.toLocaleString()})`
                    : `Linked Pink Sheet · Status: ${inc.pinkSheetStatus || 'SUBMITTED'}`}
                </span>
              </div>
              <Link
                href="/verification"
                className="inline-flex items-center gap-1 font-extrabold underline shrink-0"
              >
                Inspect <ExternalLink size={10} />
              </Link>
            </div>
          )}
        </div>

        {/* Reporter Provenance & Original Statement */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
              Reporter &amp; Field Statement
            </span>
            <span className="text-[9px] text-slate-400 tabular-nums">
              {new Date(inc.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center text-[10px] font-black shrink-0">
                {inc.reportedBy.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold text-slate-800 truncate">{inc.reportedBy.name}</p>
                <p className="text-[9px] text-slate-500">
                  {ROLE_LABELS[inc.reportedBy.role] || inc.reportedBy.role}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {inc.reportedBy.phone && (
                <a
                  href={`tel:${inc.reportedBy.phone}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-emerald-300 text-[10px] font-bold text-slate-700"
                >
                  <Phone size={10} className="text-emerald-600" /> Call
                </a>
              )}
              {inc.reportedBy.email && (
                <a
                  href={`mailto:${inc.reportedBy.email}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-emerald-300 text-[10px] font-bold text-slate-700"
                >
                  <Mail size={10} className="text-slate-500" /> Email
                </a>
              )}
            </div>
          </div>
          {inc.notes ? (
            <p className="text-[11px] text-slate-700 bg-white border border-slate-200/80 rounded-lg p-2.5 leading-relaxed">
              {inc.notes}
            </p>
          ) : (
            <p className="text-[10px] text-slate-400 italic">No additional field notes attached.</p>
          )}
        </div>

        {/* Supervisory Action Desk */}
        {canInvestigate && (
          <form onSubmit={handleInvestigationSubmit} className="rounded-xl border border-emerald-200/90 bg-emerald-50/40 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-950">
                <ShieldCheck size={12} className="text-emerald-700" /> Supervisory Decision
              </span>
              <span className="text-[9px] font-bold text-emerald-700 truncate">
                {profile?.name}
              </span>
            </div>

            {caseError && (
              <div className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[10px] font-semibold">
                {caseError}
              </div>
            )}

            {/* 4-Pill Status Picker */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { val: 'INVESTIGATING', label: 'Investigate', icon: Clock, activeCls: 'bg-blue-600 text-white border-blue-600' },
                  { val: 'UNDER_REVIEW', label: 'Escalate HQ', icon: Send, activeCls: 'bg-violet-600 text-white border-violet-600' },
                  { val: 'BLOCKED', label: 'Hold Centre', icon: Ban, activeCls: 'bg-red-600 text-white border-red-600' },
                  { val: 'RESOLVED', label: 'Resolve', icon: CheckCircle2, activeCls: 'bg-emerald-700 text-white border-emerald-700' },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = invStatus === opt.val;
                return (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setInvStatus(opt.val)}
                    className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] font-extrabold transition-all cursor-pointer ${
                      active ? opt.activeCls : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon size={11} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick Remark Chips */}
            <div className="flex items-center gap-1 flex-wrap">
              {REMARK_PRESETS.map((txt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setInvNotes(txt)}
                  className="px-2 py-0.5 rounded-full bg-white border border-slate-200 hover:border-emerald-400 text-[9px] font-semibold text-slate-600 hover:text-emerald-800 transition-colors cursor-pointer text-left"
                >
                  + {txt.slice(0, 34)}...
                </button>
              ))}
            </div>

            <textarea
              value={invNotes}
              onChange={(e) => setInvNotes(e.target.value)}
              rows={2}
              placeholder="Record verification findings, instructions to agent, or resolution basis..."
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:border-emerald-500 focus:outline-none text-[11px] text-slate-800 placeholder:text-slate-400 resize-none"
            />

            <button
              type="submit"
              disabled={updatingCase || !invNotes.trim()}
              className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {updatingCase ? (
                <>
                  <Loader2 size={12} className="animate-spin" /> Recording Audit Entry...
                </>
              ) : (
                <>
                  <Check size={12} /> Commit Decision to Audit Log
                </>
              )}
            </button>
          </form>
        )}

        {/* Immutable Audit Trail Timeline */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-700">
              <History size={12} className="text-slate-400" />
              Case Audit Trail ({inc.auditTrail.length})
            </span>
            <span className="text-[9px] text-slate-400">Immutable log</span>
          </div>

          {inc.auditTrail.length === 0 ? (
            <div className="py-5 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-[10px] text-slate-400">
              No supervisory actions logged yet.
            </div>
          ) : (
            <div className="relative pl-5 space-y-2.5 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {inc.auditTrail.map((log) => {
                const nodeColor =
                  log.actionLabel === 'RESOLVED'
                    ? 'bg-emerald-500'
                    : log.actionLabel === 'BLOCKED'
                    ? 'bg-red-500'
                    : log.actionLabel === 'INVESTIGATING'
                    ? 'bg-blue-500'
                    : log.actionLabel === 'UNDER_REVIEW'
                    ? 'bg-violet-500'
                    : 'bg-slate-700';
                return (
                  <div key={log.id} className="relative">
                    <span
                      className={`absolute -left-5 top-1.5 w-3.5 h-3.5 rounded-full border-2 border-white shadow-2xs ${nodeColor}`}
                    />
                    <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-slate-800 text-[11px]">{log.user.name}</span>
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[8px] font-bold">
                            {ROLE_LABELS[log.user.role] || log.user.role}
                          </span>
                        </div>
                        <span className="text-[9px] text-slate-400 tabular-nums">
                          {new Date(log.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] font-bold text-slate-700 flex-wrap">
                        <span>{log.action}</span>
                        {log.beforeValue && log.afterValue && log.beforeValue !== 'NONE' && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-slate-50 border border-slate-200 text-[8px] font-mono text-slate-500">
                            {log.beforeValue} <ArrowRight size={8} /> {log.afterValue}
                          </span>
                        )}
                      </div>
                      {log.reason && (
                        <p className="text-[10px] text-slate-600 bg-slate-50 rounded px-2 py-1.5 leading-relaxed">
                          {log.reason}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Editorial Integrity Command Hero */}
      <section
        className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${heroGradient} text-white p-3.5 sm:p-5 shadow-md transition-colors duration-500`}
      >
        <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl" />

        <div className="relative flex flex-col gap-3.5">
          {/* Top Row */}
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <IntegrityRing pct={metrics.integrityPct} tone={metrics.heroTone} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider">
                    #8 Vote Protection
                  </span>
                  <span className="text-[10px] text-white/75 font-medium tabular-nums">
                    {metrics.cleanCentres}/{metrics.totalCentres} Centres Clear
                    {metrics.delegatesAtRisk > 0 && (
                      <strong className="text-amber-300 ml-1.5">
                        · {metrics.delegatesAtRisk.toLocaleString()} delegates impacted
                      </strong>
                    )}
                  </span>
                </div>
                <h1 className="text-sm sm:text-lg font-black tracking-tight text-white leading-tight mt-0.5">
                  Incidents, Flags &amp; Audit Desk
                </h1>
                <div className="flex items-center gap-2 sm:gap-3 mt-1 text-[10px] sm:text-[11px] text-white/80 flex-wrap tabular-nums">
                  <span className={metrics.pending > 0 ? 'text-amber-300 font-bold' : ''}>
                    <strong className="text-white font-extrabold">{metrics.pending}</strong> Unchecked
                  </span>
                  <span className="text-white/30">·</span>
                  <span className={metrics.openCritical > 0 ? 'text-red-300 font-bold' : ''}>
                    <strong className="text-white font-extrabold">{metrics.openCritical}</strong> Critical
                  </span>
                  <span className="text-white/30">·</span>
                  <span>
                    <strong className="text-white font-extrabold">{metrics.activeReview}</strong> In Review
                  </span>
                  <span className="text-white/30">·</span>
                  <span className="text-emerald-300">
                    <strong className="text-white font-extrabold">{metrics.resolved}</strong> Resolved
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={openLogModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-400 text-white text-[11px] font-extrabold shadow-sm transition-colors cursor-pointer"
              >
                <Plus size={13} />
                <span>Log Incident</span>
              </button>
              <button
                type="button"
                onClick={() => fetchAll(true)}
                disabled={refreshing}
                aria-label="Sync incidents"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 transition-colors cursor-pointer"
              >
                <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* 16-Region Interactive Alert Radar */}
          {regionRadar.length > 1 && (
            <div className="pt-2.5 border-t border-white/12">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[9px] font-bold uppercase tracking-widest text-white/60">
                  16-Region Alert Radar — Tap region to inspect
                </span>
                {regionFilter !== 'ALL' && selectedRegionName && (
                  <button
                    type="button"
                    onClick={() => setRegionFilter('ALL')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[9px] font-bold text-white cursor-pointer"
                  >
                    <span>{selectedRegionName}</span>
                    <X size={9} />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-8 sm:grid-cols-[repeat(16,minmax(0,1fr))] gap-1">
                {regionRadar.map((reg) => {
                  const isSel = regionFilter === reg.id;
                  const dotCls = reg.hasCrit
                    ? 'bg-red-400 ring-2 ring-red-400/30'
                    : reg.hasWarn
                    ? 'bg-amber-400 ring-2 ring-amber-400/25'
                    : 'bg-emerald-400/80';
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => setRegionFilter(isSel ? 'ALL' : reg.id)}
                      title={`${reg.name}: ${reg.openCount} open alert${reg.openCount === 1 ? '' : 's'}`}
                      className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg transition-all cursor-pointer ${
                        isSel ? 'bg-white/22 ring-1 ring-white/80' : 'bg-white/7 hover:bg-white/14'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${dotCls}`} />
                      <span className="text-[8px] font-extrabold text-white/90 leading-none">
                        {reg.code.slice(0, 3)}
                      </span>
                      <span className="text-[8px] tabular-nums text-white/60 leading-none">
                        {reg.openCount > 0 ? reg.openCount : 'OK'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Toast */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[11px] font-semibold shadow-xs ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {toast.type === 'ok' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
            {toast.text}
          </span>
          <button type="button" onClick={() => setToast(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
            <X size={12} />
          </button>
        </div>
      )}

      {/* Triage Filter Bar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 shadow-xs space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {/* Status Pills */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
            {(
              [
                { id: 'ALL', label: `All (${incidents.length})` },
                { id: 'PENDING', label: `Unchecked (${metrics.pending})` },
                { id: 'CRITICAL', label: `Critical (${metrics.openCritical})` },
                { id: 'ACTIVE', label: `In Review (${metrics.activeReview})` },
                { id: 'RESOLVED', label: `Resolved (${metrics.resolved})` },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap transition-all cursor-pointer ${
                    active
                      ? tab.id === 'CRITICAL'
                        ? 'bg-red-600 text-white'
                        : tab.id === 'PENDING'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search + Source + Region */}
          <div className="flex items-center gap-1.5 flex-1 sm:max-w-md">
            <div className="relative flex-1 min-w-0">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search issue, PS #, centre, reporter..."
                className="w-full pl-7 pr-6 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'ALL' | 'AUTO' | 'FIELD')}
              className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Sources</option>
              <option value="AUTO">Auto-Flags</option>
              <option value="FIELD">Field Reports</option>
            </select>
            {!isRegCoord && (
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="hidden md:block px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 focus:outline-none cursor-pointer max-w-[130px]"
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
      </div>

      {/* Main Split-Desk Workspace */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2 bg-white border border-slate-200/80 rounded-xl">
          <Loader2 size={20} className="animate-spin text-emerald-700" />
          <p className="text-[11px] font-semibold">Loading Integrity Flags &amp; Audit Queue...</p>
        </div>
      ) : filteredIncidents.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
            <ShieldCheck size={22} />
          </div>
          <div>
            <p className="text-xs font-extrabold text-slate-800">
              {incidents.length === 0 ? 'All 31 Voting Centres Clear' : 'No incidents match your filter'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 max-w-sm mx-auto">
              {incidents.length === 0
                ? 'No over-voting flags or field security reports have been raised for this event.'
                : 'Reset the region, status, or search filter to view other logged incidents.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={openLogModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer"
            >
              <Plus size={12} /> Log Field Incident
            </button>
            {incidents.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                  setSourceFilter('ALL');
                  if (!isRegCoord) setRegionFilter('ALL');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          {/* Left Column: Triage Queue */}
          <div className="lg:col-span-7 space-y-2">
            {filteredIncidents.map((inc) => {
              const sev = severityStyles(inc.severity);
              const st = statusMeta(inc.status);
              const isSelected = selectedIncident?.id === inc.id;
              const psTag = inc.stationNo
                ? `PS #${String(inc.stationNo).padStart(2, '0')}`
                : inc.stationCode || 'General';
              const latestAudit = inc.auditTrail[inc.auditTrail.length - 1];

              return (
                <div
                  key={inc.id}
                  onClick={() => openCase(inc, true)}
                  className={`bg-white rounded-xl border border-l-4 ${sev.borderLeft} p-3 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-slate-900/30 ring-2 ring-emerald-500/20 shadow-sm'
                      : 'border-slate-200/80 hover:border-slate-300 shadow-2xs'
                  }`}
                >
                  {/* Row 1: Severity + Source + Status + Time */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${sev.badge}`}>
                        {sev.label}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full border text-[9px] font-extrabold ${st.cls}`}>
                        {st.label}
                      </span>
                      {inc.isAutoFlag && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[8px] font-extrabold uppercase">
                          <Flame size={8} /> Auto-Flag
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium tabular-nums">
                      {formatRelative(inc.createdAt)}
                    </span>
                  </div>

                  {/* Row 2: Issue Headline & Notes */}
                  <h3 className="text-xs font-extrabold text-slate-900 leading-snug mt-1.5">
                    {inc.issue}
                  </h3>
                  {inc.notes && (
                    <p className="text-[10px] text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                      {inc.notes}
                    </p>
                  )}

                  {/* Row 3: Centre & Region Pill + Over-voting delta */}
                  <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-100 flex-wrap text-[10px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-[9px] font-black tabular-nums shrink-0">
                        {psTag}
                      </span>
                      <span className="font-bold text-slate-700 truncate">
                        {inc.stationName || 'General Location'}
                      </span>
                      {inc.regionCode && (
                        <span className="px-1 py-0.2 rounded bg-slate-50 border border-slate-200 text-[8px] font-extrabold text-slate-500 shrink-0">
                          {inc.regionCode}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-[9px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <User size={9} className="text-slate-400" />
                        <strong className="text-slate-700">{inc.reportedBy.name}</strong>
                      </span>
                    </div>
                  </div>

                  {/* Row 4: Latest Audit Preview + Quick Actions */}
                  <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-slate-50">
                    <div className="min-w-0 flex items-center gap-1 text-[9px] text-slate-500 truncate">
                      <History size={10} className="text-slate-400 shrink-0" />
                      {latestAudit ? (
                        <span className="truncate">
                          <strong className="text-slate-700">{inc.auditTrail.length}</strong> log
                          {inc.auditTrail.length > 1 ? 's' : ''} · {latestAudit.action}
                        </span>
                      ) : (
                        <span>Awaiting first review</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {inc.status !== 'RESOLVED' && canInvestigate && (
                        <button
                          type="button"
                          disabled={quickBusyId === inc.id}
                          onClick={() => handleQuickResolve(inc)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-[9px] font-extrabold cursor-pointer"
                        >
                          {quickBusyId === inc.id ? (
                            <Loader2 size={9} className="animate-spin" />
                          ) : (
                            <Check size={9} />
                          )}
                          Resolve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openCase(inc, true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[9px] font-extrabold cursor-pointer"
                      >
                        Dossier <ArrowRight size={9} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column (Desktop Sticky Case Dossier) */}
          <aside className="hidden lg:block lg:col-span-5 sticky top-4">
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <ShieldAlert size={12} className="text-red-600" /> Active Case Dossier
                </span>
                {selectedIncident && (
                  <span className="text-[9px] font-mono text-slate-400">
                    #{selectedIncident.id.slice(-6).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="p-3.5 max-h-[calc(100dvh-160px)] overflow-y-auto">
                {selectedIncident ? (
                  renderDossierContent(selectedIncident)
                ) : (
                  <p className="text-center py-12 text-[11px] text-slate-400">
                    Select an incident from the queue to inspect its dossier and audit log.
                  </p>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ==================== MOBILE / TABLET CASE DOSSIER BOTTOM-SHEET ==================== */}
      {mobileDossierOpen && selectedIncident && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex items-end justify-center bg-slate-900/55 backdrop-blur-[2px]"
          onClick={() => setMobileDossierOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl shadow-2xl border-t border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert size={14} className="text-red-400 shrink-0" />
                <span className="text-xs font-black truncate">
                  Case Dossier · #{selectedIncident.id.slice(-6).toUpperCase()}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDossierOpen(false)}
                className="p-1 rounded-lg hover:bg-white/15 text-white/80 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-3.5 overflow-y-auto">{renderDossierContent(selectedIncident)}</div>
          </div>
        </div>
      )}

      {/* ==================== LOG INCIDENT MODAL ==================== */}
      {showLogModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !submittingLog && setShowLogModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="log-incident-title"
            className="w-full sm:max-w-[440px] bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200/90 max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Minimal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 shrink-0">
              <h2 id="log-incident-title" className="text-sm font-semibold text-slate-900">
                Log incident
              </h2>
              <button
                type="button"
                disabled={submittingLog}
                onClick={() => setShowLogModal(false)}
                aria-label="Close"
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleLogSubmit} className="flex flex-col min-h-0">
              <div className="overflow-y-auto px-5 py-4 space-y-4">
                {logError && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                    {logError}
                  </p>
                )}

                {/* Searchable Voting Centre */}
                <div ref={centrePickerRef} className="relative">
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="inc-centre-search" className="text-xs font-medium text-slate-700">
                      Voting centre
                    </label>
                    {!isFieldObserver && (
                      <span className="text-[11px] text-slate-400">Optional</span>
                    )}
                  </div>

                  {isFieldObserver && profile?.assignedStationCode ? (
                    <div className="px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 font-medium">
                      {profile.assignedStationName || profile.assignedStationCode}{' '}
                      <span className="text-slate-400 font-mono">({profile.assignedStationCode})</span>
                    </div>
                  ) : selectedModalCenter && !centreMenuOpen ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70">
                      <button
                        type="button"
                        onClick={() => {
                          setCentreQuery('');
                          setCentreHighlight(0);
                          setCentreMenuOpen(true);
                        }}
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                      >
                        {selectedModalCenter.stationNo && (
                          <span className="text-[10px] font-semibold text-slate-500 tabular-nums shrink-0">
                            PS #{String(selectedModalCenter.stationNo).padStart(2, '0')}
                          </span>
                        )}
                        <span className="text-xs font-medium text-slate-900 truncate">
                          {selectedModalCenter.name}
                        </span>
                        <span className="text-[11px] text-slate-400 truncate shrink-0">
                          · {selectedModalCenter.regionName}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setForm((f) => ({ ...f, stationCode: '' }));
                          setCentreQuery('');
                          setCentreMenuOpen(false);
                        }}
                        aria-label="Clear voting centre"
                        className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="relative">
                        <Search
                          size={13}
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          id="inc-centre-search"
                          type="text"
                          value={centreQuery}
                          onFocus={() => setCentreMenuOpen(true)}
                          onChange={(e) => {
                            setCentreQuery(e.target.value);
                            setCentreMenuOpen(true);
                            setCentreHighlight(0);
                          }}
                          onKeyDown={(e) => {
                            if (!centreMenuOpen) {
                              if (e.key === 'ArrowDown') setCentreMenuOpen(true);
                              return;
                            }
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setCentreHighlight((prev) =>
                                Math.min(filteredModalCenters.length - 1, prev + 1)
                              );
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setCentreHighlight((prev) => Math.max(0, prev - 1));
                            } else if (e.key === 'Enter' && filteredModalCenters[centreHighlight]) {
                              e.preventDefault();
                              const chosen = filteredModalCenters[centreHighlight];
                              setForm((f) => ({ ...f, stationCode: chosen.code }));
                              setCentreQuery('');
                              setCentreMenuOpen(false);
                            } else if (e.key === 'Escape') {
                              setCentreMenuOpen(false);
                            }
                          }}
                          placeholder="Search by PS #, centre name, or region..."
                          autoComplete="off"
                          className="w-full pl-8 pr-7 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/5 transition-colors"
                        />
                        {centreQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setCentreQuery('');
                              setCentreHighlight(0);
                            }}
                            aria-label="Clear search"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      {centreMenuOpen && (
                        <div className="mt-1.5 rounded-lg border border-slate-200 bg-white shadow-md max-h-48 overflow-y-auto divide-y divide-slate-100">
                          {filteredModalCenters.length === 0 ? (
                            <p className="px-3 py-4 text-center text-xs text-slate-400">
                              No voting centre matches &ldquo;{centreQuery}&rdquo;
                            </p>
                          ) : (
                            filteredModalCenters.map((c, idx) => {
                              const isHighlighted = idx === centreHighlight;
                              const isPicked = form.stationCode === c.code;
                              return (
                                <button
                                  key={c.code}
                                  type="button"
                                  onMouseEnter={() => setCentreHighlight(idx)}
                                  onClick={() => {
                                    setForm((f) => ({ ...f, stationCode: c.code }));
                                    setCentreQuery('');
                                    setCentreMenuOpen(false);
                                  }}
                                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                                    isHighlighted ? 'bg-slate-100/90' : 'bg-white hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-[10px] font-semibold text-slate-400 tabular-nums w-10 shrink-0">
                                      {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')}` : c.code}
                                    </span>
                                    <span className="text-xs font-medium text-slate-900 truncate">
                                      {c.name}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[11px] text-slate-400">
                                      {c.regionName}
                                    </span>
                                    {isPicked && <Check size={12} className="text-slate-900" />}
                                  </div>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Summary */}
                <div>
                  <label htmlFor="inc-issue" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Summary
                  </label>
                  <input
                    id="inc-issue"
                    required
                    autoFocus
                    value={form.issue}
                    onChange={(e) => setForm((f) => ({ ...f, issue: e.target.value }))}
                    placeholder="e.g. Presiding officer refused party agent signature"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/5 transition-colors"
                  />
                </div>

                {/* Severity Segmented Control */}
                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-1.5">Severity</span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100">
                    {(
                      [
                        { val: 'CRITICAL', label: 'Critical', dot: 'bg-red-500' },
                        { val: 'WARNING', label: 'Warning', dot: 'bg-amber-500' },
                        { val: 'INFO', label: 'Info', dot: 'bg-sky-500' },
                      ] as const
                    ).map((tier) => {
                      const active = form.severity === tier.val;
                      return (
                        <button
                          key={tier.val}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, severity: tier.val }))}
                          className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                            active
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${tier.dot}`} />
                          <span>{tier.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="inc-notes" className="text-xs font-medium text-slate-700">
                      Notes
                    </label>
                    <span className="text-[11px] text-slate-400">Optional</span>
                  </div>
                  <textarea
                    id="inc-notes"
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="Add names, ballot counts, or context..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/5 transition-colors resize-none"
                  />
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-3 px-5 py-3 bg-slate-50/70 border-t border-slate-100 shrink-0">
                <span className="text-[11px] text-slate-400 truncate">
                  {profile?.name ? `Filing as ${profile.name}` : ''}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={submittingLog}
                    onClick={() => setShowLogModal(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingLog || !form.issue.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    {submittingLog && <Loader2 size={12} className="animate-spin" />}
                    <span>Log incident</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
