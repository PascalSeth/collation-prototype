'use client'
import React, { useState, useEffect } from 'react';
import {
  AlertTriangle, ShieldAlert, CheckCircle2, Clock,
  Filter, Search, Plus, RefreshCw, Loader2, X, MapPin, ShieldCheck,
  Eye, Check, Flame, History, User, MessageSquare, ArrowRight, CornerDownRight, FileText
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { ROLE_LABELS, ROLE_BADGE_STYLES, isAgentOrObserver, isSupervisorOrAbove } from '../../../lib/rbac';

interface AuditTrailItem {
  id: string;
  action: string;
  actionLabel: string;
  beforeValue?: string;
  afterValue?: string;
  reason: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
    role: string;
    email: string;
  };
}

interface IncidentItem {
  id: string;
  stationCode: string;
  stationName: string;
  constituency: string;
  region: string;
  issue: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  status: 'PENDING' | 'INVESTIGATING' | 'UNDER_REVIEW' | 'BLOCKED' | 'RESOLVED';
  notes: string;
  reportedBy: {
    id: string;
    name: string;
    role: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
  auditTrail: AuditTrailItem[];
}

export default function IncidentsPage() {
  const { selectedEvent } = useEvent();
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'INVESTIGATING' | 'RESOLVED' | 'CRITICAL'>('ALL');
  const [profile, setProfile] = useState<{
    id: string;
    name: string;
    role: string;
    email: string;
    assignedStationCode?: string;
    assignedStationName?: string;
    assignedConstituencyName?: string;
    assignedRegionName?: string;
  } | null>(null);

  // Modal states
  const [showLogModal, setShowLogModal] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState<IncidentItem | null>(null);

  // New incident form state
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    stationCode: '',
    issue: '',
    severity: 'WARNING' as IncidentItem['severity'],
    notes: '',
  });

  // Investigation form state
  const [investigationStatus, setInvestigationStatus] = useState<IncidentItem['status']>('INVESTIGATING');
  const [investigationNotes, setInvestigationNotes] = useState('');
  const [updatingAudit, setUpdatingAudit] = useState(false);
  const [participatingStations, setParticipatingStations] = useState<any[]>([]);

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/auth/profile');
      if (res.ok) {
        const json = await res.json();
        setProfile(json);
        if (json.assignedStationCode) {
          setForm(p => ({ ...p, stationCode: json.assignedStationCode }));
        }
      }
    } catch (err) {
      console.error('Error loading profile:', err);
    }
  };

  const fetchParticipatingStations = async () => {
    try {
      const url = selectedEvent?.id ? `/api/setup/centers?eventId=${selectedEvent.id}` : '/api/setup/centers';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setParticipatingStations(data || []);
      }
    } catch (err) {
      console.error('Error fetching participating stations for incidents:', err);
    }
  };

  const fetchIncidents = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const url = selectedEvent?.id ? `/api/incidents?eventId=${selectedEvent.id}` : '/api/incidents';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setIncidents(data || []);
        // Update selected incident if open in modal
        if (selectedIncident) {
          const updated = (data || []).find((i: IncidentItem) => i.id === selectedIncident.id);
          if (updated) setSelectedIncident(updated);
        }
      }
    } catch (err) {
      console.error('Error fetching incidents:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchIncidents();
    fetchParticipatingStations();

    // Auto-detect new unchecked incidents in real time
    const interval = setInterval(fetchIncidents, 6000);
    const handleUpdate = () => {
      fetchIncidents();
      fetchParticipatingStations();
    };

    window.addEventListener('incident-updated', handleUpdate);
    window.addEventListener('focus', handleUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener('incident-updated', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
    };
  }, [selectedEvent?.id]);

  const pendingCount = incidents.filter(i => i.status === 'PENDING').length;
  const investigatingCount = incidents.filter(i => i.status === 'INVESTIGATING' || i.status === 'UNDER_REVIEW' || i.status === 'BLOCKED').length;
  const resolvedCount = incidents.filter(i => i.status === 'RESOLVED').length;
  const criticalCount = incidents.filter(i => i.severity === 'CRITICAL' && i.status !== 'RESOLVED').length;

  const filtered = incidents.filter(inc => {
    const q = search.toLowerCase();
    const matchQ = inc.issue.toLowerCase().includes(q) ||
      inc.stationName.toLowerCase().includes(q) ||
      inc.stationCode.toLowerCase().includes(q) ||
      inc.constituency.toLowerCase().includes(q) ||
      inc.reportedBy.name.toLowerCase().includes(q);

    let matchStatus = true;
    if (statusFilter === 'PENDING') matchStatus = inc.status === 'PENDING';
    else if (statusFilter === 'INVESTIGATING') matchStatus = inc.status === 'INVESTIGATING' || inc.status === 'UNDER_REVIEW' || inc.status === 'BLOCKED';
    else if (statusFilter === 'RESOLVED') matchStatus = inc.status === 'RESOLVED';
    else if (statusFilter === 'CRITICAL') matchStatus = inc.severity === 'CRITICAL';

    return matchQ && matchStatus;
  });

  async function handleInvestigationSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedIncident) return;
    setUpdatingAudit(true);
    try {
      const res = await fetch('/api/incidents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedIncident.id,
          status: investigationStatus,
          notes: investigationNotes,
        })
      });
      if (res.ok) {
        await fetchIncidents();
        window.dispatchEvent(new CustomEvent('incident-updated'));
        setInvestigationNotes('');
      } else {
        const errJson = await res.json();
        alert(errJson.error || 'Failed to update investigation');
      }
    } catch (err) {
      console.error(err);
      alert('Network or server error while recording investigation');
    } finally {
      setUpdatingAudit(false);
    }
  }

  async function updateStatus(id: string, status: IncidentItem['status']) {
    try {
      const res = await fetch('/api/incidents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status })
      });
      if (res.ok) {
        await fetchIncidents();
        window.dispatchEvent(new CustomEvent('incident-updated'));
      } else {
        const errJson = await res.json();
        alert(errJson.error || 'Failed to update incident status');
      }
    } catch (err) {
      console.error(err);
      alert('Network or server error while updating incident');
    }
  }

  async function handleLogNew() {
    setSubmitting(true);
    try {
      const effectiveStationCode = form.stationCode || profile?.assignedStationCode || '';
      const res = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          stationCode: effectiveStationCode,
          reportedById: profile?.id,
          eventId: selectedEvent?.id,
        })
      });
      if (res.ok) {
        await fetchIncidents();
        window.dispatchEvent(new CustomEvent('incident-updated'));
        setShowLogModal(false);
        setForm({
          stationCode: profile?.assignedStationCode || '',
          issue: '',
          severity: 'WARNING',
          notes: ''
        });
      } else {
        const errJson = await res.json();
        alert(errJson.error || 'Failed to log incident');
      }
    } catch (err) {
      console.error(err);
      alert('Error connecting to incident reporting service');
    } finally {
      setSubmitting(false);
    }
  }

  const isFieldObserver = isAgentOrObserver(profile?.role);
  const canInvestigate = isSupervisorOrAbove(profile?.role);

  return (
    <div className="space-y-5 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-base font-extrabold text-slate-800 leading-none flex items-center gap-2">
            <ShieldAlert size={16} className="text-red-500" />
            Integrity, Flags &amp; Investigation Audit
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 font-medium">
            Real-time overvoting alerts, supervisory investigation timeline &amp; audit trail
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => fetchIncidents(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 shadow-xs transition-colors cursor-pointer">
            <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} /> Refresh
          </button>
          <button onClick={() => {
            if (profile?.assignedStationCode) {
              setForm(p => ({ ...p, stationCode: profile.assignedStationCode || '' }));
            }
            setShowLogModal(true);
          }} className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-red-600 text-white rounded-lg hover:bg-red-700 shadow-xs transition-colors cursor-pointer border-0">
            <Plus size={11} /> Log Incident
          </button>
        </div>
      </div>

      {/* Real-time Summary Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setStatusFilter(statusFilter === 'PENDING' ? 'ALL' : 'PENDING')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'PENDING' ? 'bg-amber-500/15 border-amber-400 shadow-xs ring-2 ring-amber-400/20' : 'bg-white border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-amber-700 uppercase tracking-wider">Unchecked / New</span>
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
          </div>
          <p className="text-xl font-black text-slate-800 mt-1">{pendingCount}</p>
          <p className="text-[9px] text-slate-400 font-medium mt-0.5">Pending supervisor review</p>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === 'CRITICAL' ? 'ALL' : 'CRITICAL')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'CRITICAL' ? 'bg-red-500/15 border-red-400 shadow-xs ring-2 ring-red-400/20' : 'bg-white border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-red-700 uppercase tracking-wider">Critical Threats</span>
            <Flame size={12} className="text-red-500" />
          </div>
          <p className="text-xl font-black text-slate-800 mt-1">{criticalCount}</p>
          <p className="text-[9px] text-slate-400 font-medium mt-0.5">Over-voting &amp; violence</p>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === 'INVESTIGATING' ? 'ALL' : 'INVESTIGATING')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'INVESTIGATING' ? 'bg-blue-500/15 border-blue-400 shadow-xs ring-2 ring-blue-400/20' : 'bg-white border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-blue-700 uppercase tracking-wider">Investigating</span>
            <Clock size={12} className="text-blue-500" />
          </div>
          <p className="text-xl font-black text-slate-800 mt-1">{investigatingCount}</p>
          <p className="text-[9px] text-slate-400 font-medium mt-0.5">Active investigation</p>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === 'RESOLVED' ? 'ALL' : 'RESOLVED')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'RESOLVED' ? 'bg-emerald-500/15 border-emerald-400 shadow-xs ring-2 ring-emerald-400/20' : 'bg-white border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-emerald-700 uppercase tracking-wider">Resolved</span>
            <CheckCircle2 size={12} className="text-emerald-500" />
          </div>
          <p className="text-xl font-black text-slate-800 mt-1">{resolvedCount}</p>
          <p className="text-[9px] text-slate-400 font-medium mt-0.5">Cleared &amp; verified</p>
        </button>
      </div>

      {/* Investigation & Audit Trail Modal */}
      {selectedIncident && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-xl ${
                  selectedIncident.severity === 'CRITICAL' ? 'bg-red-500/20 text-red-400' :
                  selectedIncident.severity === 'WARNING' ? 'bg-amber-500/20 text-amber-400' : 'bg-blue-500/20 text-blue-400'
                }`}>
                  <History size={16} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-black text-white">{selectedIncident.issue}</p>
                    <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full border ${
                      selectedIncident.status === 'PENDING' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' :
                      selectedIncident.status === 'RESOLVED' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' :
                      'bg-blue-500/20 text-blue-300 border-blue-500/40'
                    }`}>
                      {selectedIncident.status === 'PENDING' ? 'UNCHECKED' : selectedIncident.status}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {selectedIncident.stationName || 'General Location'} ({selectedIncident.stationCode || 'N/A'}) · {selectedIncident.constituency}, {selectedIncident.region}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedIncident(null)}
                className="text-slate-400 hover:text-white bg-transparent border-0 cursor-pointer p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-[11px]">
              {/* Initial Log Details */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest">Initial Reporter Provenance</span>
                  <span className="text-[10px] text-slate-400">{new Date(selectedIncident.createdAt).toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
                      {selectedIncident.reportedBy.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="font-extrabold text-slate-800">{selectedIncident.reportedBy.name}</p>
                      <p className="text-[9px] text-slate-400 font-medium">
                        {ROLE_LABELS[selectedIncident.reportedBy.role] || selectedIncident.reportedBy.role} · {selectedIncident.reportedBy.email}
                      </p>
                    </div>
                  </div>
                  <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded border ${
                    selectedIncident.severity === 'CRITICAL' ? 'bg-red-50 text-red-700 border-red-200' :
                    selectedIncident.severity === 'WARNING' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}>
                    {selectedIncident.severity}
                  </span>
                </div>
                {selectedIncident.notes && (
                  <div className="mt-2 pt-2 border-t border-slate-200/60">
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Initial Statement / Evidence Notes:</p>
                    <p className="text-xs text-slate-700 mt-0.5 leading-relaxed bg-white p-2 rounded-lg border border-slate-200/80">
                      {selectedIncident.notes}
                    </p>
                  </div>
                )}
              </div>

              {/* Complete Audit Trail Timeline */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <History size={13} className="text-slate-500" />
                    Investigation Audit Trail &amp; Actions ({selectedIncident.auditTrail?.length || 0})
                  </p>
                  <span className="text-[10px] text-slate-400 font-medium">Immutable verification records</span>
                </div>

                {selectedIncident.auditTrail && selectedIncident.auditTrail.length > 0 ? (
                  <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                    {selectedIncident.auditTrail.map((log, idx) => (
                      <div key={log.id} className="relative group">
                        {/* Timeline Node Icon */}
                        <div className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full border-2 border-white flex items-center justify-center text-[8px] font-bold text-white shadow-xs ${
                          log.actionLabel === 'RESOLVED' ? 'bg-emerald-500' :
                          log.actionLabel === 'INVESTIGATING' ? 'bg-blue-500' :
                          log.actionLabel === 'BLOCKED' ? 'bg-red-500' : 'bg-slate-700'
                        }`}>
                          {idx + 1}
                        </div>

                        <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-2xs space-y-1.5">
                          <div className="flex items-center justify-between flex-wrap gap-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-extrabold text-slate-800 text-xs">{log.user.name}</span>
                              <span className="text-[9px] font-bold px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded">
                                {ROLE_LABELS[log.user.role] || log.user.role}
                              </span>
                            </div>
                            <span className="text-[9px] text-slate-400 font-mono">
                              {new Date(log.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                            </span>
                          </div>

                          <p className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                            <ArrowRight size={10} className="text-slate-400 shrink-0" />
                            {log.action}
                          </p>

                          {log.reason && (
                            <div className="bg-slate-50 p-2 rounded-lg border border-slate-100 text-[10px] text-slate-600 font-medium leading-relaxed">
                              {log.reason}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-6 text-center text-slate-400 italic bg-slate-50 rounded-xl border border-dashed border-slate-200">
                    No investigation actions recorded yet.
                  </div>
                )}
              </div>

              {/* Action Form for Supervisors & Admins */}
              {canInvestigate && (
                <form onSubmit={handleInvestigationSubmit} className="bg-slate-900 text-white p-4 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-slate-200">
                      <ShieldCheck size={13} className="text-emerald-400" />
                      Take Supervisory Action / Record Finding
                    </p>
                    <span className="text-[9px] text-emerald-400 font-bold bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-800">
                      Authorized: {profile?.name}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-extrabold text-slate-400 block mb-1">Update Status To</label>
                      <select
                        value={investigationStatus}
                        onChange={e => setInvestigationStatus(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        <option value="INVESTIGATING">INVESTIGATING (In Progress)</option>
                        <option value="UNDER_REVIEW">UNDER_REVIEW (Escalate to HQ)</option>
                        <option value="RESOLVED">RESOLVED (Verified & Cleared)</option>
                        <option value="BLOCKED">BLOCKED (Halt Polling Station)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-extrabold text-slate-400 block mb-1">Action Type</label>
                      <input
                        disabled
                        value={
                          investigationStatus === 'INVESTIGATING' ? 'Field Investigation' :
                          investigationStatus === 'RESOLVED' ? 'Resolution & Closure' :
                          investigationStatus === 'UNDER_REVIEW' ? 'HQ Review Referral' : 'Station Block'
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-800/60 border border-slate-700 text-slate-300 rounded-lg text-xs font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 block mb-1">Investigation Findings &amp; Audit Remarks *</label>
                    <textarea
                      value={investigationNotes}
                      onChange={e => setInvestigationNotes(e.target.value)}
                      placeholder="e.g. Interviewed EC Returning Officer; verified physical pink sheet matches tally sheet. No overvoting occurred."
                      rows={2}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 text-white rounded-lg text-xs placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-400 resize-none font-medium"
                      required
                    />
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={updatingAudit || !investigationNotes.trim()}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-lg transition-colors disabled:opacity-40 flex items-center gap-1.5 cursor-pointer border-0"
                    >
                      {updatingAudit ? (
                        <>
                          <Loader2 size={12} className="animate-spin" /> Recording Action...
                        </>
                      ) : (
                        <>
                          <Check size={12} /> Record Action &amp; Audit Log
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setSelectedIncident(null)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-lg transition-colors border-0 cursor-pointer"
              >
                Close Audit View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Log Modal */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <p className="text-sm font-extrabold text-slate-800">Log Security Incident</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Report polling irregularities, violence, or equipment failures</p>
              </div>
              <button onClick={() => setShowLogModal(false)} className="text-slate-400 hover:text-slate-600 border-0 bg-transparent cursor-pointer"><X size={15} /></button>
            </div>

            {/* Authenticated Reporter Session Banner */}
            {profile && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs">
                    {profile.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-extrabold text-slate-800 leading-none">{profile.name}</p>
                    <p className="text-[9px] text-slate-400 mt-0.5 font-medium">{ROLE_LABELS[profile.role] || profile.role}</p>
                  </div>
                </div>
                <span className="text-[9px] font-extrabold bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <ShieldCheck size={10} /> Active Session
                </span>
              </div>
            )}

            <div className="space-y-3 text-[11px]">
              <div>
                <label className="font-bold text-slate-600 block mb-1">Issue Description / Title</label>
                <input
                  value={form.issue}
                  onChange={e => setForm(p => ({ ...p, issue: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
                  placeholder="e.g. EC official refused party agent signature"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Polling Station</label>
                  {participatingStations.length > 0 && !(isFieldObserver && !!profile?.assignedStationCode) ? (
                    <select
                      value={form.stationCode}
                      onChange={e => setForm(p => ({ ...p, stationCode: e.target.value }))}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white cursor-pointer"
                    >
                      <option value="">-- Select Participating Station --</option>
                      {participatingStations.map((s: any) => (
                        <option key={s.code} value={s.code}>
                          {s.code} · {s.name} ({s.constituencyName})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={form.stationCode}
                      onChange={e => setForm(p => ({ ...p, stationCode: e.target.value }))}
                      disabled={isFieldObserver && !!profile?.assignedStationCode}
                      className={`w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-mono ${
                        isFieldObserver && !!profile?.assignedStationCode ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : 'bg-white'
                      }`}
                      placeholder="e.g. C120401"
                    />
                  )}
                  {profile?.assignedStationName && (
                    <p className="text-[9px] text-slate-400 mt-1 truncate">
                      {profile.assignedStationName}
                    </p>
                  )}
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Severity Tier</label>
                  <select
                    value={form.severity}
                    onChange={e => setForm(p => ({ ...p, severity: e.target.value as any }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg cursor-pointer text-xs"
                  >
                    <option value="CRITICAL">CRITICAL (Blocking)</option>
                    <option value="WARNING">WARNING (High)</option>
                    <option value="INFO">INFO (Notice)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-600 block mb-1">Detailed Notes / Evidence Summary</label>
                <textarea
                  value={form.notes}
                  onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                  className="w-full h-16 px-3 py-1.5 border border-slate-200 rounded-lg resize-none text-xs"
                  placeholder="Provide extra details for HQ investigators and regional supervisors..."
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <button onClick={() => setShowLogModal(false)} className="flex-1 py-1.5 bg-slate-100 text-slate-600 font-bold text-[11px] rounded-lg border-0 cursor-pointer">Cancel</button>
              <button onClick={handleLogNew} disabled={submitting || !form.issue} className="flex-[2] py-1.5 bg-red-600 text-white font-extrabold text-[11px] rounded-lg disabled:opacity-40 border-0 cursor-pointer">
                {submitting ? 'Logging...' : 'Log Incident'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex items-center justify-between gap-3 bg-white p-3 border border-slate-100 rounded-xl shadow-xs flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search incident issue, reporter name, station…"
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          {(['ALL', 'PENDING', 'INVESTIGATING', 'CRITICAL', 'RESOLVED'] as const).map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-1 text-[10px] font-extrabold rounded-md transition-all cursor-pointer border-0 ${
                statusFilter === s ? 'bg-white text-slate-800 shadow-xs' : 'bg-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {s === 'ALL' ? 'All Incidents' : s === 'PENDING' ? `Unchecked (${pendingCount})` : s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-16 text-slate-400 text-xs gap-2">
          <Loader2 size={18} className="animate-spin" /> Loading Incidents &amp; Audit Trail...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(inc => (
            <div key={inc.id} className="bg-white border border-slate-100 rounded-xl p-4 shadow-xs flex flex-col justify-between space-y-3 hover:border-slate-200 transition-all">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold border ${
                    inc.severity === 'CRITICAL' ? 'bg-red-50 text-red-700 border-red-200' :
                    inc.severity === 'WARNING' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}>
                    {inc.severity}
                  </span>
                  <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full border ${
                    inc.status === 'PENDING' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                    inc.status === 'RESOLVED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                    'bg-blue-50 text-blue-700 border-blue-200'
                  }`}>
                    {inc.status === 'PENDING' ? 'UNCHECKED (PENDING)' : inc.status}
                  </span>
                </div>
                <h3 className="text-xs font-bold text-slate-800 leading-tight">{inc.issue}</h3>
                {inc.notes && <p className="text-[10px] text-slate-500 mt-1 leading-snug line-clamp-2">{inc.notes}</p>}
              </div>

              {/* Audit trail preview badge */}
              {inc.auditTrail && inc.auditTrail.length > 0 && (
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-100 text-[9px] text-slate-600 space-y-0.5">
                  <div className="flex items-center justify-between font-bold text-slate-700">
                    <span className="flex items-center gap-1">
                      <History size={10} className="text-blue-500" /> {inc.auditTrail.length} Audit Event{inc.auditTrail.length > 1 ? 's' : ''}
                    </span>
                    <span className="text-slate-400">Latest update</span>
                  </div>
                  <p className="truncate text-slate-500">
                    {inc.auditTrail[inc.auditTrail.length - 1].action} by <strong className="text-slate-700">{inc.auditTrail[inc.auditTrail.length - 1].user.name}</strong>
                  </p>
                </div>
              )}

              <div className="border-t border-slate-50 pt-2 text-[10px] space-y-1">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="truncate">{inc.stationName || 'General'} ({inc.stationCode || 'N/A'})</span>
                  <span className="text-[9px] text-slate-400">{inc.constituency}</span>
                </div>
                <div className="flex items-center justify-between text-[9px] text-slate-400">
                  <span className="flex items-center gap-1">
                    <User size={10} /> Reported by: <strong className="text-slate-700">{inc.reportedBy.name}</strong>
                  </span>
                  <span>{new Date(inc.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>

              <div className="flex gap-1.5 pt-1 border-t border-slate-50">
                <button
                  onClick={() => {
                    setSelectedIncident(inc);
                    setInvestigationStatus(inc.status === 'PENDING' ? 'INVESTIGATING' : inc.status);
                  }}
                  className="flex-1 py-1.5 text-[10px] font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer flex items-center justify-center gap-1 border-0"
                >
                  <History size={11} /> Audit Trail &amp; Investigate
                </button>

                {inc.status !== 'RESOLVED' && canInvestigate && (
                  <button
                    onClick={() => updateStatus(inc.id, 'RESOLVED')}
                    className="px-2.5 py-1.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer flex items-center justify-center gap-1"
                    title="Quick Mark Resolved"
                  >
                    <Check size={11} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}