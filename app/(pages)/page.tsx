'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  FileText,
  RefreshCw,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  ChevronRight,
  Plus,
  Users,
  MapPin,
  ArrowUpRight,
  TrendingUp,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import NationalPieChart, { CandidateAvatar } from '../../components/NationalPieChart';
import { useEvent } from '../../lib/EventContext';
import { FOCUS_CANDIDATE, isFocusCandidate, formatOrdinal, getFocusCandidatePhotoUrl } from '../../lib/focusCandidate';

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

function RadialRing({ pct, size = 58 }: { pct: number; size?: number }) {
  const stroke = 4.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(100, Math.max(0, pct)) / 100) * circ;
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#fbbf24"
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

export default function OverviewDashboardPage() {
  const { selectedEvent } = useEvent();
  const [activityTab, setActivityTab] = useState<'incidents' | 'audit'>('incidents');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [data, setData] = useState<{
    event: { id: string; name: string; date: string; type: string; totalVotingCenters: number; registeredMembers: number } | null;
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
    const timer = window.setInterval(() => fetchDashboard(true, false), 8000);
    return () => window.clearInterval(timer);
  }, [fetchDashboard]);

  const candidates = data.candidates;
  const totalVotes = data.totalVotesCast;
  const hasVotes = totalVotes > 0;
  const focus = data.focusSummary;
  const regions = data.regionalStats;

  const centresIn = focus?.centresReported ?? data.totalPinkSheetsSubmitted;
  const centresTotal = focus?.centresTotal ?? (regions.reduce((s, r) => s + r.centersTotal, 0) || 31);
  const progressPct = centresTotal > 0 ? Math.round((centresIn / centresTotal) * 100) : 0;
  const totalAlbum = focus?.totalAlbumVoters || data.event?.registeredMembers || 7577;
  const turnoutPct = totalAlbum > 0 ? ((totalVotes / totalAlbum) * 100).toFixed(1) : '0.0';

  // Head-to-head Top 5 Rivals + Ballot #8
  const headToHeadRows = useMemo(() => {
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

  const maxH2H = Math.max(1, ...headToHeadRows.map((c) => c.nationalVotes));

  // Top 6 highest-delegate battleground regions (for Pre-Poll Readiness & Targeting)
  const priorityRegions = useMemo(() => {
    return [...regions].sort((a, b) => (b.maxVoters || 0) - (a.maxVoters || 0)).slice(0, 6);
  }, [regions]);

  const top6SharePct = useMemo(() => {
    const sum6 = priorityRegions.reduce((s, r) => s + (r.maxVoters || 0), 0);
    return totalAlbum > 0 ? ((sum6 / totalAlbum) * 100).toFixed(1) : '0.0';
  }, [priorityRegions, totalAlbum]);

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

  const staffingPct =
    centresTotal > 0 ? Math.round(((focus?.staffedCentersCount || 0) / centresTotal) * 100) : 0;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-400 gap-2">
        <Loader2 size={22} className="animate-spin text-emerald-700" />
        <p className="text-xs font-semibold">Loading Ballot #8 Overview...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ==================== BALLOT #8 EXECUTIVE SPOTLIGHT HERO ==================== */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#042412] via-[#073a1d] to-slate-950 text-white shadow-md">
        {/* Top NDC Accent Bar */}
        <div className="flex h-[3px] w-full">
          <div className="flex-1 bg-red-600" />
          <div className="flex-1 bg-white" />
          <div className="flex-1 bg-emerald-500" />
          <div className="flex-1 bg-black" />
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Identity & Actions Row */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative shrink-0">
                <div className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl overflow-hidden border-2 border-amber-400/80 shadow-xl bg-slate-900">
                  <img
                    src={getFocusCandidatePhotoUrl(candidates, focus?.photoUrl)}
                    alt={FOCUS_CANDIDATE.fullName}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-lg bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center shadow border-2 border-[#073a1d]">
                  #{focus?.ballotPosition ?? FOCUS_CANDIDATE.ballotPosition}
                </span>
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-wider">
                    Ballot #{focus?.ballotPosition ?? 8}
                  </span>
                  {hasVotes && focus?.rank ? (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                        focus.isLeading
                          ? 'bg-emerald-400 text-slate-950'
                          : focus.rank <= 5
                          ? 'bg-white/15 text-emerald-200'
                          : 'bg-red-500/30 text-red-200'
                      }`}
                    >
                      {focus.isLeading ? 'Leading #1 Nationally' : `Ranked ${formatOrdinal(focus.rank)} of ${focus.totalCandidates}`}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-white/10 text-emerald-200 text-[10px] font-bold">
                      Ready · Awaiting First Pink Sheet
                    </span>
                  )}
                </div>

                <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white leading-tight truncate">
                  {focus?.name || FOCUS_CANDIDATE.fullName}
                </h1>
                <p className="text-[11px] text-emerald-200/75 truncate">
                  {data.event?.name || FOCUS_CANDIDATE.subtitle} · {totalAlbum.toLocaleString()} Delegates in Album
                </p>
              </div>
            </div>

            {/* Right Controls + Progress Ring */}
            <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <RadialRing pct={progressPct} size={54} />
                <div className="text-left md:text-right">
                  <p className="text-xs font-extrabold text-white tabular-nums leading-tight">
                    {centresIn}/{centresTotal} Centres
                  </p>
                  <p className="text-[10px] text-emerald-200/70 tabular-nums mt-0.5">
                    {focus?.remainingCentres ?? centresTotal} remaining
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <Link
                  href="/pink-sheets"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold shadow-sm transition-colors no-underline shrink-0"
                >
                  <Plus size={14} />
                  <span>Enter Pink Sheet</span>
                </Link>
                <button
                  type="button"
                  onClick={() => fetchDashboard(false, true)}
                  disabled={refreshing}
                  aria-label="Refresh overview"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
          </div>

          {/* 4-Cell Segmented Scoreboard */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-3 border-t border-white/10">
            <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5">
              <p className="text-[10px] font-semibold text-emerald-200/70 uppercase tracking-wider">
                Nii Tan Votes
              </p>
              <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                <span className="text-xl sm:text-2xl font-black text-amber-300 leading-none">
                  {(focus?.votes ?? 0).toLocaleString()}
                </span>
                <span className="text-xs font-bold text-white/75">
                  {hasVotes ? `${focus?.sharePct ?? 0}%` : '0.0%'}
                </span>
              </div>
              <p className="text-[10px] text-white/50 mt-1 tabular-nums">
                {hasVotes ? `of ${totalVotes.toLocaleString()} valid votes` : 'Updates live per sheet'}
              </p>
            </div>

            <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5">
              <p className="text-[10px] font-semibold text-emerald-200/70 uppercase tracking-wider">
                {hasVotes ? (focus?.isLeading ? 'Lead Over #2' : 'Gap to #1') : 'Congress Album'}
              </p>
              <div className="flex items-baseline gap-1.5 mt-1 tabular-nums">
                {hasVotes ? (
                  <span
                    className={`text-xl sm:text-2xl font-black leading-none ${
                      (focus?.marginVsRival ?? 0) >= 0 ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {(focus?.marginVsRival ?? 0) > 0
                      ? `+${focus?.marginVsRival.toLocaleString()}`
                      : (focus?.marginVsRival ?? 0).toLocaleString()}
                  </span>
                ) : (
                  <span className="text-xl sm:text-2xl font-black text-white leading-none">
                    {totalAlbum.toLocaleString()}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-white/50 mt-1 truncate">
                {hasVotes
                  ? focus?.rivalName
                    ? `vs ${focus.rivalName} (${focus.rivalVotes.toLocaleString()})`
                    : 'Only votes recorded'
                  : 'Across 16 regions · 31 centres'}
              </p>
            </div>

            <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5">
              <p className="text-[10px] font-semibold text-emerald-200/70 uppercase tracking-wider">
                Strongholds Won
              </p>
              <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                <span className="text-xl sm:text-2xl font-black text-white leading-none">
                  {focus?.regionsLeading ?? 0}
                  <span className="text-sm font-bold text-white/45">/16</span>
                </span>
                <span className="text-[11px] font-semibold text-emerald-300">
                  {focus?.centresLeading ?? 0}/{centresIn || centresTotal} centres
                </span>
              </div>
              <p className="text-[10px] text-white/50 mt-1 truncate">
                {focus?.strongestRegion
                  ? `Top: ${focus.strongestRegion.name} (${focus.strongestRegion.votes.toLocaleString()})`
                  : 'Regions where #8 leads'}
              </p>
            </div>

            <div className="rounded-xl bg-white/[0.06] border border-white/10 px-3 py-2.5">
              <p className="text-[10px] font-semibold text-emerald-200/70 uppercase tracking-wider">
                Uncounted Pool
              </p>
              <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                <span className="text-xl sm:text-2xl font-black text-white leading-none">
                  {(focus?.uncountedDelegates ?? totalAlbum).toLocaleString()}
                </span>
              </div>
              <p className="text-[10px] text-white/50 mt-1 tabular-nums">
                {focus?.remainingCentres ?? centresTotal} centres still to report
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== TACTICAL ROW: HEAD-TO-HEAD / TARGETS + CENTRE FEED ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left 7 Cols: Head-to-Head Rival Tracker (Live) OR Priority Delegate Targets (Pre-Poll) */}
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-xl shadow-2xs overflow-hidden">
          {hasVotes ? (
            <>
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <TrendingUp size={13} className="text-amber-600" />
                    Ballot #8 vs. Closest Rivals
                  </h2>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Live head-to-head margin against the top contenders
                  </p>
                </div>
                <Link
                  href="/regions"
                  className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-0.5 no-underline"
                >
                  Regional breakdown <ChevronRight size={12} />
                </Link>
              </div>

              <div className="p-3.5 space-y-2">
                {headToHeadRows.map((c, idx) => {
                  const isFocus = isFocusCandidate(c);
                  const pct = totalVotes > 0 ? ((c.nationalVotes / totalVotes) * 100).toFixed(1) : '0.0';
                  const barW = Math.max(3, (c.nationalVotes / maxH2H) * 100);
                  const diff = isFocus ? null : c.nationalVotes - (focus?.votes ?? 0);

                  return (
                    <div
                      key={c.id}
                      className={`px-3 py-2 rounded-xl border transition-colors ${
                        isFocus
                          ? 'bg-amber-50/90 border-amber-300'
                          : 'bg-slate-50/50 border-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-5 text-center font-mono text-[10px] font-black shrink-0 ${
                            isFocus ? 'text-amber-800' : 'text-slate-400'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <CandidateAvatar candidate={c} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`text-xs truncate ${
                                  isFocus ? 'font-black text-slate-950' : 'font-semibold text-slate-800'
                                }`}
                              >
                                {c.name}
                              </span>
                              <span
                                className={`px-1.5 py-0.2 rounded text-[9px] font-bold shrink-0 ${
                                  isFocus
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-slate-200/70 text-slate-600'
                                }`}
                              >
                                #{c.ballotPosition}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 tabular-nums shrink-0">
                              <span className="text-xs font-extrabold text-slate-900">
                                {c.nationalVotes.toLocaleString()}
                              </span>
                              <span className="text-[10px] font-semibold text-slate-500 w-9 text-right">
                                {pct}%
                              </span>
                              {diff !== null && (
                                <span
                                  className={`text-[10px] font-mono font-bold w-12 text-right ${
                                    diff > 0
                                      ? 'text-red-600'
                                      : diff < 0
                                      ? 'text-emerald-700'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {diff > 0 ? `+${diff}` : diff}
                                </span>
                              )}
                              {isFocus && (
                                <span className="text-[9px] font-black uppercase text-amber-800 w-12 text-right">
                                  YOU
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="w-full h-1.5 bg-slate-200/70 rounded-full mt-1.5 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${barW}%`,
                                backgroundColor: isFocus ? '#d97706' : '#0f766e',
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* Pre-Poll Tactical Battleground Priorities */
            <>
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-extrabold text-slate-900">
                    Priority Delegate Battlegrounds
                  </h2>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Top 6 regions hold <strong className="text-slate-800">{top6SharePct}%</strong> of all 7,577 congress votes
                  </p>
                </div>
                <Link
                  href="/regions"
                  className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-0.5 no-underline"
                >
                  All 16 regions <ChevronRight size={12} />
                </Link>
              </div>

              <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {priorityRegions.map((reg, i) => {
                  const share = totalAlbum > 0 ? ((reg.maxVoters / totalAlbum) * 100).toFixed(1) : '0.0';
                  return (
                    <Link
                      key={reg.id}
                      href={`/regions?region=${reg.id}`}
                      className="group p-2.5 rounded-xl border border-slate-200/80 hover:border-amber-400 bg-slate-50/40 hover:bg-amber-50/30 transition-all no-underline flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                            {i + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">{reg.name}</span>
                        </div>
                        <ArrowUpRight size={12} className="text-slate-300 group-hover:text-amber-600 shrink-0" />
                      </div>
                      <div className="flex items-baseline justify-between text-[11px] tabular-nums">
                        <span className="font-extrabold text-slate-800">
                          {reg.maxVoters.toLocaleString()}{' '}
                          <span className="text-[10px] font-medium text-slate-400">delegates</span>
                        </span>
                        <span className="text-[10px] font-bold text-emerald-700">
                          {share}% · {reg.centersTotal} {reg.centersTotal === 1 ? 'centre' : 'centres'}
                        </span>
                      </div>
                      <div className="w-full h-1 bg-slate-200/70 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 rounded-full"
                          style={{ width: `${Math.min(100, (reg.maxVoters / (priorityRegions[0]?.maxVoters || 1)) * 100)}%` }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Right 5 Cols: Team Nii Tan Coverage + Latest Centre Returns */}
        <div className="lg:col-span-5 space-y-3.5">
          {/* Team Coverage Strip */}
          <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Users size={13} className="text-emerald-700" />
                <h2 className="text-xs font-extrabold text-slate-900">Team Nii Tan Ground Coverage</h2>
              </div>
              <Link
                href="/agents"
                className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-0.5 no-underline"
              >
                Staffing <ChevronRight size={12} />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-2">
                <p className="text-[10px] text-slate-400 font-medium">Centres Staffed</p>
                <p className="text-sm font-black text-slate-900 mt-0.5">
                  {focus?.staffedCentersCount ?? 0}
                  <span className="text-xs font-semibold text-slate-400">/{centresTotal}</span>
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-2">
                <p className="text-[10px] text-slate-400 font-medium">Delegates Protected</p>
                <p className="text-sm font-black text-emerald-700 mt-0.5">
                  {(focus?.delegatesProtected ?? 0).toLocaleString()}
                  <span className="text-[10px] font-medium text-slate-400"> / {totalAlbum.toLocaleString()}</span>
                </p>
              </div>
            </div>

            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                style={{ width: `${staffingPct}%` }}
              />
            </div>
          </div>

          {/* Latest Centre Returns for Ballot #8 */}
          <div className="bg-white border border-slate-200/80 rounded-xl shadow-2xs overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <FileText size={13} className="text-amber-600" />
                <h2 className="text-xs font-extrabold text-slate-900">Latest Centre Returns (#8)</h2>
              </div>
              <Link
                href="/pink-sheets"
                className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-0.5 no-underline"
              >
                All 31 <ChevronRight size={12} />
              </Link>
            </div>

            {data.recentCentres.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-[260px] overflow-y-auto">
                {data.recentCentres.map((c) => (
                  <Link
                    key={c.id}
                    href="/pink-sheets"
                    className="px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 no-underline"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white text-[9px] font-bold tabular-nums shrink-0">
                          {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')}` : c.stationCode}
                        </span>
                        <span className="text-xs font-bold text-slate-900 truncate">{c.stationName}</span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                        {c.regionName} · {c.validVotes.toLocaleString()} valid · {c.time}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-xs font-black text-amber-700">
                        {c.focusVotes.toLocaleString()} <span className="text-[10px] font-semibold text-slate-400">({c.focusShare}%)</span>
                      </p>
                      <span
                        className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded ${
                          c.isFocusLeader
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {c.focusRank ? `Rank #${c.focusRank}` : 'Recorded'}
                        {c.margin !== 0 && ` (${c.margin > 0 ? `+${c.margin}` : c.margin})`}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 text-emerald-700 font-semibold">
                  <CheckCircle2 size={14} className="shrink-0" />
                  <span>All 32 NEC candidates &amp; 31 centres loaded</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  As soon as Team Nii Tan enters a pink sheet from any voting centre, Ballot #8&apos;s live votes, rank, and lead appear here immediately.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <Link
                    href="/pink-sheets"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold no-underline"
                  >
                    <Plus size={12} /> Enter First Pink Sheet
                  </Link>
                  <Link
                    href="/agents"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold no-underline"
                  >
                    Assign Agents
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ==================== 16-REGION BALLOT #8 BATTLEGROUND GRID ==================== */}
      <section className="bg-white border border-slate-200/80 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <MapPin size={14} className="text-emerald-700" />
            <h2 className="text-xs font-extrabold text-slate-900">16-Region Ballot #8 Map</h2>
            <span className="text-[10px] text-slate-400 hidden sm:inline">
              Tap any region to inspect centre-by-centre tallies
            </span>
          </div>
          <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Leading
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400" /> Top 5
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-red-400" /> Trailing
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-slate-300" /> Pending
            </span>
          </div>
        </div>

        <div className="p-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {regions.map((reg) => {
            const st = reg.focusStatus || 'pending';
            const cardTone =
              st === 'leading'
                ? 'border-emerald-300 bg-emerald-50/60 hover:border-emerald-400'
                : st === 'contending'
                ? 'border-amber-300 bg-amber-50/50 hover:border-amber-400'
                : st === 'trailing'
                ? 'border-red-200 bg-red-50/40 hover:border-red-300'
                : 'border-slate-200/80 bg-slate-50/40 hover:border-slate-400 hover:bg-white';

            const dotTone =
              st === 'leading'
                ? 'bg-emerald-500'
                : st === 'contending'
                ? 'bg-amber-400'
                : st === 'trailing'
                ? 'bg-red-500'
                : 'bg-slate-300';

            return (
              <Link
                key={reg.id}
                href={`/regions?region=${reg.id}`}
                className={`p-2.5 rounded-xl border transition-all no-underline flex flex-col justify-between gap-1.5 ${cardTone}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-black text-slate-700">{reg.code}</span>
                  <span className={`w-2 h-2 rounded-full shrink-0 ${dotTone}`} />
                </div>
                <p className="text-[11px] font-bold text-slate-900 truncate leading-tight">{reg.name}</p>
                <div className="pt-1 border-t border-black/5 flex items-baseline justify-between gap-1 tabular-nums">
                  {reg.validVotes && reg.validVotes > 0 ? (
                    <>
                      <span className="text-xs font-black text-slate-900">
                        {(reg.focusVotes ?? 0).toLocaleString()}
                      </span>
                      <span className="text-[9px] font-bold text-slate-500">
                        {reg.focusRank ? `#${reg.focusRank}` : `${reg.focusShare ?? 0}%`}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[10px] font-bold text-slate-600">
                        {reg.maxVoters.toLocaleString()}
                      </span>
                      <span className="text-[9px] text-slate-400">
                        {reg.centersIn}/{reg.centersTotal}
                      </span>
                    </>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ==================== FULL 32-CANDIDATE STANDINGS + ACTIVITY FEED ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        <div className="lg:col-span-8">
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

        <div className="lg:col-span-4 bg-white border border-slate-200/80 rounded-xl shadow-2xs overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setActivityTab('incidents')}
                className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                  activityTab === 'incidents' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                }`}
              >
                Incidents ({data.incidents.length})
              </button>
              <button
                type="button"
                onClick={() => setActivityTab('audit')}
                className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                  activityTab === 'audit' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                }`}
              >
                Audit ({data.auditLogs.length})
              </button>
            </div>
            <Link
              href={activityTab === 'incidents' ? '/incidents' : '/audit'}
              className="text-[10px] font-bold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-0.5 no-underline"
            >
              View all <ChevronRight size={11} />
            </Link>
          </div>

          <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
            {activityTab === 'incidents' ? (
              data.incidents.length > 0 ? (
                data.incidents.map((inc) => (
                  <Link
                    key={inc.id}
                    href="/incidents"
                    className="block px-3.5 py-2.5 hover:bg-slate-50 transition-colors no-underline"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-700 truncate">
                        <AlertTriangle
                          size={11}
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
                      <span className="text-[9px] text-slate-400 shrink-0">{inc.time}</span>
                    </div>
                    <p className="text-[11px] font-semibold text-slate-900 mt-1 line-clamp-2 leading-snug">
                      {inc.issue}
                    </p>
                  </Link>
                ))
              ) : (
                <div className="py-10 px-4 text-center space-y-1">
                  <ShieldCheck size={18} className="mx-auto text-emerald-500" />
                  <p className="text-xs font-semibold text-slate-700">No active alerts</p>
                  <p className="text-[10px] text-slate-400">All 31 voting centres are currently clear.</p>
                </div>
              )
            ) : data.auditLogs.length > 0 ? (
              data.auditLogs.map((log) => (
                <Link
                  key={log.id}
                  href="/audit"
                  className="block px-3.5 py-2.5 hover:bg-slate-50 transition-colors no-underline"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-slate-800 truncate">{log.action}</span>
                    <span className="text-slate-400 inline-flex items-center gap-0.5 shrink-0">
                      <Clock size={9} /> {log.time}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                    {log.user} · {log.target}
                  </p>
                </Link>
              ))
            ) : (
              <div className="py-10 px-4 text-center text-xs text-slate-400">No recent activity yet.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
