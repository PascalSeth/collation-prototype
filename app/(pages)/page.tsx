'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  ChevronRight,
  Plus,
  Users,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  FileText,
} from 'lucide-react';
import NationalPieChart, { CandidateAvatar } from '../../components/NationalPieChart';
import AllCandidatesPieChart from '../../components/AllCandidatesPieChart';
import GhanaRegionalMap from '../../components/GhanaRegionalMap';
import { useEvent } from '../../lib/EventContext';
import {
  FOCUS_CANDIDATE,
  isFocusCandidate,
  formatOrdinal,
  getFocusCandidatePhotoUrl,
} from '../../lib/focusCandidate';

interface CandidateDash {
  id: string;
  name: string;
  shortName: string;
  code: string;
  currentRole: string;
  colorHex: string;
  photoUrl?: string;
  photoPath?: string;
  ballotPosition?: number;
  nationalVotes: number;
}

interface RegionalStatDash {
  id: string;
  name: string;
  code: string;
  status: string;
  centersIn: number;
  centersTotal: number;
  maxVoters: number;
  pct: number;
  validVotes?: number;
  focusVotes?: number;
  focusShare?: number;
  focusRank?: number | null;
  focusStatus?: 'leading' | 'contending' | 'trailing' | 'pending';
  leaderName?: string;
  leaderVotes?: number;
}

interface RecentCentreDash {
  id: string;
  stationNo: number | null;
  stationCode: string;
  stationName: string;
  regionCode: string;
  regionName: string;
  registeredVoters: number;
  validVotes: number;
  status: string;
  focusVotes: number;
  focusShare: number;
  focusRank: number | null;
  isFocusLeader: boolean;
  margin: number;
  leaderName: string;
  leaderVotes: number;
  time: string;
}

interface FocusSummaryDash {
  id: string;
  code: string;
  name: string;
  shortName: string;
  ballotPosition: number;
  photoUrl: string;
  votes: number;
  sharePct: number;
  rank: number | null;
  totalCandidates: number;
  isLeading: boolean;
  marginVsRival: number;
  rivalName: string;
  rivalVotes: number;
  centresLeading: number;
  centresReported: number;
  centresTotal: number;
  remainingCentres: number;
  regionsLeading: number;
  regionsTotal: number;
  uncountedDelegates: number;
  strongestRegion: { id: string; name: string; code: string; votes: number; share: number } | null;
  agentsDeployed: number;
  staffedCentersCount: number;
  delegatesProtected: number;
  totalAlbumVoters: number;
}

// Consistent position-based colors: 1st = Green, 2nd = Gold/Amber, 3rd = Blue, 4th+ = Slate
function getPositionTheme(rank: number | null | undefined) {
  if (rank === 1) {
    return {
      barHex: '#059669',
      pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      dot: 'bg-emerald-600',
      rankBadge: 'bg-emerald-600 text-white',
      softBadge: 'bg-emerald-50 text-emerald-700',
    };
  }
  if (rank === 2) {
    return {
      barHex: '#f59e0b',
      pill: 'bg-amber-50 text-amber-800 border-amber-200',
      dot: 'bg-amber-500',
      rankBadge: 'bg-amber-500 text-white',
      softBadge: 'bg-amber-50 text-amber-700',
    };
  }
  if (rank === 3) {
    return {
      barHex: '#2563eb',
      pill: 'bg-blue-50 text-blue-800 border-blue-200',
      dot: 'bg-blue-600',
      rankBadge: 'bg-blue-600 text-white',
      softBadge: 'bg-blue-50 text-blue-700',
    };
  }
  return {
    barHex: '#94a3b8',
    pill: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-500',
    rankBadge: 'bg-slate-200 text-slate-600',
    softBadge: 'bg-slate-100 text-slate-600',
  };
}

// Official Word-doc order for the 16 regions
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

export default function OverviewDashboardPage() {
  const { selectedEvent } = useEvent();
  const [mainTab, setMainTab] = useState<'race' | 'regions' | 'field'>('race');
  const [feedTab, setFeedTab] = useState<'returns' | 'alerts'>('returns');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [data, setData] = useState<{
    event: {
      id: string;
      name: string;
      date: string;
      type: string;
      totalVotingCenters: number;
      registeredMembers: number;
    } | null;
    candidates: CandidateDash[];
    totalVotesCast: number;
    totalPinkSheetsSubmitted: number;
    focusSummary: FocusSummaryDash | null;
    regionalStats: RegionalStatDash[];
    recentCentres: RecentCentreDash[];
    incidents: { id: string; issue: string; station: string; time: string; status: string; type: string }[];
    auditLogs: { id: string; user: string; action: string; target: string; time: string }[];
  }>({
    event: null,
    candidates: [],
    totalVotesCast: 0,
    totalPinkSheetsSubmitted: 0,
    focusSummary: null,
    regionalStats: [],
    recentCentres: [],
    incidents: [],
    auditLogs: [],
  });

  const fetchDashboard = useCallback(
    async (silent = false, manual = false) => {
      if (!silent && !manual) setLoading(true);
      if (manual) setRefreshing(true);
      try {
        const url = selectedEvent?.id ? `/api/dashboard?eventId=${selectedEvent.id}` : '/api/dashboard';
        const res = await fetch(url);
        if (res.ok) {
          const json = await res.json();
          setData({
            event: json.event || null,
            candidates: json.candidates || [],
            totalVotesCast: json.totalVotesCast || 0,
            totalPinkSheetsSubmitted: json.totalPinkSheetsSubmitted || 0,
            focusSummary: json.focusSummary || null,
            regionalStats: json.regionalStats || [],
            recentCentres: json.recentCentres || [],
            incidents: json.incidents || [],
            auditLogs: json.auditLogs || [],
          });
        }
      } catch (err) {
        console.error('Error loading overview:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedEvent?.id]
  );

  useEffect(() => {
    fetchDashboard();
    const timer = window.setInterval(() => fetchDashboard(true, false), 10000);
    return () => window.clearInterval(timer);
  }, [fetchDashboard]);

  const candidates = data.candidates;
  const totalVotes = data.totalVotesCast;
  const hasVotes = totalVotes > 0;
  const focus = data.focusSummary;

  // Sort regions in official Word-doc order (1. Ahafo .. 16. Western)
  const regions = useMemo(() => {
    return [...data.regionalStats].sort(
      (a, b) => (REGION_DOC_ORDER[a.code] ?? 99) - (REGION_DOC_ORDER[b.code] ?? 99)
    );
  }, [data.regionalStats]);

  const centresIn = focus?.centresReported ?? data.totalPinkSheetsSubmitted;
  const centresTotal = focus?.centresTotal ?? (regions.reduce((s, r) => s + r.centersTotal, 0) || 31);
  const progressPct = centresTotal > 0 ? Math.round((centresIn / centresTotal) * 100) : 0;
  const totalAlbum = focus?.totalAlbumVoters || data.event?.registeredMembers || 7577;
  const turnoutPct = totalAlbum > 0 ? ((totalVotes / totalAlbum) * 100).toFixed(1) : '0.0';
  const staffingPct =
    centresTotal > 0 ? Math.round(((focus?.staffedCentersCount || 0) / centresTotal) * 100) : 0;

  // Compute true competition rank across all 32 candidates, then slice Top 5 rivals + Ballot #8
  const nationalRankMap = useMemo(() => {
    const m = new Map<string, number>();
    if (!hasVotes) return m;
    for (const c of candidates) {
      const rank = candidates.filter((other) => other.nationalVotes > c.nationalVotes).length + 1;
      m.set(c.id, rank);
    }
    return m;
  }, [candidates, hasVotes]);

  const raceRows = useMemo(() => {
    if (!hasVotes) return [];
    const ranked = [...candidates].sort(
      (a, b) => b.nationalVotes - a.nationalVotes || (a.ballotPosition ?? 99) - (b.ballotPosition ?? 99)
    );
    const focusCand = ranked.find((c) => isFocusCandidate(c)) || null;
    const topRivals = ranked.filter((c) => !isFocusCandidate(c)).slice(0, 5);
    const combined = focusCand ? [focusCand, ...topRivals] : topRivals;
    combined.sort((a, b) => b.nationalVotes - a.nationalVotes || (a.ballotPosition ?? 99) - (b.ballotPosition ?? 99));
    return combined;
  }, [candidates, hasVotes]);

  const maxRaceVotes = Math.max(1, ...raceRows.map((c) => c.nationalVotes));

  // Top 3 + Rest stacked share strip using true position colors (1st Green, 2nd Gold, 3rd Blue, Others Slate)
  const podiumBreakdown = useMemo(() => {
    if (!hasVotes || totalVotes === 0) return { top3: [] as Array<{ id: string; name: string; pos: number; pct: number; color: string }>, restPct: 100 };
    const ranked = [...candidates].sort(
      (a, b) => b.nationalVotes - a.nationalVotes || (a.ballotPosition ?? 99) - (b.ballotPosition ?? 99)
    );
    const colors = ['#059669', '#f59e0b', '#2563eb'];
    const top3 = ranked.slice(0, 3).map((c, idx) => ({
      id: c.id,
      name: isFocusCandidate(c) ? `${c.shortName} (#8)` : c.shortName,
      pos: idx + 1,
      pct: (c.nationalVotes / totalVotes) * 100,
      color: colors[idx],
    }));
    const top3Sum = top3.reduce((s, x) => s + x.pct, 0);
    return { top3, restPct: Math.max(0, 100 - top3Sum) };
  }, [hasVotes, totalVotes, candidates]);

  const priorityRegions = useMemo(() => {
    return [...regions].sort((a, b) => (b.maxVoters || 0) - (a.maxVoters || 0)).slice(0, 6);
  }, [regions]);

  const chartCandidates = useMemo(
    () =>
      candidates.map((c, idx) => ({
        id: c.id,
        name: c.name,
        shortName: c.shortName,
        code: c.code,
        currentRole: c.currentRole,
        colorHex: c.colorHex,
        colorClass: 'bg-emerald-600',
        bgLightClass: 'bg-emerald-50',
        borderClass: 'border-emerald-200',
        textClass: 'text-emerald-700',
        photoPath: c.photoPath || c.photoUrl || '',
        photoUrl: c.photoUrl || c.photoPath || '',
        ballotPosition: c.ballotPosition ?? idx + 1,
      })),
    [candidates]
  );

  const votesMap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of candidates) m[c.id] = c.nationalVotes;
    return m;
  }, [candidates]);

  const focusPhoto = getFocusCandidatePhotoUrl(candidates, focus?.photoUrl);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-28 text-slate-400 gap-2.5">
        <Loader2 size={22} className="animate-spin text-emerald-700" />
        <p className="text-xs font-medium">Loading overview...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* ==================== 0. ALL CONTESTANTS PIE CHART (TOP) ==================== */}
      <AllCandidatesPieChart
        candidates={chartCandidates}
        votesMap={votesMap}
        totalVotes={totalVotes}
        centresIn={centresIn}
        centresTotal={centresTotal}
        eventName={data.event?.name}
      />

      {/* ==================== 1. CALM EXECUTIVE HERO ==================== */}
      <section className="rounded-2xl bg-white border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Thin Ghana / NDC signature ribbon */}
        <div className="flex h-1 w-full">
          <div className="flex-1 bg-[#CE1126]" />
          <div className="flex-1 bg-[#FCD116]" />
          <div className="flex-1 bg-[#006B3F]" />
        </div>

        <div className="p-5 sm:p-6">
          {/* Top Identity + Hero Total */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative shrink-0">
                <img
                  src={focusPhoto}
                  alt={FOCUS_CANDIDATE.fullName}
                  className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl object-cover object-top ring-2 ring-amber-400/80 shadow-sm bg-slate-100"
                />
                <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-slate-900 text-amber-300 text-[10px] font-black tracking-tight shadow">
                  #{focus?.ballotPosition ?? 8}
                </span>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  {hasVotes && focus?.rank ? (
                    (() => {
                      const theme = getPositionTheme(focus.rank);
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${theme.pill}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${theme.dot}`} />
                          {focus.rank === 1
                            ? 'Leading · 1st Place'
                            : `${formatOrdinal(focus.rank)} Place of ${focus.totalCandidates}`}
                        </span>
                      );
                    })()
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Ready for Pink Sheets
                    </span>
                  )}
                </div>

                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 mt-1.5 truncate">
                  {focus?.name || FOCUS_CANDIDATE.fullName}
                </h1>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {data.event?.name || 'NDC 2026 National Executive Elections'}
                </p>
              </div>
            </div>

            {/* Hero Vote Total + Primary Action */}
            <div className="flex items-center justify-between md:justify-end gap-5 pt-4 md:pt-0 border-t md:border-t-0 border-slate-100">
              <div className="md:text-right tabular-nums">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Total Votes
                </p>
                <div className="flex items-baseline md:justify-end gap-2 mt-0.5">
                  <span className="text-3xl sm:text-4xl font-black tracking-tight text-slate-950 leading-none">
                    {(focus?.votes ?? 0).toLocaleString()}
                  </span>
                  <span className="text-sm font-bold text-emerald-700">
                    {hasVotes ? `${focus?.sharePct ?? 0}%` : '0.0%'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/pink-sheets"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005532] text-white text-xs font-bold shadow-xs transition-colors no-underline"
                >
                  <Plus size={14} />
                  <span>Enter Sheet</span>
                </Link>
                <button
                  type="button"
                  onClick={() => fetchDashboard(false, true)}
                  disabled={refreshing}
                  aria-label="Refresh overview"
                  className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
          </div>

          {/* Clean 4-Metric Hairline Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mt-6 pt-5 border-t border-slate-100">
            <div className="tabular-nums">
              <p className="text-[11px] font-medium text-slate-400">
                {hasVotes ? (focus?.isLeading ? 'Lead Over #2' : 'Gap to #1') : 'Congress Album'}
              </p>
              <p
                className={`text-xl font-extrabold mt-1 leading-none ${
                  !hasVotes
                    ? 'text-slate-900'
                    : (focus?.marginVsRival ?? 0) >= 0
                    ? 'text-emerald-700'
                    : 'text-red-600'
                }`}
              >
                {hasVotes
                  ? (focus?.marginVsRival ?? 0) > 0
                    ? `+${focus?.marginVsRival.toLocaleString()}`
                    : (focus?.marginVsRival ?? 0).toLocaleString()
                  : totalAlbum.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1.5 truncate">
                {hasVotes && focus?.rivalName
                  ? `vs ${focus.rivalName} (${focus.rivalVotes.toLocaleString()})`
                  : '16 regions · 31 centres'}
              </p>
            </div>

            <div className="tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-400">Centres Reported</p>
                <span className="text-[11px] font-bold text-emerald-700">{progressPct}%</span>
              </div>
              <p className="text-xl font-extrabold text-slate-900 mt-1 leading-none">
                {centresIn}
                <span className="text-sm font-semibold text-slate-400"> / {centresTotal}</span>
              </p>
              <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="tabular-nums">
              <p className="text-[11px] font-medium text-slate-400">Regions Leading</p>
              <p className="text-xl font-extrabold text-slate-900 mt-1 leading-none">
                {focus?.regionsLeading ?? 0}
                <span className="text-sm font-semibold text-slate-400"> / 16</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-1.5 truncate">
                {focus?.strongestRegion
                  ? `Best: ${focus.strongestRegion.name} (${focus.strongestRegion.votes.toLocaleString()})`
                  : `${focus?.centresLeading ?? 0} centres won`}
              </p>
            </div>

            <div className="tabular-nums">
              <p className="text-[11px] font-medium text-slate-400">Uncounted Delegates</p>
              <p className="text-xl font-extrabold text-slate-900 mt-1 leading-none">
                {(focus?.uncountedDelegates ?? totalAlbum).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-400 mt-1.5">
                {focus?.remainingCentres ?? centresTotal} centres remaining · {turnoutPct}% cast
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 2. FOCUSED WORKSPACE (8 COLS) + LIVE PULSE (4 COLS) ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT 8 COLS: Single Unified Interactive Canvas */}
        <section className="lg:col-span-8 bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
          {/* Clean Segmented Tab Header */}
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex items-center bg-slate-100/90 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setMainTab('race')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mainTab === 'race'
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Top Race
              </button>
              <button
                type="button"
                onClick={() => setMainTab('regions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mainTab === 'regions'
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                16 Regions
              </button>
              <button
                type="button"
                onClick={() => setMainTab('field')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mainTab === 'field'
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                All 32 Candidates
              </button>
            </div>

            <Link
              href="/regions"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-1 no-underline"
            >
              <span>Regional Comparison</span>
              <ChevronRight size={13} />
            </Link>
          </div>

          {/* TAB 1: TOP RACE */}
          {mainTab === 'race' && (
            <div className="p-5">
              {hasVotes ? (
                <div className="space-y-5">
                  {/* Visual Vote Share Proportion Bar (1st Green · 2nd Gold · 3rd Blue · Others Slate) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">National Vote Share</span>
                      <span className="text-slate-400 tabular-nums">
                        {totalVotes.toLocaleString()} valid votes cast
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5">
                      {podiumBreakdown.top3.map((item) => (
                        <div
                          key={item.id}
                          className="h-full transition-all duration-500"
                          style={{
                            width: `${Math.max(1.5, item.pct)}%`,
                            backgroundColor: item.color,
                          }}
                          title={`#${item.pos} ${item.name}: ${item.pct.toFixed(1)}%`}
                        />
                      ))}
                      <div
                        className="h-full bg-slate-300 flex-1 transition-all duration-500"
                        title={`Other positions: ${podiumBreakdown.restPct.toFixed(1)}%`}
                      />
                    </div>
                    <div className="flex items-center gap-4 text-[11px] text-slate-500 flex-wrap tabular-nums">
                      {podiumBreakdown.top3.map((item) => (
                        <span key={item.id} className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <strong className="text-slate-800">
                            {formatOrdinal(item.pos)} {item.name}
                          </strong>{' '}
                          {item.pct.toFixed(1)}%
                        </span>
                      ))}
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-slate-300" />
                        Others {podiumBreakdown.restPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  {/* Clean Head-to-Head Leaderboard */}
                  <div className="divide-y divide-slate-100">
                    {raceRows.map((c, idx) => {
                      const rank = nationalRankMap.get(c.id) ?? idx + 1;
                      const theme = getPositionTheme(rank);
                      const isFocus = isFocusCandidate(c);
                      const pct = totalVotes > 0 ? ((c.nationalVotes / totalVotes) * 100).toFixed(1) : '0.0';
                      const barW = Math.max(4, (c.nationalVotes / maxRaceVotes) * 100);
                      const diff = isFocus ? null : c.nationalVotes - (focus?.votes ?? 0);

                      return (
                        <div
                          key={c.id}
                          className={`py-3 flex items-center gap-3.5 ${
                            isFocus ? 'bg-slate-50/90 -mx-5 px-5 border-l-3 border-l-slate-900' : ''
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-md text-[11px] font-extrabold tabular-nums shrink-0 flex items-center justify-center ${theme.rankBadge}`}
                          >
                            {rank}
                          </span>

                          <CandidateAvatar candidate={c} size="sm" />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`text-sm truncate ${
                                    isFocus ? 'font-extrabold text-slate-950' : 'font-semibold text-slate-800'
                                  }`}
                                >
                                  {c.name}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                    isFocus
                                      ? 'bg-slate-900 text-amber-300'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  #{c.ballotPosition}
                                </span>
                              </div>

                              <div className="flex items-baseline gap-3 tabular-nums shrink-0">
                                <span className="text-sm font-extrabold text-slate-950">
                                  {c.nationalVotes.toLocaleString()}
                                </span>
                                <span className="text-xs text-slate-400 w-10 text-right">{pct}%</span>
                                {diff !== null ? (
                                  <span
                                    className={`text-xs font-semibold w-12 text-right hidden sm:inline ${
                                      diff > 0
                                        ? 'text-red-600'
                                        : diff < 0
                                        ? 'text-emerald-700'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {diff > 0 ? `+${diff}` : diff}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-extrabold uppercase text-slate-700 w-12 text-right hidden sm:inline">
                                    Ballot #8
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${barW}%`,
                                  backgroundColor: theme.barHex,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Calm Pre-Poll View */
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Largest Delegate Regions</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Awaiting first pink sheet · Top 6 regions hold over 60% of the 7,577 congress album
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {priorityRegions.map((reg) => {
                      const share = totalAlbum > 0 ? ((reg.maxVoters / totalAlbum) * 100).toFixed(1) : '0.0';
                      return (
                        <Link
                          key={reg.id}
                          href={`/regions?region=${reg.id}`}
                          className="group p-3.5 rounded-xl border border-slate-200/80 hover:border-emerald-400 bg-slate-50/40 hover:bg-white transition-all no-underline"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900">{reg.name}</span>
                            <ArrowUpRight size={14} className="text-slate-300 group-hover:text-emerald-600" />
                          </div>
                          <div className="flex items-baseline justify-between mt-1.5 tabular-nums">
                            <span className="text-base font-extrabold text-slate-900">
                              {reg.maxVoters.toLocaleString()}{' '}
                              <span className="text-xs font-normal text-slate-400">delegates</span>
                            </span>
                            <span className="text-xs font-semibold text-emerald-700">
                              {share}% · {reg.centersTotal} {reg.centersTotal === 1 ? 'centre' : 'centres'}
                            </span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: 16 REGIONS INTERACTIVE GHANA MAP */}
          {mainTab === 'regions' && (
            <div className="p-5">
              <GhanaRegionalMap regions={regions} />
            </div>
          )}

          {/* TAB 3: FULL 32-CANDIDATE FIELD */}
          {mainTab === 'field' && (
            <div className="p-3 sm:p-4">
              <NationalPieChart
                candidates={chartCandidates}
                getNationalVotes={(cid) => votesMap[cid] || 0}
                totalVotes={totalVotes}
                reportingCenters={centresIn}
                totalCenters={centresTotal}
                turnoutPct={turnoutPct}
                totalRegistered={totalAlbum}
              />
            </div>
          )}
        </section>

        {/* RIGHT 4 COLS: Live Pulse (Returns & Alerts) + Quiet Ground Coverage */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="inline-flex items-center bg-slate-100/90 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFeedTab('returns')}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                    feedTab === 'returns'
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Returns
                </button>
                <button
                  type="button"
                  onClick={() => setFeedTab('alerts')}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    feedTab === 'alerts'
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span>Alerts</span>
                  {data.incidents.length > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  )}
                </button>
              </div>

              <Link
                href={feedTab === 'returns' ? '/pink-sheets' : '/incidents'}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-0.5 no-underline"
              >
                <span>View all</span>
                <ChevronRight size={13} />
              </Link>
            </div>

            {feedTab === 'returns' ? (
              data.recentCentres.length > 0 ? (
                <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                  {data.recentCentres.slice(0, 6).map((c) => (
                    <Link
                      key={c.id}
                      href="/pink-sheets"
                      className="px-4 py-3 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 no-underline"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{c.stationName}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                          {c.regionName} · {c.time}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="text-xs font-extrabold text-slate-950">
                          {c.focusVotes.toLocaleString()}{' '}
                          <span className="text-[11px] font-medium text-slate-400">({c.focusShare}%)</span>
                        </p>
                        <span
                          className={`inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded ${
                            getPositionTheme(c.isFocusLeader ? 1 : c.focusRank).softBadge
                          }`}
                        >
                          {c.isFocusLeader
                            ? '1st · Leading'
                            : c.focusRank
                            ? `${formatOrdinal(c.focusRank)} Place`
                            : 'Logged'}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center space-y-2.5">
                  <FileText size={20} className="mx-auto text-slate-300" />
                  <p className="text-xs font-semibold text-slate-700">No pink sheets yet</p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Centre results will stream here live as your agents submit sheets.
                  </p>
                  <Link
                    href="/pink-sheets"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold no-underline"
                  >
                    <Plus size={12} /> Enter First Sheet
                  </Link>
                </div>
              )
            ) : (
              <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {data.incidents.length > 0 ? (
                  data.incidents.slice(0, 5).map((inc) => (
                    <Link
                      key={inc.id}
                      href="/incidents"
                      className="block px-4 py-3 hover:bg-slate-50 transition-colors no-underline"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 truncate">
                          <AlertTriangle
                            size={12}
                            className={
                              inc.type === 'critical'
                                ? 'text-red-500 shrink-0'
                                : inc.type === 'warning'
                                ? 'text-amber-500 shrink-0'
                                : 'text-sky-500 shrink-0'
                            }
                          />
                          <span className="truncate">{inc.station}</span>
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">{inc.time}</span>
                      </div>
                      <p className="text-xs text-slate-900 font-medium mt-1 line-clamp-2 leading-snug">
                        {inc.issue}
                      </p>
                    </Link>
                  ))
                ) : (
                  <div className="py-10 px-4 text-center space-y-1.5">
                    <ShieldCheck size={18} className="mx-auto text-emerald-500" />
                    <p className="text-xs font-semibold text-slate-700">All 31 centres clear</p>
                    <p className="text-[11px] text-slate-400">No open incidents reported.</p>
                  </div>
                )}

                {data.auditLogs.length > 0 && (
                  <div className="px-4 py-2.5 bg-slate-50/70">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <Clock size={11} /> Latest: <strong className="text-slate-700">{data.auditLogs[0].action}</strong>
                      </span>
                      <Link href="/audit" className="font-semibold text-emerald-700 no-underline">
                        Audit log
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quiet Ground Coverage Card */}
          <Link
            href="/agents"
            className="block bg-white border border-slate-200/80 hover:border-emerald-300 rounded-2xl p-4 shadow-xs transition-colors no-underline"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users size={14} className="text-emerald-700" />
                <span className="text-xs font-bold text-slate-900">Agent Coverage</span>
              </div>
              <span className="text-xs font-extrabold text-emerald-700 tabular-nums">
                {focus?.staffedCentersCount ?? 0}/{centresTotal} centres
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2.5 overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                style={{ width: `${staffingPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 size={11} className="text-emerald-600" />
                {(focus?.delegatesProtected ?? 0).toLocaleString()} delegates covered
              </span>
              <span className="font-semibold text-slate-700">Manage →</span>
            </div>
          </Link>
        </aside>
      </div>
    </div>
  );
}
