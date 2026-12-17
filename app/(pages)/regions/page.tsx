'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  Loader2,
  CheckCircle2,
  BarChart3,
  Table2,
  Columns2,
  Search,
  X,
  FileText,
  ArrowUpRight,
  ChevronRight,
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import RegionalBarChart, { RegionalComparisonRow } from '../../../components/RegionalBarChart';
import CandidateAvatar from '../../../components/CandidateAvatar';
import {
  FOCUS_CANDIDATE,
  isFocusCandidate,
  findFocusCandidate,
  computeFocusPerformance,
  formatOrdinal,
  getFocusCandidatePhotoUrl,
} from '../../../lib/focusCandidate';

export type RegionStatus = 'Certified' | 'Collating' | 'Pending';

export interface ConstituencyResult {
  id: string;
  name: string;
  stations: number;
  reported: number;
  maxVoters?: number;
  status: RegionStatus;
  votesPct: Record<string, number>;
}

export interface RegionalCenterResult {
  id: string;
  code: string;
  name: string;
  centreNo?: number | null;
  stationNo?: number | null;
  registeredVoters: number;
  validVotes?: number;
  rejectedVotes?: number;
  votesCast: number;
  overVoting?: boolean;
  reported: number;
  status: RegionStatus;
  votesPct: Record<string, number>;
  votesCount?: Record<string, number>;
}

export interface RegionResult {
  id: string;
  name: string;
  code: string;
  constituencies: number;
  stations: number;
  stationsReported: number;
  verifiedStations?: number;
  maxVoters?: number;
  totalVotes?: number;
  rejectedVotes?: number;
  formallyCertified?: boolean;
  status: RegionStatus;
  votesPct: Record<string, number>;
  votesCount?: Record<string, number>;
  data: ConstituencyResult[];
  centers?: RegionalCenterResult[];
}

type ViewTab = 'matrix' | 'charts' | 'compare';
type SortKey = 'margin' | 'focusVotes' | 'focusShare' | 'uncounted' | 'album' | 'name';

function StatusChip({ status, certified }: { status: RegionStatus; certified?: boolean }) {
  const cls =
    status === 'Certified'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'Collating'
      ? 'bg-blue-50 text-blue-700 border-blue-200'
      : 'bg-slate-100 text-slate-600 border-slate-200';
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap ${cls}`}>
      {certified && <CheckCircle2 size={10} />}
      {status}
    </span>
  );
}

export default function RegionsComparisonPage() {
  const { selectedEvent } = useEvent();
  const [regionsData, setRegionsData] = useState<RegionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Global comparison controls
  const [opponentId, setOpponentId] = useState<string>('TOP_RIVAL');
  const [viewTab, setViewTab] = useState<ViewTab>('matrix');
  const [sortBy, setSortBy] = useState<SortKey>('margin');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'REPORTED' | 'PENDING'>('ALL');
  const [search, setSearch] = useState('');

  // Side-by-side Region A vs Region B
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');

  // Region Inspector Drawer
  const [inspectedRegionId, setInspectedRegionId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'centres' | 'candidates'>('centres');
  const [candSearch, setCandSearch] = useState('');

  const candidates = useMemo(() => {
    const list = selectedEvent?.candidates || [];
    return [...list].sort(
      (a: { ballotPosition?: number }, b: { ballotPosition?: number }) =>
        (a.ballotPosition ?? 999) - (b.ballotPosition ?? 999)
    );
  }, [selectedEvent?.candidates]);

  const focusCand = useMemo(() => findFocusCandidate(candidates), [candidates]);
  const focusPhotoUrl = useMemo(() => getFocusCandidatePhotoUrl(candidates), [candidates]);

  const fetchAll = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const url = selectedEvent?.id ? `/api/regions?eventId=${selectedEvent.id}` : '/api/regions';
        const res = await fetch(url);
        if (res.ok) {
          const data: RegionResult[] = (await res.json()) || [];
          setRegionsData(data);

          // Respect `?region=<id>` deep-link from Overview
          const urlReg =
            typeof window !== 'undefined'
              ? new URLSearchParams(window.location.search).get('region')
              : null;
          if (urlReg && data.some((r) => r.id === urlReg)) {
            setInspectedRegionId((prev) => prev || urlReg);
          }

          // Initialize Region A vs B with the two largest regions (Ashanti vs Greater Accra)
          const bySize = [...data].sort((a, b) => (b.maxVoters || 0) - (a.maxVoters || 0));
          setCompareAId((prev) => (prev && data.some((r) => r.id === prev) ? prev : bySize[0]?.id || ''));
          setCompareBId((prev) => (prev && data.some((r) => r.id === prev) ? prev : bySize[1]?.id || bySize[0]?.id || ''));
        }
      } catch (err) {
        console.error('Error loading regional comparison:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedEvent?.id]
  );

  useEffect(() => {
    fetchAll();
    const timer = window.setInterval(() => fetchAll(false), 12000);
    return () => window.clearInterval(timer);
  }, [fetchAll]);

  // Rank non-focus candidates nationally so Top 4 Rivals appear as quick comparison pills
  const rankedOpponents = useMemo(() => {
    const totals = new Map<string, number>();
    for (const r of regionsData) {
      for (const c of candidates) {
        totals.set(c.id, (totals.get(c.id) || 0) + (r.votesCount?.[c.id] || 0));
      }
    }
    return candidates
      .filter((c) => !isFocusCandidate(c))
      .map((c) => ({ ...c, nationalVotes: totals.get(c.id) || 0 }))
      .sort((a, b) => b.nationalVotes - a.nationalVotes || (a.ballotPosition ?? 99) - (b.ballotPosition ?? 99));
  }, [regionsData, candidates]);

  const selectedOpponentObj = useMemo(
    () => (opponentId === 'TOP_RIVAL' ? null : rankedOpponents.find((c) => c.id === opponentId) || null),
    [opponentId, rankedOpponents]
  );

  const opponentLabel = selectedOpponentObj
    ? `#${selectedOpponentObj.ballotPosition ?? ''} ${selectedOpponentObj.shortName}`
    : 'Top Regional Rival';

  // Core computed comparison row per region
  const comparisonRows: RegionalComparisonRow[] = useMemo(() => {
    return regionsData.map((r) => {
      const validVotes = r.totalVotes || 0;
      const maxVoters = r.maxVoters || 0;
      const hasVotes = validVotes > 0;
      const fp = computeFocusPerformance(candidates, r.votesCount, validVotes);

      let oppName = fp.rivalName || 'Top Rival';
      let oppVotes = fp.rivalVotes;
      if (selectedOpponentObj) {
        oppName = selectedOpponentObj.shortName || selectedOpponentObj.name;
        oppVotes = r.votesCount?.[selectedOpponentObj.id] || 0;
      }

      const oppShare = validVotes > 0 ? Number(((oppVotes / validVotes) * 100).toFixed(1)) : 0;
      const margin = hasVotes ? fp.focusVotes - oppVotes : 0;
      const shareDiff = hasVotes ? Number((fp.focusShare - oppShare).toFixed(1)) : 0;

      // Exact uncounted delegates from unreported centres in this region
      const unreportedAlbum = (r.centers || [])
        .filter((c) => c.reported === 0)
        .reduce((s, c) => s + (c.registeredVoters || 0), 0);
      const uncountedVoters =
        r.centers && r.centers.length > 0 ? unreportedAlbum : Math.max(0, maxVoters - validVotes);
      const turnoutPct = maxVoters > 0 ? Number(((validVotes / maxVoters) * 100).toFixed(1)) : 0;

      return {
        id: r.id,
        code: r.code,
        name: r.name,
        status: r.status,
        stations: r.stations,
        stationsReported: r.stationsReported,
        maxVoters,
        validVotes,
        uncountedVoters,
        turnoutPct,
        focusVotes: fp.focusVotes,
        focusShare: fp.focusShare,
        focusRank: fp.focusRank,
        opponentName: oppName,
        opponentVotes: oppVotes,
        opponentShare: oppShare,
        margin,
        shareDiff,
        hasVotes,
      };
    });
  }, [regionsData, candidates, selectedOpponentObj]);

  // Executive comparative KPIs
  const summary = useMemo(() => {
    const totalFocusVotes = comparisonRows.reduce((s, r) => s + r.focusVotes, 0);
    const totalOppVotes = comparisonRows.reduce((s, r) => s + r.opponentVotes, 0);
    const totalValid = comparisonRows.reduce((s, r) => s + r.validVotes, 0);
    const totalAlbum = comparisonRows.reduce((s, r) => s + r.maxVoters, 0);
    const totalUncounted = comparisonRows.reduce((s, r) => s + r.uncountedVoters, 0);
    const totalStations = comparisonRows.reduce((s, r) => s + r.stations, 0);
    const reportedStations = comparisonRows.reduce((s, r) => s + r.stationsReported, 0);

    const netMargin = totalFocusVotes - totalOppVotes;
    const avgFocusShare = totalValid > 0 ? Number(((totalFocusVotes / totalValid) * 100).toFixed(1)) : 0;
    const avgOppShare = totalValid > 0 ? Number(((totalOppVotes / totalValid) * 100).toFixed(1)) : 0;
    const ptsDiff = Number((avgFocusShare - avgOppShare).toFixed(1));

    const reportedRows = comparisonRows.filter((r) => r.hasVotes);
    const aheadCount = reportedRows.filter((r) => r.margin > 0).length;
    const tiedCount = reportedRows.filter((r) => r.margin === 0).length;
    const behindCount = reportedRows.filter((r) => r.margin < 0).length;
    const pendingCount = comparisonRows.length - reportedRows.length;

    const bestRegion = [...reportedRows].sort((a, b) => b.margin - a.margin || b.focusVotes - a.focusVotes)[0] || null;
    const toughestRegion = [...reportedRows].sort((a, b) => a.margin - b.margin || a.focusShare - b.focusShare)[0] || null;
    const biggestPending = [...comparisonRows]
      .filter((r) => r.uncountedVoters > 0)
      .sort((a, b) => b.uncountedVoters - a.uncountedVoters)[0] || null;

    return {
      totalFocusVotes,
      totalOppVotes,
      totalValid,
      totalAlbum,
      totalUncounted,
      totalStations,
      reportedStations,
      remainingStations: Math.max(0, totalStations - reportedStations),
      netMargin,
      avgFocusShare,
      avgOppShare,
      ptsDiff,
      aheadCount,
      tiedCount,
      behindCount,
      pendingCount,
      bestRegion,
      toughestRegion,
      biggestPending,
    };
  }, [comparisonRows]);

  // Filtered & sorted rows for Comparison Table
  const tableRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = comparisonRows.filter((r) => {
      if (statusFilter === 'REPORTED' && !r.hasVotes) return false;
      if (statusFilter === 'PENDING' && r.hasVotes) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.opponentName.toLowerCase().includes(q)
      );
    });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'margin':
          if (a.hasVotes !== b.hasVotes) return a.hasVotes ? -1 : 1;
          return b.margin - a.margin || b.focusVotes - a.focusVotes;
        case 'focusVotes':
          return b.focusVotes - a.focusVotes || b.maxVoters - a.maxVoters;
        case 'focusShare':
          return b.focusShare - a.focusShare || b.focusVotes - a.focusVotes;
        case 'uncounted':
          return b.uncountedVoters - a.uncountedVoters || b.maxVoters - a.maxVoters;
        case 'album':
          return b.maxVoters - a.maxVoters;
        case 'name':
          return a.name.localeCompare(b.name);
      }
    });

    return filtered;
  }, [comparisonRows, search, statusFilter, sortBy]);

  const maxAbsMargin = useMemo(
    () => Math.max(1, ...comparisonRows.map((r) => Math.abs(r.margin))),
    [comparisonRows]
  );

  // Region A & B objects for Side-by-Side Comparison
  const regionA = useMemo(() => regionsData.find((r) => r.id === compareAId) || null, [regionsData, compareAId]);
  const regionB = useMemo(() => regionsData.find((r) => r.id === compareBId) || null, [regionsData, compareBId]);
  const rowA = useMemo(() => comparisonRows.find((r) => r.id === compareAId) || null, [comparisonRows, compareAId]);
  const rowB = useMemo(() => comparisonRows.find((r) => r.id === compareBId) || null, [comparisonRows, compareBId]);

  // Inspected region drawer data
  const inspectedRegion = useMemo(
    () => regionsData.find((r) => r.id === inspectedRegionId) || null,
    [regionsData, inspectedRegionId]
  );
  const inspectedRow = useMemo(
    () => comparisonRows.find((r) => r.id === inspectedRegionId) || null,
    [comparisonRows, inspectedRegionId]
  );

  const inspectedCandidates = useMemo(() => {
    if (!inspectedRegion) return [];
    const totalReg = inspectedRegion.totalVotes || 0;
    const focusV = focusCand ? inspectedRegion.votesCount?.[focusCand.id] || 0 : 0;
    const q = candSearch.trim().toLowerCase();

    return candidates
      .map((c, idx) => {
        const votes = inspectedRegion.votesCount?.[c.id] || 0;
        const pct = inspectedRegion.votesPct?.[c.id] || 0;
        const pos = c.ballotPosition ?? idx + 1;
        return { ...c, pos, votes, pct, diffVsFocus: votes - focusV, isFocus: isFocusCandidate(c) };
      })
      .filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.shortName.toLowerCase().includes(q) ||
          String(r.pos) === q ||
          `#${r.pos}` === q
      )
      .sort((a, b) => (totalReg > 0 ? b.votes - a.votes || a.pos - b.pos : a.pos - b.pos));
  }, [inspectedRegion, candidates, focusCand, candSearch]);

  const computeCenterVsOpponent = (center: RegionalCenterResult) => {
    const valid = center.validVotes || center.votesCast || 0;
    const fp = computeFocusPerformance(candidates, center.votesCount, valid);
    const oppVotes = selectedOpponentObj
      ? center.votesCount?.[selectedOpponentObj.id] || 0
      : fp.rivalVotes;
    const oppName = selectedOpponentObj ? selectedOpponentObj.shortName : fp.rivalName || 'Rival';
    const margin = valid > 0 ? fp.focusVotes - oppVotes : 0;
    return { ...fp, oppVotes, oppName, margin, valid };
  };

  return (
    <div className="space-y-4">
      {/* ==================== HEADER & OPPONENT COMPARISON BAR ==================== */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <img
                src={focusPhotoUrl}
                alt={FOCUS_CANDIDATE.shortName}
                className="w-10 h-10 rounded-xl object-cover object-top border-2 border-amber-400"
              />
              <span className="absolute -bottom-1 -right-1 px-1 py-0.2 rounded bg-amber-400 text-slate-950 text-[8px] font-black leading-tight">
                #8
              </span>
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight leading-tight">
                Regional Comparison
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {summary.reportedStations}/{summary.totalStations} centres reported ·{' '}
                {summary.totalValid.toLocaleString()} valid votes of {summary.totalAlbum.toLocaleString()} album
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/pink-sheets"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium no-underline"
            >
              <FileText size={12} />
              <span>Enter Sheet</span>
            </Link>
            <button
              type="button"
              onClick={() => fetchAll(true)}
              disabled={refreshing}
              aria-label="Refresh regional data"
              className="w-8 h-8 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-slate-600 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Opponent Selector Strip */}
        <div className="bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">Compare #8 Nii Tan vs:</span>
            <button
              type="button"
              onClick={() => setOpponentId('TOP_RIVAL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                opponentId === 'TOP_RIVAL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Top Regional Rival
            </button>
            {rankedOpponents.slice(0, 4).map((opp) => {
              const active = opponentId === opp.id;
              return (
                <button
                  key={opp.id}
                  type="button"
                  onClick={() => setOpponentId(opp.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-500'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-70">#{opp.ballotPosition}</span>
                  <span>{opp.shortName}</span>
                  {opp.nationalVotes > 0 && (
                    <span className="text-[10px] opacity-75 tabular-nums">({opp.nationalVotes})</span>
                  )}
                </button>
              );
            })}
          </div>

          <select
            value={opponentId}
            onChange={(e) => setOpponentId(e.target.value)}
            aria-label="Choose any opponent candidate"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-slate-900 cursor-pointer sm:max-w-[200px]"
          >
            <option value="TOP_RIVAL">Auto: Top Regional Rival</option>
            {rankedOpponents.map((opp) => (
              <option key={opp.id} value={opp.id}>
                #{opp.ballotPosition} {opp.name} ({opp.nationalVotes})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ==================== 4 HARD COMPARATIVE KPI CARDS ==================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* KPI 1: Head-to-Head Net Margin */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
            Net Margin vs {selectedOpponentObj ? selectedOpponentObj.shortName : 'Top Rival'}
          </p>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span
              className={`text-xl sm:text-2xl font-black leading-none ${
                summary.totalValid === 0
                  ? 'text-slate-400'
                  : summary.netMargin >= 0
                  ? 'text-emerald-700'
                  : 'text-red-600'
              }`}
            >
              {summary.totalValid > 0
                ? summary.netMargin > 0
                  ? `+${summary.netMargin.toLocaleString()}`
                  : summary.netMargin.toLocaleString()
                : '0'}
            </span>
            {summary.totalValid > 0 && (
              <span
                className={`text-[11px] font-bold ${
                  summary.ptsDiff >= 0 ? 'text-emerald-600' : 'text-red-500'
                }`}
              >
                {summary.ptsDiff > 0 ? `+${summary.ptsDiff}` : summary.ptsDiff} pts
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 tabular-nums">
            <strong className="text-amber-700">{summary.totalFocusVotes.toLocaleString()}</strong> ({summary.avgFocusShare}%) vs{' '}
            <strong className="text-slate-700">{summary.totalOppVotes.toLocaleString()}</strong> ({summary.avgOppShare}%)
          </p>
        </div>

        {/* KPI 2: Regional Win/Loss Breakdown */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            16-Region Scorecard
          </p>
          <div className="flex items-baseline gap-2.5 tabular-nums flex-wrap">
            <span className="text-xl sm:text-2xl font-black text-emerald-700 leading-none">
              {summary.aheadCount}
              <span className="text-xs font-semibold text-slate-500 ml-0.5">ahead</span>
            </span>
            <span className="text-sm font-bold text-red-600">
              {summary.behindCount} <span className="text-[11px] font-medium text-slate-400">behind</span>
            </span>
            <span className="text-xs font-semibold text-slate-400">
              {summary.pendingCount} pending
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden flex gap-0.5">
            {summary.aheadCount > 0 && (
              <div className="h-full bg-emerald-500" style={{ width: `${(summary.aheadCount / 16) * 100}%` }} />
            )}
            {summary.tiedCount > 0 && (
              <div className="h-full bg-amber-400" style={{ width: `${(summary.tiedCount / 16) * 100}%` }} />
            )}
            {summary.behindCount > 0 && (
              <div className="h-full bg-red-500" style={{ width: `${(summary.behindCount / 16) * 100}%` }} />
            )}
          </div>
        </div>

        {/* KPI 3: Strongest vs Toughest Region */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Strongest vs Toughest
          </p>
          {summary.bestRegion ? (
            <div className="space-y-1 text-[11px] tabular-nums">
              <button
                type="button"
                onClick={() => setInspectedRegionId(summary.bestRegion!.id)}
                className="w-full flex items-center justify-between gap-2 text-left hover:underline cursor-pointer"
              >
                <span className="font-bold text-slate-900 truncate">
                  Best: {summary.bestRegion.name}
                </span>
                <span className="font-black text-emerald-700 shrink-0">
                  +{summary.bestRegion.margin} ({summary.bestRegion.focusVotes})
                </span>
              </button>
              {summary.toughestRegion && summary.toughestRegion.id !== summary.bestRegion.id && (
                <button
                  type="button"
                  onClick={() => setInspectedRegionId(summary.toughestRegion!.id)}
                  className="w-full flex items-center justify-between gap-2 text-left hover:underline cursor-pointer"
                >
                  <span className="font-semibold text-slate-600 truncate">
                    Low: {summary.toughestRegion.name}
                  </span>
                  <span
                    className={`font-bold shrink-0 ${
                      summary.toughestRegion.margin < 0 ? 'text-red-600' : 'text-amber-700'
                    }`}
                  >
                    {summary.toughestRegion.margin > 0
                      ? `+${summary.toughestRegion.margin}`
                      : summary.toughestRegion.margin}{' '}
                    ({summary.toughestRegion.focusVotes})
                  </span>
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400 pt-1">Awaiting first returns</p>
          )}
        </div>

        {/* KPI 4: Remaining Uncounted Pool */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Uncounted Delegates
          </p>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-xl sm:text-2xl font-black text-slate-900 leading-none">
              {summary.totalUncounted.toLocaleString()}
            </span>
            <span className="text-[11px] font-semibold text-slate-400">
              in {summary.remainingStations} centres
            </span>
          </div>
          <p className="text-[11px] text-slate-500 truncate">
            {summary.biggestPending
              ? `Largest open: ${summary.biggestPending.name} (${summary.biggestPending.uncountedVoters.toLocaleString()})`
              : 'All centres reported'}
          </p>
        </div>
      </div>

      {/* ==================== VIEW MODE SWITCHER & TOOLBAR ==================== */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="grid grid-cols-3 sm:inline-flex bg-slate-100 p-0.5 rounded-lg">
          {(
            [
              { id: 'matrix', label: 'Comparison Table', short: 'Table', icon: Table2 },
              { id: 'charts', label: 'Charts', short: 'Charts', icon: BarChart3 },
              { id: 'compare', label: 'Region A vs B', short: 'A vs B', icon: Columns2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = viewTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setViewTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  active ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon size={12} />
                <span className="hidden sm:inline">{t.label}</span>
                <span className="sm:hidden">{t.short}</span>
              </button>
            );
          })}
        </div>

        {viewTab === 'matrix' && (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 sm:w-48">
              <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter region..."
                className="w-full pl-7 pr-6 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-900 focus:outline-none text-xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'REPORTED' | 'PENDING')}
              className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              <option value="ALL">All 16 Regions</option>
              <option value="REPORTED">Reported Only</option>
              <option value="PENDING">Pending Only</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              <option value="margin">Sort: Margin (+/-)</option>
              <option value="focusVotes">Sort: #8 Votes</option>
              <option value="focusShare">Sort: #8 Share %</option>
              <option value="uncounted">Sort: Uncounted Left</option>
              <option value="album">Sort: Album Size</option>
              <option value="name">Sort: A–Z</option>
            </select>
          </div>
        )}
      </div>

      {/* ==================== MAIN CONTENT ==================== */}
      {loading ? (
        <div className="bg-white border border-slate-200/80 rounded-xl py-16 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 size={16} className="animate-spin text-emerald-700" />
          <span>Loading regional comparison stats...</span>
        </div>
      ) : viewTab === 'matrix' ? (
        /* ==================== VIEW 1: CONCRETE COMPARISON TABLE ==================== */
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
          {/* Desktop Structured Comparison Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4">Region</th>
                  <th className="py-2.5 px-3 text-right">#8 Nii Tan</th>
                  <th className="py-2.5 px-3 text-right">
                    {selectedOpponentObj ? `#${selectedOpponentObj.ballotPosition} ${selectedOpponentObj.shortName}` : 'Top Rival'}
                  </th>
                  <th className="py-2.5 px-4 w-48">Margin (+/-)</th>
                  <th className="py-2.5 px-3 text-right">Turnout / Left</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Centres</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs tabular-nums">
                {tableRows.map((r) => {
                  const barPct = r.hasVotes ? Math.min(100, Math.round((Math.abs(r.margin) / maxAbsMargin) * 100)) : 0;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => {
                        setInspectedRegionId(r.id);
                        setDrawerTab('centres');
                      }}
                      className="hover:bg-slate-50/90 transition-colors cursor-pointer group"
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {r.code}
                          </span>
                          <div>
                            <p className="font-semibold text-slate-900 leading-tight">{r.name}</p>
                            <p className="text-[10px] text-slate-400">
                              {r.stationsReported}/{r.stations} centres · {r.maxVoters.toLocaleString()} album
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        {r.hasVotes ? (
                          <div>
                            <p className="font-black text-slate-950">
                              {r.focusVotes.toLocaleString()}{' '}
                              {r.focusRank && (
                                <span
                                  className={`text-[9px] font-bold px-1 py-0.2 rounded ${
                                    r.focusRank === 1
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  #{r.focusRank}
                                </span>
                              )}
                            </p>
                            <p className="text-[10px] font-semibold text-amber-700">{r.focusShare}%</p>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        {r.hasVotes ? (
                          <div>
                            <p className="font-semibold text-slate-700">{r.opponentVotes.toLocaleString()}</p>
                            <p className="text-[10px] text-slate-400 truncate max-w-[130px] ml-auto">
                              {r.opponentName} · {r.opponentShare}%
                            </p>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Diverging Margin Visual Bar */}
                      <td className="py-2.5 px-4">
                        {r.hasVotes ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span
                                className={`font-black ${
                                  r.margin > 0
                                    ? 'text-emerald-700'
                                    : r.margin < 0
                                    ? 'text-red-600'
                                    : 'text-slate-500'
                                }`}
                              >
                                {r.margin > 0 ? `+${r.margin}` : r.margin}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {r.shareDiff > 0 ? `+${r.shareDiff}` : r.shareDiff} pts
                              </span>
                            </div>
                            <div className="grid grid-cols-2 items-center h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div className="flex justify-end h-full border-r border-slate-300">
                                {r.margin < 0 && (
                                  <div
                                    className="h-full bg-red-500 rounded-l-full"
                                    style={{ width: `${barPct}%` }}
                                  />
                                )}
                              </div>
                              <div className="flex justify-start h-full">
                                {r.margin > 0 && (
                                  <div
                                    className="h-full bg-emerald-500 rounded-r-full"
                                    style={{ width: `${barPct}%` }}
                                  />
                                )}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Awaiting returns</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        <p className="font-semibold text-slate-800">{r.turnoutPct}%</p>
                        <p className="text-[10px] text-slate-400">
                          {r.uncountedVoters > 0 ? `${r.uncountedVoters.toLocaleString()} left` : 'Complete'}
                        </p>
                      </td>

                      <td className="py-2.5 px-3">
                        <StatusChip status={r.status as RegionStatus} certified={r.status === 'Certified'} />
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-500 group-hover:text-slate-900">
                          Inspect <ChevronRight size={12} />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {/* Totals Footer */}
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900 tabular-nums">
                  <td className="py-2.5 px-4">
                    Total ({tableRows.length} regions)
                  </td>
                  <td className="py-2.5 px-3 text-right text-amber-800 font-black">
                    {tableRows.reduce((s, r) => s + r.focusVotes, 0).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700">
                    {tableRows.reduce((s, r) => s + r.opponentVotes, 0).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4">
                    {(() => {
                      const net = tableRows.reduce((s, r) => s + r.margin, 0);
                      return (
                        <span className={net >= 0 ? 'text-emerald-700 font-black' : 'text-red-600 font-black'}>
                          {net > 0 ? `+${net.toLocaleString()}` : net.toLocaleString()} net
                        </span>
                      );
                    })()}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600">
                    {tableRows.reduce((s, r) => s + r.uncountedVoters, 0).toLocaleString()} left
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Mobile Stacked Comparison Cards (Zero horizontal table scrolling) */}
          <div className="md:hidden divide-y divide-slate-100">
            {tableRows.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setInspectedRegionId(r.id);
                  setDrawerTab('centres');
                }}
                className="w-full p-3.5 text-left hover:bg-slate-50 transition-colors space-y-2 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                      {r.code}
                    </span>
                    <span className="text-xs font-bold text-slate-900 truncate">{r.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {r.hasVotes ? (
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-black tabular-nums ${
                          r.margin > 0
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.margin < 0
                            ? 'bg-red-50 text-red-600'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {r.margin > 0 ? `+${r.margin}` : r.margin}
                      </span>
                    ) : (
                      <StatusChip status={r.status as RegionStatus} />
                    )}
                    <ChevronRight size={13} className="text-slate-400" />
                  </div>
                </div>

                {r.hasVotes ? (
                  <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums bg-slate-50/70 rounded-lg p-2 border border-slate-100">
                    <div>
                      <p className="text-[10px] text-amber-800 font-bold">#8 Nii Tan {r.focusRank ? `(#${r.focusRank})` : ''}</p>
                      <p className="font-black text-slate-900">
                        {r.focusVotes.toLocaleString()} <span className="font-semibold text-slate-500">({r.focusShare}%)</span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-slate-500 truncate">{r.opponentName}</p>
                      <p className="font-bold text-slate-700">
                        {r.opponentVotes.toLocaleString()} <span className="font-normal text-slate-400">({r.opponentShare}%)</span>
                      </p>
                    </div>
                  </div>
                ) : null}

                <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                  <span>
                    {r.stationsReported}/{r.stations} centres · {r.maxVoters.toLocaleString()} album
                  </span>
                  <span>
                    {r.uncountedVoters > 0 ? `${r.uncountedVoters.toLocaleString()} uncounted` : `${r.turnoutPct}% turnout`}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : viewTab === 'charts' ? (
        /* ==================== VIEW 2: CONCRETE VISUAL CHARTS ==================== */
        <RegionalBarChart
          rows={comparisonRows}
          opponentLabel={opponentLabel}
          selectedRegionId={inspectedRegionId}
          onSelectRegion={(id) => {
            setInspectedRegionId(id);
            setDrawerTab('centres');
          }}
        />
      ) : (
        /* ==================== VIEW 3: SIDE-BY-SIDE REGION A VS REGION B ==================== */
        <div className="space-y-4">
          {/* Region A vs B Picker Bar */}
          <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Region A
              </label>
              <select
                value={compareAId}
                onChange={(e) => setCompareAId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900 cursor-pointer"
              >
                {regionsData.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code}) · {(r.maxVoters || 0).toLocaleString()} album
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Region B
              </label>
              <select
                value={compareBId}
                onChange={(e) => setCompareBId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900 cursor-pointer"
              >
                {regionsData.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code}) · {(r.maxVoters || 0).toLocaleString()} album
                  </option>
                ))}
              </select>
            </div>
          </div>

          {rowA && rowB && regionA && regionB && (
            <>
              {/* Direct Metric-by-Metric Comparison Table */}
              <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
                <div className="grid grid-cols-3 bg-slate-50 border-b border-slate-200/80 px-4 py-2.5 text-xs font-bold text-slate-900">
                  <span>{rowA.name}</span>
                  <span className="text-center text-[10px] uppercase tracking-wider text-slate-400 self-center">
                    Metric
                  </span>
                  <span className="text-right">{rowB.name}</span>
                </div>
                <div className="divide-y divide-slate-100 text-xs tabular-nums">
                  {[
                    {
                      label: '#8 Nii Tan Votes',
                      aVal: rowA.focusVotes,
                      bVal: rowB.focusVotes,
                      aText: `${rowA.focusVotes.toLocaleString()} (${rowA.focusShare}%)`,
                      bText: `${rowB.focusVotes.toLocaleString()} (${rowB.focusShare}%)`,
                    },
                    {
                      label: `Margin vs ${selectedOpponentObj ? selectedOpponentObj.shortName : 'Top Rival'}`,
                      aVal: rowA.hasVotes ? rowA.margin : -99999,
                      bVal: rowB.hasVotes ? rowB.margin : -99999,
                      aText: rowA.hasVotes ? (rowA.margin > 0 ? `+${rowA.margin}` : `${rowA.margin}`) : 'Pending',
                      bText: rowB.hasVotes ? (rowB.margin > 0 ? `+${rowB.margin}` : `${rowB.margin}`) : 'Pending',
                    },
                    {
                      label: 'Regional Rank (#8)',
                      aVal: rowA.focusRank ? -rowA.focusRank : -999,
                      bVal: rowB.focusRank ? -rowB.focusRank : -999,
                      aText: rowA.focusRank ? formatOrdinal(rowA.focusRank) : '—',
                      bText: rowB.focusRank ? formatOrdinal(rowB.focusRank) : '—',
                    },
                    {
                      label: 'Centres Reported',
                      aVal: rowA.stationsReported,
                      bVal: rowB.stationsReported,
                      aText: `${rowA.stationsReported} / ${rowA.stations}`,
                      bText: `${rowB.stationsReported} / ${rowB.stations}`,
                    },
                    {
                      label: 'Album / Turnout',
                      aVal: rowA.maxVoters,
                      bVal: rowB.maxVoters,
                      aText: `${rowA.maxVoters.toLocaleString()} (${rowA.turnoutPct}%)`,
                      bText: `${rowB.maxVoters.toLocaleString()} (${rowB.turnoutPct}%)`,
                    },
                    {
                      label: 'Uncounted Delegates',
                      aVal: rowA.uncountedVoters,
                      bVal: rowB.uncountedVoters,
                      aText: rowA.uncountedVoters.toLocaleString(),
                      bText: rowB.uncountedVoters.toLocaleString(),
                    },
                  ].map((m) => (
                    <div key={m.label} className="grid grid-cols-3 px-4 py-2.5 items-center gap-2">
                      <span className={m.aVal > m.bVal ? 'font-black text-emerald-700' : 'font-semibold text-slate-800'}>
                        {m.aText}
                      </span>
                      <span className="text-center text-[11px] text-slate-500">{m.label}</span>
                      <span
                        className={`text-right ${
                          m.bVal > m.aVal ? 'font-black text-emerald-700' : 'font-semibold text-slate-800'
                        }`}
                      >
                        {m.bText}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Side-by-Side Centre Breakdowns */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {[regionA, regionB].map((reg) => (
                  <div key={reg.id} className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        {reg.name} Centres ({reg.centers?.length || 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedRegionId(reg.id);
                          setDrawerTab('candidates');
                        }}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        All 32 candidates <ArrowUpRight size={11} />
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {(reg.centers || []).map((c) => {
                        const stats = computeCenterVsOpponent(c);
                        return (
                          <div key={c.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs tabular-nums">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[10px] font-bold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                                  {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')}` : c.code}
                                </span>
                                <span className="font-semibold text-slate-900 truncate">{c.name}</span>
                              </div>
                              <p className="text-[10px] text-slate-400 mt-0.5">
                                {c.votesCast.toLocaleString()} / {c.registeredVoters.toLocaleString()} max
                              </p>
                            </div>
                            {stats.valid > 0 ? (
                              <div className="text-right shrink-0">
                                <p className="font-black text-slate-900">
                                  #8: {stats.focusVotes} <span className="text-[10px] font-normal text-slate-400">vs {stats.oppVotes}</span>
                                </p>
                                <span
                                  className={`text-[10px] font-bold ${
                                    stats.margin > 0 ? 'text-emerald-700' : stats.margin < 0 ? 'text-red-600' : 'text-slate-500'
                                  }`}
                                >
                                  {stats.margin > 0 ? `+${stats.margin}` : stats.margin} ({stats.focusShare}%)
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">Pending</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== REGION INSPECTOR SLIDE-OVER DRAWER ==================== */}
      {inspectedRegion && inspectedRow && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-end bg-slate-950/45 backdrop-blur-[1px]"
          onClick={() => setInspectedRegionId(null)}
        >
          <div
            className="w-full sm:max-w-lg h-[90dvh] sm:h-full bg-white rounded-t-2xl sm:rounded-none sm:rounded-l-2xl shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded">
                    {inspectedRegion.code}
                  </span>
                  <h2 className="text-sm font-bold text-slate-900 truncate">{inspectedRegion.name}</h2>
                  <StatusChip status={inspectedRegion.status} certified={inspectedRegion.formallyCertified} />
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {inspectedRegion.stationsReported}/{inspectedRegion.stations} centres ·{' '}
                  {(inspectedRegion.maxVoters || 0).toLocaleString()} album ·{' '}
                  {(inspectedRegion.totalVotes || 0).toLocaleString()} valid votes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedRegionId(null)}
                aria-label="Close region inspector"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Concrete Head-to-Head Summary Strip inside Drawer */}
            <div className="px-5 py-3 bg-amber-50/70 border-b border-amber-200/70 grid grid-cols-3 gap-2 text-center tabular-nums shrink-0">
              <div>
                <p className="text-[10px] font-bold text-amber-800">#8 Nii Tan</p>
                <p className="text-base font-black text-slate-950">{inspectedRow.focusVotes.toLocaleString()}</p>
                <p className="text-[10px] text-amber-900/75">{inspectedRow.focusShare}% share</p>
              </div>
              <div className="border-x border-amber-200/70">
                <p className="text-[10px] font-bold text-slate-500 truncate">{inspectedRow.opponentName}</p>
                <p className="text-base font-bold text-slate-800">{inspectedRow.opponentVotes.toLocaleString()}</p>
                <p className="text-[10px] text-slate-500">{inspectedRow.opponentShare}% share</p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-500">Margin</p>
                <p
                  className={`text-base font-black ${
                    !inspectedRow.hasVotes
                      ? 'text-slate-400'
                      : inspectedRow.margin > 0
                      ? 'text-emerald-700'
                      : inspectedRow.margin < 0
                      ? 'text-red-600'
                      : 'text-slate-700'
                  }`}
                >
                  {inspectedRow.hasVotes
                    ? inspectedRow.margin > 0
                      ? `+${inspectedRow.margin}`
                      : inspectedRow.margin
                    : '—'}
                </p>
                <p className="text-[10px] text-slate-500">
                  {inspectedRow.focusRank ? `Rank ${formatOrdinal(inspectedRow.focusRank)}` : 'Pending'}
                </p>
              </div>
            </div>

            {/* Tabs */}
            <div className="px-5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setDrawerTab('centres')}
                  className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                    drawerTab === 'centres' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  Centres ({inspectedRegion.centers?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('candidates')}
                  className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                    drawerTab === 'candidates' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  All {candidates.length} Candidates
                </button>
              </div>
              <Link
                href="/pink-sheets"
                className="text-[11px] font-semibold text-emerald-700 hover:underline no-underline"
              >
                Submit / Revise →
              </Link>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4">
              {drawerTab === 'centres' ? (
                <div className="space-y-2.5">
                  {(inspectedRegion.centers || []).map((c) => {
                    const stats = computeCenterVsOpponent(c);
                    const pct =
                      c.registeredVoters > 0 ? Math.min(100, Math.round((c.votesCast / c.registeredVoters) * 100)) : 0;
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-slate-200/80 p-3 space-y-2 bg-white"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[10px] font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded shrink-0">
                              {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')}` : c.code}
                            </span>
                            <span className="text-xs font-bold text-slate-900 truncate">{c.name}</span>
                          </div>
                          <StatusChip status={c.status} />
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 border border-slate-100 p-2 text-[11px] tabular-nums">
                          <div>
                            <p className="text-[9px] font-bold text-amber-800 uppercase">#8 Nii Tan</p>
                            <p className="font-black text-slate-900">
                              {stats.valid > 0 ? `${stats.focusVotes} (${stats.focusShare}%)` : '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] font-bold text-slate-400 uppercase truncate">{stats.oppName}</p>
                            <p className="font-bold text-slate-700">
                              {stats.valid > 0 ? stats.oppVotes : '—'}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[9px] font-bold text-slate-400 uppercase">Margin</p>
                            <p
                              className={`font-black ${
                                stats.valid === 0
                                  ? 'text-slate-400'
                                  : stats.margin > 0
                                  ? 'text-emerald-700'
                                  : stats.margin < 0
                                  ? 'text-red-600'
                                  : 'text-slate-600'
                              }`}
                            >
                              {stats.valid > 0 ? (stats.margin > 0 ? `+${stats.margin}` : stats.margin) : 'Pending'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums">
                          <span>
                            Cast: <strong className="text-slate-800">{c.votesCast.toLocaleString()}</strong> /{' '}
                            {c.registeredVoters.toLocaleString()} album
                          </span>
                          <span className="font-semibold">{pct}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={candSearch}
                      onChange={(e) => setCandSearch(e.target.value)}
                      placeholder="Search candidate or ballot #..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
                    />
                  </div>

                  <div className="border border-slate-200/80 rounded-xl divide-y divide-slate-100 overflow-hidden">
                    {inspectedCandidates.map((c) => (
                      <div
                        key={c.id}
                        className={`px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums ${
                          c.isFocus ? 'bg-amber-50/90' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`font-mono text-[10px] w-6 text-center rounded py-0.5 shrink-0 ${
                              c.isFocus ? 'bg-amber-400 text-slate-950 font-black' : 'text-slate-400 font-semibold'
                            }`}
                          >
                            #{c.pos}
                          </span>
                          <CandidateAvatar candidate={c} size="xs" />
                          <span className={`truncate ${c.isFocus ? 'font-black text-slate-950' : 'font-medium text-slate-800'}`}>
                            {c.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-bold text-slate-900">{c.votes.toLocaleString()}</span>
                          <span className="text-[10px] text-slate-400 w-9 text-right">{c.pct}%</span>
                          {!c.isFocus && inspectedRow.hasVotes ? (
                            <span
                              className={`font-mono text-[10px] font-bold w-10 text-right ${
                                c.diffVsFocus > 0
                                  ? 'text-red-600'
                                  : c.diffVsFocus < 0
                                  ? 'text-emerald-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {c.diffVsFocus > 0 ? `+${c.diffVsFocus}` : c.diffVsFocus}
                            </span>
                          ) : (
                            <span className="text-[9px] font-black text-amber-800 w-10 text-right">
                              {c.isFocus ? 'YOU' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
