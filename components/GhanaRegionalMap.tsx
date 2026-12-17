'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export interface MapRegionStat {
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

interface RegionShape {
  code: string;
  path: string;
  labelX: number;
  labelY: number;
}

// Clean interlocking 16-Region Ghana polygons (viewBox 0 0 420 555)
const GHANA_REGION_SHAPES: RegionShape[] = [
  { code: 'UPW', path: 'M 68 38 L 188 26 L 194 98 L 176 122 L 58 122 L 54 78 Z', labelX: 124, labelY: 79 },
  { code: 'UPE', path: 'M 188 26 L 314 22 L 326 64 L 308 88 L 194 98 Z', labelX: 256, labelY: 59 },
  { code: 'NES', path: 'M 194 98 L 308 88 L 330 116 L 322 142 L 210 144 L 176 122 Z', labelX: 254, labelY: 118 },
  { code: 'SAV', path: 'M 58 122 L 176 122 L 210 144 L 216 218 L 190 250 L 146 254 L 50 258 L 44 188 Z', labelX: 128, labelY: 192 },
  { code: 'NOR', path: 'M 210 144 L 322 142 L 346 196 L 334 246 L 266 248 L 190 250 L 216 218 Z', labelX: 274, labelY: 198 },
  { code: 'BON', path: 'M 50 258 L 146 254 L 154 338 L 128 346 L 56 346 L 40 302 Z', labelX: 98, labelY: 304 },
  { code: 'BOE', path: 'M 146 254 L 190 250 L 266 248 L 260 342 L 228 344 L 154 338 Z', labelX: 206, labelY: 298 },
  { code: 'OTI', path: 'M 266 248 L 334 246 L 354 304 L 348 370 L 304 374 L 260 342 Z', labelX: 310, labelY: 312 },
  { code: 'AHA', path: 'M 56 346 L 128 346 L 136 404 L 54 404 L 46 376 Z', labelX: 94, labelY: 377 },
  { code: 'ASH', path: 'M 128 346 L 154 338 L 228 344 L 238 428 L 166 436 L 136 404 Z', labelX: 184, labelY: 388 },
  { code: 'EAS', path: 'M 228 344 L 260 342 L 304 374 L 316 448 L 260 458 L 238 428 Z', labelX: 272, labelY: 404 },
  { code: 'VOL', path: 'M 304 374 L 348 370 L 372 446 L 368 492 L 332 496 L 316 448 Z', labelX: 342, labelY: 438 },
  { code: 'WNO', path: 'M 54 404 L 136 404 L 166 436 L 142 464 L 48 458 L 44 432 Z', labelX: 100, labelY: 434 },
  { code: 'WES', path: 'M 48 458 L 142 464 L 166 436 L 170 508 L 124 534 L 62 518 L 44 486 Z', labelX: 108, labelY: 496 },
  { code: 'CEN', path: 'M 166 436 L 238 428 L 260 458 L 258 494 L 170 508 Z', labelX: 216, labelY: 472 },
  { code: 'GAR', path: 'M 260 458 L 316 448 L 332 496 L 258 494 Z', labelX: 295, labelY: 475 },
];

type RankTier = 'first' | 'second' | 'third' | 'other' | 'pending';

function getRegionRankTier(region?: MapRegionStat | null): RankTier {
  if (!region || !region.validVotes || region.validVotes <= 0) return 'pending';
  if (region.focusRank === 1 || region.focusStatus === 'leading') return 'first';
  if (region.focusRank === 2) return 'second';
  if (region.focusRank === 3) return 'third';
  return 'other';
}

function getRegionStyle(region?: MapRegionStat | null) {
  const tier = getRegionRankTier(region);
  switch (tier) {
    case 'first':
      return {
        fill: '#059669',
        hover: '#047857',
        text: '#ffffff',
        badge: 'bg-emerald-50 text-emerald-800',
        label: '1st · Leading',
      };
    case 'second':
      return {
        fill: '#f59e0b',
        hover: '#d97706',
        text: '#0f172a',
        badge: 'bg-amber-50 text-amber-800',
        label: '2nd Place',
      };
    case 'third':
      return {
        fill: '#2563eb',
        hover: '#1d4ed8',
        text: '#ffffff',
        badge: 'bg-blue-50 text-blue-800',
        label: '3rd Place',
      };
    case 'other':
      return {
        fill: '#64748b',
        hover: '#475569',
        text: '#ffffff',
        badge: 'bg-slate-100 text-slate-700',
        label: region?.focusRank ? `#${region.focusRank} Place` : '4th+',
      };
    default:
      return {
        fill: '#e2e8f0',
        hover: '#cbd5e1',
        text: '#475569',
        badge: 'bg-slate-100 text-slate-500',
        label: 'Pending',
      };
  }
}

export default function GhanaRegionalMap({ regions }: { regions: MapRegionStat[] }) {
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);

  const regionByCode = useMemo(() => {
    const m = new Map<string, MapRegionStat>();
    for (const r of regions) m.set(r.code.toUpperCase(), r);
    return m;
  }, [regions]);

  const counts = useMemo(() => {
    const c = { first: 0, second: 0, third: 0, other: 0, pending: 0 };
    for (const r of regions) c[getRegionRankTier(r)]++;
    return c;
  }, [regions]);

  const activeCode =
    hoveredCode ||
    selectedCode ||
    regions.find((r) => getRegionRankTier(r) === 'first')?.code ||
    regions[0]?.code ||
    'GAR';

  const activeRegion = regionByCode.get(activeCode) || regions[0] || null;
  const activeStyle = getRegionStyle(activeRegion);
  const hasRegionVotes = Boolean(activeRegion?.validVotes && activeRegion.validVotes > 0);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
      {/* Left: Clean Interactive Map */}
      <div className="md:col-span-7 flex flex-col items-center">
        <svg
          viewBox="0 0 420 555"
          className="w-full max-w-[300px] h-auto select-none"
          role="img"
          aria-label="16-Region Map of Ghana"
        >
          {GHANA_REGION_SHAPES.map((shape) => {
            const stat = regionByCode.get(shape.code);
            const style = getRegionStyle(stat);
            const isActive = activeCode === shape.code;

            return (
              <g
                key={shape.code}
                onMouseEnter={() => setHoveredCode(shape.code)}
                onMouseLeave={() => setHoveredCode(null)}
                onClick={() => setSelectedCode(shape.code)}
                className="cursor-pointer"
              >
                <path
                  d={shape.path}
                  fill={isActive ? style.hover : style.fill}
                  stroke={isActive ? '#0f172a' : '#ffffff'}
                  strokeWidth={isActive ? 2.5 : 2}
                  strokeLinejoin="round"
                  className="transition-colors duration-150"
                />
                <text
                  x={shape.labelX}
                  y={shape.labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={style.text}
                  fontSize={shape.code === 'GAR' || shape.code === 'AHA' ? '10' : '11'}
                  fontWeight="700"
                  style={{ pointerEvents: 'none' }}
                >
                  {shape.code}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Minimal Legend */}
        <div className="flex items-center justify-center gap-4 flex-wrap mt-2 text-[11px] text-slate-500 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
            1st ({counts.first})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            2nd ({counts.second})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
            3rd ({counts.third})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-500" />
            4th+ ({counts.other})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
            Pending ({counts.pending})
          </span>
        </div>
      </div>

      {/* Right: Quiet Single-Region Summary */}
      <div className="md:col-span-5">
        {activeRegion && (
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold text-slate-950 tracking-tight truncate">
                {activeRegion.name}
              </h3>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${activeStyle.badge}`}>
                {activeStyle.label}
              </span>
            </div>

            <div className="tabular-nums">
              <p className="text-[11px] font-medium text-slate-400">
                {hasRegionVotes ? 'Ballot #8 Votes' : 'Album Delegates'}
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-slate-950 leading-none">
                  {hasRegionVotes
                    ? (activeRegion.focusVotes ?? 0).toLocaleString()
                    : activeRegion.maxVoters.toLocaleString()}
                </span>
                {hasRegionVotes && (
                  <span className="text-sm font-bold text-slate-500">
                    {activeRegion.focusShare ?? 0}%
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-1.5 pt-3 border-t border-slate-200/70 text-xs text-slate-500 tabular-nums">
              <div className="flex items-center justify-between">
                <span>Centres reported</span>
                <strong className="text-slate-900">
                  {activeRegion.centersIn} / {activeRegion.centersTotal}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Leader</span>
                <strong className="text-slate-900 truncate">
                  {activeRegion.leaderName || 'Not reported'}
                </strong>
              </div>
            </div>

            <Link
              href={`/regions?region=${activeRegion.id}`}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors no-underline"
            >
              <span>View {activeRegion.name}</span>
              <ArrowUpRight size={13} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
