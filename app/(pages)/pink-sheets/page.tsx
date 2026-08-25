'use client'
import React, { useState, useEffect } from 'react';
import {
  FileText, CheckCircle2, Clock, XCircle, AlertTriangle,
  Search, Filter, Plus, Eye, Download, ShieldCheck,
  RefreshCw, Loader2, Image as ImageIcon, Check, X,
  User, Lock, Sparkles, MapPin, Calculator, Key, History, Edit3, ArrowRight,
  Layers, LayoutGrid, Table, CheckSquare, Shield, HelpCircle, ExternalLink, ChevronRight
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { isSupervisorOrAbove, isAgentOrObserver, canApproveSubmission, ROLE_LABELS } from '../../../lib/rbac';
import CandidateAvatar from '../../../components/CandidateAvatar';

interface PinkSheetItem {
  id: string;
  stationCode: string;
  stationName: string;
  constituency: string;
  region: string;
  submittedById?: string;
  submittedBy: string;
  submittedAt: string;
  updatedAt?: string;
  totalCast: number;
  rejected: number;
  valid: number;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'FLAGGED';
  overVoting: boolean;
  images: string[];
  submissionMethod: string;
  votes: Record<string, number>;
  isRevised?: boolean;
  revisionReason?: string;
  revisionDate?: string;
  beforeVotes?: Record<string, number> | null;
  afterVotes?: Record<string, number> | null;
  auditHistory?: { id: string; user: string; action: string; actionLabel: string; reason?: string; time: string }[];
}

export default function PinkSheetsPage() {
  const { selectedEvent } = useEvent();
  const [pinkSheets, setPinkSheets] = useState<PinkSheetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Statement Detail Dossier Modal
  const [selectedSheet, setSelectedSheet] = useState<PinkSheetItem | null>(null);

  // Supervisor Audit Trail Modal state
  const [auditSheet, setAuditSheet] = useState<PinkSheetItem | null>(null);
  const [supervisorNotes, setSupervisorNotes] = useState<string>('');
  const [processingDecision, setProcessingDecision] = useState<boolean>(false);

  // User Session state
  const [userProfile, setUserProfile] = useState<{
    id: string;
    name: string;
    email: string;
    role: string;
    assignedStationCode?: string;
    assignedStationName?: string;
    assignedConstituencyName?: string;
    assignedRegionName?: string;
    registeredVoters?: number;
  } | null>(null);

  // Polling Centers list for selection
  const [allStations, setAllStations] = useState<any[]>([]);
  const [selectedStation, setSelectedStation] = useState<any | null>(null);
  const [stationSearch, setStationSearch] = useState<string>('');
  const [isStationDropdownOpen, setIsStationDropdownOpen] = useState<boolean>(false);

  // New submission / Revision modal
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [isRevisionMode, setIsRevisionMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadedImageUrl, setUploadedImageUrl] = useState('');

  // Structured Candidate Votes Map { [candidateCode]: votesNumber }
  const [candidateVotes, setCandidateVotes] = useState<Record<string, number>>({});
  const [rejectedVotes, setRejectedVotes] = useState<number>(0);
  const [agentPin, setAgentPin] = useState<string>('');
  const [revisionReason, setRevisionReason] = useState<string>('');
  const [selectedStationCode, setSelectedStationCode] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Deferred File upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const fetchPinkSheets = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const url = selectedEvent?.id ? `/api/pink-sheets?eventId=${selectedEvent.id}` : '/api/pink-sheets';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setPinkSheets(data || []);
        // Update selected sheet if open
        if (selectedSheet) {
          const updated = (data || []).find((p: PinkSheetItem) => p.id === selectedSheet.id);
          if (updated) setSelectedSheet(updated);
        }
      }
    } catch (err) {
      console.error('Error fetching pink sheets:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchProfileAndStations = async () => {
    try {
      const profRes = await fetch('/api/auth/profile');
      if (profRes.ok) {
        const profData = await profRes.json();
        setUserProfile(profData);
      }
      const stUrl = selectedEvent?.id ? `/api/setup/centers?eventId=${selectedEvent.id}` : '/api/setup/centers';
      const stRes = await fetch(stUrl);
      if (stRes.ok) {
        const stData = await stRes.json();
        setAllStations(stData || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchPinkSheets();
    fetchProfileAndStations();

    // Auto-poll pink sheets every 8 seconds
    const interval = setInterval(fetchPinkSheets, 8000);
    return () => clearInterval(interval);
  }, [selectedEvent?.id]);

  const candidates = selectedEvent.candidates || [];
  const isSupervisor = isSupervisorOrAbove(userProfile?.role);

  // Calculate totals dynamically
  const calculatedValidVotes = Object.values(candidateVotes).reduce((sum, v) => sum + (v || 0), 0);
  const calculatedTotalVotesCast = calculatedValidVotes + (rejectedVotes || 0);

  const filtered = pinkSheets.filter(ps => {
    const q = search.toLowerCase();
    const matchQ = ps.stationName.toLowerCase().includes(q) ||
      ps.stationCode.toLowerCase().includes(q) ||
      ps.constituency.toLowerCase().includes(q) ||
      ps.region.toLowerCase().includes(q) ||
      ps.submittedBy.toLowerCase().includes(q);

    const matchStatus = statusFilter === 'All' || ps.status === statusFilter;
    return matchQ && matchStatus;
  });

  const filteredStations = allStations.filter(s => {
    if (s.isExcluded) return false;
    const q = stationSearch.toLowerCase();
    return !q || s.name.toLowerCase().includes(q) ||
      s.code.toLowerCase().includes(q) ||
      (s.constituencyName && s.constituencyName.toLowerCase().includes(q)) ||
      (s.regionName && s.regionName.toLowerCase().includes(q));
  });

  function selectStation(st: any) {
    setSelectedStation(st);
    setSelectedStationCode(st.code);
    setIsStationDropdownOpen(false);
    setStationSearch('');
    setErrorMsg('');

    // Detect if Pink Sheet already exists for this station code
    const existing = pinkSheets.find(p => p.stationCode === st.code);
    if (existing) {
      setIsRevisionMode(true);
      setCandidateVotes(existing.votes || {});
      setRejectedVotes(existing.rejected || 0);
      setRevisionReason('');
    } else {
      setIsRevisionMode(false);
      setCandidateVotes({});
      setRejectedVotes(0);
      setRevisionReason('');
    }
  }

  // Overview Counts
  const totalCount = pinkSheets.length;
  const verifiedCount = pinkSheets.filter(p => p.status === 'VERIFIED').length;
  const pendingCount = pinkSheets.filter(p => p.status === 'PENDING').length;
  const flaggedCount = pinkSheets.filter(p => p.status === 'FLAGGED' || p.overVoting).length;

  function openSubmitModal() {
    setErrorMsg('');
    setAgentPin('');
    setRevisionReason('');
    setSelectedFile(null);
    setUploadedImageUrl('');
    setIsStationDropdownOpen(false);
    setStationSearch('');

    if (userProfile?.assignedStationCode) {
      const targetCode = userProfile.assignedStationCode;
      setSelectedStationCode(targetCode);
      const matched = allStations.find(s => s.code === targetCode) || {
        code: targetCode,
        name: userProfile.assignedStationName || 'Assigned Polling Station',
        constituencyName: userProfile.assignedConstituencyName || '',
        regionName: userProfile.assignedRegionName || '',
        registeredVoters: userProfile.registeredVoters || 0
      };
      setSelectedStation(matched);

      const existing = pinkSheets.find(p => p.stationCode === targetCode);
      if (existing) {
        setIsRevisionMode(true);
        setCandidateVotes(existing.votes || {});
        setRejectedVotes(existing.rejected || 0);
      } else {
        setIsRevisionMode(false);
        setCandidateVotes({});
        setRejectedVotes(0);
      }
    } else {
      // Super Admin or Supervisor without assigned station
      if (allStations.length > 0) {
        selectStation(allStations[0]);
      } else {
        setSelectedStation(null);
        setSelectedStationCode('');
        setIsRevisionMode(false);
        setCandidateVotes({});
        setRejectedVotes(0);
      }
    }

    setShowSubmitModal(true);
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setErrorMsg('');
    }
  }

  async function updateStatus(id: string, status: 'VERIFIED' | 'REJECTED', notes?: string) {
    setProcessingDecision(true);
    try {
      const res = await fetch('/api/pink-sheets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          status,
          supervisorNotes: notes || supervisorNotes,
          supervisorId: userProfile?.id,
        })
      });
      if (res.ok) {
        await fetchPinkSheets();
        if (selectedSheet?.id === id) {
          setSelectedSheet(p => p ? { ...p, status } : null);
        }
        if (auditSheet?.id === id) {
          setAuditSheet(null);
          setSupervisorNotes('');
        }
      } else {
        const errJson = await res.json();
        alert(errJson.error || 'Failed to update statement status');
      }
    } catch (err) {
      console.error(err);
      alert('Network or server error while updating status');
    } finally {
      setProcessingDecision(false);
    }
  }

  async function handleSubmitNew() {
    const effectiveStationCode = selectedStationCode || userProfile?.assignedStationCode || '';

    if (!effectiveStationCode) {
      setErrorMsg('Please select a polling station.');
      return;
    }

    const isSuperOrAdmin = isSupervisorOrAbove(userProfile?.role);

    if (!isSuperOrAdmin && (!agentPin || agentPin.length < 6)) {
      setErrorMsg('Please enter your 6-digit Event Security PIN');
      return;
    }

    if (isRevisionMode && (!revisionReason || !revisionReason.trim())) {
      setErrorMsg('A mandatory reason is required to revise existing results for this station.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      let finalImageUrl = uploadedImageUrl;

      // Deferred Upload: Only upload photo when user submits form
      if (selectedFile) {
        setUploadingImage(true);
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('folder', 'pink-sheets');
        const uploadRes = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });

        if (uploadRes.ok) {
          const uploadJson = await uploadRes.json();
          finalImageUrl = uploadJson.url;
        } else {
          setErrorMsg('Failed to upload pink sheet photo to database');
          setSubmitting(false);
          setUploadingImage(false);
          return;
        }
        setUploadingImage(false);
      }

      const res = await fetch('/api/pink-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: selectedEvent.id,
          stationCode: effectiveStationCode,
          submittedById: userProfile?.id,
          totalVotesCast: calculatedTotalVotesCast,
          rejectedVotes: rejectedVotes || 0,
          validVotes: calculatedValidVotes,
          votes: candidateVotes,
          agentPin: isSuperOrAdmin ? (agentPin || 'ADMIN_DIRECT_AUTH') : agentPin,
          revisionReason: isRevisionMode ? revisionReason.trim() : undefined,
          imageUrls: finalImageUrl ? [finalImageUrl] : [],
        })
      });

      if (res.ok) {
        await fetchPinkSheets();
        setShowSubmitModal(false);
      } else {
        const err = await res.json();
        setErrorMsg(err.error || 'Failed to submit statement of poll');
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Internal server error');
    } finally {
      setSubmitting(false);
      setUploadingImage(false);
    }
  }

  return (
    <div className="space-y-5 font-sans">
      {/* Page Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-base font-extrabold text-slate-800 leading-none flex items-center gap-2">
            <FileText size={17} className="text-slate-700" />
            Pink Sheets &amp; Polling Statements
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 font-medium">
            Live database repository for verified polling center statements, candidate vote shares &amp; supervisor audits
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchPinkSheets(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 shadow-2xs transition-colors cursor-pointer"
          >
            <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Syncing...' : 'Sync'}
          </button>
          <button
            onClick={openSubmitModal}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 shadow-2xs transition-colors cursor-pointer border-0"
          >
            <Plus size={12} /> Submit Pink Sheet
          </button>
        </div>
      </div>

      {/* Top Executive Overview Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setStatusFilter('All')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'All' ? 'bg-slate-900 text-white border-slate-800 shadow-sm' : 'bg-white border-slate-100 hover:border-slate-200 text-slate-800'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[10px] font-extrabold uppercase tracking-wider ${statusFilter === 'All' ? 'text-slate-300' : 'text-slate-400'}`}>Total Returns</span>
            <FileText size={13} className={statusFilter === 'All' ? 'text-emerald-400' : 'text-slate-400'} />
          </div>
          <p className="text-xl font-black mt-1">{totalCount}</p>
          <p className={`text-[9px] mt-0.5 font-medium ${statusFilter === 'All' ? 'text-slate-300' : 'text-slate-400'}`}>Polling station statements</p>
        </button>

        <button
          onClick={() => setStatusFilter('VERIFIED')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'VERIFIED' ? 'bg-emerald-500/10 border-emerald-300 ring-2 ring-emerald-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-emerald-700 uppercase tracking-wider">Verified</span>
            <CheckCircle2 size={13} className="text-emerald-600" />
          </div>
          <p className="text-xl font-black text-emerald-900 mt-1">{verifiedCount}</p>
          <p className="text-[9px] text-slate-400 mt-0.5 font-medium">Supervisor certified</p>
        </button>

        <button
          onClick={() => setStatusFilter('PENDING')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'PENDING' ? 'bg-amber-500/10 border-amber-300 ring-2 ring-amber-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-amber-700 uppercase tracking-wider">Pending Review</span>
            <Clock size={13} className="text-amber-600" />
          </div>
          <p className="text-xl font-black text-amber-900 mt-1">{pendingCount}</p>
          <p className="text-[9px] text-slate-400 mt-0.5 font-medium">Awaiting decision</p>
        </button>

        <button
          onClick={() => setStatusFilter('FLAGGED')}
          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
            statusFilter === 'FLAGGED' ? 'bg-red-500/10 border-red-300 ring-2 ring-red-400/20' : 'bg-white border-slate-100 hover:border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-red-700 uppercase tracking-wider">Integrity Flags</span>
            <AlertTriangle size={13} className="text-red-600" />
          </div>
          <p className="text-xl font-black text-red-900 mt-1">{flaggedCount}</p>
          <p className="text-[9px] text-slate-400 mt-0.5 font-medium">Over-voting / Discrepancy</p>
        </button>
      </div>

      {/* Filter and View Mode Switcher */}
      <div className="flex items-center justify-between gap-3 bg-white p-3 border border-slate-100 rounded-xl shadow-2xs flex-wrap">
        <div className="relative flex-1 min-w-[240px]">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by station name, station code, constituency, or agent…"
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>

        <div className="flex items-center gap-2">
          {/* Status Tabs */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {(['All', 'PENDING', 'VERIFIED', 'REJECTED'] as const).map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 text-[10px] font-extrabold rounded-md transition-all cursor-pointer border-0 ${
                  statusFilter === s ? 'bg-white text-slate-800 shadow-2xs' : 'bg-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                {s === 'All' ? 'All Statements' : s}
              </button>
            ))}
          </div>

          {/* View Toggle */}
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              onClick={() => setViewMode('grid')}
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${viewMode === 'grid' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
              title="Card Grid View"
            >
              <LayoutGrid size={12} /> Cards
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${viewMode === 'table' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-500 hover:text-slate-700'}`}
              title="Compact Table Ledger View"
            >
              <Table size={12} /> Table
            </button>
          </div>
        </div>
      </div>

      {/* DETAILED STATEMENT DOSSIER MODAL */}
      {selectedSheet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-slate-800 text-emerald-400">
                  <FileText size={16} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-black text-white">{selectedSheet.stationName}</p>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {selectedSheet.stationCode}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {selectedSheet.constituency} Constituency · {selectedSheet.region} Region
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedSheet(null)}
                className="text-slate-400 hover:text-white bg-transparent border-0 cursor-pointer p-1"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-[11px]">
              {/* Status and Provenance Strip */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
                    {selectedSheet.submittedBy.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-extrabold text-slate-800">{selectedSheet.submittedBy}</p>
                    <p className="text-[9px] text-slate-400">Submitted at {new Date(selectedSheet.submittedAt).toLocaleString()}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border ${
                    selectedSheet.status === 'VERIFIED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                    selectedSheet.status === 'REJECTED' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}>
                    {selectedSheet.status}
                  </span>
                  {selectedSheet.isRevised && (
                    <span className="text-[9px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 px-2 py-1 rounded-md">
                      REVISED STATEMENT
                    </span>
                  )}
                </div>
              </div>

              {/* Overvoting Anomaly Warning */}
              {selectedSheet.overVoting && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-900 rounded-xl flex items-start gap-2 text-[11px]">
                  <AlertTriangle size={15} className="text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold text-red-950">Over-voting Flag Detected</p>
                    <p className="text-[10px] text-red-800 mt-0.5">
                      Total votes cast (<strong>{selectedSheet.totalCast.toLocaleString()}</strong>) exceeds registered voter parameters. This station requires supervisory verification.
                    </p>
                  </div>
                </div>
              )}

              {/* Candidate Votes Breakdown Matrix */}
              <div>
                <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                  <Calculator size={11} /> Official Candidate Vote Shares
                </p>
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 border-b border-slate-100 text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">
                      <tr>
                        <th className="px-3 py-2">Candidate</th>
                        <th className="px-3 py-2 text-right">Votes Counted</th>
                        <th className="px-3 py-2 text-right">Share (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {candidates.map(c => {
                        const count = selectedSheet.votes?.[c.code] || 0;
                        const pct = selectedSheet.valid > 0 ? ((count / selectedSheet.valid) * 100).toFixed(1) : '0.0';
                        return (
                          <tr key={c.id} className="hover:bg-slate-50/60">
                            <td className="px-3 py-2 font-bold text-slate-700 flex items-center gap-2">
                              <CandidateAvatar candidate={c} size="xs" />
                              <span>{c.name} ({c.code})</span>
                            </td>
                            <td className="px-3 py-2 text-right font-extrabold text-slate-800">{count.toLocaleString()}</td>
                            <td className="px-3 py-2 text-right font-black" style={{ color: c.colorHex }}>{pct}%</td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-50/90 font-extrabold border-t border-slate-200">
                        <td className="px-3 py-2 text-slate-800">Total Valid Votes</td>
                        <td className="px-3 py-2 text-right text-emerald-800">{selectedSheet.valid.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right text-emerald-800">100.0%</td>
                      </tr>
                      <tr className="bg-slate-50/40 text-slate-500">
                        <td className="px-3 py-1.5">Rejected Ballots</td>
                        <td className="px-3 py-1.5 text-right font-bold text-red-600">{selectedSheet.rejected.toLocaleString()}</td>
                        <td className="px-3 py-1.5 text-right font-mono">—</td>
                      </tr>
                      <tr className="bg-slate-100 font-black text-slate-900 border-t border-slate-200">
                        <td className="px-3 py-2">Total Votes Cast</td>
                        <td className="px-3 py-2 text-right">{selectedSheet.totalCast.toLocaleString()}</td>
                        <td className="px-3 py-2 text-right font-mono">—</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Photo Evidence Section */}
              {selectedSheet.images && selectedSheet.images.length > 0 && (
                <div>
                  <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                    <ImageIcon size={11} /> Attached Physical Pink Sheet Photo ({selectedSheet.images.length})
                  </p>
                  <div className="flex items-center gap-2 overflow-x-auto py-1">
                    {selectedSheet.images.map((img, idx) => (
                      <a key={idx} href={img} target="_blank" rel="noreferrer" className="relative group shrink-0 border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                        <img src={img} alt={`Statement Evidence ${idx + 1}`} className="w-36 h-24 object-cover" />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-bold">
                          View Full Image <ExternalLink size={10} className="ml-1" />
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Supervisor Governance Action Card in Dossier */}
              {isSupervisor && (
                <div className="p-3.5 bg-slate-900 rounded-xl text-white space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-slate-200">
                      <ShieldCheck size={14} className="text-emerald-400" />
                      Supervisor Statement Governance Decision
                    </p>
                    <span className="text-[9px] text-emerald-400 font-bold bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-800">
                      Authorized: {userProfile?.name}
                    </span>
                  </div>

                  {(() => {
                    const approvalCheck = canApproveSubmission(userProfile, selectedSheet);
                    if (!approvalCheck.allowed) {
                      return (
                        <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-300 text-[10px] flex items-center gap-2">
                          <AlertTriangle size={13} className="shrink-0 text-amber-400" />
                          <span>{approvalCheck.reason}</span>
                        </div>
                      );
                    }

                    if (selectedSheet.status === 'VERIFIED') {
                      return (
                        <div className="flex items-center justify-between bg-slate-800/80 p-2.5 rounded-xl border border-emerald-500/30">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                            <div>
                              <p className="font-extrabold text-emerald-300 text-xs">Statement is Formally Verified &amp; Certified</p>
                              <p className="text-[9px] text-slate-400">All candidate vote counts are confirmed and locked into collation.</p>
                            </div>
                          </div>
                          <button
                            onClick={() => updateStatus(selectedSheet.id, 'REJECTED')}
                            disabled={processingDecision}
                            className="px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/40 text-[10px] font-extrabold rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <XCircle size={11} /> Revoke &amp; Reject
                          </button>
                        </div>
                      );
                    }

                    if (selectedSheet.status === 'REJECTED') {
                      return (
                        <div className="flex items-center justify-between bg-slate-800/80 p-2.5 rounded-xl border border-red-500/30">
                          <div className="flex items-center gap-2">
                            <XCircle size={16} className="text-red-400 shrink-0" />
                            <div>
                              <p className="font-extrabold text-red-300 text-xs">Statement is Rejected &amp; Excluded</p>
                              <p className="text-[9px] text-slate-400">This return is excluded from regional totals.</p>
                            </div>
                          </div>
                          <button
                            onClick={() => updateStatus(selectedSheet.id, 'VERIFIED')}
                            disabled={processingDecision}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-extrabold rounded-lg transition-colors cursor-pointer flex items-center gap-1 border-0"
                          >
                            <CheckCircle2 size={11} /> Overturn &amp; Verify
                          </button>
                        </div>
                      );
                    }

                    // PENDING state
                    return (
                      <div className="flex gap-2">
                        <button
                          onClick={() => updateStatus(selectedSheet.id, 'REJECTED')}
                          disabled={processingDecision}
                          className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs rounded-lg transition-colors border-0 cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                        >
                          <XCircle size={13} /> Reject Statement
                        </button>
                        <button
                          onClick={() => updateStatus(selectedSheet.id, 'VERIFIED')}
                          disabled={processingDecision}
                          className="flex-[1.5] py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-lg transition-colors border-0 cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                        >
                          <CheckCircle2 size={13} /> Verify &amp; Certify Statement
                        </button>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-between items-center">
              {selectedSheet.isRevised && (
                <button
                  onClick={() => {
                    const s = selectedSheet;
                    setSelectedSheet(null);
                    setAuditSheet(s);
                  }}
                  className="px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-extrabold text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                >
                  <History size={12} /> View Revision Diff &amp; Audit Trail
                </button>
              )}
              <div className="ml-auto">
                <button
                  onClick={() => setSelectedSheet(null)}
                  className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-lg transition-colors border-0 cursor-pointer"
                >
                  Close Dossier
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUPERVISOR AUDIT TRAIL COMPARISON MODAL */}
      {auditSheet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/80">
              <div>
                <p className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                  <ShieldCheck size={16} className="text-emerald-600" />
                  Supervisor Result Revision Audit Comparison
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Station: <strong>{auditSheet.stationName}</strong> ({auditSheet.stationCode}) · {auditSheet.constituency}
                </p>
              </div>
              <button onClick={() => setAuditSheet(null)} className="p-1 rounded-lg text-slate-400 hover:text-slate-600 border-0 bg-transparent cursor-pointer">
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto pr-1">
              {/* Revision Header Banner */}
              <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-900 flex items-center gap-1">
                    <History size={12} className="text-amber-600" /> Correction Audit Trail
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">{auditSheet.revisionDate || auditSheet.updatedAt}</span>
                </div>
                <p className="text-xs font-bold text-slate-800">
                  Mandatory Agent Revision Reason:
                </p>
                <p className="text-[11px] text-slate-700 bg-white p-2 rounded-lg border border-amber-200/60 font-medium">
                  "{auditSheet.revisionReason || 'Result counts updated following official recount at polling station.'}"
                </p>
                <p className="text-[10px] text-slate-500">
                  Submitted by Agent: <strong>{auditSheet.submittedBy}</strong>
                </p>
              </div>

              {/* Side-by-Side Results Comparison Table */}
              <div>
                <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                  <Layers size={12} /> Vote Tally Comparison (Before vs After)
                </p>

                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="bg-slate-100/80 border-b border-slate-200 text-[9px] font-extrabold text-slate-500 uppercase tracking-wider">
                        <th className="px-3 py-2">Candidate</th>
                        <th className="px-3 py-2 text-center bg-slate-200/50">Previous Votes (Before)</th>
                        <th className="px-3 py-2 text-center bg-emerald-50/60">Updated Votes (After)</th>
                        <th className="px-3 py-2 text-center">Vote Difference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {candidates.map(c => {
                        const prev = auditSheet.beforeVotes?.[c.code] ?? 0;
                        const curr = auditSheet.votes?.[c.code] ?? auditSheet.afterVotes?.[c.code] ?? 0;
                        const diff = curr - prev;

                        return (
                          <tr key={c.id} className="hover:bg-slate-50/60 transition-colors">
                            <td className="px-3 py-2 font-bold text-slate-700 flex items-center gap-2">
                              <CandidateAvatar candidate={c} size="xs" />
                              <div>
                                <span>{c.name}</span>
                                <span className="block text-[9px] font-mono text-slate-400">({c.code})</span>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-center font-extrabold text-slate-600 bg-slate-50/50">
                              {prev.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-center font-extrabold text-emerald-700 bg-emerald-50/30">
                              {curr.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-center font-black">
                              {diff > 0 ? (
                                <span className="text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">+{diff}</span>
                              ) : diff < 0 ? (
                                <span className="text-red-600 bg-red-50 px-2 py-0.5 rounded-md border border-red-200">{diff}</span>
                              ) : (
                                <span className="text-slate-400 font-normal">0 (No change)</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {/* Summary Totals Row */}
                      <tr className="bg-slate-100/90 font-extrabold border-t-2 border-slate-200 text-xs">
                        <td className="px-3 py-2.5 text-slate-800">Total Valid Votes</td>
                        <td className="px-3 py-2.5 text-center text-slate-700">
                          {Object.values(auditSheet.beforeVotes || {}).reduce((a, b) => a + b, 0).toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-center text-emerald-800">
                          {auditSheet.valid.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-700">
                          {(auditSheet.valid - Object.values(auditSheet.beforeVotes || {}).reduce((a, b) => a + b, 0)).toLocaleString()}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Photo Evidence Section */}
              {auditSheet.images && auditSheet.images.length > 0 && (
                <div>
                  <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                    <ImageIcon size={11} /> Attached Statement Document Photos ({auditSheet.images.length})
                  </p>
                  <div className="flex items-center gap-2 overflow-x-auto py-1">
                    {auditSheet.images.map((img, idx) => (
                      <a key={idx} href={img} target="_blank" rel="noreferrer" className="relative group shrink-0 border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                        <img src={img} alt={`Evidence ${idx + 1}`} className="w-24 h-16 object-cover" />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[9px] font-bold">
                          View Full
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Supervisor Notes & Decision Input */}
              {(() => {
                const approvalCheck = canApproveSubmission(userProfile, auditSheet);
                if (!approvalCheck.allowed) {
                  return (
                    <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-amber-950 text-xs space-y-1">
                      <div className="flex items-center gap-1.5 font-extrabold text-amber-900">
                        <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                        <span>Approval Authority Notice</span>
                      </div>
                      <p className="text-[11px] text-amber-800 leading-snug">
                        {approvalCheck.reason}
                      </p>
                    </div>
                  );
                }

                if (auditSheet.status === 'VERIFIED') {
                  return (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-950 text-xs flex items-center gap-2">
                      <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                      <div>
                        <p className="font-extrabold">Revision Already Verified &amp; Approved</p>
                        <p className="text-[10px] text-emerald-700">This statement is certified in regional totals.</p>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                    <label className="block text-[10px] font-extrabold text-slate-700 uppercase tracking-wider">
                      Supervisor Decision Notes / Directives
                    </label>
                    <textarea
                      rows={2}
                      value={supervisorNotes}
                      onChange={e => setSupervisorNotes(e.target.value)}
                      placeholder="Enter supervisory notes for certifying or rejecting this result revision..."
                      className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-medium"
                    />
                  </div>
                );
              })()}
            </div>

            {/* Supervisor Action Decision Buttons */}
            <div className="flex items-center gap-2 p-4 border-t border-slate-100 bg-slate-50/70">
              {(() => {
                const approvalCheck = canApproveSubmission(userProfile, auditSheet);
                if (!approvalCheck.allowed || auditSheet.status === 'VERIFIED') {
                  return (
                    <div className="w-full flex justify-end">
                      <button
                        onClick={() => setAuditSheet(null)}
                        className="px-4 py-2 bg-slate-900 text-white font-bold text-xs rounded-xl hover:bg-slate-800 transition-colors border-0 cursor-pointer"
                      >
                        Close View
                      </button>
                    </div>
                  );
                }
                return (
                  <>
                    <button
                      onClick={() => updateStatus(auditSheet.id, 'REJECTED')}
                      disabled={processingDecision}
                      className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs rounded-xl shadow-2xs transition-colors border-0 cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                    >
                      <XCircle size={13} /> Deny &amp; Reject Revision
                    </button>
                    <button
                      onClick={() => updateStatus(auditSheet.id, 'VERIFIED')}
                      disabled={processingDecision}
                      className="flex-[1.5] py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs rounded-xl shadow-2xs transition-colors border-0 cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                    >
                      <CheckCircle2 size={13} /> Approve &amp; Certify Revision
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* SUBMIT / REVISE STATEMENT MODAL */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <p className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                  {isRevisionMode ? (
                    <>
                      <Edit3 size={15} className="text-amber-600" />
                      Revise Statement of Poll
                    </>
                  ) : (
                    'Submit Statement of Poll'
                  )}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">{selectedEvent.name}</p>
              </div>
              <button onClick={() => setShowSubmitModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-600 border-0 bg-transparent cursor-pointer">
                <X size={15} />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold rounded-xl flex items-center gap-1.5">
                  <AlertTriangle size={13} className="shrink-0 text-red-500" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Revision / Duplicate Warning Banner */}
              {isRevisionMode && (
                <div className="p-3 bg-amber-50/80 border border-amber-200 text-amber-900 rounded-xl text-[11px] space-y-1">
                  <div className="flex items-center gap-1.5 font-extrabold text-amber-950">
                    <History size={13} className="text-amber-600 shrink-0" />
                    <span>Existing Submission Detected (Revision Mode)</span>
                  </div>
                  <p className="text-[10px] text-amber-800 leading-snug">
                    A result sheet already exists for this station. Modifying will update the records and log a mandatory correction audit trail.
                  </p>
                </div>
              )}

              {/* Logged in Agent Session Banner */}
              <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs shrink-0">
                    {userProfile?.name?.slice(0, 2).toUpperCase() || 'AG'}
                  </div>
                  <div>
                    <p className="font-extrabold text-slate-800 text-xs">{userProfile?.name || 'Authenticated Agent'}</p>
                    <p className="text-[10px] text-slate-400 font-medium">{ROLE_LABELS[userProfile?.role || ''] || userProfile?.role} · Active Session</p>
                  </div>
                </div>
                {userProfile?.assignedStationCode && (
                  <span className="text-[9px] font-mono font-black bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-md">
                    {userProfile.assignedStationCode}
                  </span>
                )}
              </div>

              {/* Center Allocation / Searchable Selector */}
              {userProfile?.assignedStationCode ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Assigned Polling Station</span>
                  <p className="font-extrabold text-slate-800 text-xs">{userProfile.assignedStationName || 'Station Center'} ({userProfile.assignedStationCode})</p>
                  <p className="text-[10px] text-slate-500 font-medium">
                    Constituency: <strong>{userProfile.assignedConstituencyName || 'N/A'}</strong> · Region: <strong>{userProfile.assignedRegionName || 'N/A'}</strong>
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-[10px] font-extrabold text-slate-600 uppercase tracking-wider">
                    Select Target Polling Station *
                  </label>

                  {/* Selected Station Display Box */}
                  {selectedStation ? (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[9px] font-black bg-slate-900 text-white px-1.5 py-0.2 rounded">
                            {selectedStation.code}
                          </span>
                          <p className="text-xs font-black text-slate-800 truncate">{selectedStation.name}</p>
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {selectedStation.constituencyName} · {selectedStation.regionName} · Registered Voters: <strong>{selectedStation.registeredVoters?.toLocaleString() || 0}</strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsStationDropdownOpen(!isStationDropdownOpen)}
                        className="px-2.5 py-1 text-[10px] font-extrabold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
                      >
                        {isStationDropdownOpen ? 'Close' : 'Change Center'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsStationDropdownOpen(true)}
                      className="w-full p-2.5 bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 rounded-xl text-xs font-bold text-slate-600 text-left cursor-pointer transition-colors flex items-center justify-between"
                    >
                      <span>Click to choose a polling station...</span>
                      <ChevronRight size={14} className="text-slate-400" />
                    </button>
                  )}

                  {/* Dropdown Combobox Search & List */}
                  {isStationDropdownOpen && (
                    <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-2 space-y-2 max-h-56 overflow-hidden flex flex-col animate-in fade-in">
                      <div className="relative">
                        <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={stationSearch}
                          onChange={e => setStationSearch(e.target.value)}
                          placeholder="Search center name, code, constituency, region..."
                          className="w-full pl-7 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                          autoFocus
                        />
                      </div>
                      <div className="overflow-y-auto space-y-1 max-h-40 divide-y divide-slate-100">
                        {filteredStations.length > 0 ? (
                          filteredStations.map(st => {
                            const isSelected = selectedStation?.code === st.code;
                            const hasReturn = pinkSheets.some(p => p.stationCode === st.code);
                            return (
                              <button
                                key={st.id || st.code}
                                type="button"
                                onClick={() => selectStation(st)}
                                className={`w-full text-left p-2 rounded-lg transition-all flex items-center justify-between gap-2 cursor-pointer border-0 ${
                                  isSelected ? 'bg-emerald-50 text-emerald-900' : 'bg-transparent text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-[9px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded">
                                      {st.code}
                                    </span>
                                    <p className="text-xs font-bold truncate text-slate-800">{st.name}</p>
                                  </div>
                                  <p className="text-[10px] text-slate-400 mt-0.5">
                                    {st.constituencyName} · {st.regionName} · Voters: {st.registeredVoters?.toLocaleString() || 0}
                                  </p>
                                </div>
                                <div className="shrink-0 flex items-center gap-1">
                                  {hasReturn && (
                                    <span className="text-[8px] font-extrabold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                      Has Return
                                    </span>
                                  )}
                                  {isSelected && <Check size={14} className="text-emerald-600" />}
                                </div>
                              </button>
                            );
                          })
                        ) : (
                          <p className="text-center py-4 text-slate-400 text-[10px] italic">No matching polling stations found.</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Over-Voting Warning Banner */}
              {(() => {
                const effectiveRegisteredVoters = selectedStation?.registeredVoters || userProfile?.registeredVoters || 0;
                if (effectiveRegisteredVoters > 0 && calculatedTotalVotesCast > effectiveRegisteredVoters) {
                  return (
                    <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold rounded-xl flex items-start gap-2 animate-in fade-in">
                      <AlertTriangle size={15} className="shrink-0 text-amber-600 mt-0.5" />
                      <div>
                        <p className="font-extrabold text-amber-950">Center Parameter Integrity Warning</p>
                        <p className="text-[10px] text-amber-800 mt-0.5 leading-snug">
                          Total votes cast (<strong>{calculatedTotalVotesCast.toLocaleString()}</strong>) exceeds registered voters limit (<strong>{effectiveRegisteredVoters.toLocaleString()}</strong>) for {selectedStation?.name || 'this station'}. An over-voting incident will be flagged automatically.
                        </p>
                      </div>
                    </div>
                  );
                }
                return null;
              })()}

              {/* Contesting Candidates Votes Section */}
              <div>
                <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                  <Calculator size={11} /> Candidate Votes Recorded
                </p>
                {candidates.length > 0 ? (
                  <div className="space-y-2">
                    {candidates.map(c => (
                      <div key={c.id} className="flex items-center justify-between p-2.5 bg-slate-50/70 border border-slate-200/80 rounded-xl">
                        <div className="flex items-center gap-2.5">
                          <CandidateAvatar candidate={c} size="sm" />
                          <div>
                            <p className="text-[11px] font-bold text-slate-800">{c.name}</p>
                            <p className="text-[9px] text-slate-400 font-mono">Code: {c.code} · {c.currentRole || 'Candidate'}</p>
                          </div>
                        </div>
                        <input
                          type="number"
                          min="0"
                          value={candidateVotes[c.code] ?? ''}
                          onChange={e => {
                            const val = parseInt(e.target.value) || 0;
                            setCandidateVotes({ ...candidateVotes, [c.code]: val });
                          }}
                          placeholder="0"
                          className="w-24 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-right font-extrabold text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-400 italic">No candidates linked to active event.</p>
                )}
              </div>

              {/* Rejected and Total Ballots */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <div>
                  <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
                    Rejected Ballots
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={rejectedVotes || ''}
                    onChange={e => setRejectedVotes(parseInt(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
                  />
                </div>
                <div className="flex flex-col justify-center">
                  <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Total Votes Cast</span>
                  <p className="text-base font-black text-slate-800 mt-0.5">{calculatedTotalVotesCast.toLocaleString()} votes</p>
                </div>
              </div>

              {/* Mandatory Revision Reason if Editing Existing */}
              {isRevisionMode && (
                <div className="space-y-1">
                  <label className="block text-[10px] font-extrabold text-amber-900 uppercase tracking-wider">
                    Mandatory Revision Reason *
                  </label>
                  <textarea
                    rows={2}
                    value={revisionReason}
                    onChange={e => setRevisionReason(e.target.value)}
                    placeholder="State reason (e.g., Recount conducted by EC polling team due to vote tally discrepancy)"
                    className="w-full p-2 bg-white border border-amber-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 font-medium"
                    required
                  />
                </div>
              )}

              {/* Image Upload */}
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
                  Attach Pink Sheet / Evidence Photo {isRevisionMode ? '(Optional for Revision)' : '(Optional)'}
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="w-full text-[11px] text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
                />
                {selectedFile && !uploadingImage && (
                  <p className="text-[10px] text-emerald-600 font-bold mt-1 flex items-center gap-1">
                    <CheckCircle2 size={11} /> Selected: {selectedFile.name} (Will upload upon clicking submit)
                  </p>
                )}
                {uploadingImage && (
                  <p className="text-[10px] text-blue-600 font-bold mt-1 flex items-center gap-1 animate-pulse">
                    <Loader2 size={11} className="animate-spin" /> Uploading photo to database...
                  </p>
                )}
              </div>

              {/* Security Authorization: Super Admin Bypass vs Agent PIN */}
              {isSupervisor ? (
                <div className="bg-emerald-50/80 border border-emerald-300 p-3 rounded-xl flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
                    <div>
                      <p className="text-xs font-black text-emerald-950">Administrative Direct Authorization</p>
                      <p className="text-[10px] text-emerald-800 font-medium">Authorized as {ROLE_LABELS[userProfile?.role || ''] || userProfile?.role} — Field Agent PIN requirement bypassed.</p>
                    </div>
                  </div>
                  <span className="text-[9px] font-black uppercase bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded shrink-0">
                    Super Admin Bypass
                  </span>
                </div>
              ) : (
                <div className="bg-emerald-50/70 border border-emerald-200 p-3 rounded-xl space-y-1.5">
                  <label className="block text-[10px] font-extrabold text-emerald-900 uppercase tracking-wider flex items-center gap-1">
                    <Key size={11} className="text-emerald-700" />
                    Agent 6-Digit Event Security PIN Authorization *
                  </label>
                  <input
                    type="password"
                    maxLength={6}
                    value={agentPin}
                    onChange={e => setAgentPin(e.target.value)}
                    placeholder="000000"
                    className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-center font-mono font-black tracking-widest text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                    required
                  />
                </div>
              )}
            </div>

            <div className="flex gap-2 p-4 border-t border-slate-100 bg-slate-50/50">
              <button onClick={() => setShowSubmitModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[11px] rounded-lg border-0 cursor-pointer">Cancel</button>
              <button
                onClick={handleSubmitNew}
                disabled={submitting || uploadingImage || !selectedStationCode || (!isSupervisor && agentPin.length < 6) || (isRevisionMode && !revisionReason.trim())}
                className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[11px] rounded-lg disabled:opacity-40 hover:bg-slate-800 transition-colors border-0 cursor-pointer flex items-center justify-center gap-1.5"
              >
                {submitting ? (
                  <>
                    <Loader2 size={12} className="animate-spin" /> {isRevisionMode ? 'Updating Result & Audit Log...' : 'Verifying & Saving Statement...'}
                  </>
                ) : (
                  isRevisionMode ? 'Authorize Result Revision' : 'Authorize & Submit Statement'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN VIEW: CARDS GRID OR TABLE LEDGER */}
      {loading ? (
        <div className="flex justify-center items-center py-16 text-slate-400 text-xs gap-2">
          <Loader2 size={18} className="animate-spin" /> Loading Database Pink Sheets...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-100 rounded-xl p-12 text-center text-slate-400 text-xs italic">
          No statement returns found matching your query.
        </div>
      ) : viewMode === 'grid' ? (
        /* CREATIVE CARD GRID VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(ps => {
            const approvalCheck = canApproveSubmission(userProfile, ps);
            return (
              <div
                key={ps.id}
                className="bg-white border border-slate-100 rounded-2xl p-4 shadow-2xs hover:shadow-sm hover:border-slate-200 transition-all flex flex-col justify-between space-y-3 relative group"
              >
                <div>
                  {/* Top Badges Strip */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-mono text-[9px] font-black px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                      {ps.stationCode}
                    </span>
                    <div className="flex items-center gap-1">
                      {ps.isRevised && (
                        <span className="text-[8px] font-extrabold bg-amber-100 text-amber-900 border border-amber-200 px-1.5 py-0.2 rounded">
                          REVISED
                        </span>
                      )}
                      <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full border ${
                        ps.status === 'VERIFIED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        ps.status === 'REJECTED' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}>
                        {ps.status}
                      </span>
                    </div>
                  </div>

                  {/* Station Title and Constituency */}
                  <h3 className="text-xs font-black text-slate-800 leading-snug line-clamp-1">{ps.stationName}</h3>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {ps.constituency} · {ps.region}
                  </p>

                  {/* Candidate Mini Share Breakdown with Photos */}
                  {candidates.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5 mt-3 pt-2.5 border-t border-slate-100">
                      {candidates.map(c => {
                        const count = ps.votes?.[c.code] || 0;
                        const pct = ps.valid > 0 ? ((count / ps.valid) * 100).toFixed(1) : '0.0';
                        return (
                          <div key={c.id} className="flex items-center justify-between p-1.5 rounded-lg bg-slate-50 border border-slate-100 text-[10px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <CandidateAvatar candidate={c} size="xs" />
                              <span className="font-bold text-slate-700 truncate">{c.shortName}</span>
                            </div>
                            <span className="font-extrabold text-slate-900 shrink-0 ml-1">{count.toLocaleString()}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Summary Totals Strip */}
                  <div className="flex items-center justify-between text-[10px] bg-slate-50/80 px-2.5 py-1.5 rounded-xl border border-slate-100 mt-2.5">
                    <span className="text-slate-500 font-medium">Valid: <strong className="text-emerald-700">{ps.valid.toLocaleString()}</strong></span>
                    <span className="text-slate-500 font-medium">Rej: <strong className="text-red-600">{ps.rejected}</strong></span>
                    <span className="text-slate-700 font-black">Cast: {ps.totalCast.toLocaleString()}</span>
                  </div>
                </div>

                {/* Submitter & Footer */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between text-[9px] text-slate-400">
                    <span>By: <strong className="text-slate-600">{ps.submittedBy}</strong></span>
                    <span>{new Date(ps.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>

                  {/* Actions & Inspection Bar */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      onClick={() => setSelectedSheet(ps)}
                      className="flex-1 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] rounded-lg transition-colors border-0 cursor-pointer flex items-center justify-center gap-1"
                    >
                      <Eye size={11} /> Inspect Dossier
                    </button>

                    {/* Show Supervisor Actions ONLY if user is Supervisor/Admin */}
                    {isSupervisor && (
                      <>
                        {ps.isRevised && (
                          <button
                            onClick={() => setAuditSheet(ps)}
                            className="px-2 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-extrabold text-[10px] rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                            title="Audit Revision Diff"
                          >
                            <History size={11} />
                          </button>
                        )}
                        {ps.status === 'PENDING' && approvalCheck.allowed && (
                          <button
                            onClick={() => updateStatus(ps.id, 'VERIFIED')}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] rounded-lg transition-colors border-0 cursor-pointer flex items-center gap-1"
                            title="Approve & Certify Statement"
                          >
                            <Check size={11} /> Approve
                          </button>
                        )}
                        {ps.status === 'VERIFIED' && (
                          <span className="px-2 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-extrabold rounded-md flex items-center gap-1">
                            <CheckCircle2 size={10} /> Certified
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* COMPACT LEDGER TABLE VIEW */
        <div className="bg-white border border-slate-100 rounded-xl shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[9px] font-extrabold text-slate-400 uppercase tracking-widest">
                  <th className="px-4 py-3">Polling Station</th>
                  <th className="px-4 py-3">Constituency / Region</th>
                  <th className="px-4 py-3">Candidate Breakdown</th>
                  <th className="px-4 py-3">Votes (Cast / Rej / Valid)</th>
                  <th className="px-4 py-3">Submitted By</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Evidence</th>
                  {/* ACTIONS COLUMN HEADER ONLY SHOWN IF SUPERVISOR */}
                  {isSupervisor && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 text-[11px]">
                {filtered.map(ps => {
                  const approvalCheck = canApproveSubmission(userProfile, ps);
                  return (
                    <tr
                      key={ps.id}
                      onClick={() => setSelectedSheet(ps)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                    >
                      <td className="px-4 py-3 font-bold text-slate-800">
                        {ps.stationName}
                        <span className="block text-[9px] font-mono text-slate-400">{ps.stationCode}</span>
                      </td>

                      <td className="px-4 py-3 text-slate-600">
                        {ps.constituency}
                        <span className="block text-[9px] text-slate-400">{ps.region}</span>
                      </td>

                      {/* Candidate Mini Share */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {candidates.map(c => (
                            <div key={c.id} className="flex items-center gap-1 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-100 text-[10px]">
                              <CandidateAvatar candidate={c} size="xs" />
                              <span className="font-extrabold text-slate-700">{ps.votes?.[c.code] || 0}</span>
                            </div>
                          ))}
                        </div>
                      </td>

                      <td className="px-4 py-3 font-bold text-slate-800">
                        <span>{ps.totalCast.toLocaleString()}</span>
                        <span className="text-[9px] font-normal text-slate-400 block">
                          Rej: {ps.rejected} · Valid: {ps.valid.toLocaleString()}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-slate-600">
                        {ps.submittedBy}
                        <span className="block text-[9px] text-slate-400">
                          {new Date(ps.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </td>

                      <td className="px-4 py-3 space-y-1">
                        <span className={`inline-block px-2 py-0.5 text-[9px] font-extrabold rounded-full border ${
                          ps.status === 'VERIFIED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                          ps.status === 'REJECTED' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          {ps.status}
                        </span>
                        {ps.isRevised && (
                          <span className="block text-[8px] font-extrabold text-amber-800 bg-amber-100 px-1.5 py-0.2 rounded border border-amber-300">
                            REVISED
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {ps.images && ps.images.length > 0 ? (
                          <span className="text-[10px] text-blue-600 font-bold flex items-center gap-1">
                            <ImageIcon size={11} /> Photo ({ps.images.length})
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">None</span>
                        )}
                      </td>

                      {/* ACTIONS COLUMN CELLS ONLY SHOWN IF SUPERVISOR */}
                      {isSupervisor && (
                        <td className="px-4 py-3 text-right" onClick={e => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            {ps.isRevised && (
                              <button
                                onClick={() => setAuditSheet(ps)}
                                className="px-2 py-1 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold hover:bg-amber-100 transition-colors cursor-pointer"
                                title="Compare Revision Diff"
                              >
                                <History size={11} />
                              </button>
                            )}

                            {ps.status === 'PENDING' && (
                              approvalCheck.allowed ? (
                                <>
                                  <button
                                    onClick={() => updateStatus(ps.id, 'VERIFIED')}
                                    title="Verify & Approve Statement"
                                    className="p-1.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer border border-emerald-200"
                                  >
                                    <Check size={12} />
                                  </button>
                                  <button
                                    onClick={() => updateStatus(ps.id, 'REJECTED')}
                                    title="Reject Statement"
                                    className="p-1.5 rounded bg-red-50 text-red-700 hover:bg-red-100 transition-colors cursor-pointer border border-red-200"
                                  >
                                    <X size={12} />
                                  </button>
                                </>
                              ) : (
                                <span className="text-[8px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                  Self
                                </span>
                              )
                            )}

                            {ps.status === 'VERIFIED' && (
                              <span className="text-[9px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                                <CheckCircle2 size={10} /> Certified
                              </span>
                            )}

                            {ps.status === 'REJECTED' && (
                              <span className="text-[9px] font-extrabold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                                <XCircle size={10} /> Rejected
                              </span>
                            )}

                            <button
                              onClick={() => setSelectedSheet(ps)}
                              className="p-1 text-slate-400 hover:text-slate-700 border-0 bg-transparent cursor-pointer"
                              title="Inspect Dossier"
                            >
                              <ChevronRight size={14} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}