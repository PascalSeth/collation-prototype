'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  Loader2,
  CheckCircle2,
  Search,
  X,
  Plus,
  ChevronRight,
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import RegionalBarChart, { RegionalComparisonRow } from '../../../components/RegionalBarChart';
import CandidateAvatar from '../../../components/CandidateAvatar';
import {
  isFocusCandidate,
  findFocusCandidate,
  computeFocusPerformance,
  formatOrdinal,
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

type SortKey = 'docOrder' | 'margin' | 'focusVotes' | 'uncounted';

const REGION_DOC_ORDER: Record<string, number> = {
  AHA: 1,
  ASH: 2,
  BOE: 3,
  BON: 4,
  CEN: 5,
  EAS: 6,
  GAR: 7,
  NES: 8,
  NOR: 9,
  OTI: 10,
  SAV: 11,
  UPE: 12,
  UPW: 13,
  VOL: 14,
  WNO: 15,
  WES: 16,
};

function getRankBadgeClass(rank: number | null | undefined) {
  if (rank === 1) return 'bg-emerald-50 text-emerald-700';
  if (rank === 2) return 'bg-amber-50 text-amber-700';
  if (rank === 3) return 'bg-blue-50 text-blue-700';
  return 'bg-slate-100 text-slate-600';
}

function getRankDotHex(rank: number | null | undefined) {
  if (rank === 1) return '#059669';
  if (rank === 2) return '#f59e0b';
  if (rank === 3) return '#2563eb';
  return '#94a3b8';
}

export default function RegionsPage() {
  const { selectedEvent } = useEvent();
  const [regionsData, setRegionsData] = useState<RegionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [viewTab, setViewTab] = useState<'list' | 'charts'>('list');
  const [opponentId, setOpponentId] = useState<string>('TOP_RIVAL');
  const [sortBy, setSortBy] = useState<SortKey>('docOrder');
  const [search, setSearch] = useState('');

  // Slide-over Region Inspector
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

  const fetchAll = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const url = selectedEvent?.id ? `/api/regions?eventId=${selectedEvent.id}` : '/api/regions';
        const res = await fetch(url);
        if (res.ok) {
          const data: RegionResult[] = (await res.json()) || [];
          setRegionsData(data);

          const urlReg =
            typeof window !== 'undefined'
              ? new URLSearchParams(window.location.search).get('region')
              : null;
          if (urlReg && data.some((r) => r.id === urlReg)) {
            setInspectedRegionId((prev) => prev || urlReg);
          }
        }
      } catch (err) {
        console.error('Error loading regional results:', err);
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

  const selectedOpponent = useMemo(
    () => (opponentId === 'TOP_RIVAL' ? null : rankedOpponents.find((c) => c.id === opponentId) || null),
    [opponentId, rankedOpponents]
  );

  const opponentLabel = selectedOpponent
    ? `#${selectedOpponent.ballotPosition ?? ''} ${selectedOpponent.shortName}`
    : 'Top Rival';

  const comparisonRows: RegionalComparisonRow[] = useMemo(() => {
    return regionsData.map((r) => {
      const validVotes = r.totalVotes || 0;
      const maxVoters = r.maxVoters || 0;
      const hasVotes = validVotes > 0;
      const fp = computeFocusPerformance(candidates, r.votesCount, validVotes);

      const oppName = selectedOpponent
        ? selectedOpponent.shortName || selectedOpponent.name
        : fp.rivalName || 'Top Rival';
      const oppVotes = selectedOpponent
        ? r.votesCount?.[selectedOpponent.id] || 0
        : fp.rivalVotes;

      const oppShare = validVotes > 0 ? Number(((oppVotes / validVotes) * 100).toFixed(1)) : 0;
      const margin = hasVotes ? fp.focusVotes - oppVotes : 0;
      const shareDiff = hasVotes ? Number((fp.focusShare - oppShare).toFixed(1)) : 0;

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
  }, [regionsData, candidates, selectedOpponent]);

  const summary = useMemo(() => {
    const totalFocusVotes = comparisonRows.reduce((s, r) => s + r.focusVotes, 0);
    const totalOppVotes = comparisonRows.reduce((s, r) => s + r.opponentVotes, 0);
    const totalValid = comparisonRows.reduce((s, r) => s + r.validVotes, 0);
    const totalAlbum = comparisonRows.reduce((s, r) => s + r.maxVoters, 0);
    const totalUncounted = comparisonRows.reduce((s, r) => s + r.uncountedVoters, 0);
    const totalStations = comparisonRows.reduce((s, r) => s + r.stations, 0);
    const reportedStations = comparisonRows.reduce((s, r) => s + r.stationsReported, 0);

    const reportedRows = comparisonRows.filter((r) => r.hasVotes);
    const aheadCount = reportedRows.filter((r) => r.margin > 0).length;
    const behindCount = reportedRows.filter((r) => r.margin < 0).length;
    const bestRegion = [...reportedRows].sort((a, b) => b.margin - a.margin || b.focusVotes - a.focusVotes)[0] || null;

    return {
      totalFocusVotes,
      totalOppVotes,
      totalValid,
      totalAlbum,
      totalUncounted,
      totalStations,
      reportedStations,
      remainingStations: Math.max(0, totalStations - reportedStations),
      netMargin: totalFocusVotes - totalOppVotes,
      aheadCount,
      behindCount,
      bestRegion,
    };
  }, [comparisonRows]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? comparisonRows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.code.toLowerCase().includes(q) ||
            r.opponentName.toLowerCase().includes(q)
        )
      : [...comparisonRows];

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'docOrder':
          return (REGION_DOC_ORDER[a.code] ?? 99) - (REGION_DOC_ORDER[b.code] ?? 99);
        case 'margin':
          if (a.hasVotes !== b.hasVotes) return a.hasVotes ? -1 : 1;
          return b.margin - a.margin || b.focusVotes - a.focusVotes;
        case 'focusVotes':
          return b.focusVotes - a.focusVotes || b.maxVoters - a.maxVoters;
        case 'uncounted':
          return b.uncountedVoters - a.uncountedVoters;
      }
    });

    return filtered;
  }, [comparisonRows, search, sortBy]);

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
          String(r.pos) === q
      )
      .sort((a, b) => (totalReg > 0 ? b.votes - a.votes || a.pos - b.pos : a.pos - b.pos));
  }, [inspectedRegion, candidates, focusCand, candSearch]);

  const computeCenterPerf = (center: RegionalCenterResult) => {
    const valid = center.validVotes || center.votesCast || 0;
    const fp = computeFocusPerformance(candidates, center.votesCount, valid);
    const oppVotes = selectedOpponent ? center.votesCount?.[selectedOpponent.id] || 0 : fp.rivalVotes;
    const oppName = selectedOpponent ? selectedOpponent.shortName : fp.rivalName || 'Rival';
    const margin = valid > 0 ? fp.focusVotes - oppVotes : 0;
    return { ...fp, oppVotes, oppName, margin, valid };
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* ==================== 1. CLEAN HEADER ==================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-950 tracking-tight">Regional Collation</h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            16 regions · {summary.reportedStations}/{summary.totalStations} centres reported ·{' '}
            {summary.totalAlbum.toLocaleString()} album delegates
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={opponentId}
            onChange={(e) => setOpponentId(e.target.value)}
            aria-label="Compare Ballot #8 against"
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-slate-900 cursor-pointer max-w-[220px]"
          >
            <option value="TOP_RIVAL">vs Top Regional Rival</option>
            {rankedOpponents.map((opp) => (
              <option key={opp.id} value={opp.id}>
                vs #{opp.ballotPosition} {opp.shortName} ({opp.nationalVotes})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => fetchAll(true)}
            disabled={refreshing}
            aria-label="Refresh regions"
            className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* ==================== 2. QUIET 4-STAT SUMMARY STRIP ==================== */}
      <section className="bg-white border border-slate-200/80 rounded-2xl shadow-xs p-5 grid grid-cols-2 lg:grid-cols-4 gap-5 tabular-nums">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Net vs {opponentLabel}</p>
          <p
            className={`text-2xl font-black mt-1 leading-none ${
              summary.totalValid === 0
                ? 'text-slate-900'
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
          </p>
          <p className="text-[11px] text-slate-400 mt-1.5">
            {summary.totalFocusVotes.toLocaleString()} vs {summary.totalOppVotes.toLocaleString()}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-medium text-slate-400">Regions Ahead</p>
          <p className="text-2xl font-black text-slate-950 mt-1 leading-none">
            {summary.aheadCount}
            <span className="text-sm font-semibold text-slate-400"> / 16</span>
          </p>
          <p className="text-[11px] text-slate-400 mt-1.5">
            {summary.behindCount} behind · {16 - summary.aheadCount - summary.behindCount} pending
          </p>
        </div>

        <div>
          <p className="text-[11px] font-medium text-slate-400">Strongest Region</p>
          {summary.bestRegion ? (
            <>
              <button
                type="button"
                onClick={() => setInspectedRegionId(summary.bestRegion!.id)}
                className="text-base font-extrabold text-slate-950 hover:text-emerald-700 mt-1 leading-tight truncate block text-left cursor-pointer"
              >
                {summary.bestRegion.name}
              </button>
              <p className="text-[11px] font-semibold text-emerald-700 mt-1">
                {summary.bestRegion.margin > 0
                  ? `+${summary.bestRegion.margin}`
                  : summary.bestRegion.margin}{' '}
                ({summary.bestRegion.focusVotes.toLocaleString()} votes)
              </p>
            </>
          ) : (
            <p className="text-sm font-semibold text-slate-400 mt-1.5">Awaiting returns</p>
          )}
        </div>

        <div>
          <p className="text-[11px] font-medium text-slate-400">Uncounted Pool</p>
          <p className="text-2xl font-black text-slate-950 mt-1 leading-none">
            {summary.totalUncounted.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-400 mt-1.5">
            {summary.remainingStations} centres remaining
          </p>
        </div>
      </section>

      {/* ==================== 3. MAIN WORKSPACE CARD ==================== */}
      <section className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
        {/* Clean Toolbar */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center bg-slate-100/90 p-1 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setViewTab('list')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewTab === 'list' ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              All 16 Regions
            </button>
            <button
              type="button"
              onClick={() => setViewTab('charts')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewTab === 'charts' ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Charts
            </button>
          </div>

          {viewTab === 'list' && (
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-48">
                <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search region..."
                  className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:outline-none text-xs"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer"
              >
                <option value="docOrder">Order: Official (1–16)</option>
                <option value="margin">Sort: Margin</option>
                <option value="focusVotes">Sort: #8 Votes</option>
                <option value="uncounted">Sort: Uncounted</option>
              </select>
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-20 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 size={16} className="animate-spin text-emerald-700" />
            <span>Loading regions...</span>
          </div>
        ) : viewTab === 'list' ? (
          <>
            {/* Desktop Clean 5-Column Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400">
                    <th className="py-3 px-5">Region</th>
                    <th className="py-3 px-4 text-right">#8 Nii Tan</th>
                    <th className="py-3 px-4 text-right">{opponentLabel}</th>
                    <th className="py-3 px-4 text-right">Margin</th>
                    <th className="py-3 px-5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm tabular-nums">
                  {visibleRows.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => {
                        setInspectedRegionId(r.id);
                        setDrawerTab('centres');
                      }}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                    >
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: r.hasVotes ? getRankDotHex(r.focusRank) : '#cbd5e1',
                            }}
                          />
                          <div>
                            <p className="font-bold text-slate-900 leading-tight">{r.name}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {r.stationsReported}/{r.stations} centres · {r.maxVoters.toLocaleString()} album
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {r.hasVotes ? (
                          <div className="inline-flex items-center gap-2">
                            <div>
                              <span className="font-extrabold text-slate-950">
                                {r.focusVotes.toLocaleString()}
                              </span>
                              <span className="text-xs text-slate-400 ml-1.5">{r.focusShare}%</span>
                            </div>
                            {r.focusRank && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${getRankBadgeClass(
                                  r.focusRank
                                )}`}
                              >
                                {formatOrdinal(r.focusRank)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {r.hasVotes ? (
                          <div>
                            <p className="font-semibold text-slate-700">
                              {r.opponentVotes.toLocaleString()}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate max-w-[140px] ml-auto">
                              {r.opponentName}
                            </p>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {r.hasVotes ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-xs font-extrabold ${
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
                          <span className="text-xs text-slate-400">Pending</span>
                        )}
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              r.status === 'Certified'
                                ? 'bg-emerald-50 text-emerald-700'
                                : r.status === 'Collating'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {r.status === 'Certified' && <CheckCircle2 size={11} />}
                            {r.status}
                          </span>
                          <ChevronRight
                            size={14}
                            className="text-slate-300 group-hover:text-slate-700 transition-colors"
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Clean List */}
            <div className="md:hidden divide-y divide-slate-100">
              {visibleRows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setInspectedRegionId(r.id);
                    setDrawerTab('centres');
                  }}
                  className="w-full px-4 py-3.5 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: r.hasVotes ? getRankDotHex(r.focusRank) : '#cbd5e1',
                      }}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{r.name}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                        {r.stationsReported}/{r.stations} centres · {r.maxVoters.toLocaleString()} album
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    {r.hasVotes ? (
                      <>
                        <p className="text-sm font-extrabold text-slate-950">
                          {r.focusVotes.toLocaleString()}{' '}
                          <span
                            className={`text-xs font-bold ${
                              r.margin > 0
                                ? 'text-emerald-700'
                                : r.margin < 0
                                ? 'text-red-600'
                                : 'text-slate-400'
                            }`}
                          >
                            ({r.margin > 0 ? `+${r.margin}` : r.margin})
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {r.focusRank ? `${formatOrdinal(r.focusRank)} · ` : ''}
                          {r.focusShare}%
                        </p>
                      </>
                    ) : (
                      <span className="text-xs text-slate-400">Pending</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="p-4 sm:p-5">
            <RegionalBarChart
              rows={comparisonRows}
              opponentLabel={opponentLabel}
              selectedRegionId={inspectedRegionId}
              onSelectRegion={(id) => {
                setInspectedRegionId(id);
                setDrawerTab('centres');
              }}
            />
          </div>
        )}
      </section>

      {/* ==================== 4. CLEAN REGION INSPECTOR DRAWER ==================== */}
      {inspectedRegion && inspectedRow && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
          onClick={() => setInspectedRegionId(null)}
        >
          <div
            className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-extrabold text-slate-950 truncate">
                    {inspectedRegion.name}
                  </h2>
                  {inspectedRow.focusRank && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${getRankBadgeClass(
                        inspectedRow.focusRank
                      )}`}
                    >
                      {formatOrdinal(inspectedRow.focusRank)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {inspectedRegion.stationsReported}/{inspectedRegion.stations} centres ·{' '}
                  {(inspectedRegion.maxVoters || 0).toLocaleString()} album voters
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedRegionId(null)}
                aria-label="Close region details"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Quiet Summary Strip */}
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 grid grid-cols-3 gap-3 tabular-nums">
              <div>
                <p className="text-[10px] font-medium text-slate-400">#8 Nii Tan</p>
                <p className="text-base font-black text-slate-950 mt-0.5">
                  {inspectedRow.focusVotes.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-slate-400 truncate">
                  {inspectedRow.opponentName}
                </p>
                <p className="text-base font-bold text-slate-700 mt-0.5">
                  {inspectedRow.opponentVotes.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-slate-400">Margin</p>
                <p
                  className={`text-base font-black mt-0.5 ${
                    !inspectedRow.hasVotes
                      ? 'text-slate-400'
                      : inspectedRow.margin > 0
                      ? 'text-emerald-700'
                      : inspectedRow.margin < 0
                      ? 'text-red-600'
                      : 'text-slate-600'
                  }`}
                >
                  {inspectedRow.hasVotes
                    ? inspectedRow.margin > 0
                      ? `+${inspectedRow.margin}`
                      : inspectedRow.margin
                    : '—'}
                </p>
              </div>
            </div>

            {/* Drawer Tabs */}
            <div className="px-5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDrawerTab('centres')}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    drawerTab === 'centres' ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  Centres ({inspectedRegion.centers?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('candidates')}
                  className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                    drawerTab === 'candidates' ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  All 32
                </button>
              </div>

              <Link
                href="/pink-sheets"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 no-underline"
              >
                <Plus size={12} /> Enter Sheet
              </Link>
            </div>

            {/* Drawer Content */}
            <div className="flex-1 overflow-y-auto p-5">
              {drawerTab === 'centres' ? (
                <div className="space-y-2.5">
                  {(inspectedRegion.centers || []).map((c) => {
                    const perf = computeCenterPerf(c);
                    return (
                      <div
                        key={c.id}
                        className="p-3.5 rounded-xl border border-slate-200/80 bg-white space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{c.name}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                              {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')} · ` : ''}
                              {c.registeredVoters.toLocaleString()} album
                            </p>
                          </div>
                          {perf.valid > 0 ? (
                            <span
                              className={`px-2 py-0.5 rounded-md text-xs font-extrabold tabular-nums ${
                                perf.margin > 0
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : perf.margin < 0
                                  ? 'bg-red-50 text-red-600'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {perf.margin > 0 ? `+${perf.margin}` : perf.margin}
                            </span>
                          ) : (
                            <Link
                              href="/pink-sheets"
                              className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold no-underline"
                            >
                              Enter
                            </Link>
                          )}
                        </div>

                        {perf.valid > 0 && (
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs tabular-nums">
                            <span className="text-slate-600">
                              #8 Nii Tan:{' '}
                              <strong className="text-slate-950">{perf.focusVotes}</strong> ({perf.focusShare}%)
                            </span>
                            <span className="text-slate-500">
                              {perf.oppName}: <strong className="text-slate-800">{perf.oppVotes}</strong>
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  <input
                    value={candSearch}
                    onChange={(e) => setCandSearch(e.target.value)}
                    placeholder="Find candidate..."
                    className="w-full h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-900 focus:outline-none text-xs"
                  />
                  <div className="divide-y divide-slate-100">
                    {inspectedCandidates.map((c, idx) => (
                      <div
                        key={c.id}
                        className={`py-2.5 flex items-center justify-between gap-2.5 ${
                          c.isFocus ? 'bg-slate-50 -mx-2 px-2 rounded-lg' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded text-[10px] font-extrabold flex items-center justify-center shrink-0 ${getRankBadgeClass(
                              idx + 1
                            )}`}
                          >
                            {idx + 1}
                          </span>
                          <CandidateAvatar candidate={c} size="xs" />
                          <span
                            className={`text-xs truncate ${
                              c.isFocus ? 'font-extrabold text-slate-950' : 'font-medium text-slate-800'
                            }`}
                          >
                            {c.name}
                          </span>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <span className="text-xs font-extrabold text-slate-950">
                            {c.votes.toLocaleString()}
                          </span>
                          <span className="text-[11px] text-slate-400 ml-1.5">{c.pct}%</span>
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
