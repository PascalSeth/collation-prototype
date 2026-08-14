'use client';

import React, { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { Candidate } from '../lib/events';
import { RegionResult } from '../app/(pages)/regions/page';
import { Layers, BarChart2, AlignLeft, BarChart3, Globe } from 'lucide-react';
import { CandidateAvatar } from './NationalPieChart';

interface Props {
  regions: RegionResult[];
  candidates: Candidate[];
  selectedRegionId: string | number | null;
  onSelectRegion: (id: any) => void;
}

export default function RegionalBarChart({
  regions,
  candidates,
  selectedRegionId,
  onSelectRegion
}: Props) {
  const [chartType, setChartType] = useState<'stacked' | 'grouped'>('stacked');
  const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal');
  const [hoveredCandidateId, setHoveredCandidateId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="bg-slate-900 rounded-2xl border border-slate-800 p-5 shadow-lg relative min-h-[350px] flex items-center justify-center">
        <div className="w-12 h-12 rounded-full border-4 border-slate-800 border-t-emerald-500 animate-spin" />
      </div>
    );
  }

  // Map data to Recharts format
  const chartData = regions.map(r => {
    const data: any = {
      id: r.id,
      name: r.name,
      status: r.status,
      reportedPct: r.stations > 0 ? Math.round((r.stationsReported / r.stations) * 100) : 0,
    };
    candidates.forEach(c => {
      data[c.id] = r.votesPct[c.id] ?? 0;
    });
    return data;
  });

  // Custom tooltip
  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      
      // Find leading candidate
      let leadingCandidate: Candidate | null = null;
      let maxPct = -1;
      candidates.forEach(c => {
        const pct = data[c.id] || 0;
        if (pct > maxPct) {
          maxPct = pct;
          leadingCandidate = c;
        }
      });

      return (
        <div className="relative z-[99999] bg-slate-900/95 border-2 border-slate-700/80 p-3.5 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.9)] backdrop-blur-md text-white min-w-[220px] pointer-events-none transition-all duration-150">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
            <div>
              <p className="text-xs font-black text-white">{data.name}</p>
              <p className="text-[9px] text-slate-400 mt-0.5">{data.status} · {data.reportedPct}% reported</p>
            </div>
            <span className={`w-2 h-2 rounded-full ${
              data.status === 'Certified' ? 'bg-emerald-500' : data.status === 'Collating' ? 'bg-blue-500 animate-pulse' : 'bg-amber-400'
            }`} />
          </div>
          <div className="space-y-1.5">
            {candidates.map(c => {
              const val = data[c.id] || 0;
              const isLead = leadingCandidate?.id === c.id;
              return (
                <div key={c.id} className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.colorHex }} />
                    <span className={`text-[10px] font-bold ${isLead ? 'text-white' : 'text-slate-300'}`}>{c.name}</span>
                  </div>
                  <span className={`text-xs font-black ${isLead ? c.textClass : 'text-white'}`}>
                    {val.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
          {leadingCandidate && (
            <div className="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between text-[10px]">
              <span className="text-slate-400">Leader:</span>
              <span className={`font-black ${(leadingCandidate as Candidate).textClass}`}>{(leadingCandidate as Candidate).shortName}</span>
            </div>
          )}
        </div>
      );
    }
    return null;
  };

  const handleBarClick = (data: any) => {
    if (!data) return;
    const regionId = data.id || data.payload?.id;
    if (regionId) {
      onSelectRegion(selectedRegionId === regionId ? null : regionId);
    }
  };

  return (
    <div className="bg-slate-900 rounded-2xl border border-slate-800 p-5 shadow-lg relative text-white">
      {/* Background glow */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Header controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 relative z-10">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Regional Share Diagram</p>
          </div>
          <h2 className="text-base font-black text-white mt-0.5 flex items-center gap-2">
            <Globe size={16} className="text-emerald-500" />
            Regional Collation Breakdown
          </h2>
        </div>

        {/* Chart Configuration Toggles */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Type Toggle: Stacked vs Grouped */}
          <div className="flex items-center bg-slate-800/80 p-1 rounded-xl border border-slate-700">
            <button
              onClick={() => setChartType('stacked')}
              className={`p-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                chartType === 'stacked' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
              title="Stacked Share"
            >
              <Layers size={13} />
              <span className="hidden sm:inline text-[10px]">Stacked</span>
            </button>
            <button
              onClick={() => setChartType('grouped')}
              className={`p-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                chartType === 'grouped' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
              title="Grouped Comparison"
            >
              <BarChart2 size={13} />
              <span className="hidden sm:inline text-[10px]">Grouped</span>
            </button>
          </div>

          {/* Orientation Toggle: Horizontal vs Vertical */}
          <div className="flex items-center bg-slate-800/80 p-1 rounded-xl border border-slate-700">
            <button
              onClick={() => setLayout('horizontal')}
              className={`p-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                layout === 'horizontal' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
              title="Horizontal Layout"
            >
              <AlignLeft size={13} />
              <span className="hidden sm:inline text-[10px]">Horizontal</span>
            </button>
            <button
              onClick={() => setLayout('vertical')}
              className={`p-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                layout === 'vertical' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
              title="Vertical Layout"
            >
              <BarChart3 size={13} />
              <span className="hidden sm:inline text-[10px]">Vertical</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Chart Container */}
      <div className="relative z-10 w-full" style={{ minHeight: '380px' }}>
        <ResponsiveContainer width="100%" height={layout === 'horizontal' ? Math.max(380, chartData.length * 45) : 380}>
          <BarChart
            data={chartData}
            layout={layout === 'horizontal' ? 'vertical' : 'horizontal'}
            margin={{ top: 10, right: 10, left: layout === 'horizontal' ? 10 : 0, bottom: 5 }}
            onClick={(state: any) => {
              if (state && state.activePayload && state.activePayload.length) {
                handleBarClick(state.activePayload[0].payload);
              }
            }}
          >
            <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" horizontal={layout === 'vertical'} vertical={layout === 'horizontal'} />
            
            {layout === 'horizontal' ? (
              <>
                <XAxis type="number" domain={[0, chartType === 'stacked' ? 100 : 'auto']} stroke="#64748b" tickFormatter={(v) => `${v}%`} fontSize={10} />
                <YAxis type="category" dataKey="name" stroke="#64748b" width={110} tickLine={false} fontSize={10} />
              </>
            ) : (
              <>
                <XAxis type="category" dataKey="name" stroke="#64748b" tickLine={false} fontSize={10} />
                <YAxis type="number" domain={[0, chartType === 'stacked' ? 100 : 'auto']} stroke="#64748b" tickFormatter={(v) => `${v}%`} fontSize={10} />
              </>
            )}

            <Tooltip wrapperStyle={{ zIndex: 99999, outline: 'none' }} content={<CustomTooltip />} cursor={{ fill: '#334155', opacity: 0.15 }} />

            {candidates.map((c) => (
              <Bar
                key={c.id}
                dataKey={c.id}
                name={c.shortName}
                fill={c.colorHex}
                stackId={chartType === 'stacked' ? 'a' : undefined}
                radius={chartType === 'stacked' ? 0 : (layout === 'horizontal' ? [0, 4, 4, 0] : [4, 4, 0, 0])}
                opacity={hoveredCandidateId === null || hoveredCandidateId === c.id ? 1 : 0.25}
                className="transition-all duration-300 cursor-pointer"
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Legend with interactive hover */}
      <div className="mt-4 pt-4 border-t border-slate-800 flex flex-wrap justify-center gap-6 relative z-10">
        {candidates.map((c) => {
          const isHovered = hoveredCandidateId === c.id;
          return (
            <div
              key={c.id}
              className={`flex items-center gap-2 cursor-pointer transition-all duration-200 ${
                hoveredCandidateId && !isHovered ? 'opacity-40 scale-95' : 'opacity-100 scale-100'
              }`}
              onMouseEnter={() => setHoveredCandidateId(c.id)}
              onMouseLeave={() => setHoveredCandidateId(null)}
            >
              <CandidateAvatar candidate={c} size="sm" />
              <div className="text-left">
                <p className={`text-[11px] font-extrabold ${c.textClass.replace('text-', 'text-')}`}>{c.shortName}</p>
                <p className="text-[9px] text-slate-500 font-medium leading-none">{c.code}</p>
              </div>
              <span className="w-2.5 h-2.5 rounded-full border border-slate-850" style={{ backgroundColor: c.colorHex }} />
            </div>
          );
        })}
      </div>

      {/* Helper text */}
      <div className="text-center text-[10px] text-slate-500 font-medium mt-3">
        💡 Tip: Hover over the legend to isolate a candidate. Click on a bar to view constituency-level breakdown.
      </div>
    </div>
  );
}
