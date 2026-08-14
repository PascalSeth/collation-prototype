'use client';

import React, { useState, useEffect } from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { Candidate } from '../lib/events';
import { resolveCandidatePhotoUrl } from '../lib/candidate-photo';
import { PieChart as PieIcon, BarChart2, Award, CheckCircle2, TrendingUp, Users } from 'lucide-react';

interface Props {
  candidates: Candidate[];
  getNationalVotes: (cid: string) => number;
  totalVotes: number;
  reportingCenters?: number;
  totalCenters?: number;
  turnoutPct?: string | number;
  totalRegistered?: number;
}

import CandidateAvatar from './CandidateAvatar';
export { CandidateAvatar };

export default function NationalPieChart({
  candidates,
  getNationalVotes,
  totalVotes,
  reportingCenters = 0,
  totalCenters = 275,
  turnoutPct = '0.0',
  totalRegistered = 0,
}: Props) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<'pie' | 'bar'>('pie');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const chartData = candidates.map(c => {
    const votes = getNationalVotes(c.id);
    const pct = totalVotes > 0 ? (votes / totalVotes) * 100 : 0;
    return {
      id: c.id,
      name: c.shortName,
      fullName: c.name,
      code: c.code,
      role: c.currentRole,
      value: votes,
      pct,
      color: c.colorHex || '#10b981',
      candidate: c,
    };
  });

  const hasVotes = totalVotes > 0;

  // Recharts requires positive values to render pie slices; when 0 votes exist, render equal placeholder sectors
  const pieRenderData = hasVotes
    ? chartData
    : candidates.map(c => ({
        id: c.id,
        name: c.shortName,
        fullName: c.name,
        code: c.code,
        role: c.currentRole,
        value: 1, // equal segment placeholder
        realValue: 0,
        pct: 0,
        color: c.colorHex || '#10b981',
        candidate: c,
        isZeroPlaceholder: true,
      }));

  const leader = candidates.reduce(
    (best, c) => (getNationalVotes(c.id) > getNationalVotes(best?.id || '') ? c : best),
    candidates[0]
  );
  const leaderVotes = leader ? getNationalVotes(leader.id) : 0;
  const leaderPct = totalVotes > 0 ? ((leaderVotes / totalVotes) * 100).toFixed(1) : '0.0';

  // Custom Tooltip for Recharts Pie
  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      const candidate: Candidate = data.candidate;
      const displayVotes = data.isZeroPlaceholder ? 0 : (data.realValue !== undefined ? data.realValue : data.value);
      const displayPct = data.pct.toFixed(1);

      return (
        <div className="relative z-[99999] bg-slate-900/95 border-2 border-slate-700/80 p-3.5 rounded-2xl shadow-2xl backdrop-blur-md text-white min-w-[200px] pointer-events-none">
          <div className="flex items-center gap-2.5">
            <CandidateAvatar candidate={candidate} size="md" />
            <div className="min-w-0">
              <p className="text-xs font-black text-white leading-tight truncate">{candidate.name}</p>
              <p className="text-[10px] text-slate-400 mt-0.5 truncate">{candidate.currentRole}</p>
            </div>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between">
            <div>
              <p className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400">Votes Counted</p>
              <p className="text-xs font-black text-emerald-400">{displayVotes.toLocaleString()}</p>
            </div>
            <div className="text-right">
              <p className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400">Share</p>
              <p className="text-xs font-black text-white">{displayPct}%</p>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  const activeCandidateData = activeIndex !== null ? chartData[activeIndex] : null;

  return (
    <div className="bg-slate-900 rounded-2xl border border-slate-800 p-4 sm:p-5 shadow-lg relative overflow-hidden w-full font-sans">
      {/* Background glow styling */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 relative z-10">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <p className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">Provisional National Total</p>
          </div>
          <h2 className="text-lg sm:text-xl font-black text-white mt-0.5 flex items-center gap-2">
            {totalVotes.toLocaleString()} <span className="text-xs font-normal text-slate-400">votes counted ({hasVotes ? '100.0%' : '0.0%'})</span>
          </h2>
        </div>

        {/* Controls & Leader highlight */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {hasVotes && leader ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 shadow-sm">
              <CandidateAvatar candidate={leader} size="sm" />
              <div>
                <div className="flex items-center gap-1">
                  <Award size={11} className="text-emerald-400" />
                  <p className="text-[11px] font-extrabold text-emerald-300">{leader.shortName} Leading</p>
                </div>
                <p className="text-[10px] text-emerald-400/80 font-medium">
                  {leaderVotes.toLocaleString()} votes ({leaderPct}%)
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <div>
                <p className="text-[11px] font-bold text-slate-200">Awaiting Return Results</p>
                <p className="text-[9px] text-slate-400 font-medium">0 votes recorded (0.0%)</p>
              </div>
            </div>
          )}

          {/* Toggle View */}
          <div className="flex items-center bg-slate-800/80 p-1 rounded-xl border border-slate-700 shrink-0">
            <button
              onClick={() => setViewMode('pie')}
              className={`p-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 border-0 cursor-pointer ${
                viewMode === 'pie' ? 'bg-slate-700 text-white shadow-sm' : 'bg-transparent text-slate-400 hover:text-white'
              }`}
              title="Pie Chart View"
            >
              <PieIcon size={13} />
            </button>
            <button
              onClick={() => setViewMode('bar')}
              className={`p-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 border-0 cursor-pointer ${
                viewMode === 'bar' ? 'bg-slate-700 text-white shadow-sm' : 'bg-transparent text-slate-400 hover:text-white'
              }`}
              title="Bar Ranking View"
            >
              <BarChart2 size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* View mode contents */}
      {viewMode === 'pie' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Recharts Pie Donut Display */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center relative min-h-[240px] z-20">
            {mounted ? (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={pieRenderData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={88}
                    paddingAngle={4}
                    dataKey="value"
                    nameKey="name"
                    onMouseEnter={(_, index) => setActiveIndex(index)}
                    onMouseLeave={() => setActiveIndex(null)}
                  >
                    {pieRenderData.map((entry, index) => {
                      const isHovered = activeIndex === index;
                      const opacity = hasVotes ? 1 : 0.45;
                      return (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.color}
                          fillOpacity={opacity}
                          stroke="#0f172a"
                          strokeWidth={isHovered ? 4 : 2}
                          className="transition-all duration-300 cursor-pointer"
                          style={{
                            transform: isHovered ? 'scale(1.06)' : 'scale(1)',
                            transformOrigin: 'center center',
                          }}
                        />
                      );
                    })}
                  </Pie>
                  <Tooltip wrapperStyle={{ zIndex: 99999, outline: 'none' }} content={<CustomTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="w-40 h-40 rounded-full border-4 border-slate-800 border-t-emerald-500 animate-spin" />
            )}

            {/* Donut Center Overlay */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center transition-all duration-200">
              {activeCandidateData ? (
                <>
                  <p className="text-[10px] uppercase tracking-widest text-slate-400 font-extrabold max-w-[120px] truncate">{activeCandidateData.name}</p>
                  <p className="text-lg font-black text-white leading-tight">{activeCandidateData.pct.toFixed(1)}%</p>
                  <p className="text-[9px] text-emerald-400 font-bold uppercase mt-0.5">
                    {activeCandidateData.value.toLocaleString()} votes
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Total Votes</p>
                  <p className="text-base font-black text-white leading-tight">{totalVotes.toLocaleString()}</p>
                  <p className="text-[9px] text-emerald-400 font-bold uppercase mt-0.5">
                    {hasVotes ? '100.0% Provisional' : '0.0% Provisional'}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Candidate Grid Legend with Photos */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {chartData.map((item, idx) => {
              const cand = item.candidate;
              const isHovered = activeIndex === idx;
              return (
                <div
                  key={cand.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer ${
                    isHovered
                      ? 'bg-slate-800/90 border-slate-600 shadow-md transform -translate-y-0.5'
                      : 'bg-slate-800/40 border-slate-800 hover:bg-slate-800/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CandidateAvatar candidate={cand} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-[11px] font-bold text-white truncate">{cand.name}</p>
                        <span className="text-[11px] font-extrabold text-white shrink-0">{item.pct.toFixed(1)}%</span>
                      </div>
                      <p className="text-[9px] text-slate-400 truncate">{cand.currentRole || cand.code}</p>

                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-extrabold text-emerald-400 truncate">
                          {item.value.toLocaleString()} <span className="text-[9px] text-slate-400 font-normal">votes ({item.pct.toFixed(1)}%)</span>
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-700"
                          style={{ backgroundColor: item.color }}
                        />
                      </div>

                      {/* Mini bar inside card */}
                      <div className="w-full bg-slate-950 rounded-full h-1.5 mt-1.5 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${item.pct}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Bar Ranking View */
        <div className="space-y-3">
          {chartData.map((item) => {
            const cand = item.candidate;
            return (
              <div key={cand.id} className="flex items-center gap-3 bg-slate-800/40 border border-slate-800 p-3 rounded-xl hover:bg-slate-800/70 transition-colors">
                <CandidateAvatar candidate={cand} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-extrabold text-white truncate block">{cand.name}</span>
                      <span className="text-[10px] text-slate-400 font-medium truncate block">{cand.currentRole}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-right">
                      <span className="text-xs font-bold text-slate-400">{item.pct.toFixed(1)}%</span>
                      <span className="text-sm font-black text-white">{item.value.toLocaleString()} votes</span>
                    </div>
                  </div>
                  <div className="h-2.5 bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-800">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${item.pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Meta Footer */}
      <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 font-medium flex-wrap gap-2">
        <span className="flex items-center gap-1.5">
          <CheckCircle2 size={12} className="text-emerald-400" />
          Reporting Centers: <strong className="text-white">{reportingCenters.toLocaleString()} / {totalCenters.toLocaleString()}</strong>
        </span>
        <span className="flex items-center gap-1.5">
          <TrendingUp size={12} className="text-emerald-400" />
          Turnout: <strong className="text-white">{turnoutPct}%</strong>
        </span>
        {totalRegistered > 0 && (
          <span className="flex items-center gap-1.5">
            <Users size={12} className="text-emerald-400" />
            Registered Voters: <strong className="text-white">{totalRegistered.toLocaleString()}</strong>
          </span>
        )}
        <span>
          DB Status: <strong className="text-emerald-400">Live Synchronized</strong>
        </span>
      </div>
    </div>
  );
}