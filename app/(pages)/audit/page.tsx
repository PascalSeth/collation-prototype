'use client'
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ShieldCheck, Search, Filter, Clock,
  RefreshCw, Loader2, ArrowRight, Lock, ArrowLeft,
  FileText, Download, User, Activity, AlertTriangle,
  Award, CheckCircle2, ChevronRight, X, ExternalLink,
  Shield, Layers, Hash, Calendar, Globe
} from 'lucide-react';
import { ROLE_LABELS, ROLE_BADGE_STYLES, canAccessAuditTrail } from '../../../lib/rbac';

interface AuditLogItem {
  id: string;
  user: string;
  userRole: string;
  userEmail?: string;
  userCustomId?: string;
  assignedRegion?: string;
  assignedStation?: string;
  assignedConstituency?: string;
  action: string;
  actionLabel: string;
  targetEntity: string;
  targetId: string;
  fieldChanged: string;
  beforeValue: string;
  afterValue: string;
  reason: string;
  entryMethod: string;
  ipAddress: string;
  timestamp: string;
}

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState<'ALL' | 'PinkSheet' | 'Incident' | 'Constituency' | 'Region' | 'User'>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);
  const [profile, setProfile] = useState<{ id: string; role: string; name: string } | null>(null);

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/auth/profile');
      if (res.ok) {
        const json = await res.json();
        setProfile(json);
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
    }
  };

  const fetchLogs = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/audit');
      if (res.ok) {
        const data = await res.json();
        setLogs(data || []);
      }
    } catch (err) {
      console.error('Error fetching audit logs:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchLogs();

    // Auto-refresh audit trail every 8 seconds
    const interval = setInterval(fetchLogs, 8000);
    return () => clearInterval(interval);
  }, []);

  const hasAccess = canAccessAuditTrail(profile?.role);

  // Access Restricted View for Field Agents and Observers
  if (profile && !hasAccess) {
    return (
      <div className="py-16 text-center space-y-4 max-w-md mx-auto font-sans">
        <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200 shadow-sm">
          <Lock size={22} />
        </div>
        <div>
          <h2 className="text-base font-extrabold text-slate-800">System Audit Trail Restricted</h2>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            The <strong>Audit Trail &amp; System Log</strong> is an immutable administrative record reserved for Regional Coordinators (Supervisors), HQ Administrators, and Super Administrators.
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            Your current role: <strong>{ROLE_LABELS[profile.role] || profile.role}</strong>
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white font-bold text-xs rounded-xl shadow-md hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft size={13} /> Dashboard
          </Link>
          <Link
            href="/pink-sheets"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md hover:bg-emerald-800 transition-colors"
          >
            <FileText size={13} /> Pink Sheets
          </Link>
        </div>
      </div>
    );
  }

  // Filter logs based on search, entity filter, and role filter
  const filtered = logs.filter(log => {
    const q = search.toLowerCase();
    const matchSearch =
      log.user.toLowerCase().includes(q) ||
      (log.userEmail || '').toLowerCase().includes(q) ||
      log.action.toLowerCase().includes(q) ||
      log.targetId.toLowerCase().includes(q) ||
      log.targetEntity.toLowerCase().includes(q) ||
      log.reason.toLowerCase().includes(q) ||
      log.fieldChanged.toLowerCase().includes(q) ||
      log.beforeValue.toLowerCase().includes(q) ||
      log.afterValue.toLowerCase().includes(q);

    const matchEntity = entityFilter === 'ALL' || log.targetEntity === entityFilter;
    const matchRole = roleFilter === 'ALL' || log.userRole === roleFilter;

    return matchSearch && matchEntity && matchRole;
  });

  // Calculate Overview Stats
  const totalLogs = logs.length;
  const pinkSheetLogs = logs.filter(l => l.targetEntity === 'PinkSheet').length;
  const incidentLogs = logs.filter(l => l.targetEntity === 'Incident').length;
  const certificationLogs = logs.filter(l => l.targetEntity === 'Constituency' || l.targetEntity === 'Region').length;

  function exportCSV() {
    if (filtered.length === 0) return;
    const headers = ['Timestamp', 'User', 'Role', 'Action', 'Target Entity', 'Target ID', 'Field Changed', 'Before Value', 'After Value', 'Reason', 'Entry Method'];
    const rows = filtered.map(l => [
      l.timestamp,
      `"${l.user}"`,
      l.userRole,
      `"${l.action.replace(/"/g, '""')}"`,
      l.targetEntity,
      `"${l.targetId.replace(/"/g, '""')}"`,
      l.fieldChanged || '',
      `"${l.beforeValue.replace(/"/g, '""')}"`,
      `"${l.afterValue.replace(/"/g, '""')}"`,
      `"${(l.reason || '').replace(/"/g, '""')}"`,
      l.entryMethod,
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `ndc_collation_audit_trail_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div className="space-y-5 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-base font-extrabold text-slate-800 leading-none flex items-center gap-2">
            <ShieldCheck size={17} className="text-emerald-600" />
            Security Audit Trail &amp; Governance Ledger
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 font-medium">
            Immutable, timestamped database records of vote submissions, supervisor revisions, incident investigations, and certifications
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportCSV}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 shadow-2xs transition-colors cursor-pointer"
            title="Download CSV Audit Export"
          >
            <Download size={12} /> Export CSV
          </button>
          <button
            onClick={() => fetchLogs(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 shadow-2xs transition-colors cursor-pointer border-0"
          >
            <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Executive Overview Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => { setEntityFilter('ALL'); setRoleFilter('ALL'); }}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            entityFilter === 'ALL' && roleFilter === 'ALL' ? 'bg-emerald-500/10 border-emerald-300 ring-2 ring-emerald-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Total Audit Events</span>
            <Activity size={13} className="text-emerald-600" />
          </div>
          <p className="text-xl font-black text-slate-800 mt-1">{totalLogs}</p>
          <p className="text-[9px] text-slate-400 mt-0.5 font-medium">Full system transaction log</p>
        </button>

        <button
          onClick={() => setEntityFilter('PinkSheet')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            entityFilter === 'PinkSheet' ? 'bg-blue-500/10 border-blue-300 ring-2 ring-blue-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-blue-700 uppercase tracking-wider">Statement Returns</span>
            <FileText size={13} className="text-blue-600" />
          </div>
          <p className="text-xl font-black text-blue-900 mt-1">{pinkSheetLogs}</p>
          <p className="text-[9px] text-slate-400 mt-0.5 font-medium">Submissions &amp; recalculations</p>
        </button>

        <button
          onClick={() => setEntityFilter('Incident')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            entityFilter === 'Incident' ? 'bg-amber-500/10 border-amber-300 ring-2 ring-amber-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-amber-700 uppercase tracking-wider">Flags &amp; Incidents</span>
            <AlertTriangle size={13} className="text-amber-600" />
          </div>
          <p className="text-xl font-black text-amber-900 mt-1">{incidentLogs}</p>
          <p className="text-[9px] text-slate-400 mt-0.5 font-medium">Investigated &amp; resolved</p>
        </button>

        <button
          onClick={() => setEntityFilter('Constituency')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            entityFilter === 'Constituency' || entityFilter === 'Region' ? 'bg-purple-500/10 border-purple-300 ring-2 ring-purple-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-purple-700 uppercase tracking-wider">Certifications</span>
            <Award size={13} className="text-purple-600" />
          </div>
          <p className="text-xl font-black text-purple-900 mt-1">{certificationLogs}</p>
          <p className="text-[9px] text-slate-400 mt-0.5 font-medium">Jurisdiction sign-offs</p>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex items-center justify-between gap-3 bg-white p-3 border border-slate-100 rounded-xl shadow-2xs flex-wrap">
        <div className="relative flex-1 min-w-[240px]">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by user, station code, constituency, action, or reason…"
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>

        {/* Entity Filters */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg flex-wrap">
          {(['ALL', 'PinkSheet', 'Incident', 'Constituency', 'Region'] as const).map(cat => (
            <button
              key={cat}
              onClick={() => setEntityFilter(cat)}
              className={`px-2.5 py-1 text-[10px] font-extrabold rounded-md transition-all cursor-pointer border-0 ${
                entityFilter === cat ? 'bg-white text-slate-800 shadow-2xs' : 'bg-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {cat === 'ALL' ? 'All Entities' : cat}
            </button>
          ))}
        </div>

        {/* Role Filter */}
        <select
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-700 cursor-pointer"
        >
          <option value="ALL">All Roles</option>
          <option value="SUPER_ADMIN">Super Admin</option>
          <option value="HQ_ADMIN">HQ Admin</option>
          <option value="REGIONAL_COORD">Regional Supervisor</option>
          <option value="COLLATION_AGENT">Collation Agent</option>
          <option value="POLLING_OBSERVER">Polling Observer</option>
        </select>
      </div>

      {/* Log Details Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 overflow-hidden space-y-4">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="text-emerald-400" />
                <div>
                  <p className="text-xs font-extrabold text-white">Audit Event Provenance</p>
                  <p className="text-[9px] text-slate-400 font-mono mt-0.5">ID: {selectedLog.id}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="text-slate-400 hover:text-white bg-transparent border-0 cursor-pointer p-1"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-[11px]">
              {/* Actor Card */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <p className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">Authorized Actor</p>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
                      {selectedLog.user.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="font-extrabold text-slate-800">{selectedLog.user}</p>
                      <p className="text-[9px] text-slate-400">{selectedLog.userEmail || 'No email attached'}</p>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                    {ROLE_LABELS[selectedLog.userRole] || selectedLog.userRole}
                  </span>
                </div>
                {(selectedLog.assignedStation || selectedLog.assignedRegion) && (
                  <p className="text-[9px] text-slate-500 pt-1 border-t border-slate-200/60">
                    Jurisdiction: <strong>{selectedLog.assignedStation || selectedLog.assignedRegion}</strong>
                  </p>
                )}
              </div>

              {/* Action and Target Information */}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Action Executed</span>
                  <p className="font-bold text-slate-800 mt-1">{selectedLog.action}</p>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Target Entity</span>
                  <p className="font-bold text-slate-800 mt-1">{selectedLog.targetEntity}: {selectedLog.targetId}</p>
                </div>
              </div>

              {/* Diff View if Field Changed */}
              {selectedLog.fieldChanged && (
                <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1.5">
                  <span className="text-[9px] font-extrabold text-amber-900 uppercase tracking-wider block">State Change Recorded: {selectedLog.fieldChanged}</span>
                  <div className="flex items-center justify-between bg-white p-2 rounded-lg border border-amber-200/80 font-mono text-xs">
                    <div className="text-red-600">
                      <span className="text-[9px] text-slate-400 block font-sans">Before:</span>
                      <span className="font-bold line-through">{selectedLog.beforeValue || 'None'}</span>
                    </div>
                    <ArrowRight size={14} className="text-slate-400" />
                    <div className="text-emerald-700 text-right">
                      <span className="text-[9px] text-slate-400 block font-sans">After:</span>
                      <span className="font-bold">{selectedLog.afterValue || 'None'}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Statement / Reason */}
              {selectedLog.reason && (
                <div className="space-y-1">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Logged Reason / Field Statement</span>
                  <p className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 leading-relaxed text-xs">
                    {selectedLog.reason}
                  </p>
                </div>
              )}

              {/* Meta Info */}
              <div className="flex items-center justify-between text-[9px] text-slate-400 pt-2 border-t border-slate-100">
                <span>Method: <strong>{selectedLog.entryMethod}</strong></span>
                <span>Timestamp: <strong>{new Date(selectedLog.timestamp).toLocaleString()}</strong></span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-1.5 bg-slate-900 text-white font-bold text-xs rounded-lg hover:bg-slate-800 transition-colors border-0 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Audit Logs Table */}
      {loading ? (
        <div className="flex justify-center items-center py-16 text-slate-400 text-xs gap-2">
          <Loader2 size={18} className="animate-spin" /> Loading Database Audit Ledger...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-100 rounded-xl p-12 text-center text-slate-400 text-xs italic">
          No audit records found matching your filters.
        </div>
      ) : (
        <div className="bg-white border border-slate-100 rounded-xl shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[9px] font-extrabold text-slate-400 uppercase tracking-widest">
                  <th className="px-4 py-3">Actor / User</th>
                  <th className="px-4 py-3">Action Executed</th>
                  <th className="px-4 py-3">Target Entity</th>
                  <th className="px-4 py-3">Modifications &amp; Reasons</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-3 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 text-[11px]">
                {filtered.map(log => (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedLog(log)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-[9px] shrink-0">
                          {log.user.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-slate-800 leading-tight">{log.user}</p>
                          <span className="inline-block mt-0.5 text-[8px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                            {ROLE_LABELS[log.userRole] || log.userRole}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold border ${
                        log.actionLabel.includes('RESOLVED') || log.actionLabel.includes('Certified') ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        log.actionLabel.includes('INVESTIGATING') || log.actionLabel.includes('Revised') ? 'bg-blue-50 text-blue-700 border-blue-200' :
                        log.actionLabel.includes('REPORTED') || log.actionLabel.includes('BLOCKED') ? 'bg-red-50 text-red-700 border-red-200' :
                        'bg-slate-100 text-slate-700 border-slate-200'
                      }`}>
                        {log.actionLabel || log.action}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-800 leading-tight truncate max-w-[160px]">{log.targetId}</p>
                      <span className="text-[9px] font-mono text-slate-400">{log.targetEntity}</span>
                    </td>

                    <td className="px-4 py-3 max-w-xs">
                      {log.fieldChanged ? (
                        <div className="flex items-center gap-1 text-[10px] font-mono">
                          <span className="text-slate-500 font-sans font-medium">{log.fieldChanged}:</span>
                          <span className="text-red-500 line-through truncate max-w-[80px]">{log.beforeValue || 'none'}</span>
                          <ArrowRight size={10} className="text-slate-400 shrink-0" />
                          <span className="text-emerald-700 font-bold truncate max-w-[80px]">{log.afterValue}</span>
                        </div>
                      ) : (
                        <p className="text-slate-600 text-[10px] truncate max-w-[220px]">
                          {log.reason || log.action}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <span className="px-1.5 py-0.5 rounded text-[8px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200">
                        {log.entryMethod}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap text-[10px]">
                      <p className="font-medium text-slate-700">{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                      <p className="text-[9px] text-slate-400">{new Date(log.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })}</p>
                    </td>

                    <td className="px-3 py-3 text-right">
                      <button className="text-slate-400 group-hover:text-slate-700 transition-colors p-1 border-0 bg-transparent cursor-pointer">
                        <ChevronRight size={14} />
                      </button>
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