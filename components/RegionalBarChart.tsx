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
  ReferenceLine,
  LabelList,
} from 'recharts';
import { ArrowUpDown, TrendingUp, Users, BarChart3 } from 'lucide-react';

export interface RegionalComparisonRow {
  id: string;
  code: string;
  name: string;
  status: string;
  stations: number;
  stationsReported: number;
  maxVoters: number;
  validVotes: number;
  uncountedVoters: number;
  turnoutPct: number;
  focusVotes: number;
  focusShare: number;
  focusRank: number | null;
  opponentName: string;
  opponentVotes: number;
  opponentShare: number;
  margin: number;
  shareDiff: number;
  hasVotes: boolean;
}

interface Props {
  rows: RegionalComparisonRow[];
  opponentLabel: string;
  selectedRegionId: string | null;
  onSelectRegion: (id: string) => void;
}

type ChartMode = 'margin' | 'headToHead' | 'album';

export default function RegionalBarChart({
  rows,
  opponentLabel,
  selectedRegionId,
  onSelectRegion,
}: Props) {
  const [mode, setMode] = useState<ChartMode>('margin');
  const [sortByMetric, setSortByMetric] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const check = () => setIsMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const anyVotes = useMemo(() => rows.some((r) => r.hasVotes), [rows]);

  // If no votes yet, default to album view automatically
  const activeMode: ChartMode = !anyVotes && mode !== 'album' ? 'album' : mode;

  const chartData = useMemo(() => {
    const list = rows.map((r) => ({
      ...r,
      label: isMobile ? r.code : r.name,
      marginLabel: r.hasVotes ? (r.margin > 0 ? `+${r.margin}` : `${r.margin}`) : '—',
    }));

    if (sortByMetric) {
      if (activeMode === 'margin') {
        list.sort((a, b) => {
          if (a.hasVotes !== b.hasVotes) return a.hasVotes ? -1 : 1;
          return b.margin - a.margin || b.focusVotes - a.focusVotes;
        });
      } else if (activeMode === 'headToHead') {
        list.sort((a, b) => b.focusVotes - a.focusVotes || b.maxVoters - a.maxVoters);
      } else {
        list.sort((a, b) => b.maxVoters - a.maxVoters);
      }
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    return list;
  }, [rows, isMobile, sortByMetric, activeMode]);

  const maxAbsMargin = useMemo(() => {
    const m = Math.max(10, ...chartData.map((r) => Math.abs(r.margin)));
    return Math.ceil(m * 1.2);
  }, [chartData]);

  const chartHeight = Math.max(360, chartData.length * (activeMode === 'headToHead' ? 36 : 30));

  const CustomTooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: Array<{ payload: (typeof chartData)[number] }>;
  }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0].payload;
    return (
      <div className="bg-slate-950/95 text-white border border-slate-800 rounded-xl px-3 py-2.5 shadow-2xl min-w-[210px] pointer-events-none text-[11px] tabular-nums">
        <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-800">
          <div>
            <p className="font-bold text-white leading-tight">{d.name}</p>
            <p className="text-[10px] text-slate-400">
              {d.stationsReported}/{d.stations} centres · {d.maxVoters.toLocaleString()} album
            </p>
          </div>
          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-amber-300">
            {d.code}
          </span>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between gap-3">
            <span className="text-amber-300 font-semibold">#8 Nii Tan</span>
            <span className="font-bold text-white">
              {d.focusVotes.toLocaleString()} ({d.focusShare}%)
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-slate-400 truncate max-w-[125px]">{d.opponentName || opponentLabel}</span>
            <span className="font-semibold text-slate-200">
              {d.opponentVotes.toLocaleString()} ({d.opponentShare}%)
            </span>
          </div>
          <div className="flex justify-between gap-3 pt-1 border-t border-slate-800">
            <span className="text-slate-400">Net Margin</span>
            <span
              className={`font-black ${
                !d.hasVotes
                  ? 'text-slate-400'
                  : d.margin > 0
                  ? 'text-emerald-400'
                  : d.margin < 0
                  ? 'text-red-400'
                  : 'text-slate-200'
              }`}
            >
              {d.hasVotes ? `${d.margin > 0 ? `+${d.margin}` : d.margin} (${d.shareDiff > 0 ? `+${d.shareDiff}` : d.shareDiff} pts)` : 'Pending'}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-slate-400">Turnout / Remaining</span>
            <span className="text-slate-300">
              {d.turnoutPct}% · {d.uncountedVoters.toLocaleString()} left
            </span>
          </div>
        </div>
      </div>
    );
  };

  const handleBarClick = (state: unknown) => {
    const s = state as { activePayload?: Array<{ payload?: { id?: string } }> } | null;
    const id = s?.activePayload?.[0]?.payload?.id;
    if (id) onSelectRegion(id);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <h2 className="text-xs sm:text-sm font-bold text-slate-900">
            {activeMode === 'margin'
              ? `Net Vote Margin (+/-): #8 Nii Tan vs. ${opponentLabel}`
              : activeMode === 'headToHead'
              ? `Head-to-Head Votes: #8 Nii Tan vs. ${opponentLabel}`
              : 'Counted Votes vs. Remaining Album by Region'}
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {activeMode === 'margin'
              ? 'Right (green) = #8 ahead · Left (red) = #8 trailing · Tap any bar to open centres'
              : activeMode === 'headToHead'
              ? 'Exact votes side-by-side across all 16 regions'
              : 'Total delegate capacity per region showing counted votes vs remaining pool'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
            {(
              [
                { key: 'margin', label: 'Margin (+/-)', icon: TrendingUp },
                { key: 'headToHead', label: 'Head-to-Head', icon: BarChart3 },
                { key: 'album', label: 'Album & Left', icon: Users },
              ] as const
            ).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                disabled={!anyVotes && key !== 'album'}
                onClick={() => setMode(key)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 ${
                  activeMode === key
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon size={11} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortByMetric((v) => !v)}
            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowUpDown size={11} />
            <span>{sortByMetric ? 'Ranked' : 'A–Z'}</span>
          </button>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="px-2 py-3 sm:px-4">
        {!mounted ? (
          <div className="h-[360px] flex items-center justify-center">
            <div className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-slate-900 animate-spin" />
          </div>
        ) : (
          <div className="w-full" style={{ height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 6, right: isMobile ? 32 : 44, left: 4, bottom: 6 }}
                barCategoryGap={activeMode === 'headToHead' ? '20%' : '26%'}
                onClick={handleBarClick}
              >
                <CartesianGrid stroke="#f1f5f9" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  domain={activeMode === 'margin' ? [-maxAbsMargin, maxAbsMargin] : [0, 'auto']}
                  tickFormatter={(v) => (activeMode === 'margin' && v > 0 ? `+${v}` : `${v}`)}
                  tick={{ fill: '#64748b', fontSize: 10, fontWeight: 600 }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={isMobile ? 42 : 108}
                  tick={{ fill: '#1e293b', fontSize: isMobile ? 10 : 11, fontWeight: 700 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip cursor={{ fill: '#f8fafc' }} content={<CustomTooltip />} />

                {activeMode === 'margin' && (
                  <>
                    <ReferenceLine x={0} stroke="#334155" strokeWidth={1.5} />
                    <Bar dataKey="margin" name="Net Margin" radius={[4, 4, 4, 4]} className="cursor-pointer">
                      {chartData.map((entry) => (
                        <Cell
                          key={`m-${entry.id}`}
                          fill={
                            !entry.hasVotes
                              ? '#cbd5e1'
                              : entry.margin > 0
                              ? selectedRegionId === entry.id
                                ? '#047857'
                                : '#10b981'
                              : entry.margin < 0
                              ? '#ef4444'
                              : '#94a3b8'
                          }
                        />
                      ))}
                      <LabelList
                        dataKey="marginLabel"
                        position="right"
                        style={{ fill: '#334155', fontSize: 10, fontWeight: 700 }}
                      />
                    </Bar>
                  </>
                )}

                {activeMode === 'headToHead' && (
                  <>
                    <Bar
                      dataKey="focusVotes"
                      name="#8 Nii Tan"
                      fill="#d97706"
                      radius={[0, 4, 4, 0]}
                      className="cursor-pointer"
                    >
                      <LabelList
                        dataKey="focusVotes"
                        position="right"
                        formatter={(v: unknown) => (Number(v) > 0 ? Number(v).toLocaleString() : '')}
                        style={{ fill: '#92400e', fontSize: 10, fontWeight: 700 }}
                      />
                    </Bar>
                    <Bar
                      dataKey="opponentVotes"
                      name={opponentLabel}
                      fill="#64748b"
                      radius={[0, 4, 4, 0]}
                      className="cursor-pointer"
                    >
                      <LabelList
                        dataKey="opponentVotes"
                        position="right"
                        formatter={(v: unknown) => (Number(v) > 0 ? Number(v).toLocaleString() : '')}
                        style={{ fill: '#64748b', fontSize: 9, fontWeight: 600 }}
                      />
                    </Bar>
                  </>
                )}

                {activeMode === 'album' && (
                  <>
                    <Bar
                      dataKey="validVotes"
                      stackId="album"
                      name="Votes Counted"
                      fill="#059669"
                      radius={[4, 0, 0, 4]}
                      className="cursor-pointer"
                    />
                    <Bar
                      dataKey="uncountedVoters"
                      stackId="album"
                      name="Remaining Album"
                      fill="#dbeafe"
                      radius={[0, 4, 4, 0]}
                      className="cursor-pointer"
                    >
                      <LabelList
                        dataKey="maxVoters"
                        position="right"
                        formatter={(v: unknown) => Number(v).toLocaleString()}
                        style={{ fill: '#475569', fontSize: 10, fontWeight: 700 }}
                      />
                    </Bar>
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Legend Footer */}
      <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-500">
        {activeMode === 'margin' ? (
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> #8 Nii Tan Ahead
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-500" /> Trailing {opponentLabel}
            </span>
          </div>
        ) : activeMode === 'headToHead' ? (
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-600" /> #8 Nii Tan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-500" /> {opponentLabel}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" /> Votes Counted
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-100 border border-blue-200" /> Album Remaining
            </span>
          </div>
        )}
        <span className="text-[10px] text-slate-400">Click any bar to inspect centre tallies</span>
      </div>
    </div>
  );
}
