'use client'
import React, { useState, useEffect } from 'react';
import {
  BarChart3, Users, CheckCircle2, Clock, AlertTriangle, FileText,
  Building2, TrendingUp, RefreshCw, ChevronRight, MapPin, Eye, Filter, Search, Loader2, Sparkles, ShieldCheck
} from 'lucide-react';
import NationalPieChart from '../../components/NationalPieChart';
import { useEvent } from '../../lib/EventContext';

interface StatCardProps {
  label: string;
  value: string;
  sub: string;
  icon: React.ElementType;
  accent: string;
}

function StatCard({ label, value, sub, icon: Icon, accent }: StatCardProps) {
  return (
    <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-sm hover:border-slate-200 transition-all">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{label}</span>
        <div className={`p-2 rounded-lg ${accent}`}>
          <Icon size={15} />
        </div>
      </div>
      <p className="text-xl font-extrabold text-slate-800 leading-tight truncate">{value}</p>
      <p className="text-[11px] text-slate-400 mt-1 font-medium">{sub}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Certified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Collating: 'bg-blue-50 text-blue-700 border-blue-200',
    Pending: 'bg-amber-50 text-amber-700 border-amber-200',
    'Out of Scope': 'bg-slate-100 text-slate-400 border-slate-200',
    RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    UNDER_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
    BLOCKED: 'bg-red-50 text-red-700 border-red-200',
    INVESTIGATING: 'bg-purple-50 text-purple-700 border-purple-200',
  };
  return (
    <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border whitespace-nowrap ${styles[status] ?? 'bg-slate-50 text-slate-600 border-slate-200'}`}>
      {status}
    </span>
  );
}

export default function DashboardPage() {
  const { selectedEvent } = useEvent();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [loading, setLoading] = useState(true);

  const [dashboardData, setDashboardData] = useState<{
    activeEvent: { id: string; name: string; date: string; type: string; totalCenters: number; registeredMembers: number } | null;
    candidates: { id: string; name: string; shortName: string; code: string; currentRole: string; colorHex: string; nationalVotes: number }[];
    totalVotes: number;
    totalPinkSheetsSubmitted: number;
    regionalSummaries: { id: string; name: string; code: string; status: string; centersIn: number; centersTotal: number; pct: number }[];
    incidents: { id: string; issue: string; station: string; time: string; status: string }[];
    auditLogs: { id: string; user: string; action: string; target: string; time: string }[];
  }>({
    activeEvent: null,
    candidates: [],
    totalVotes: 0,
    totalPinkSheetsSubmitted: 0,
    regionalSummaries: [],
    incidents: [],
    auditLogs: [],
  });

  const fetchDashboard = async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const url = selectedEvent?.id ? `/api/dashboard?eventId=${selectedEvent.id}` : '/api/dashboard';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setDashboardData({
          activeEvent: data.event || data.activeEvent || null,
          candidates: data.candidates || [],
          totalVotes: data.totalVotesCast !== undefined ? data.totalVotesCast : (data.totalVotes || 0),
          totalPinkSheetsSubmitted: data.totalPinkSheetsSubmitted || 0,
          regionalSummaries: data.regionalStats || data.regionalSummaries || [],
          incidents: data.incidents || [],
          auditLogs: data.auditLogs || [],
        });
      }
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();

    const interval = setInterval(() => fetchDashboard(true), 8000);
    return () => clearInterval(interval);
  }, [selectedEvent?.id]);

  const candidates = dashboardData.candidates || [];
  const totalVotes = dashboardData.totalVotes || 0;
  const regionalSummaries = dashboardData.regionalSummaries || [];

  const totalCentersIn = regionalSummaries.reduce((sum, r) => sum + r.centersIn, 0);
  const totalCentersAll = regionalSummaries.reduce((sum, r) => sum + r.centersTotal, 0);
  const nationalProgressPct = totalCentersAll > 0 ? ((totalCentersIn / totalCentersAll) * 100).toFixed(1) : '0.0';
  const totalRegistered = dashboardData.activeEvent?.registeredMembers || 0;
  const turnoutPct = totalRegistered > 0 ? ((totalVotes / totalRegistered) * 100).toFixed(1) : '0.0';

  const chartCandidates = candidates.map(c => ({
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
    photoPath: (c as any).photoPath || (c as any).photoUrl || '',
    photoUrl: (c as any).photoUrl || (c as any).photoPath || ''
  }));

  const chartVotesMap = candidates.reduce((acc, c) => {
    acc[c.id] = c.nationalVotes;
    return acc;
  }, {} as Record<string, number>);

  const filteredRegions = regionalSummaries.filter(r => {
    const matchSearch = r.name.toLowerCase().includes(search.toLowerCase()) || r.code.toLowerCase().includes(search.toLowerCase());
    const matchFilter = filter === 'All'
      ? true
      : filter === 'Participating Only'
      ? r.status !== 'Out of Scope'
      : r.status === filter;
    return matchSearch && matchFilter;
  });

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-lg font-extrabold text-slate-800 leading-tight">
            {dashboardData.activeEvent ? dashboardData.activeEvent.name : 'National Collation Command Center'}
          </h1>
          <p className="text-xs text-slate-400 mt-0.5 font-medium">
            Live telemetry & real-time collation intelligence
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
            LIVE FEED ACTIVE
          </span>
        </div>
      </div>

      {/* Top 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Reporting Progress"
          value={`${totalCentersIn.toLocaleString()} / ${(totalCentersAll || 1).toLocaleString()}`}
          sub={`${nationalProgressPct}% of participating voting centers`}
          icon={FileText}
          accent="bg-emerald-50 text-emerald-600"
        />
        <StatCard
          label="Total Valid Votes"
          value={totalVotes.toLocaleString()}
          sub={`${dashboardData.totalPinkSheetsSubmitted} Pink Sheets processed`}
          icon={CheckCircle2}
          accent="bg-blue-50 text-blue-600"
        />
        <StatCard
          label="Integrity Alerts"
          value={`${dashboardData.incidents.length}`}
          sub="Flagged discrepancies"
          icon={AlertTriangle}
          accent="bg-amber-50 text-amber-600"
        />
        <StatCard
          label="Collation Status"
          value={totalCentersIn >= totalCentersAll && totalCentersAll > 0 ? 'Certified' : 'Live Collation'}
          sub="Connected to database"
          icon={Clock}
          accent="bg-purple-50 text-purple-600"
        />
      </div>

      {/* Main Grid: National Vote Share Chart + Incidents Column */}
      {loading ? (
        <div className="flex justify-center items-center py-16 text-slate-400 text-xs gap-2">
          <Loader2 size={18} className="animate-spin" /> Loading Live Dashboard Data...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* National Pie Chart (Spans 2 columns cleanly) */}
          <div className="lg:col-span-2 w-full">
            {candidates.length > 0 ? (
              <NationalPieChart
                candidates={chartCandidates}
                getNationalVotes={(cid: string) => chartVotesMap[cid] || 0}
                totalVotes={totalVotes}
                reportingCenters={totalCentersIn}
                totalCenters={totalCentersAll > 0 ? totalCentersAll : 275}
                turnoutPct={turnoutPct}
                totalRegistered={totalRegistered}
              />
            ) : (
              <div className="bg-white border border-slate-100 rounded-xl p-10 text-center text-slate-400 text-xs italic">
                No candidates registered for this election event yet.
              </div>
            )}
          </div>

          {/* Incidents & Audit Log Column */}
          <div className="space-y-4">
            {/* Recent Incidents */}
            <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                  <AlertTriangle size={13} className="text-amber-500" />
                  Recent Incidents
                </h3>
                <span className="text-[10px] text-slate-400 font-bold">{dashboardData.incidents.length} items</span>
              </div>
              {dashboardData.incidents.length > 0 ? (
                <div className="space-y-2">
                  {dashboardData.incidents.map(inc => (
                    <div key={inc.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-700 truncate">{inc.issue}</p>
                        <p className="text-[9px] text-slate-400 mt-0.5 truncate">{inc.station} · {inc.time}</p>
                      </div>
                      <StatusBadge status={inc.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-slate-400 italic py-3 text-center">No security or overvoting incidents logged.</p>
              )}
            </div>

            {/* Audit Trail */}
            <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-emerald-500" />
                  Live Audit Trail
                </h3>
                <span className="text-[10px] text-slate-400 font-bold">{dashboardData.auditLogs.length} logs</span>
              </div>
              {dashboardData.auditLogs.length > 0 ? (
                <div className="space-y-2">
                  {dashboardData.auditLogs.map(log => (
                    <div key={log.id} className="p-2 rounded-lg bg-slate-50 text-[10px] flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate">
                        <span className="font-bold text-slate-700">{log.user}</span>
                        <span className="text-slate-400"> {log.action} on </span>
                        <span className="font-medium text-slate-600">{log.target}</span>
                      </div>
                      <span className="text-[9px] text-slate-400 shrink-0">{log.time}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-slate-400 italic py-3 text-center">No audit log entries recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Regional Collation Table */}
      <div className="bg-white border border-slate-100 rounded-xl shadow-sm overflow-hidden p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">Regional Reporting Progress</h2>
            <p className="text-[10px] text-slate-400 mt-0.5">Reporting status across all 16 regions in Ghana</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Filter region..."
                className="pl-7 pr-3 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[10px] text-slate-600 focus:outline-none"
              />
            </div>
            <select
              value={filter} onChange={e => setFilter(e.target.value)}
              className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[10px] text-slate-600 focus:outline-none cursor-pointer"
            >
              {['All', 'Participating Only', 'Certified', 'Collating', 'Pending', 'Out of Scope'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-[9px] font-extrabold text-slate-400 uppercase tracking-widest">
                <th className="px-3 py-2">Region</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Reporting Centers</th>
                <th className="px-3 py-2">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 text-[11px]">
              {filteredRegions.map(r => (
                <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="px-3 py-2.5 font-bold text-slate-700">{r.name} ({r.code})</td>
                  <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                  <td className="px-3 py-2.5 text-slate-600">{r.centersIn.toLocaleString()} / {r.centersTotal.toLocaleString()}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2 max-w-xs">
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${r.pct}%` }} />
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 w-8">{r.pct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}