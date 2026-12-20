'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { PieChart as PieChartIcon, Star } from 'lucide-react';
import CandidateAvatar from './CandidateAvatar';
import { Candidate } from '../lib/events';
import { isFocusCandidate, formatOrdinal } from '../lib/focusCandidate';

// Priority signature color reserved exclusively for Ballot #8 (Ephraim Nii Tan Sackey)
const FOCUS_PRIORITY_COLOR = '#006B3F';

// Distinct, high-contrast rival palette (no deep emerald so Ballot #8 always pops)
const RIVAL_PALETTE = [
  '#2563eb', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#ea580c', '#4f46e5',
  '#e11d48', '#ca8a04', '#9333ea', '#0284c7', '#c2410c', '#4338ca', '#be123c', '#a16207',
  '#6d28d9', '#0369a1', '#b45309', '#1d4ed8', '#be185d', '#9f1239', '#7e22ce', '#334155',
  '#64748b', '#0ea5e9', '#f97316', '#8b5cf6', '#ec4899', '#ef4444', '#6366f1', '#475569',
];

interface Props {
  candidates: (Candidate & { ballotPosition?: number })[];
  votesMap: Record<string, number>;
  totalVotes: number;
  centresIn: number;
  centresTotal: number;
  eventName?: string;
}

export default function AllCandidatesPieChart({
  candidates,
  votesMap,
  totalVotes,
  centresIn,
  centresTotal,
  eventName,
}: Props) {
  const [mounted, setMounted] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showZeroInLegend, setShowZeroInLegend] = useState(true);

  useEffect(() => {
    setMounted(true);
  }, []);

  const hasVotes = totalVotes > 0;

  const ranked = useMemo(() => {
    const rows = candidates.map((c, idx) => {
      const votes = votesMap[c.id] || 0;
      const ballotPosition = c.ballotPosition ?? idx + 1;
      return {
        id: c.id,
        name: c.name,
        shortName: c.shortName,
        code: c.code,
        ballotPosition,
        votes,
        pct: totalVotes > 0 ? (votes / totalVotes) * 100 : 0,
        isFocus: isFocusCandidate(c),
        candidate: c,
      };
    });

    rows.sort((a, b) => b.votes - a.votes || a.ballotPosition - b.ballotPosition);

    let rivalIdx = 0;
    return rows.map((r) => {
      const color = r.isFocus
        ? FOCUS_PRIORITY_COLOR
        : RIVAL_PALETTE[rivalIdx++ % RIVAL_PALETTE.length];
      return {
        ...r,
        rank: hasVotes ? rows.filter((x) => x.votes > r.votes).length + 1 : null,
        color,
      };
    });
  }, [candidates, votesMap, totalVotes, hasVotes]);

  const focusRow = useMemo(() => ranked.find((r) => r.isFocus) || null, [ranked]);
  const leaderRow = useMemo(() => (hasVotes ? ranked[0] || null : null), [ranked, hasVotes]);
  const runnerUpRow = useMemo(
    () => (hasVotes ? ranked.find((r) => !r.isFocus) || null : null),
    [ranked, hasVotes]
  );

  const pieData = useMemo(() => {
    if (!hasVotes) {
      return [
        {
          id: 'empty',
          name: 'Awaiting Verified Votes',
          shortName: 'No Votes',
          ballotPosition: 0,
          votes: 1,
          pct: 0,
          rank: null,
          color: '#e2e8f0',
          isFocus: false,
          candidate: null as any,
        },
      ];
    }
    // Put focus candidate first so his priority emerald slice starts right at 12 o'clock
    const withVotes = ranked.filter((r) => r.votes > 0);
    const f = withVotes.find((r) => r.isFocus);
    const others = withVotes.filter((r) => !r.isFocus);
    return f ? [f, ...others] : withVotes;
  }, [ranked, hasVotes]);

  const legendRows = useMemo(() => {
    const base = showZeroInLegend || !hasVotes ? ranked : ranked.filter((r) => r.votes > 0);
    // Keep focus candidate pinned at top if not already in top 5 so comparison is effortless
    return base;
  }, [ranked, showZeroInLegend, hasVotes]);

  const activeRow = useMemo(
    () => (activeId ? ranked.find((r) => r.id === activeId) || null : null),
    [activeId, ranked]
  );

  const maxVotes = Math.max(1, ...ranked.map((r) => r.votes));

  const CustomTooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: Array<{ payload: (typeof ranked)[number] }>;
  }) => {
    if (!active || !payload || !payload.length || !hasVotes) return null;
    const d = payload[0].payload;
    if (!d.candidate) return null;
    const diffVsFocus = focusRow && !d.isFocus ? d.votes - focusRow.votes : null;
    return (
      <div className="bg-slate-950/95 text-white border border-slate-800 px-3 py-2.5 rounded-xl shadow-2xl min-w-[195px] pointer-events-none">
        <div className="flex items-center gap-2.5">
          <CandidateAvatar candidate={d.candidate} size="sm" />
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-white truncate">{d.name}</p>
            <p className="text-[10px] text-slate-400">
              Ballot #{d.ballotPosition} {d.rank ? `· ${formatOrdinal(d.rank)} Place` : ''}
            </p>
          </div>
        </div>
        <div className="mt-2 pt-2 border-t border-slate-800 flex items-center justify-between text-xs tabular-nums">
          <span className="font-black" style={{ color: d.isFocus ? '#34d399' : '#f8fafc' }}>
            {d.votes.toLocaleString()} votes
          </span>
          <span className="font-bold text-slate-200">{d.pct.toFixed(1)}%</span>
        </div>
        {diffVsFocus !== null && (
          <p className="text-[10px] text-slate-400 mt-1 tabular-nums">
            vs #8 Nii Tan:{' '}
            <strong className={diffVsFocus > 0 ? 'text-rose-300' : 'text-emerald-300'}>
              {diffVsFocus > 0
                ? `+${diffVsFocus.toLocaleString()} ahead`
                : diffVsFocus < 0
                ? `${diffVsFocus.toLocaleString()} behind`
                : 'Tied'}
            </strong>
          </p>
        )}
      </div>
    );
  };

  return (
    <section className="rounded-2xl bg-white border border-slate-200/80 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#006B3F]/10 text-[#006B3F] flex items-center justify-center shrink-0">
            <PieChartIcon size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-extrabold text-slate-950 tracking-tight truncate">
                All Contestants Vote Share
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#006B3F]/10 text-[#006B3F] text-[10px] font-bold">
                <span className="w-2 h-2 rounded-full bg-[#006B3F]" />
                #8 Priority Highlight
              </span>
            </div>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {eventName || 'NDC 2026 National Executive Elections'} · {candidates.length} contestants ·{' '}
              <span className="font-semibold text-slate-700 tabular-nums">
                {totalVotes.toLocaleString()}
              </span>{' '}
              verified votes ({centresIn}/{centresTotal} centres reported)
            </p>
          </div>
        </div>

        {hasVotes && (
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setShowZeroInLegend(true)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                showZeroInLegend ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              All ({candidates.length})
            </button>
            <button
              type="button"
              onClick={() => setShowZeroInLegend(false)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                !showZeroInLegend ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              With Votes ({pieData.length})
            </button>
          </div>
        )}
      </div>

      {/* Body: Pie Chart + Pinned Focus Comparison + All Contestants Legend */}
      <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* LEFT: Donut Pie Chart with Profile Photo in Center */}
        <div className="lg:col-span-5 relative h-[290px] sm:h-[320px] w-full flex items-center justify-center">
          {mounted && (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="votes"
                  nameKey="shortName"
                  cx="50%"
                  cy="50%"
                  startAngle={90}
                  endAngle={-270}
                  innerRadius="56%"
                  outerRadius="88%"
                  paddingAngle={hasVotes && pieData.length > 1 ? 1.4 : 0}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                  isAnimationActive={false}
                  onMouseEnter={(_, idx) => {
                    const item = pieData[idx];
                    if (item && hasVotes) setActiveId(item.id);
                  }}
                  onMouseLeave={() => setActiveId(null)}
                >
                  {pieData.map((entry) => {
                    const dimmed = activeId !== null && activeId !== entry.id;
                    return (
                      <Cell
                        key={entry.id}
                        fill={entry.color}
                        fillOpacity={dimmed ? 0.28 : 1}
                        stroke={entry.isFocus ? '#fbbf24' : '#ffffff'}
                        strokeWidth={entry.isFocus ? 2.5 : 1.5}
                        style={{ cursor: hasVotes ? 'pointer' : 'default', transition: 'fill-opacity 150ms' }}
                      />
                    );
                  })}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          )}

          {/* Center Profile & Metric Overlay */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-6">
            {activeRow ? (
              <>
                <div className="ring-2 ring-offset-1 rounded-full" style={{ ['--tw-ring-color' as any]: activeRow.color }}>
                  <CandidateAvatar candidate={activeRow.candidate} size="sm" />
                </div>
                <span className="text-[11px] font-extrabold text-slate-900 line-clamp-1 max-w-[135px] mt-1">
                  {activeRow.shortName}
                </span>
                <span
                  className="text-xl font-black tabular-nums leading-tight"
                  style={{ color: activeRow.color }}
                >
                  {activeRow.pct.toFixed(1)}%
                </span>
                <span className="text-[10.5px] font-semibold text-slate-500 tabular-nums">
                  {activeRow.votes.toLocaleString()} votes · #{activeRow.ballotPosition}
                </span>
              </>
            ) : focusRow ? (
              <>
                <div className="relative">
                  <div className="ring-2 ring-[#006B3F] ring-offset-2 rounded-full">
                    <CandidateAvatar candidate={focusRow.candidate} size="md" />
                  </div>
                  <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-full bg-[#006B3F] text-amber-300 text-[9px] font-black shadow">
                    #8
                  </span>
                </div>
                <span className="text-[11px] font-extrabold text-slate-900 mt-1.5 line-clamp-1 max-w-[140px]">
                  {focusRow.shortName}
                </span>
                <span className="text-xl font-black text-[#006B3F] tabular-nums leading-tight">
                  {hasVotes ? `${focusRow.pct.toFixed(1)}%` : '0.0%'}
                </span>
                <span className="text-[10.5px] font-semibold text-slate-500 tabular-nums">
                  {focusRow.votes.toLocaleString()} / {totalVotes.toLocaleString()} votes
                </span>
              </>
            ) : (
              <>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Verified Votes
                </span>
                <span className="text-2xl font-black text-slate-950 tabular-nums mt-1">
                  {totalVotes.toLocaleString()}
                </span>
              </>
            )}
          </div>
        </div>

        {/* RIGHT: Priority #8 Comparison Banner + All Contestants Profile Grid */}
        <div className="lg:col-span-7 space-y-3">
          {focusRow && (
            <div
              onMouseEnter={() => hasVotes && focusRow.votes > 0 && setActiveId(focusRow.id)}
              onMouseLeave={() => setActiveId(null)}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#006B3F] text-white shadow-xs cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="ring-2 ring-amber-300 rounded-full shrink-0">
                  <CandidateAvatar candidate={focusRow.candidate} size="sm" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Star size={11} className="text-amber-300 fill-amber-300 shrink-0" />
                    <span className="text-xs font-extrabold truncate">{focusRow.name}</span>
                  </div>
                  <p className="text-[10.5px] text-emerald-100/90 tabular-nums mt-0.5">
                    Ballot #{focusRow.ballotPosition}
                    {focusRow.rank ? ` · ${formatOrdinal(focusRow.rank)} Place` : ''}
                    {hasVotes && leaderRow && leaderRow.id !== focusRow.id
                      ? ` · ${(leaderRow.votes - focusRow.votes).toLocaleString()} behind #1 (${leaderRow.shortName})`
                      : hasVotes && runnerUpRow
                      ? ` · +${(focusRow.votes - runnerUpRow.votes).toLocaleString()} ahead of #2`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <p className="text-base font-black leading-none">{focusRow.votes.toLocaleString()}</p>
                <p className="text-[11px] font-bold text-amber-300 mt-0.5">{focusRow.pct.toFixed(1)}%</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[260px] overflow-y-auto pr-1">
            {legendRows.map((c) => {
              const isHighlighted = activeId === c.id;
              const barWidth = hasVotes && c.votes > 0 ? Math.max(4, Math.round((c.votes / maxVotes) * 100)) : 0;
              return (
                <div
                  key={c.id}
                  onMouseEnter={() => hasVotes && c.votes > 0 && setActiveId(c.id)}
                  onMouseLeave={() => setActiveId(null)}
                  onClick={() => hasVotes && c.votes > 0 && setActiveId((prev) => (prev === c.id ? null : c.id))}
                  className={`relative overflow-hidden flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
                    isHighlighted
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : c.isFocus
                      ? 'bg-[#006B3F]/8 border-[#006B3F]/40 text-slate-950 ring-1 ring-[#006B3F]/20'
                      : 'bg-slate-50/70 border-slate-100 hover:bg-slate-100/80 text-slate-800'
                  }`}
                >
                  {/* Subtle proportional vote bar at bottom */}
                  {barWidth > 0 && (
                    <div
                      className="absolute bottom-0 left-0 h-0.5 transition-all duration-300"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: isHighlighted ? '#34d399' : c.color,
                      }}
                    />
                  )}

                  <div className="flex items-center gap-2 min-w-0">
                    <div className="relative shrink-0">
                      <CandidateAvatar candidate={c.candidate} size="xs" />
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white"
                        style={{ backgroundColor: c.votes > 0 ? c.color : '#cbd5e1' }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className={`text-[10px] font-bold tabular-nums shrink-0 ${
                            isHighlighted
                              ? 'text-slate-300'
                              : c.isFocus
                              ? 'text-[#006B3F]'
                              : 'text-slate-400'
                          }`}
                        >
                          #{c.ballotPosition}
                        </span>
                        <span className={`truncate text-[11.5px] ${c.isFocus ? 'font-extrabold' : 'font-semibold'}`}>
                          {c.shortName}
                        </span>
                      </div>
                      {c.rank && (
                        <p
                          className={`text-[9.5px] font-semibold ${
                            isHighlighted ? 'text-slate-400' : 'text-slate-400'
                          }`}
                        >
                          Rank #{c.rank}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <p className="font-extrabold text-[11.5px] leading-tight">{c.votes.toLocaleString()}</p>
                    <p
                      className={`text-[10px] font-bold ${
                        isHighlighted
                          ? 'text-emerald-300'
                          : c.isFocus
                          ? 'text-[#006B3F]'
                          : 'text-slate-500'
                      }`}
                    >
                      {c.pct.toFixed(1)}%
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
