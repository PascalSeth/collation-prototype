'use client'
import React, { useState, useEffect } from 'react';
import {
  Users, Search, CheckCircle2, Clock, WifiOff,
  Phone, MessageSquare, MapPin, AlertTriangle,
  Download, RefreshCw, Loader2, Plus, Eye, UserX, UserCheck
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';

interface AgentItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  region: string;
  constituency: string;
  centerCode: string;
  status: 'Active' | 'Suspended' | 'Pending';
  pin: string;
  submissionsCount: number;
  lastActive: string;
}

export default function AgentsPage() {
  const { selectedEvent } = useEvent();
  const [agents, setAgents] = useState<AgentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('All');

  const fetchAgents = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const url = selectedEvent?.id ? `/api/setup/agents?eventId=${selectedEvent.id}` : '/api/setup/agents';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setAgents(data || []);
      }
    } catch (err) {
      console.error('Error fetching agents:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAgents();
  }, [selectedEvent?.id]);

  const filtered = agents.filter(a => {
    const q = search.toLowerCase();
    const matchQ = a.name.toLowerCase().includes(q) ||
      a.id.toLowerCase().includes(q) ||
      a.constituency.toLowerCase().includes(q) ||
      a.phone.includes(q);
    const matchReg = regionFilter === 'All' || a.region === regionFilter;
    return matchQ && matchReg;
  });

  const uniqueRegions = ['All', ...Array.from(new Set(agents.map(a => a.region).filter(Boolean)))];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-base font-extrabold text-slate-800 leading-none flex items-center gap-2">
            <Users size={16} className="text-slate-600" />
            Polling Observers &amp; Agents
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 font-medium">
            Live database registry of field observers, submission progress, and status logs
          </p>
        </div>
        <button onClick={() => fetchAgents(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 shadow-sm transition-colors cursor-pointer">
          <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} /> Sync
        </button>
      </div>

      {/* Active Event Context Banner */}
      {selectedEvent && (
        <div className="flex items-center justify-between p-3 bg-white border border-slate-200/80 rounded-xl text-[11px] shadow-sm flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-bold text-slate-700">Active Event Scope: <strong>{selectedEvent.name}</strong></span>
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
              {selectedEvent.totalVotingCenters} Participating Centers
            </span>
          </div>
          <span className="text-[10px] text-slate-400 font-medium">
            Showing agent submissions filtered for this election event
          </span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-3 bg-white p-3 border border-slate-100 rounded-xl shadow-sm flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, ID, phone, constituency"
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none"
          />
        </div>
        <select
          value={regionFilter} onChange={e => setRegionFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 focus:outline-none cursor-pointer"
        >
          {uniqueRegions.map(r => <option key={r}>{r}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-16 text-slate-400 text-xs gap-2">
          <Loader2 size={18} className="animate-spin" /> Loading Database Observers...
        </div>
      ) : (
        <div className="bg-white border border-slate-100 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[9px] font-extrabold text-slate-400 uppercase tracking-widest">
                  <th className="px-4 py-3">Agent</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Assignment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Submissions</th>
                  <th className="px-4 py-3">Last Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 text-[11px]">
                {filtered.map(a => (
                  <tr key={a.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-[10px] shrink-0">
                          {a.name.split(' ').map(n => n[0]).join('')}
                        </div>
                        <div>
                          <p className="font-bold text-slate-700">{a.name}</p>
                          <p className="text-[9px] text-slate-400 font-mono">{a.id} · {a.phone}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                        {a.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-700">{a.constituency || 'Unassigned'}</p>
                      <p className="text-[9px] text-slate-400">{a.region} {a.centerCode && `· ${a.centerCode}`}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-[9px] font-bold border ${a.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'
                        }`}>
                        {a.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-extrabold text-slate-800">
                      {a.submissionsCount} sheets
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-[10px]">
                      {a.lastActive}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}