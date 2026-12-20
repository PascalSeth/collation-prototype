'use client'
import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  RefreshCw,
  Loader2,
  Lock,
  ArrowLeft,
  FileText,
  Eye,
  Image as ImageIcon,
  ExternalLink,
  X,
  Globe,
  Award,
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { canAccessVerification, canApproveSubmission, ROLE_LABELS } from '../../../lib/rbac';
import CandidateAvatar from '../../../components/CandidateAvatar';
import PinkSheetImageLightbox from '../../../components/PinkSheetImageLightbox';
import { FOCUS_CANDIDATE, isFocusCandidate, computeFocusPerformance, getFocusCandidatePhotoUrl } from '../../../lib/focusCandidate';

interface ReviewSheetItem {
  id: string;
  stationCode: string;
  stationName: string;
  stationNo?: number | null;
  centreNo?: number | null;
  registeredVoters: number;
  constituency: string;
  regionId: string;
  region: string;
  regionCode: string;
  submittedById: string;
  submittedBy: string;
  submittedAt: string;
  updatedAt: string;
  totalCast: number;
  rejected: number;
  valid: number;
  status: string;
  overVoting: boolean;
  images: string[];
  votes: Record<string, number>;
}

interface RegionCertRow {
  id: string;
  code: string;
  name: string;
  totalCentres: number;
  submittedCentres: number;
  verifiedCentres: number;
  pendingCentres: number;
  flaggedCentres: number;
  maxVoters: number;
  validVotes: number;
  totalCast: number;
  isReadyToCertify: boolean;
  readiness: 'CERTIFIED' | 'REJECTED' | 'READY' | 'BLOCKED' | 'IN_PROGRESS' | 'AWAITING';
  certification: {
    id: string;
    status: string;
    certifiedBy: string;
    certifiedAt: string;
    notes: string;
  } | null;
}

interface VerificationSummary {
  totalCentres: number;
  submittedCentres: number;
  verifiedCentres: number;
  pendingSheets: number;
  flaggedSheets: number;
  totalRegions: number;
  certifiedRegions: number;
  readyRegions: number;
}

function SheetStatusPill({ status, overVoting }: { status: string; overVoting?: boolean }) {
  if (overVoting) {
    return (
      <span className="px-1.5 py-0.5 text-[9px] font-extrabold rounded-md border bg-red-50 text-red-700 border-red-200 whitespace-nowrap">
        OVER-VOTING
      </span>
    );
  }
  const map: Record<string, string> = {
    VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
    REJECTED: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded-md border whitespace-nowrap ${map[status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
      {status === 'VERIFIED' ? 'Verified' : status === 'PENDING' ? 'Pending' : status === 'REJECTED' ? 'Rejected' : status}
    </span>
  );
}

function ReadinessPill({ readiness }: { readiness: RegionCertRow['readiness'] }) {
  const map: Record<RegionCertRow['readiness'], { cls: string; label: string }> = {
    CERTIFIED: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Certified' },
    READY: { cls: 'bg-blue-50 text-blue-700 border-blue-200', label: 'Ready' },
    BLOCKED: { cls: 'bg-red-50 text-red-700 border-red-200', label: 'Blocked' },
    REJECTED: { cls: 'bg-red-50 text-red-700 border-red-200', label: 'Rejected' },
    IN_PROGRESS: { cls: 'bg-amber-50 text-amber-700 border-amber-200', label: 'Collating' },
    AWAITING: { cls: 'bg-slate-100 text-slate-500 border-slate-200', label: 'Awaiting' },
  };
  const cfg = map[readiness] || map.AWAITING;
  return (
    <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded-md border whitespace-nowrap ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export default function VerificationPage() {
  const { selectedEvent } = useEvent();
  const [summary, setSummary] = useState<VerificationSummary>({
    totalCentres: 0,
    submittedCentres: 0,
    verifiedCentres: 0,
    pendingSheets: 0,
    flaggedSheets: 0,
    totalRegions: 0,
    certifiedRegions: 0,
    readyRegions: 0,
  });
  const [reviewQueue, setReviewQueue] = useState<ReviewSheetItem[]>([]);
  const [regions, setRegions] = useState<RegionCertRow[]>([]);
  const [userProfile, setUserProfile] = useState<{
    id: string;
    role: string;
    name: string;
    assignedRegionId?: string | null;
    assignedRegionName?: string | null;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Mobile tab & filters
  const [mobileTab, setMobileTab] = useState<'queue' | 'regions'>('queue');
  const [queueFilter, setQueueFilter] = useState<'ACTION' | 'PENDING' | 'FLAGGED' | 'VERIFIED' | 'ALL'>('ACTION');
  const [queueSearch, setQueueSearch] = useState('');
  const [regionSearch, setRegionSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState<'ALL' | 'READY' | 'CERTIFIED' | 'BLOCKED' | 'IN_PROGRESS'>('ALL');

  // Sheet Review Modal
  const [reviewingSheet, setReviewingSheet] = useState<ReviewSheetItem | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [showZeroVotes, setShowZeroVotes] = useState(false);
  const [sheetNotes, setSheetNotes] = useState('');
  const [processingSheet, setProcessingSheet] = useState(false);

  // Regional Certification Modal
  const [certifyingRegion, setCertifyingRegion] = useState<RegionCertRow | null>(null);
  const [regionNotes, setRegionNotes] = useState('');
  const [certError, setCertError] = useState('');
  const [submittingCert, setSubmittingCert] = useState(false);

  const candidates = useMemo(() => {
    const list = selectedEvent?.candidates || [];
    return [...list].sort((a: any, b: any) => (a.ballotPosition ?? 999) - (b.ballotPosition ?? 999));
  }, [selectedEvent?.candidates]);

  const fetchAll = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const url = selectedEvent?.id ? `/api/verification?eventId=${selectedEvent.id}` : '/api/verification';
      const [profRes, verRes] = await Promise.all([fetch('/api/auth/profile'), fetch(url)]);

      if (profRes.ok) {
        setUserProfile(await profRes.json());
      }
      if (verRes.ok) {
        const json = await verRes.json();
        setSummary(json.summary || summary);
        const queue: ReviewSheetItem[] = json.reviewQueue || [];
        const regs: RegionCertRow[] = json.regions || [];
        setReviewQueue(queue);
        setRegions(regs);
        setReviewingSheet((prev) => (prev ? queue.find((s) => s.id === prev.id) || null : null));
        setCertifyingRegion((prev) => (prev ? regs.find((r) => r.id === prev.id) || null : null));
      }
    } catch (err) {
      console.error('Error fetching verification workspace:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAll();
    const interval = setInterval(() => fetchAll(false), 10000);
    return () => clearInterval(interval);
  }, [selectedEvent?.id]);

  const hasAccess = canAccessVerification(userProfile?.role);

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return reviewQueue.filter((ps) => {
      const matchSearch =
        !q ||
        ps.stationName.toLowerCase().includes(q) ||
        ps.stationCode.toLowerCase().includes(q) ||
        ps.region.toLowerCase().includes(q) ||
        ps.submittedBy.toLowerCase().includes(q);

      let matchTab = true;
      if (queueFilter === 'ACTION') matchTab = ps.status === 'PENDING' || ps.overVoting || ps.status === 'REJECTED';
      else if (queueFilter === 'PENDING') matchTab = ps.status === 'PENDING';
      else if (queueFilter === 'FLAGGED') matchTab = ps.overVoting || ps.status === 'REJECTED';
      else if (queueFilter === 'VERIFIED') matchTab = ps.status === 'VERIFIED';

      return matchSearch && matchTab;
    });
  }, [reviewQueue, queueSearch, queueFilter]);

  const filteredRegions = useMemo(() => {
    const q = regionSearch.trim().toLowerCase();
    return regions.filter((r) => {
      const matchSearch = !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q);
      const matchStatus = regionFilter === 'ALL' || r.readiness === regionFilter;
      return matchSearch && matchStatus;
    });
  }, [regions, regionSearch, regionFilter]);

  async function handleSheetDecision(sheetId: string, status: 'VERIFIED' | 'REJECTED') {
    setProcessingSheet(true);
    try {
      const res = await fetch('/api/pink-sheets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: sheetId,
          status,
          supervisorNotes: sheetNotes.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || 'Failed to update statement status.');
        return;
      }
      await fetchAll(false);
      setSheetNotes('');
      setReviewingSheet(null);
    } catch (err) {
      console.error(err);
      alert('Network error while updating statement.');
    } finally {
      setProcessingSheet(false);
    }
  }

  async function handleCertifyRegion(region: RegionCertRow, status: 'CERTIFIED' | 'REJECTED') {
    setSubmittingCert(true);
    setCertError('');
    try {
      const res = await fetch('/api/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regionId: region.id,
          eventId: selectedEvent?.id,
          status,
          notes: regionNotes.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCertError(json.error || 'Unable to update regional certification.');
        return;
      }
      await fetchAll(false);
      setRegionNotes('');
      setCertifyingRegion(null);
    } catch (err) {
      console.error(err);
      setCertError('Network error while saving certification.');
    } finally {
      setSubmittingCert(false);
    }
  }

  // Access Restricted View
  if (userProfile && !hasAccess) {
    return (
      <div className="py-14 text-center space-y-3 max-w-md mx-auto font-sans">
        <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
          <Lock size={20} />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-900">Verification &amp; Sign-Off Restricted</h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Reserved for Regional Coordinators, HQ Administrators, and Super Administrators to verify pink sheets and certify regional collation.
          </p>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Your role: <strong>{ROLE_LABELS[userProfile.role] || userProfile.role}</strong>
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white font-bold text-xs rounded-lg no-underline"
          >
            <ArrowLeft size={12} /> Dashboard
          </Link>
          <Link
            href="/pink-sheets"
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-800 text-white font-bold text-xs rounded-lg no-underline"
          >
            <FileText size={12} /> Pink Sheets
          </Link>
        </div>
      </div>
    );
  }

  const verifiedPct = summary.totalCentres > 0 ? Math.round((summary.verifiedCentres / summary.totalCentres) * 100) : 0;
  const certifiedPct = summary.totalRegions > 0 ? Math.round((summary.certifiedRegions / summary.totalRegions) * 100) : 0;
  const actionNeededCount = summary.pendingSheets + summary.flaggedSheets;

  return (
    <div className="space-y-3 sm:space-y-4 font-sans">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldCheck size={15} className="text-emerald-700 shrink-0" />
            <span className="truncate">Verification &amp; Regional Sign-Off</span>
          </h1>
          <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-0.5 truncate">
            {selectedEvent?.name || 'Active Election'} · Audit centre pink sheets &amp; certify all {summary.totalRegions || 16} regions
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            href="/pink-sheets"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200/80 text-[11px] font-bold rounded-lg transition-colors no-underline"
          >
            <FileText size={11} />
            <span>Pink Sheets</span>
          </Link>
          <button
            type="button"
            onClick={() => fetchAll(true)}
            aria-label="Refresh verification queue"
            className="p-1.5 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-800 border border-slate-200/80 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Unified Segmented KPI Strip */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-slate-100">
          <div className="px-3.5 py-2.5">
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Needs Review</span>
            <p className={`text-sm sm:text-base font-black mt-0.5 tabular-nums leading-tight ${actionNeededCount > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
              {actionNeededCount}
            </p>
            <p className="text-[10px] text-slate-400 font-medium mt-0.5 truncate">
              {summary.pendingSheets} pending · {summary.flaggedSheets} flagged
            </p>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Centres Verified</span>
              <span className="text-[10px] font-bold text-emerald-700 tabular-nums">{verifiedPct}%</span>
            </div>
            <p className="text-sm sm:text-base font-black text-slate-900 mt-0.5 tabular-nums leading-tight">
              {summary.verifiedCentres}
              <span className="text-xs font-semibold text-slate-400"> / {summary.totalCentres}</span>
            </p>
            <div className="w-full h-1 bg-slate-100 rounded-full mt-1.5 overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${verifiedPct}%` }} />
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Regions Certified</span>
              <span className="text-[10px] font-bold text-emerald-700 tabular-nums">{certifiedPct}%</span>
            </div>
            <p className="text-sm sm:text-base font-black text-emerald-800 mt-0.5 tabular-nums leading-tight">
              {summary.certifiedRegions}
              <span className="text-xs font-semibold text-slate-400"> / {summary.totalRegions}</span>
            </p>
            <div className="w-full h-1 bg-slate-100 rounded-full mt-1.5 overflow-hidden">
              <div className="h-full bg-emerald-600 rounded-full transition-all" style={{ width: `${certifiedPct}%` }} />
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Ready to Certify</span>
            <p className={`text-sm sm:text-base font-black mt-0.5 tabular-nums leading-tight ${summary.readyRegions > 0 ? 'text-blue-700' : 'text-slate-900'}`}>
              {summary.readyRegions}
            </p>
            <p className="text-[10px] text-slate-400 font-medium mt-0.5 truncate">
              100% centres verified
            </p>
          </div>
        </div>
      </div>

      {/* Mobile Tab Switcher */}
      <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-1 rounded-xl lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('queue')}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all border-0 cursor-pointer ${
            mobileTab === 'queue' ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-600'
          }`}
        >
          Review Queue ({actionNeededCount})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('regions')}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all border-0 cursor-pointer ${
            mobileTab === 'regions' ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-600'
          }`}
        >
          Regional Sign-Off ({summary.totalRegions})
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200/80 rounded-xl py-12 flex items-center justify-center gap-2 text-slate-400 text-xs">
          <Loader2 size={16} className="animate-spin text-emerald-700" />
          <span className="font-semibold">Loading verification queue &amp; regional status...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-start">
          {/* LEFT 7 COLS: Pink Sheet Review Queue */}
          <div className={`lg:col-span-7 min-w-0 ${mobileTab === 'queue' ? 'block' : 'hidden lg:block'}`}>
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-xs font-extrabold text-slate-800 tracking-tight">Pink Sheet Review Queue</h2>
                  <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-md tabular-nums">
                    {filteredQueue.length}
                  </span>
                </div>

                {/* Queue Filter Pills */}
                <div className="flex items-center bg-slate-100 p-0.5 rounded-lg flex-wrap">
                  {(
                    [
                      { key: 'ACTION', label: 'Action' },
                      { key: 'PENDING', label: 'Pending' },
                      { key: 'FLAGGED', label: 'Flagged' },
                      { key: 'VERIFIED', label: 'Verified' },
                      { key: 'ALL', label: 'All' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setQueueFilter(f.key)}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md border-0 cursor-pointer transition-all ${
                        queueFilter === f.key ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search Bar */}
              <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/50">
                <div className="relative">
                  <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    placeholder="Filter by centre, PS #, region, or agent..."
                    className="w-full h-7 pl-7 pr-3 bg-white border border-slate-200/80 rounded-lg text-[11px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-600/30"
                  />
                </div>
              </div>

              {/* Queue Items */}
              <div className="divide-y divide-slate-100">
                {filteredQueue.length > 0 ? (
                  filteredQueue.map((ps) => {
                    const overBy = ps.registeredVoters > 0 ? ps.totalCast - ps.registeredVoters : 0;
                    return (
                      <div
                        key={ps.id}
                        className={`px-3.5 py-2.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          ps.overVoting ? 'bg-red-50/20' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {ps.stationNo != null && (
                              <span className="font-mono text-[9px] font-black bg-slate-900 text-white px-1.5 py-0.5 rounded">
                                PS #{String(ps.stationNo).padStart(2, '0')}
                              </span>
                            )}
                            <p className="text-xs font-extrabold text-slate-900 truncate">{ps.stationName}</p>
                            <SheetStatusPill status={ps.status} overVoting={ps.overVoting} />
                            {ps.images.length > 0 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9px] font-bold">
                                <ImageIcon size={9} /> Photo
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                            {ps.region} · By <strong className="text-slate-600">{ps.submittedBy}</strong> · {ps.updatedAt}
                          </p>
                          {(() => {
                            const fp = computeFocusPerformance(candidates as any[], ps.votes, ps.valid);
                            return (
                              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-extrabold text-slate-900 tabular-nums">
                                  <span className="text-amber-800 font-black">#8 Nii Tan:</span>
                                  <span>{fp.focusVotes.toLocaleString()}</span>
                                  <span className="text-slate-500 font-semibold">({fp.focusShare}%)</span>
                                  {fp.focusRank && (
                                    <span
                                      className={`px-1 py-0.2 rounded text-[8px] font-black ${
                                        fp.isFocusLeading ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                                      }`}
                                    >
                                      #{fp.focusRank}
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })()}
                          {ps.overVoting && overBy > 0 && (
                            <p className="text-[10px] text-red-600 font-bold mt-0.5">
                              Exceeds album max ({ps.registeredVoters.toLocaleString()}) by +{overBy.toLocaleString()} votes
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                          <div className="text-left sm:text-right tabular-nums">
                            <p className={`text-xs font-black ${ps.overVoting ? 'text-red-600' : 'text-slate-900'}`}>
                              {ps.totalCast.toLocaleString()}
                              <span className="text-[10px] font-semibold text-slate-400">
                                {' '}
                                / {ps.registeredVoters.toLocaleString()}
                              </span>
                            </p>
                            <p className="text-[9px] text-slate-400">
                              {ps.valid.toLocaleString()} valid · {ps.rejected.toLocaleString()} rej
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setReviewingSheet(ps);
                              setShowZeroVotes(false);
                              setSheetNotes('');
                            }}
                            className={`px-2.5 py-1.5 text-[10px] font-bold rounded-lg border-0 cursor-pointer inline-flex items-center gap-1 transition-colors ${
                              ps.status === 'PENDING'
                                ? 'bg-emerald-800 hover:bg-emerald-900 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                          >
                            <Eye size={11} />
                            <span>{ps.status === 'PENDING' ? 'Verify' : 'Inspect'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-10 text-center space-y-1">
                    <p className="text-xs font-bold text-slate-500">
                      {queueFilter === 'ACTION' ? 'All caught up — no pending sheets in queue' : 'No matching pink sheets'}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {reviewQueue.length === 0
                        ? 'Submitted centre pink sheets will appear here for photo & math verification.'
                        : 'Try switching the filter pill above to view Verified or All sheets.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS: Regional Certification & Sign-Off (16 Regions) */}
          <div className={`lg:col-span-5 min-w-0 ${mobileTab === 'regions' ? 'block' : 'hidden lg:block'}`}>
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Globe size={13} className="text-emerald-700 shrink-0" />
                  <h2 className="text-xs font-extrabold text-slate-800 tracking-tight">Regional Certification</h2>
                  <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-md tabular-nums">
                    {summary.certifiedRegions}/{summary.totalRegions}
                  </span>
                </div>
              </div>

              {/* Filter Row */}
              <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/50 flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={regionSearch}
                    onChange={(e) => setRegionSearch(e.target.value)}
                    placeholder="Filter region..."
                    className="w-full h-7 pl-7 pr-2 bg-white border border-slate-200/80 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-600/30"
                  />
                </div>
                <select
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value as any)}
                  className="h-7 px-2 bg-white border border-slate-200/80 rounded-lg text-[10px] font-bold text-slate-600 focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All</option>
                  <option value="READY">Ready</option>
                  <option value="CERTIFIED">Certified</option>
                  <option value="BLOCKED">Blocked</option>
                  <option value="IN_PROGRESS">Collating</option>
                </select>
              </div>

              {/* 16 Regions List */}
              <div className="divide-y divide-slate-100 lg:max-h-[540px] lg:overflow-y-auto">
                {filteredRegions.map((reg) => {
                  const pct = reg.totalCentres > 0 ? Math.round((reg.verifiedCentres / reg.totalCentres) * 100) : 0;
                  return (
                    <div key={reg.id} className="px-3.5 py-2.5 hover:bg-slate-50/70 transition-colors space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[9px] font-bold text-slate-400 w-7 shrink-0">{reg.code}</span>
                          <p className="text-xs font-extrabold text-slate-900 truncate">{reg.name}</p>
                          <ReadinessPill readiness={reg.readiness} />
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setCertifyingRegion(reg);
                            setRegionNotes(reg.certification?.notes || '');
                            setCertError('');
                          }}
                          className={`px-2 py-1 text-[10px] font-bold rounded-lg transition-colors cursor-pointer shrink-0 border ${
                            reg.readiness === 'READY'
                              ? 'bg-emerald-800 hover:bg-emerald-900 text-white border-emerald-800'
                              : reg.readiness === 'CERTIFIED'
                              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {reg.readiness === 'READY'
                            ? 'Certify'
                            : reg.readiness === 'CERTIFIED'
                            ? 'Signed'
                            : 'Sign-Off'}
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums">
                        <span>
                          Verified: <strong className="text-slate-800">{reg.verifiedCentres}/{reg.totalCentres}</strong> centres
                          {reg.flaggedCentres > 0 && (
                            <span className="text-red-600 font-bold ml-1.5">· {reg.flaggedCentres} flagged</span>
                          )}
                        </span>
                        <span>
                          Album: <strong className="text-emerald-700">{reg.maxVoters.toLocaleString()}</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              reg.flaggedCentres > 0 ? 'bg-red-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[9px] font-bold text-slate-400 w-7 text-right tabular-nums">{pct}%</span>
                      </div>

                      {reg.certification && (
                        <p className="text-[9px] text-slate-400 truncate">
                          {reg.certification.status === 'CERTIFIED' ? 'Certified' : 'Rejected'} by{' '}
                          <strong className="text-slate-600">{reg.certification.certifiedBy}</strong> · {reg.certification.certifiedAt}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* IN-PAGE PINK SHEET VERIFICATION MODAL (Photo Proof vs. Candidate Tally) */}
      {/* ===================================================================== */}
      {reviewingSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white w-full sm:max-w-4xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {reviewingSheet.stationNo != null && (
                    <span className="font-mono text-[9px] font-black bg-slate-900 text-white px-1.5 py-0.5 rounded">
                      PS #{String(reviewingSheet.stationNo).padStart(2, '0')}
                    </span>
                  )}
                  <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">{reviewingSheet.stationName}</h2>
                  <SheetStatusPill status={reviewingSheet.status} overVoting={reviewingSheet.overVoting} />
                </div>
                <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                  {reviewingSheet.region} · {reviewingSheet.stationCode} · Submitted by{' '}
                  <strong className="text-slate-600">{reviewingSheet.submittedBy}</strong> ({reviewingSheet.updatedAt})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingSheet(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 border-0 bg-transparent cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-y-auto md:overflow-hidden">
              {/* Left: Photo Proof */}
              <div className="md:col-span-5 bg-slate-900/5 border-b md:border-b-0 md:border-r border-slate-200/80 p-3.5 flex flex-col gap-2 md:overflow-y-auto">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                    <ImageIcon size={11} /> Signed Pink Sheet Photo
                  </span>
                  {reviewingSheet.images[0] && (
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(0)}
                      className="text-[10px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-0.5 border-0 bg-transparent p-0 cursor-pointer"
                    >
                      Full Size
                    </button>
                  )}
                </div>

                {reviewingSheet.images.length > 0 ? (
                  reviewingSheet.images.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className="block w-full rounded-xl overflow-hidden border border-slate-200 bg-white hover:border-emerald-500 transition-colors cursor-pointer p-0 text-left"
                    >
                      <img src={img} alt={`Pink sheet ${idx + 1}`} className="w-full max-h-72 md:max-h-96 object-contain" />
                    </button>
                  ))
                ) : (
                  <div className="flex-1 min-h-[140px] rounded-xl border border-dashed border-slate-300 bg-white/80 flex flex-col items-center justify-center p-4 text-center">
                    <ImageIcon size={20} className="text-slate-300 mb-1" />
                    <p className="text-[11px] font-bold text-slate-500">No photo uploaded</p>
                  </div>
                )}
              </div>

              {/* Right: Math + Tally + Decision */}
              <div className="md:col-span-7 p-3.5 space-y-3 md:overflow-y-auto">
                {/* Ballot #8 Nii Tan Centre Scorecard */}
                {(() => {
                  const fp = computeFocusPerformance(candidates as any[], reviewingSheet.votes, reviewingSheet.valid);
                  return (
                    <div className="rounded-xl border border-amber-300 bg-amber-50/80 px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={getFocusCandidatePhotoUrl(candidates as any[])}
                          alt={FOCUS_CANDIDATE.shortName}
                          className="w-8 h-8 rounded-lg object-cover object-top border border-amber-400 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-[11px] font-black text-slate-950 truncate">
                            #8 {FOCUS_CANDIDATE.fullName}
                          </p>
                          <p className="text-[10px] text-amber-900/80 font-semibold">
                            {fp.focusRank
                              ? fp.isFocusLeading
                                ? `Leading this centre (+${fp.margin} ahead of ${fp.rivalName || '#2'})`
                                : `Ranked #${fp.focusRank} (${fp.margin} vs ${fp.leaderName})`
                              : 'No votes tallied'}
                          </p>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <p className="text-sm font-black text-slate-950 leading-none">
                          {fp.focusVotes.toLocaleString()}
                        </p>
                        <p className="text-[10px] font-bold text-amber-800 mt-0.5">{fp.focusShare}% share</p>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-4 divide-x divide-slate-100 bg-slate-50 border border-slate-200/80 rounded-xl text-center">
                  <div className="py-2 px-1">
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Valid</p>
                    <p className="text-xs font-black text-slate-900 tabular-nums">{reviewingSheet.valid.toLocaleString()}</p>
                  </div>
                  <div className="py-2 px-1">
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Rejected</p>
                    <p className="text-xs font-black text-slate-900 tabular-nums">{reviewingSheet.rejected.toLocaleString()}</p>
                  </div>
                  <div className="py-2 px-1">
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Cast</p>
                    <p className={`text-xs font-black tabular-nums ${reviewingSheet.overVoting ? 'text-red-600' : 'text-slate-900'}`}>
                      {reviewingSheet.totalCast.toLocaleString()}
                    </p>
                  </div>
                  <div className="py-2 px-1">
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Album Max</p>
                    <p className="text-xs font-black text-emerald-700 tabular-nums">
                      {reviewingSheet.registeredVoters.toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Candidate Tally</span>
                  <button
                    type="button"
                    onClick={() => setShowZeroVotes((p) => !p)}
                    className="text-[10px] font-bold text-slate-500 hover:text-slate-800 border-0 bg-transparent cursor-pointer"
                  >
                    {showZeroVotes ? 'Hide 0-vote rows' : `Show all ${candidates.length}`}
                  </button>
                </div>

                <div className="border border-slate-200/80 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {(() => {
                    const rows = candidates
                      .map((c: any, idx: number) => ({
                        ...c,
                        pos: c.ballotPosition ?? idx + 1,
                        v: reviewingSheet.votes?.[c.code] || 0,
                      }))
                      .filter((r) => showZeroVotes || r.v > 0)
                      .sort((a, b) => a.pos - b.pos);

                    if (rows.length === 0) {
                      return <div className="py-6 text-center text-[11px] text-slate-400">No candidate votes entered.</div>;
                    }

                    return rows.map((r) => {
                      const isFocus = isFocusCandidate(r);
                      return (
                        <div
                          key={r.id}
                          className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                            isFocus ? 'bg-amber-50/90' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-mono text-[9px] w-5 shrink-0 text-center rounded ${
                                isFocus ? 'bg-amber-400 text-slate-950 font-black' : 'font-bold text-slate-400'
                              }`}
                            >
                              {String(r.pos).padStart(2, '0')}
                            </span>
                            <CandidateAvatar candidate={r} size="xs" />
                            <span className={`truncate ${isFocus ? 'font-black text-slate-950' : 'font-bold text-slate-800'}`}>
                              {r.name}
                            </span>
                          </div>
                          <span className="font-extrabold text-slate-900 tabular-nums shrink-0">{r.v.toLocaleString()}</span>
                        </div>
                      );
                    });
                  })()}
                </div>

                {/* Supervisor Decision Controls */}
                <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2">
                  {(() => {
                    const check = canApproveSubmission(userProfile, reviewingSheet);
                    if (!check.allowed) {
                      return (
                        <div className="p-2 bg-amber-50 border border-amber-200 rounded-lg text-[10px] text-amber-900 flex items-start gap-1.5">
                          <AlertTriangle size={12} className="shrink-0 text-amber-600 mt-0.5" />
                          <span>{check.reason}</span>
                        </div>
                      );
                    }
                    return (
                      <>
                        <input
                          value={sheetNotes}
                          onChange={(e) => setSheetNotes(e.target.value)}
                          placeholder="Verification note (e.g., Signed sheet photo matches entered figures)"
                          className="w-full h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-600/30"
                        />
                        <div className="flex items-center gap-2">
                          {reviewingSheet.status !== 'REJECTED' && (
                            <button
                              type="button"
                              disabled={processingSheet}
                              onClick={() => handleSheetDecision(reviewingSheet.id, 'REJECTED')}
                              className="flex-1 py-1.5 bg-white hover:bg-red-50 text-red-700 border border-red-200 font-bold text-[11px] rounded-lg cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                            >
                              <XCircle size={12} /> Reject
                            </button>
                          )}
                          {reviewingSheet.status !== 'VERIFIED' && (
                            <button
                              type="button"
                              disabled={processingSheet}
                              onClick={() => handleSheetDecision(reviewingSheet.id, 'VERIFIED')}
                              className="flex-[1.5] py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-[11px] rounded-lg border-0 cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                            >
                              <CheckCircle2 size={12} /> Verify &amp; Lock
                            </button>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* REGIONAL CERTIFICATION SIGN-OFF MODAL                                 */}
      {/* ===================================================================== */}
      {certifyingRegion && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award size={15} className="text-emerald-700" />
                <h2 className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Regional Sign-Off — {certifyingRegion.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCertifyingRegion(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 border-0 bg-transparent cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {/* Regional Readiness Summary */}
              <div className="grid grid-cols-3 divide-x divide-slate-100 bg-slate-50 border border-slate-200/80 rounded-xl text-center">
                <div className="py-2 px-1">
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Verified</p>
                  <p className="text-xs font-black text-slate-900 tabular-nums">
                    {certifyingRegion.verifiedCentres}/{certifyingRegion.totalCentres}
                  </p>
                </div>
                <div className="py-2 px-1">
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Valid Votes</p>
                  <p className="text-xs font-black text-slate-900 tabular-nums">
                    {certifyingRegion.validVotes.toLocaleString()}
                  </p>
                </div>
                <div className="py-2 px-1">
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Album Max</p>
                  <p className="text-xs font-black text-emerald-700 tabular-nums">
                    {certifyingRegion.maxVoters.toLocaleString()}
                  </p>
                </div>
              </div>

              {!certifyingRegion.isReadyToCertify && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-950 flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 text-amber-600 mt-0.5" />
                  <p className="leading-snug">
                    {certifyingRegion.flaggedCentres > 0
                      ? `${certifyingRegion.flaggedCentres} centre return(s) have unresolved over-voting or rejection flags.`
                      : `${certifyingRegion.totalCentres - certifyingRegion.verifiedCentres} of ${certifyingRegion.totalCentres} voting centre(s) must be verified before this region can be certified.`}
                  </p>
                </div>
              )}

              {certError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-[11px] font-bold text-red-700">
                  {certError}
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[10px] font-extrabold text-slate-600 uppercase tracking-wider">
                  Certification / Audit Notes
                </label>
                <textarea
                  rows={2}
                  value={regionNotes}
                  onChange={(e) => setRegionNotes(e.target.value)}
                  placeholder="Optional remarks for the official regional audit record..."
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-600/30 resize-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={submittingCert}
                  onClick={() => handleCertifyRegion(certifyingRegion, 'REJECTED')}
                  className="flex-1 py-2 bg-white hover:bg-red-50 text-red-700 border border-red-200 font-bold text-xs rounded-xl cursor-pointer disabled:opacity-40"
                >
                  Reject Region
                </button>
                <button
                  type="button"
                  disabled={submittingCert || !certifyingRegion.isReadyToCertify}
                  onClick={() => handleCertifyRegion(certifyingRegion, 'CERTIFIED')}
                  className="flex-[1.6] py-2 bg-emerald-800 hover:bg-emerald-900 text-white font-extrabold text-xs rounded-xl border-0 cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5"
                >
                  {submittingCert ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={13} />
                  )}
                  <span>Certify {certifyingRegion.code}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <PinkSheetImageLightbox
        images={reviewingSheet?.images || []}
        initialIndex={lightboxIndex}
        title={reviewingSheet ? `${reviewingSheet.stationName} (${reviewingSheet.stationCode})` : undefined}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
