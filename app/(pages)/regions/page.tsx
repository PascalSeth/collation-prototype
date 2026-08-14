'use client'
import React, { useState, useEffect } from 'react';
import {
  Globe, ChevronDown, ChevronUp, CheckCircle2,
  Clock, MapPin, TrendingUp, BarChart2, Search,
  LayoutGrid, BarChart3, RefreshCw, Loader2, ShieldCheck,
  Check, Filter, Award
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { Candidate } from '../../../lib/events';
import RegionalBarChart from '../../../components/RegionalBarChart';
import CandidateAvatar from '../../../components/CandidateAvatar';

export type RegionStatus = 'Certified' | 'Collating' | 'Pending';

export interface ConstituencyResult {
  id: string;
  name: string;
  stations: number;
  reported: number;
  status: RegionStatus;
  votesPct: Record<string, number>;
}

export interface RegionResult {
  id: string;
  name: string;
  code: string;
  constituencies: number;
  stations: number;
  stationsReported: number;
  status: RegionStatus;
  votesPct: Record<string, number>;
  data: ConstituencyResult[];
}

export default function RegionsPage() {
  const { selectedEvent } = useEvent();
  const [regionsData, setRegionsData] = useState<RegionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<'cards' | 'chart'>('cards');
  const [expandedRegion, setExpandedRegion] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Certified' | 'Collating' | 'Pending'>('ALL');
  const [profile, setProfile] = useState<{
    id: string;
    role: string;
    assignedRegionId?: string | null;
    assignedRegionName?: string | null;
    assignedRegionCode?: string | null;
  } | null>(null);

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/auth/profile');
      if (res.ok) {
        const json = await res.json();
        setProfile(json);
        if (json.assignedRegionId) {
          setExpandedRegion(json.assignedRegionId);
        }
      }
    } catch (err) {
      console.error('Error loading profile:', err);
    }
  };

  const fetchRegions = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    try {
      const url = selectedEvent?.id ? `/api/regions?eventId=${selectedEvent.id}` : '/api/regions';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setRegionsData(data || []);
      }
    } catch (err) {
      console.error('Error fetching regional data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchRegions();

    const interval = setInterval(fetchRegions, 8000);
    return () => clearInterval(interval);
  }, [selectedEvent?.id]);

  const candidates = selectedEvent.candidates || [];

  const filteredRegions = regionsData.filter(r => {
    const q = search.toLowerCase();
    const matchName = r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q);
    const matchConstituency = r.data.some(c => c.name.toLowerCase().includes(q));
    const matchSearch = matchName || matchConstituency;

    const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;

    return matchSearch && matchStatus;
  });

  const totalStationsAll = regionsData.reduce((sum, r) => sum + r.stations, 0);
  const totalReportedAll = regionsData.reduce((sum, r) => sum + r.stationsReported, 0);
  const certifiedCount = regionsData.filter(r => r.status === 'Certified').length;
  const collatingCount = regionsData.filter(r => r.status === 'Collating').length;
  const pendingCount = regionsData.filter(r => r.status === 'Pending').length;

  return (
    <div className="space-y-5 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-base font-extrabold text-slate-800 leading-none flex items-center gap-2">
            <Globe size={16} className="text-slate-600" />
            Regional &amp; Constituency Breakdown
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 font-medium">
            Live database collation stats for 16 Regions &amp; 275 Constituencies
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchRegions(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 shadow-sm transition-colors cursor-pointer"
          >
            <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${viewMode === 'cards' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <LayoutGrid size={12} /> Cards
            </button>
            <button
              onClick={() => setViewMode('chart')}
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${viewMode === 'chart' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <BarChart3 size={12} /> Regional Chart
            </button>
          </div>
        </div>
      </div>

      {profile?.assignedRegionName && (
        <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-2">
            <ShieldCheck size={14} className="text-emerald-700 shrink-0" />
            <p className="text-emerald-950 font-bold">
              Your Allocated Regional Jurisdiction: <strong>{profile.assignedRegionName} ({profile.assignedRegionCode || 'Region'})</strong>
            </p>
          </div>
          <span className="text-[9px] font-extrabold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
            Assigned Coordinator
          </span>
        </div>
      )}

      {/* Quick Summary Pill Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-100 p-3 rounded-xl shadow-xs">
          <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Stations Processed</p>
          <p className="text-lg font-black text-slate-800 mt-0.5">
            {totalReportedAll.toLocaleString()} <span className="text-xs font-semibold text-slate-400">/ {totalStationsAll.toLocaleString()}</span>
          </p>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${totalStationsAll > 0 ? (totalReportedAll / totalStationsAll) * 100 : 0}%` }}
            />
          </div>
        </div>

        <button
          onClick={() => setStatusFilter(statusFilter === 'Certified' ? 'ALL' : 'Certified')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'Certified' ? 'bg-emerald-500/10 border-emerald-300 ring-2 ring-emerald-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <p className="text-[10px] font-extrabold text-emerald-700 uppercase tracking-wider">Certified Regions</p>
          <p className="text-lg font-black text-emerald-900 mt-0.5">{certifiedCount} <span className="text-xs font-semibold text-slate-400">/ 16</span></p>
          <p className="text-[9px] text-slate-400 mt-1 font-medium">100% EC verification complete</p>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === 'Collating' ? 'ALL' : 'Collating')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'Collating' ? 'bg-blue-500/10 border-blue-300 ring-2 ring-blue-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <p className="text-[10px] font-extrabold text-blue-700 uppercase tracking-wider">Active Collating</p>
          <p className="text-lg font-black text-blue-900 mt-0.5">{collatingCount} <span className="text-xs font-semibold text-slate-400">/ 16</span></p>
          <p className="text-[9px] text-slate-400 mt-1 font-medium">Incoming station statements</p>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === 'Pending' ? 'ALL' : 'Pending')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'Pending' ? 'bg-amber-500/10 border-amber-300 ring-2 ring-amber-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <p className="text-[10px] font-extrabold text-amber-700 uppercase tracking-wider">Pending Collation</p>
          <p className="text-lg font-black text-amber-900 mt-0.5">{pendingCount} <span className="text-xs font-semibold text-slate-400">/ 16</span></p>
          <p className="text-[9px] text-slate-400 mt-1 font-medium">Awaiting polling center returns</p>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex items-center justify-between gap-3 bg-white p-3 border border-slate-100 rounded-xl shadow-xs flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search region or constituency name..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          {(['ALL', 'Certified', 'Collating', 'Pending'] as const).map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-1 text-[10px] font-extrabold rounded-md transition-all cursor-pointer border-0 ${
                statusFilter === s ? 'bg-white text-slate-800 shadow-xs' : 'bg-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {s === 'ALL' ? 'All (16)' : s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-16 text-slate-400 text-xs gap-2">
          <Loader2 size={18} className="animate-spin" /> Loading Database Regional Results...
        </div>
      ) : viewMode === 'chart' ? (
        <div className="bg-white border border-slate-100 rounded-xl p-5 shadow-sm space-y-4">
          <div>
            <h2 className="text-sm font-extrabold text-slate-800">Regional Vote Share Matrix</h2>
            <p className="text-[11px] text-slate-400 mt-0.5">Comparative candidate strength across 16 regions</p>
          </div>
          {filteredRegions.length > 0 && candidates.length > 0 ? (
            <RegionalBarChart
              regions={filteredRegions}
              candidates={candidates.map((c: any) => ({
                id: c.id,
                name: c.name,
                shortName: c.shortName,
                code: c.code,
                currentRole: c.currentRole,
                colorClass: 'bg-emerald-500',
                textClass: 'text-slate-800',
                borderClass: 'border-emerald-300',
                bgLightClass: 'bg-emerald-50',
                colorHex: c.colorHex,
                photoUrl: c.photoUrl,
                photoPath: c.photoPath || c.photoUrl,
              }))}
              selectedRegionId={profile?.assignedRegionId || null}
              onSelectRegion={(rId) => setExpandedRegion(rId)}
            />
          ) : (
            <div className="py-12 text-center text-slate-400 text-xs italic">
              No regional votes matching your query.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRegions.map(r => {
            const isExpanded = expandedRegion === r.id;
            const isAssigned = profile?.assignedRegionId === r.id || profile?.assignedRegionName === r.name;
            const pct = r.stations > 0 ? Math.round((r.stationsReported / r.stations) * 100) : 0;

            return (
              <div
                key={r.id}
                className={`bg-white border rounded-xl shadow-xs overflow-hidden transition-all ${
                  isAssigned ? 'border-emerald-500/60 ring-2 ring-emerald-500/10' : 'border-slate-100 hover:border-slate-200'
                }`}
              >
                <div className="p-4 flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap">
                  <div className="min-w-[180px]">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-extrabold text-slate-800">{r.name}</p>
                      {isAssigned && (
                        <span className="text-[8px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-600 text-white uppercase tracking-wider">
                          Allocated
                        </span>
                      )}
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border uppercase ${
                        r.status === 'Certified' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        r.status === 'Collating' ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-amber-50 text-amber-600 border-amber-200'
                      }`}>
                        {r.status}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">{r.constituencies} constituencies · {r.stations.toLocaleString()} stations</p>
                  </div>

                  {/* Candidate Vote Pct Bars with Photos */}
                  <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {candidates.map(c => {
                      const votePct = r.votesPct[c.id] || 0;
                      return (
                        <div key={c.id} className="bg-slate-50/80 p-2 rounded-lg border border-slate-100">
                          <div className="flex justify-between items-center text-[10px] mb-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <CandidateAvatar candidate={c} size="xs" />
                              <span className="font-bold text-slate-700 truncate">{c.shortName}</span>
                            </div>
                            <span className="font-extrabold text-slate-800">{votePct}%</span>
                          </div>
                          <div className="h-1 bg-slate-200 rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-300" style={{ width: `${votePct}%`, backgroundColor: c.colorHex }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-[11px] font-extrabold text-slate-800">{pct}%</p>
                      <p className="text-[9px] text-slate-400">{r.stationsReported}/{r.stations} in</p>
                    </div>
                    <button
                      onClick={() => setExpandedRegion(isExpanded ? null : r.id)}
                      className="p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-500 transition-colors border-0 cursor-pointer"
                      title={isExpanded ? 'Collapse' : 'Expand constituencies'}
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                </div>

                {/* Expanded Constituency Collation Matrix */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest">
                        Constituency Collation Matrix ({r.data.length} Constituencies)
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {r.data.map(con => {
                        const conPct = con.stations > 0 ? Math.round((con.reported / con.stations) * 100) : 0;
                        return (
                          <div key={con.id} className="bg-white border border-slate-100 rounded-lg p-2.5 shadow-2xs space-y-2">
                            <div className="flex items-center justify-between">
                              <p className="text-[11px] font-extrabold text-slate-800 truncate">{con.name}</p>
                              <span className={`text-[8px] font-extrabold px-1.5 py-0.5 rounded border uppercase ${
                                con.status === 'Certified' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                con.status === 'Collating' ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-amber-50 text-amber-600 border-amber-200'
                              }`}>
                                {con.status}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[9px] text-slate-400 font-bold">
                              <span>{con.reported}/{con.stations} stations</span>
                              <span>{conPct}% reported</span>
                            </div>
                            <div className="h-1 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${conPct}%` }} />
                            </div>

                            {/* Candidate Mini Share per Constituency */}
                            {candidates.length > 0 && (
                              <div className="grid grid-cols-2 gap-1 pt-1.5 border-t border-slate-50">
                                {candidates.map(c => {
                                  const vPct = con.votesPct[c.id] || 0;
                                  return (
                                    <div key={c.id} className="flex items-center justify-between text-[9px] bg-slate-50/80 px-1.5 py-0.5 rounded border border-slate-100/60">
                                      <div className="flex items-center gap-1 min-w-0">
                                        <CandidateAvatar candidate={c} size="xs" />
                                        <span className="font-bold text-slate-600 truncate">{c.shortName}</span>
                                      </div>
                                      <span className="font-black text-slate-800 shrink-0">{vPct}%</span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}