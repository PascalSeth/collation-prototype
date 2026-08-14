'use client'
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ShieldCheck, CheckCircle2, AlertTriangle, Clock,
  Filter, Search, RefreshCw, Loader2, Check, X, Lock, ArrowLeft, FileText
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { isSupervisorOrAbove, canAccessVerification, ROLE_LABELS } from '../../../lib/rbac';

interface PendingSheet {
  id: string;
  stationCode: string;
  stationName: string;
  constituency: string;
  region: string;
  submittedBy: string;
  submittedAt: string;
  totalCast: number;
  rejected: number;
  valid: number;
  status: string;
  overVoting: boolean;
}

interface ConstituencyCertificationItem {
  id: string;
  constituency: string;
  region: string;
  certifiedBy: string;
  certifiedAt: string;
  status: string;
  notes: string;
}

export default function VerificationPage() {
  const { selectedEvent } = useEvent();
  const [data, setData] = useState<{
    pendingSheets: PendingSheet[];
    certifications: ConstituencyCertificationItem[];
  }>({ pendingSheets: [], certifications: [] });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userProfile, setUserProfile] = useState<{ id: string; role: string; name: string } | null>(null);

  const [constituencyInput, setConstituencyInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [certifying, setCertifying] = useState(false);

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/auth/profile');
      if (res.ok) {
        const json = await res.json();
        setUserProfile(json);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchVerification = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const url = selectedEvent?.id ? `/api/verification?eventId=${selectedEvent.id}` : '/api/verification';
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        setData({
          pendingSheets: json.pendingSheets || [],
          certifications: json.certifications || [],
        });
      }
    } catch (err) {
      console.error('Error fetching verification:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchVerification();
  }, [selectedEvent?.id]);

  const hasAccess = canAccessVerification(userProfile?.role);

  async function handleCertifyConstituency(status: 'CERTIFIED' | 'REJECTED') {
    if (!constituencyInput) return;
    setCertifying(true);
    try {
      const res = await fetch('/api/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          constituencyName: constituencyInput,
          status,
          notes: notesInput,
        })
      });
      if (res.ok) {
        await fetchVerification();
        setConstituencyInput('');
        setNotesInput('');
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to certify constituency');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCertifying(false);
    }
  }

  // Access Restricted View for non-supervisors/non-admins
  if (userProfile && !hasAccess) {
    return (
      <div className="py-16 text-center space-y-4 max-w-md mx-auto font-sans">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200 shadow-sm">
          <Lock size={22} />
        </div>
        <div>
          <h2 className="text-base font-extrabold text-slate-800">Regional Certification Restricted</h2>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            The <strong>Verification &amp; Certification Portal</strong> is reserved for Regional Coordinators (Supervisors), HQ Administrators, and Super Administrators to audit and certify constituency election collations.
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            Your current role: <strong>{ROLE_LABELS[userProfile.role] || userProfile.role}</strong>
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

  return (
    <div className="space-y-5 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-base font-extrabold text-slate-800 leading-none flex items-center gap-2">
            <ShieldCheck size={16} className="text-blue-600" />
            Verification &amp; Certification Portal
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 font-medium">
            Multi-tier verification workflow for polling stations and constituency certifications
          </p>
        </div>
        <button onClick={() => fetchVerification(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 shadow-sm transition-colors cursor-pointer">
          <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-16 text-slate-400 text-xs gap-2">
          <Loader2 size={18} className="animate-spin" /> Loading Verification Queue...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Main Column: Pending Sheets Queue */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">Pending Sheets Review Queue</h2>
                  <p className="text-[10px] text-slate-400 mt-0.5">Pink sheets requiring verification or flag resolution</p>
                </div>
                <span className="px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-[10px] font-extrabold">
                  {data.pendingSheets.length} Pending
                </span>
              </div>

              {data.pendingSheets.length > 0 ? (
                <div className="space-y-2">
                  {data.pendingSheets.map(ps => (
                    <div key={ps.id} className="p-3 rounded-lg border border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-[11px] font-bold text-slate-800">{ps.stationName} ({ps.stationCode})</p>
                          {ps.overVoting && (
                            <span className="px-1.5 py-0.5 bg-red-100 text-red-700 rounded text-[8px] font-extrabold">OVERVOTING</span>
                          )}
                        </div>
                        <p className="text-[9px] text-slate-400">{ps.constituency} · {ps.region} · Submitted by {ps.submittedBy}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-extrabold text-slate-800">{ps.valid.toLocaleString()} valid</p>
                        <p className="text-[9px] text-slate-400">{ps.totalCast.toLocaleString()} cast</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 italic py-6 text-center">No pending pink sheets requiring verification.</p>
              )}
            </div>
          </div>

          {/* Right Column: Constituency Certification Action */}
          <div className="space-y-4">
            <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-sm space-y-3">
              <div>
                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">Constituency Certification</h3>
                <p className="text-[10px] text-slate-400 mt-0.5">Certify or reject an entire constituency collation</p>
              </div>

              <div className="space-y-2 text-[11px]">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Constituency Name or Code</label>
                  <input
                    value={constituencyInput} onChange={e => setConstituencyInput(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
                    placeholder="e.g. Ayawaso Central"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Audit / Certification Notes</label>
                  <textarea
                    value={notesInput} onChange={e => setNotesInput(e.target.value)}
                    className="w-full h-16 px-3 py-1.5 border border-slate-200 rounded-lg resize-none text-xs"
                    placeholder="Optional notes or discrepancy details..."
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => handleCertifyConstituency('REJECTED')}
                  disabled={certifying || !constituencyInput}
                  className="flex-1 py-1.5 bg-red-50 text-red-600 font-bold text-[11px] rounded-lg border border-red-200 hover:bg-red-100 disabled:opacity-40 cursor-pointer"
                >
                  Reject
                </button>
                <button
                  onClick={() => handleCertifyConstituency('CERTIFIED')}
                  disabled={certifying || !constituencyInput}
                  className="flex-[2] py-1.5 bg-emerald-600 text-white font-extrabold text-[11px] rounded-lg hover:bg-emerald-700 disabled:opacity-40 cursor-pointer border-0"
                >
                  {certifying ? 'Certifying...' : 'Certify Constituency'}
                </button>
              </div>
            </div>

            {/* Existing Certifications */}
            <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-sm space-y-2">
              <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">Certified Constituencies</h3>
              {data.certifications.length > 0 ? (
                <div className="space-y-2">
                  {data.certifications.map(c => (
                    <div key={c.id} className="p-2 bg-slate-50 border border-slate-100 rounded-lg flex items-center justify-between text-[10px]">
                      <div>
                        <p className="font-bold text-slate-700">{c.constituency} ({c.region})</p>
                        <p className="text-[9px] text-slate-400">By {c.certifiedBy}</p>
                      </div>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                        {c.status}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-slate-400 italic py-2 text-center">No constituency certifications recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}