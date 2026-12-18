'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Search,
  RefreshCw,
  Loader2,
  ArrowRight,
  Lock,
  ArrowLeft,
  FileText,
  Download,
  X,
  ExternalLink,
  Copy,
  Check,
  SlidersHorizontal,
  ChevronDown,
} from 'lucide-react';
import { ROLE_LABELS, canAccessAuditTrail } from '../../../lib/rbac';

type AuditCategory = 'ALL' | 'PINK_SHEET' | 'INCIDENT' | 'CERTIFICATION' | 'USER' | 'SYSTEM';
type TimeRange = 'all' | '24h' | '7d';

interface AuditLogItem {
  id: string;
  user: string;
  userRole: string;
  userEmail: string;
  userCustomId: string;
  assignedRegion: string;
  assignedStation: string;
  assignedConstituency: string;
  action: string;
  actionLabel: string;
  category: Exclude<AuditCategory, 'ALL'>;
  targetEntity: string;
  targetId: string;
  targetDisplay: string;
  fieldChanged: string;
  beforeValue: string;
  afterValue: string;
  reason: string;
  entryMethod: string;
  ipAddress: string;
  timestamp: string;
}

interface AuditCounts {
  ALL: number;
  PINK_SHEET: number;
  INCIDENT: number;
  CERTIFICATION: number;
  USER: number;
  SYSTEM: number;
}

interface ParsedDiffRow {
  key: string;
  label: string;
  before: string;
  after: string;
  delta: number | null;
}

function tryParseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw?.trim();
  if (!trimmed || !trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

function computeJsonDiff(
  beforeRaw: string,
  afterRaw: string,
  candidateNames: Record<string, string>
): ParsedDiffRow[] | null {
  const beforeObj = tryParseJsonObject(beforeRaw);
  const afterObj = tryParseJsonObject(afterRaw);
  if (!beforeObj && !afterObj) return null;

  const specialLabels: Record<string, string> = {
    REJECTED: 'Rejected Ballots',
    SPOILED: 'Spoiled Ballots',
  };

  const keys = Array.from(new Set([...Object.keys(beforeObj || {}), ...Object.keys(afterObj || {})]));
  const rows: ParsedDiffRow[] = [];

  for (const key of keys) {
    const bVal = beforeObj ? beforeObj[key] : undefined;
    const aVal = afterObj ? afterObj[key] : undefined;
    const bStr = bVal === undefined || bVal === null ? '—' : String(bVal);
    const aStr = aVal === undefined || aVal === null ? '—' : String(aVal);
    if (bStr === aStr) continue;

    // On initial submission (no beforeObj), skip 0-vote entries so only actual recorded votes appear
    if (!beforeObj && (aVal === 0 || aStr === '0')) continue;

    const bNum = typeof bVal === 'number' ? bVal : Number(bVal);
    const aNum = typeof aVal === 'number' ? aVal : Number(aVal);
    const delta = !Number.isNaN(bNum) && !Number.isNaN(aNum) && bVal !== undefined && aVal !== undefined
      ? aNum - bNum
      : null;

    rows.push({
      key,
      label: specialLabels[key] || candidateNames[key] || key,
      before: bStr,
      after: aStr,
      delta,
    });
  }

  // Keep Ballot #8 (NEC-08) first when present, then largest change / vote total
  rows.sort((a, b) => {
    if (a.key === 'NEC-08') return -1;
    if (b.key === 'NEC-08') return 1;
    const aMag = a.delta !== null ? Math.abs(a.delta) : Number(a.after) || 0;
    const bMag = b.delta !== null ? Math.abs(b.delta) : Number(b.after) || 0;
    return bMag - aMag;
  });

  return rows;
}

function actionTone(label: string, action: string): string {
  const s = `${label} ${action}`.toLowerCase();
  if (s.includes('verified') || s.includes('resolved') || s.includes('certified') || s.includes('reactivated') || s.includes('deployed')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s.includes('rejected') || s.includes('blocked') || s.includes('suspended') || s.includes('over-voting') || s.includes('deleted') || s.includes('reported')) {
    return 'bg-red-50 text-red-700 border-red-200';
  }
  if (s.includes('revised') || s.includes('correction') || s.includes('investigating') || s.includes('reset') || s.includes('under_review')) {
    return 'bg-blue-50 text-blue-700 border-blue-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function categoryRoute(cat: Exclude<AuditCategory, 'ALL'>): { href: string; label: string } | null {
  switch (cat) {
    case 'PINK_SHEET':
      return { href: '/pink-sheets', label: 'Pink Sheets' };
    case 'INCIDENT':
      return { href: '/incidents', label: 'Incidents' };
    case 'CERTIFICATION':
      return { href: '/regions', label: 'Regional Map' };
    case 'USER':
      return { href: '/agents', label: 'Field Agents' };
    default:
      return null;
  }
}

function formatDayHeading(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export default function AuditPage() {
  const [profile, setProfile] = useState<{ id: string; role: string; name: string } | null>(null);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [counts, setCounts] = useState<AuditCounts>({
    ALL: 0,
    PINK_SHEET: 0,
    INCIDENT: 0,
    CERTIFICATION: 0,
    USER: 0,
    SYSTEM: 0,
  });
  const [totalMatched, setTotalMatched] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [candidateNames, setCandidateNames] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Filters (default to Pink Sheets so voting changes entered by agents show first)
  const [category, setCategory] = useState<AuditCategory>('PINK_SHEET');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [range, setRange] = useState<TimeRange>('all');
  const [changesOnly, setChangesOnly] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [limit, setLimit] = useState(100);

  // Inspector selection
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [showRawDiff, setShowRawDiff] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Debounce search input for smooth server queries
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 260);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    fetch('/api/auth/profile')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setProfile(data))
      .catch(() => {});
  }, []);

  const fetchLogs = useCallback(
    async (opts?: { manual?: boolean; more?: boolean; nextLimit?: number }) => {
      if (opts?.manual) setRefreshing(true);
      if (opts?.more) setLoadingMore(true);
      const effectiveLimit = opts?.nextLimit ?? limit;
      try {
        const params = new URLSearchParams();
        if (category !== 'ALL') params.set('category', category);
        if (roleFilter !== 'ALL') params.set('role', roleFilter);
        if (range !== 'all') params.set('range', range);
        if (changesOnly) params.set('changesOnly', 'true');
        if (debouncedSearch) params.set('q', debouncedSearch);
        params.set('limit', String(effectiveLimit));

        const res = await fetch(`/api/audit?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setLogs(Array.isArray(data.items) ? data.items : []);
          if (data.counts) setCounts(data.counts);
          setTotalMatched(typeof data.totalMatched === 'number' ? data.totalMatched : 0);
          setHasMore(Boolean(data.hasMore));
          if (data.candidateNames) setCandidateNames(data.candidateNames);
        }
      } catch (err) {
        console.error('Error fetching audit logs:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [category, roleFilter, range, changesOnly, debouncedSearch, limit]
  );

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Keep selected item synced with current list on desktop
  const selectedLog = useMemo(() => {
    if (selectedId) {
      const found = logs.find((l) => l.id === selectedId);
      if (found) return found;
    }
    return logs[0] || null;
  }, [logs, selectedId]);

  // Group logs by day for clean chronological scanning
  const groupedLogs = useMemo(() => {
    const groups: Array<{ day: string; items: AuditLogItem[] }> = [];
    for (const log of logs) {
      const day = formatDayHeading(log.timestamp);
      const last = groups[groups.length - 1];
      if (last && last.day === day) {
        last.items.push(log);
      } else {
        groups.push({ day, items: [log] });
      }
    }
    return groups;
  }, [logs]);

  const hasAccess = canAccessAuditTrail(profile?.role);

  if (profile && !hasAccess) {
    return (
      <div className="py-16 text-center space-y-4 max-w-md mx-auto">
        <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200">
          <Lock size={20} />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Audit trail restricted</h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            This ledger is accessible only to Regional Coordinators, HQ Administrators, and Super Administrators.
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            Signed in as <strong>{ROLE_LABELS[profile.role] || profile.role}</strong>
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 pt-1">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white font-semibold text-xs rounded-lg hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft size={13} /> Dashboard
          </Link>
          <Link
            href="/pink-sheets"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 font-semibold text-xs rounded-lg hover:bg-slate-50 transition-colors"
          >
            <FileText size={13} /> Pink Sheets
          </Link>
        </div>
      </div>
    );
  }

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const exportCSV = () => {
    if (logs.length === 0) return;
    const headers = [
      'Timestamp',
      'Actor',
      'Role',
      'Action',
      'Category',
      'Target Entity',
      'Target',
      'Field',
      'Before',
      'After',
      'Reason',
      'Method',
    ];
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const rows = logs.map((l) => [
      l.timestamp,
      esc(l.user),
      l.userRole,
      esc(l.action),
      l.category,
      l.targetEntity,
      esc(l.targetDisplay),
      esc(l.fieldChanged),
      esc(l.beforeValue),
      esc(l.afterValue),
      esc(l.reason),
      l.entryMethod,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ndc_audit_trail_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderInspector = (log: AuditLogItem) => {
    const jsonDiff = computeJsonDiff(log.beforeValue, log.afterValue, candidateNames);
    const hasScalarDiff = !jsonDiff && Boolean(log.beforeValue || log.afterValue);
    const linkInfo = categoryRoute(log.category);

    return (
      <div className="space-y-4 text-xs">
        {/* Top Action & Meta */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${actionTone(log.actionLabel, log.action)}`}>
              {log.actionLabel || log.action}
            </span>
            <button
              type="button"
              onClick={() => copyValue('id', log.id)}
              className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 hover:text-slate-700 cursor-pointer"
              title="Copy event ID"
            >
              <span>#{log.id.slice(-8).toUpperCase()}</span>
              {copiedId === 'id' ? <Check size={10} className="text-emerald-600" /> : <Copy size={10} />}
            </button>
          </div>
          <h3 className="text-sm font-semibold text-slate-900 leading-snug">{log.action}</h3>
          <p className="text-[11px] text-slate-400 tabular-nums">
            {new Date(log.timestamp).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' })}
          </p>
        </div>

        {/* Actor & Target Grid */}
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200/80 bg-white">
          <div className="p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-medium text-slate-400">Actor</p>
              <p className="font-semibold text-slate-900 truncate mt-0.5">{log.user}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {ROLE_LABELS[log.userRole] || log.userRole}
                {log.userEmail ? ` · ${log.userEmail}` : ''}
              </p>
            </div>
            {(log.assignedStation || log.assignedRegion) && (
              <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-medium text-slate-600 shrink-0 max-w-[140px] truncate">
                {log.assignedStation || log.assignedRegion}
              </span>
            )}
          </div>

          <div className="p-3 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-medium text-slate-400">Target ({log.targetEntity})</p>
              <p className="font-medium text-slate-900 mt-0.5 break-words">{log.targetDisplay}</p>
              {log.targetDisplay !== log.targetId && (
                <p className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">{log.targetId}</p>
              )}
            </div>
            {linkInfo && (
              <Link
                href={linkInfo.href}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 hover:border-slate-400 text-[10px] font-medium text-slate-700 shrink-0"
              >
                {linkInfo.label} <ExternalLink size={10} />
              </Link>
            )}
          </div>
        </div>

        {/* Smart Diff Section */}
        {jsonDiff && (
          <div className="rounded-lg border border-slate-200/80 bg-white overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-700">
                Vote tally diff ({jsonDiff.length} changed)
              </span>
              <button
                type="button"
                onClick={() => setShowRawDiff((v) => !v)}
                className="text-[10px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                {showRawDiff ? 'Structured view' : 'Raw JSON'}
              </button>
            </div>

            {showRawDiff ? (
              <div className="p-3 space-y-2 font-mono text-[10px] bg-slate-50/40">
                <div>
                  <p className="text-slate-400 font-sans mb-0.5">Before</p>
                  <pre className="p-2 rounded bg-white border border-slate-200 overflow-x-auto text-slate-600">
                    {log.beforeValue}
                  </pre>
                </div>
                <div>
                  <p className="text-slate-400 font-sans mb-0.5">After</p>
                  <pre className="p-2 rounded bg-white border border-slate-200 overflow-x-auto text-slate-900">
                    {log.afterValue}
                  </pre>
                </div>
              </div>
            ) : jsonDiff.length === 0 ? (
              <p className="px-3 py-3 text-[11px] text-slate-400">No numeric tally values changed.</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {jsonDiff.map((row) => (
                  <div key={row.key} className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-slate-800 truncate">{row.label}</span>
                    <div className="flex items-center gap-1.5 font-mono tabular-nums shrink-0">
                      <span className="text-slate-400 line-through">{row.before}</span>
                      <ArrowRight size={10} className="text-slate-300" />
                      <span className="font-semibold text-slate-900">{row.after}</span>
                      {row.delta !== null && (
                        <span
                          className={`px-1 py-0.2 rounded text-[10px] font-semibold ${
                            row.delta > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                          }`}
                        >
                          {row.delta > 0 ? `+${row.delta}` : row.delta}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {hasScalarDiff && (
          <div className="rounded-lg border border-slate-200/80 bg-white p-3 space-y-1.5">
            <p className="text-[10px] font-medium text-slate-400">
              Change{log.fieldChanged ? ` · ${log.fieldChanged}` : ''}
            </p>
            <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
              <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 line-through">
                {log.beforeValue || 'none'}
              </span>
              <ArrowRight size={12} className="text-slate-400" />
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                {log.afterValue || 'none'}
              </span>
            </div>
          </div>
        )}

        {/* Reason / Statement */}
        {log.reason && (
          <div className="space-y-1">
            <p className="text-[10px] font-medium text-slate-400">Reason / Statement</p>
            <p className="p-3 rounded-lg border border-slate-200/80 bg-slate-50/70 text-slate-700 leading-relaxed">
              {log.reason}
            </p>
          </div>
        )}

        {/* Metadata Footer */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px] text-slate-400">
          <div className="flex items-center gap-2">
            <span>Method: <strong className="text-slate-600">{log.entryMethod}</strong></span>
            {log.ipAddress && <span>· IP: <strong className="text-slate-600 font-mono">{log.ipAddress}</strong></span>}
          </div>
          <button
            type="button"
            onClick={() => copyValue('json', JSON.stringify(log, null, 2))}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
          >
            {copiedId === 'json' ? <Check size={10} className="text-emerald-600" /> : <Copy size={10} />}
            {copiedId === 'json' ? 'Copied' : 'Copy JSON'}
          </button>
        </div>
      </div>
    );
  };

  const categoryTabs: Array<{ id: AuditCategory; label: string; count: number }> = [
    { id: 'ALL', label: 'All', count: counts.ALL },
    { id: 'PINK_SHEET', label: 'Pink Sheets', count: counts.PINK_SHEET },
    { id: 'INCIDENT', label: 'Incidents', count: counts.INCIDENT },
    { id: 'CERTIFICATION', label: 'Certifications', count: counts.CERTIFICATION },
    { id: 'USER', label: 'Agents & Users', count: counts.USER },
    { id: 'SYSTEM', label: 'System', count: counts.SYSTEM },
  ];

  return (
    <div className="space-y-3.5">
      {/* Clean Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Audit trail</h1>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold tabular-nums">
              {totalMatched.toLocaleString()} {totalMatched === 1 ? 'event' : 'events'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Immutable log of pink sheet submissions, revisions, incident actions, agent deployments, and certifications
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Time Range Switcher */}
          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200/70 text-[11px]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: '24h', label: '24h' },
                { id: '7d', label: '7d' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setRange(opt.id);
                  setLimit(100);
                }}
                className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                  range === opt.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={logs.length === 0}
            onClick={exportCSV}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-[11px] font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <Download size={12} />
            <span>CSV</span>
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => fetchLogs({ manual: true })}
            aria-label="Refresh audit trail"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-slate-600 transition-colors cursor-pointer"
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Category Tabs + Filter Bar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 space-y-2.5">
        {/* Categories */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {categoryTabs.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCategory(tab.id);
                  setLimit(100);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] tabular-nums ${
                    active ? 'text-white/70' : 'text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search + Role + Diffs Toggle */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-0">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setLimit(100);
              }}
              placeholder="Search actor, centre, action, target, or reason..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-900 focus:outline-none text-xs text-slate-900 placeholder:text-slate-400"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setLimit(100);
              }}
              className="flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-700 focus:outline-none focus:border-slate-900 cursor-pointer"
            >
              <option value="ALL">All roles</option>
              <option value="SUPER_ADMIN">Super Admin</option>
              <option value="HQ_ADMIN">HQ Admin</option>
              <option value="REGIONAL_COORD">Regional Coord.</option>
              <option value="COLLATION_AGENT">Collation Agent</option>
              <option value="POLLING_OBSERVER">Polling Observer</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setChangesOnly((v) => !v);
                setLimit(100);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                changesOnly
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal size={11} />
              <span>Diffs only</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Master-Detail Ledger */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 bg-white border border-slate-200/80 rounded-xl text-xs text-slate-400">
          <Loader2 size={16} className="animate-spin text-slate-600" />
          <span>Loading audit trail...</span>
        </div>
      ) : logs.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl py-14 px-4 text-center space-y-2">
          <p className="text-xs font-semibold text-slate-800">No audit records found</p>
          <p className="text-[11px] text-slate-400">
            {debouncedSearch || category !== 'ALL' || roleFilter !== 'ALL' || changesOnly || range !== 'all'
              ? 'Adjust your filters or time range to see more activity.'
              : 'Actions such as pink sheet submissions, revisions, and agent changes will appear here.'}
          </p>
          {(debouncedSearch || category !== 'ALL' || roleFilter !== 'ALL' || changesOnly || range !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setCategory('ALL');
                setRoleFilter('ALL');
                setChangesOnly(false);
                setRange('all');
              }}
              className="mt-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          {/* Chronological Ledger Feed */}
          <div className="lg:col-span-7 space-y-3">
            {groupedLogs.map((group) => (
              <div key={group.day} className="space-y-1.5">
                <div className="flex items-center gap-2 px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group.day}
                  </span>
                  <span className="h-px flex-1 bg-slate-200/70" />
                  <span className="text-[10px] text-slate-400 tabular-nums">{group.items.length}</span>
                </div>

                <div className="bg-white border border-slate-200/80 rounded-xl divide-y divide-slate-100 overflow-hidden">
                  {group.items.map((log) => {
                    const isSelected = selectedLog?.id === log.id;
                    const jsonDiff = computeJsonDiff(log.beforeValue, log.afterValue, candidateNames);
                    const timeStr = new Date(log.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <button
                        key={log.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(log.id);
                          setShowRawDiff(false);
                          setMobileInspectorOpen(true);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer flex items-start gap-3 ${
                          isSelected ? 'bg-slate-50 ring-1 ring-inset ring-slate-900/10' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        {/* Timestamp column */}
                        <span className="text-[10px] font-mono text-slate-400 tabular-nums pt-0.5 w-11 shrink-0">
                          {timeStr}
                        </span>

                        {/* Event details */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {log.action}
                            </p>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold shrink-0 ${actionTone(
                                log.actionLabel,
                                log.action
                              )}`}
                            >
                              {log.actionLabel || log.targetEntity}
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-600 truncate">
                            <span className="font-medium text-slate-800">{log.targetDisplay}</span>
                          </p>

                          <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-slate-400">
                            <span className="truncate">
                              <strong className="font-medium text-slate-600">{log.user}</strong> ·{' '}
                              {ROLE_LABELS[log.userRole] || log.userRole}
                            </span>

            {/* Compact inline vote changes entered/edited by agent */}
            {jsonDiff && jsonDiff.length > 0 ? (
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                {jsonDiff.slice(0, 3).map((row) => (
                  <span
                    key={row.key}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium tabular-nums border ${
                      row.key === 'NEC-08'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold'
                        : 'bg-slate-50 border-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span className="truncate max-w-[115px]">{row.label}</span>
                    {row.before !== '—' ? (
                      <span className="font-mono">
                        <span className="text-slate-400 line-through">{row.before}</span>
                        <span className="mx-0.5 text-slate-400">→</span>
                        <strong className="text-slate-900">{row.after}</strong>
                        {row.delta !== null && (
                          <span className={row.delta > 0 ? 'text-emerald-700 ml-0.5' : 'text-red-600 ml-0.5'}>
                            ({row.delta > 0 ? `+${row.delta}` : row.delta})
                          </span>
                        )}
                      </span>
                    ) : (
                      <strong className="font-mono text-slate-900">{row.after}</strong>
                    )}
                  </span>
                ))}
                {jsonDiff.length > 3 && (
                  <span className="text-[10px] font-semibold text-slate-400">
                    +{jsonDiff.length - 3} more
                  </span>
                )}
              </div>
            ) : log.beforeValue || log.afterValue ? (
              <div className="flex items-center gap-1 font-mono text-[10px] text-slate-500 pt-0.5">
                <span className="line-through text-slate-400">{log.beforeValue || 'none'}</span>
                <ArrowRight size={9} />
                <span className="font-semibold text-slate-800">{log.afterValue}</span>
              </div>
            ) : log.reason ? (
              <p className="text-[10px] text-slate-400 truncate pt-0.5">{log.reason}</p>
            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {hasMore && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => {
                    const nextLimit = limit + 100;
                    setLimit(nextLimit);
                    fetchLogs({ more: true, nextLimit });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                >
                  {loadingMore ? <Loader2 size={12} className="animate-spin" /> : <ChevronDown size={13} />}
                  <span>
                    Load more ({logs.length} of {totalMatched.toLocaleString()})
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Sticky Forensic Inspector (Desktop) */}
          <aside className="hidden lg:block lg:col-span-5 sticky top-4">
            <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Event details</span>
                {selectedLog && (
                  <span className="text-[10px] text-slate-400">{selectedLog.targetEntity}</span>
                )}
              </div>
              <div className="p-4 max-h-[calc(100dvh-160px)] overflow-y-auto">
                {selectedLog ? (
                  renderInspector(selectedLog)
                ) : (
                  <p className="text-center py-12 text-xs text-slate-400">
                    Select an event to inspect its details.
                  </p>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile / Tablet Inspector Bottom-Sheet */}
      {mobileInspectorOpen && selectedLog && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex items-end justify-center bg-slate-950/45 backdrop-blur-[1px]"
          onClick={() => setMobileInspectorOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-2xl shadow-xl border-t border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 shrink-0">
              <span className="text-sm font-semibold text-slate-900">Event details</span>
              <button
                type="button"
                onClick={() => setMobileInspectorOpen(false)}
                aria-label="Close"
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto">{renderInspector(selectedLog)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
