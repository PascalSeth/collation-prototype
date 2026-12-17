'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { Candidate } from '../lib/events';
import {
  BarChart3,
  ListOrdered,
  Search,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import CandidateAvatar from './CandidateAvatar';
import { isFocusCandidate, FOCUS_CANDIDATE } from '../lib/focusCandidate';

export { CandidateAvatar };

interface Props {
  candidates: (Candidate & { ballotPosition?: number })[];
  getNationalVotes: (cid: string) => number;
  totalVotes: number;
  reportingCenters?: number;
  totalCenters?: number;
  turnoutPct?: string | number;
  totalRegistered?: number;
}

export default function NationalPieChart({
  candidates,
  getNationalVotes,
  totalVotes,
  reportingCenters = 0,
  totalCenters = 31,
  turnoutPct = '0.0',
  totalRegistered = 0,
}: Props) {
  const [viewMode, setViewMode] = useState<'list' | 'chart'>('list');
  const [sortBy, setSortBy] = useState<'votes' | 'ballot'>('votes');
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const check = () => setIsMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const hasVotes = totalVotes > 0;

  const candidateRows = useMemo(() => {
    const raw = candidates.map((c, idx) => {
      const votes = getNationalVotes(c.id);
      const pct = totalVotes > 0 ? (votes / totalVotes) * 100 : 0;
      const ballotPos = c.ballotPosition ?? idx + 1;
      const isFocus = isFocusCandidate(c);
      return {
        id: c.id,
        ballotPosition: ballotPos,
        label: isFocus ? `#8 NII TAN` : `#${String(ballotPos).padStart(2, '0')} ${c.shortName}`,
        name: c.shortName,
        fullName: c.name,
        code: c.code,
        role: c.currentRole,
        value: votes,
        pct,
        color: isFocus ? FOCUS_CANDIDATE.accentHex : c.colorHex || '#10b981',
        isFocus,
        candidate: c,
      };
    });

    // Attach competition rank when votes exist
    const ranked = [...raw].sort((a, b) => b.value - a.value || a.ballotPosition - b.ballotPosition);
    const rankMap = new Map<string, number>();
    ranked.forEach((r) => {
      const rank = ranked.filter((x) => x.value > r.value).length + 1;
      rankMap.set(r.id, rank);
    });

    return raw.map((r) => ({
      ...r,
      rank: hasVotes ? rankMap.get(r.id) ?? null : null,
    }));
  }, [candidates, getNationalVotes, totalVotes, hasVotes]);

  const sortedRows = useMemo(() => {
    const copy = [...candidateRows];
    if (sortBy === 'votes' && hasVotes) {
      copy.sort((a, b) => b.value - a.value || a.ballotPosition - b.ballotPosition);
    } else {
      copy.sort((a, b) => a.ballotPosition - b.ballotPosition);
    }
    return copy;
  }, [candidateRows, sortBy, hasVotes]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedRows;
    return sortedRows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        String(r.ballotPosition) === q ||
        `#${r.ballotPosition}` === q
    );
  }, [sortedRows, search]);

  // Always make sure Ballot #8 is visible in the default slice
  const visibleRows = useMemo(() => {
    if (search.trim() || showAll) return filteredRows;
    const top12 = filteredRows.slice(0, 12);
    const hasFocus = top12.some((r) => r.isFocus);
    if (hasFocus) return top12;
    const focusRow = filteredRows.find((r) => r.isFocus);
    return focusRow ? [focusRow, ...top12.slice(0, 11)] : top12;
  }, [filteredRows, search, showAll]);

  // Top 10 ranked candidates — always ensures Ballot #8 is included for direct comparison
  const top10ChartData = useMemo(() => {
    const ranked = [...candidateRows].sort((a, b) => b.value - a.value || a.ballotPosition - b.ballotPosition);
    const top10 = ranked.slice(0, 10);
    if (top10.some((r) => r.isFocus)) return top10;
    const focusRow = ranked.find((r) => r.isFocus);
    return focusRow ? [...top10.slice(0, 9), focusRow] : top10;
  }, [candidateRows]);

  const getRankBarHex = (rank: number | null) => {
    if (rank === 1) return '#059669'; // 1st: Green
    if (rank === 2) return '#f59e0b'; // 2nd: Gold/Amber
    if (rank === 3) return '#2563eb'; // 3rd: Blue
    return '#94a3b8'; // 4th+: Slate
  };

  const focusVotes = candidateRows.find((r) => r.isFocus)?.value ?? 0;
  const maxCandidateVotes = Math.max(1, ...candidateRows.map((r) => r.value));

  const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: Array<{ payload: (typeof top10ChartData)[number] }> }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0].payload;
    const gap = d.isFocus ? null : d.value - focusVotes;
    return (
      <div className="bg-slate-950/95 text-white border border-slate-800 px-3 py-2 rounded-xl shadow-2xl min-w-[175px] pointer-events-none">
        <div className="flex items-center gap-2">
          <CandidateAvatar candidate={d.candidate} size="xs" />
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-white truncate">{d.fullName}</p>
            <p className="text-[9px] text-slate-400">
              Ballot #{d.ballotPosition} {d.rank ? `· Rank #${d.rank}` : ''}
            </p>
          </div>
        </div>
        <div className="mt-1.5 pt-1.5 border-t border-slate-800 flex items-center justify-between text-[11px] tabular-nums">
          <span className={`font-black ${d.isFocus ? 'text-amber-400' : 'text-emerald-400'}`}>
            {d.value.toLocaleString()} votes
          </span>
          <span className="font-bold text-slate-200">{d.pct.toFixed(1)}%</span>
        </div>
        {gap !== null && hasVotes && (
          <p className="text-[9px] text-slate-400 mt-1 tabular-nums">
            vs #8 Nii Tan:{' '}
            <strong className={gap > 0 ? 'text-red-300' : 'text-emerald-300'}>
              {gap > 0 ? `+${gap.toLocaleString()} ahead` : gap < 0 ? `${gap.toLocaleString()} behind` : 'Tied'}
            </strong>
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden w-full font-sans">
      {/* Header Bar */}
      <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-xs font-extrabold text-slate-900 tracking-tight">
            Full 32-Candidate Field
          </h2>
          <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md tabular-nums">
            {candidates.length}
          </span>
        </div>

        <div className="flex items-center bg-slate-100 p-0.5 rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
              viewMode === 'list' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <ListOrdered size={11} />
            <span>Standings</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('chart')}
            className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
              viewMode === 'chart' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <BarChart3 size={11} />
            <span>Top 10 Chart</span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-3">
        {viewMode === 'list' ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find candidate or ballot #..."
                  className="w-full h-7 pl-7 pr-6 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:bg-white transition-colors"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>

              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setSortBy('votes')}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                    sortBy === 'votes' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Votes
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('ballot')}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                    sortBy === 'ballot' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Ballot #
                </button>
              </div>
            </div>

            {visibleRows.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {visibleRows.map((item) => {
                  const barWidth = hasVotes ? Math.max(2, (item.value / maxCandidateVotes) * 100) : 0;
                  const diffFromFocus = !item.isFocus && hasVotes ? item.value - focusVotes : null;
                  return (
                    <div
                      key={item.id}
                      className={`px-2.5 py-2 rounded-lg border transition-colors ${
                        item.isFocus
                          ? 'bg-amber-50/90 border-amber-300 ring-1 ring-amber-400/40'
                          : 'bg-slate-50/50 border-slate-100 hover:border-slate-200 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-6 text-center font-mono text-[9px] font-black rounded py-0.5 shrink-0 ${
                            item.isFocus ? 'bg-amber-400 text-slate-950' : 'text-slate-400'
                          }`}
                        >
                          #{String(item.ballotPosition).padStart(2, '0')}
                        </span>
                        <CandidateAvatar candidate={item.candidate} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1 min-w-0">
                              <p
                                className={`text-[11px] truncate leading-tight ${
                                  item.isFocus ? 'font-black text-slate-950' : 'font-bold text-slate-800'
                                }`}
                              >
                                {item.fullName}
                              </p>
                            </div>
                            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
                              <span className="text-[11px] font-extrabold text-slate-900">
                                {item.value.toLocaleString()}
                              </span>
                              <span className="text-[9px] font-semibold text-slate-400">
                                {item.pct.toFixed(1)}%
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <div className="flex-1 h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${barWidth}%`,
                                  backgroundColor: getRankBarHex(item.rank),
                                }}
                              />
                            </div>
                            {diffFromFocus !== null && (
                              <span
                                className={`text-[9px] font-mono font-bold tabular-nums shrink-0 ${
                                  diffFromFocus > 0
                                    ? 'text-red-600'
                                    : diffFromFocus < 0
                                    ? 'text-emerald-700'
                                    : 'text-slate-400'
                                }`}
                              >
                                {diffFromFocus > 0 ? `+${diffFromFocus}` : diffFromFocus}
                              </span>
                            )}
                            {item.isFocus && item.rank && (
                              <span className="text-[9px] font-extrabold text-amber-800 shrink-0">
                                Rank #{item.rank}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-6 text-center text-[11px] text-slate-400">
                No candidates match &quot;{search}&quot;
              </div>
            )}

            {!search.trim() && filteredRows.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="w-full py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-600 font-bold text-[11px] rounded-lg border border-slate-200/80 transition-colors cursor-pointer flex items-center justify-center gap-1"
              >
                {showAll ? (
                  <>
                    <ChevronUp size={12} /> Show fewer
                  </>
                ) : (
                  <>
                    <ChevronDown size={12} /> Show all {filteredRows.length} candidates
                  </>
                )}
              </button>
            )}
          </div>
        ) : !hasVotes ? (
          <div className="py-10 px-4 text-center space-y-1.5 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
            <BarChart3 size={20} className="mx-auto text-slate-300" />
            <p className="text-xs font-bold text-slate-600">Top 10 comparison activates on first pink sheet</p>
            <p className="text-[11px] text-slate-400">
              Ballot #8 Nii Tan is highlighted in gold against the top 10 contenders automatically.
            </p>
          </div>
        ) : (
          <div className="w-full" style={{ height: 300 }}>
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={top10ChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid stroke="#f1f5f9" strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={isMobile ? 86 : 122}
                    tick={{ fill: '#334155', fontSize: 10, fontWeight: 700 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip cursor={{ fill: '#fef3c7', opacity: 0.45 }} content={<CustomTooltip />} />
                  <Bar dataKey="value" radius={[0, 5, 5, 0]} background={{ fill: '#f8fafc', radius: 5 }}>
                    {top10ChartData.map((entry) => (
                      <Cell key={entry.id} fill={getRankBarHex(entry.rank)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center">
                <div className="w-7 h-7 rounded-full border-2 border-slate-200 border-t-emerald-600 animate-spin" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-3.5 py-2 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px] text-slate-500 flex-wrap">
        <span>
          Reporting: <strong className="text-slate-700 tabular-nums">{reportingCenters}/{totalCenters}</strong> centres
        </span>
        <span>
          Turnout: <strong className="text-slate-700 tabular-nums">{turnoutPct}%</strong>
          {totalRegistered > 0 && (
            <span className="text-slate-400"> of {totalRegistered.toLocaleString()}</span>
          )}
        </span>
      </div>
    </div>
  );
}
