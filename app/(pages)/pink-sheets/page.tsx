'use client'
import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  Plus,
  Eye,
  ShieldCheck,
  RefreshCw,
  Loader2,
  Image as ImageIcon,
  X,
  Key,
  History,
  Edit3,
  Camera,
  ExternalLink,
  MapPin,
  Lock,
  Check,
  WifiOff,
  Download,
  Upload,
  Share2,
  Copy,
  Trash2,
  CloudUpload,
  ScanLine,
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { isSupervisorOrAbove, isAdminOrAbove, canApproveSubmission, ROLE_LABELS } from '../../../lib/rbac';
import CandidateAvatar from '../../../components/CandidateAvatar';
import PinkSheetOcrCompare from '../../../components/PinkSheetOcrCompare';
import DocumentScannerModal from '../../../components/DocumentScannerModal';
import PinkSheetImageLightbox from '../../../components/PinkSheetImageLightbox';
import {
  FOCUS_CANDIDATE,
  findFocusCandidate,
  isFocusCandidate,
  computeFocusPerformance,
  getFocusCandidatePhotoUrl,
} from '../../../lib/focusCandidate';
import {
  OfflinePinkSheetEntry,
  ParsedPinkSheetCsv,
  loadOfflineQueue,
  upsertOfflineQueueEntry,
  removeOfflineQueueEntry,
  markOfflineQueueError,
  buildPinkSheetCsv,
  buildCsvFilename,
  downloadPinkSheetCsv,
  buildMasterPinkSheetsCsv,
  shareOrDownloadPinkSheetCsv,
  buildWhatsAppSummary,
  parsePinkSheetCsv,
} from '../../../lib/offlinePinkSheets';

interface PinkSheetItem {
  id: string;
  stationCode: string;
  stationName: string;
  centreNo?: number | null;
  stationNo?: number | null;
  registeredVoters?: number;
  constituency: string;
  region: string;
  regionCode?: string;
  submittedById?: string;
  submittedBy: string;
  submittedAt: string;
  updatedAt?: string;
  totalCast: number;
  rejected: number;
  spoiled?: number;
  valid: number;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'FLAGGED';
  overVoting: boolean;
  images: string[];
  submissionMethod: string;
  votes: Record<string, number>;
  isRevised?: boolean;
  revisionCount?: number;
  revisionReason?: string | null;
  revisionDate?: string | null;
  beforeVotes?: Record<string, number> | null;
  afterVotes?: Record<string, number> | null;
  auditHistory?: {
    id: string;
    user: string;
    userRole?: string | null;
    action: string;
    actionLabel?: string | null;
    reason?: string | null;
    beforeVotes?: Record<string, number> | null;
    afterVotes?: Record<string, number> | null;
    time: string;
  }[];
}

interface StationItem {
  id: string;
  code: string;
  name: string;
  centreNo?: number | null;
  stationNo?: number | null;
  registeredVoters: number;
  regionId?: string;
  regionName: string;
  regionCode?: string;
  constituencyName?: string;
}

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  assignedStationCode?: string;
  assignedStationName?: string;
  assignedConstituencyName?: string;
  assignedRegionName?: string;
  registeredVoters?: number;
}

function StatusBadge({ status, overVoting }: { status: string; overVoting?: boolean }) {
  if (overVoting) {
    return (
      <span className="px-1.5 py-0.5 text-[9px] font-extrabold rounded-md border bg-red-50 text-red-700 border-red-200 whitespace-nowrap">
        OVER-VOTING
      </span>
    );
  }
  const styles: Record<string, string> = {
    VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
    REJECTED: 'bg-red-50 text-red-700 border-red-200',
    AWAITING: 'bg-slate-100 text-slate-500 border-slate-200',
  };
  const labels: Record<string, string> = {
    VERIFIED: 'Verified',
    PENDING: 'Pending',
    REJECTED: 'Rejected',
    AWAITING: 'Awaiting',
  };
  return (
    <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded-md border whitespace-nowrap ${styles[status] || styles.AWAITING}`}>
      {labels[status] || status}
    </span>
  );
}

export default function PinkSheetsPage() {
  const { selectedEvent } = useEvent();
  const [pinkSheets, setPinkSheets] = useState<PinkSheetItem[]>([]);
  const [allStations, setAllStations] = useState<StationItem[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Page view & filters
  const [activeView, setActiveView] = useState<'centres' | 'sheets'>('centres');
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  // Verification Dossier Modal
  const [selectedSheet, setSelectedSheet] = useState<PinkSheetItem | null>(null);
  const [dossierTab, setDossierTab] = useState<'tally' | 'diff' | 'history'>('tally');
  const [showZeroInDossier, setShowZeroInDossier] = useState(false);
  const [supervisorNotes, setSupervisorNotes] = useState('');
  const [processingDecision, setProcessingDecision] = useState(false);

  // Submission / Revision Modal
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [isRevisionMode, setIsRevisionMode] = useState(false);
  const [selectedStation, setSelectedStation] = useState<StationItem | null>(null);
  const [stationSearch, setStationSearch] = useState('');
  const [isStationPickerOpen, setIsStationPickerOpen] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [onlyEnteredCandidates, setOnlyEnteredCandidates] = useState(false);
  const [candidateVotes, setCandidateVotes] = useState<Record<string, number>>({});
  const [rejectedVotes, setRejectedVotes] = useState<number>(0);
  const [spoiledVotes, setSpoiledVotes] = useState<number>(0);
  const [revisionReason, setRevisionReason] = useState('');
  const [agentPassword, setAgentPassword] = useState('');
  const [selectedPhotos, setSelectedPhotos] = useState<{ file: File; previewUrl: string }[]>([]);
  const [retakePhotoIndex, setRetakePhotoIndex] = useState<number | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Offline Queue + CSV Export / Admin CSV Import
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflinePinkSheetEntry[]>([]);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [csvImportPreview, setCsvImportPreview] = useState<ParsedPinkSheetCsv | null>(null);
  const [csvImportStationCode, setCsvImportStationCode] = useState('');
  const [csvImportError, setCsvImportError] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);
  const csvFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const showNotice = (msg: string) => {
    setBackupNotice(msg);
    window.setTimeout(() => {
      setBackupNotice((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  const candidates = useMemo(() => {
    const list = selectedEvent?.candidates || [];
    return [...list].sort((a: any, b: any) => (a.ballotPosition ?? 999) - (b.ballotPosition ?? 999));
  }, [selectedEvent?.candidates]);

  const isSupervisor = isSupervisorOrAbove(userProfile?.role);
  const canImportCsv = isAdminOrAbove(userProfile?.role);
  const isLockedToAssignedCenter = !isSupervisor && Boolean(userProfile?.assignedStationCode);

  const fetchAll = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const evQuery = selectedEvent?.id ? `?eventId=${selectedEvent.id}` : '';
      const [sheetsRes, stationsRes, profRes] = await Promise.all([
        fetch(`/api/pink-sheets${evQuery}`),
        fetch(`/api/setup/centers${evQuery}`),
        fetch('/api/auth/profile'),
      ]);

      if (profRes.status === 401 || stationsRes.status === 401) {
        // Session is no longer valid (e.g. password changed) – clear cookie and sign in again
        try {
          window.localStorage.removeItem('ndc_profile_cache_v1');
          await fetch('/api/auth/logout', { method: 'POST' });
        } catch {}
        window.location.href = '/login';
        return;
      }

      if (sheetsRes.ok) {
        const data: PinkSheetItem[] = (await sheetsRes.json()) || [];
        setPinkSheets(data);
        setSelectedSheet((prev) => (prev ? data.find((p) => p.id === prev.id) || null : null));
      }
      if (stationsRes.ok) {
        setAllStations((await stationsRes.json()) || []);
      }
      if (profRes.ok) {
        const prof = await profRes.json();
        setUserProfile(prof);
        try {
          window.localStorage.setItem('ndc_profile_cache_v1', JSON.stringify(prof));
        } catch {}
      } else if (profRes.status === 401) {
        try {
          window.localStorage.removeItem('ndc_profile_cache_v1');
        } catch {}
      }
    } catch (err) {
      console.error('Error loading pink sheets workspace:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Restore cached profile so field-agent scoping still applies when offline
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('ndc_profile_cache_v1');
      if (raw) setUserProfile((prev: any) => prev || JSON.parse(raw));
    } catch {}
  }, []);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(() => fetchAll(false), 10000);
    return () => clearInterval(interval);
  }, [selectedEvent?.id]);

  const handleExportAllExcelCsv = async () => {
    if (!canImportCsv) return;

    // Fetch ALL centres with includeExcluded=true so no centre is omitted for audit purposes
    let exportStations: any[] = allStations;
    try {
      const evQuery = selectedEvent?.id
        ? `?eventId=${selectedEvent.id}&includeExcluded=true`
        : '?includeExcluded=true';
      const res = await fetch(`/api/setup/centers${evQuery}`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json) && json.length > 0) {
          exportStations = json;
        }
      }
    } catch {}

    const csv = buildMasterPinkSheetsCsv({
      stations: exportStations.map((s) => ({
        code: s.code,
        name: s.name,
        regionName: s.regionName || '',
        constituencyName: s.constituencyName || '',
        centreNo: s.centreNo ?? null,
        stationNo: s.stationNo ?? null,
        registeredVoters: s.registeredVoters || 0,
        incidentsCount: s.incidentsCount || 0,
        isExcluded: Boolean(s.isExcluded),
      })),
      sheets: pinkSheets.map((ps) => ({
        id: ps.id,
        stationCode: ps.stationCode,
        status: ps.status,
        overVoting: ps.overVoting,
        valid: ps.valid,
        rejected: ps.rejected,
        totalCast: ps.totalCast,
        spoiled: ps.spoiled,
        submittedBy: ps.submittedBy,
        submittedAt: ps.submittedAt,
        updatedAt: ps.updatedAt,
        submissionMethod: ps.submissionMethod,
        images: ps.images,
        isRevised: ps.isRevised,
        revisionCount: ps.revisionCount,
        revisionReason: ps.revisionReason,
        revisionDate: ps.revisionDate,
        beforeVotes: ps.beforeVotes,
        auditHistory: ps.auditHistory,
        votes: ps.votes,
      })),
      candidates: candidates.map((c: any, idx: number) => ({
        code: c.code,
        name: c.name,
        shortName: c.shortName,
        ballotPosition: c.ballotPosition ?? idx + 1,
      })),
    });

    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const evSlug = (selectedEvent?.name || 'NDC_2026')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 28);
    downloadPinkSheetCsv(csv, `${evSlug}_Full_Audit_${stamp}.csv`);
    showNotice(`Exported ${exportStations.length} centres (${pinkSheets.length} reported) with full audit data.`);
  };

  // Sync a single or all offline queued pink sheets when online
  const syncOfflineQueue = async (singleEntryId?: string) => {
    const queue = loadOfflineQueue();
    const targets = singleEntryId ? queue.filter((e) => e.id === singleEntryId) : queue;
    if (targets.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showNotice('Still offline. Results remain safely stored in browser cache.');
      return;
    }

    setSyncingOffline(true);
    let syncedCount = 0;
    for (const entry of targets) {
      try {
        const res = await fetch('/api/pink-sheets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: entry.eventId || selectedEvent?.id,
            stationCode: entry.stationCode,
            submittedById: userProfile?.id,
            rejectedVotes: entry.rejectedVotes || 0,
            spoiledVotes: entry.spoiledVotes || 0,
            votes: entry.votes,
            revisionReason: entry.revisionReason || 'Synced from offline browser backup',
            imageUrls: [],
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          setOfflineQueue(removeOfflineQueueEntry(entry.id));
          syncedCount++;
        } else {
          setOfflineQueue(markOfflineQueueError(entry.id, json.error || 'Sync rejected by server'));
        }
      } catch {
        setOfflineQueue(markOfflineQueueError(entry.id, 'Network still unreachable'));
      }
    }

    setSyncingOffline(false);
    if (syncedCount > 0) {
      await fetchAll(false);
      window.dispatchEvent(new Event('incident-updated'));
      showNotice(`Synced ${syncedCount} offline centre ${syncedCount === 1 ? 'result' : 'results'} to server.`);
    }
  };

  useEffect(() => {
    setOfflineQueue(loadOfflineQueue());
    if (typeof window === 'undefined') return;

    setIsOnline(navigator.onLine);
    const handleOnline = () => {
      setIsOnline(true);
      if (loadOfflineQueue().length > 0) {
        syncOfflineQueue();
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [selectedEvent?.id, userProfile?.id]);

  // Clean up object preview URLs on unmount
  useEffect(() => {
    return () => {
      selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, [selectedPhotos]);

  const sheetByStationCode = useMemo(() => {
    const map = new Map<string, PinkSheetItem>();
    pinkSheets.forEach((s) => map.set(s.stationCode, s));
    return map;
  }, [pinkSheets]);

  const uniqueRegions = useMemo(() => {
    const set = new Set<string>();
    allStations.forEach((s) => {
      if (s.regionName) set.add(s.regionName);
    });
    pinkSheets.forEach((p) => {
      if (p.region) set.add(p.region);
    });
    return ['All', ...Array.from(set).sort()];
  }, [allStations, pinkSheets]);

  const focusCandidate = useMemo(() => findFocusCandidate(candidates as any[]), [candidates]);

  // KPI metrics + Ballot #8 aggregate across submitted non-rejected sheets
  const totalCentres = allStations.length || selectedEvent?.totalVotingCenters || 0;
  const submittedCount = pinkSheets.length;
  const verifiedCount = pinkSheets.filter((p) => p.status === 'VERIFIED').length;
  const pendingCount = pinkSheets.filter((p) => p.status === 'PENDING').length;
  const flaggedCount = pinkSheets.filter((p) => p.overVoting || p.status === 'REJECTED').length;
  const coveragePct = totalCentres > 0 ? Math.min(100, (submittedCount / totalCentres) * 100) : 0;

  const focusSheetTotals = useMemo(() => {
    let totalFocusVotes = 0;
    let totalValid = 0;
    let centresLeading = 0;
    for (const ps of pinkSheets) {
      if (ps.status === 'REJECTED') continue;
      const perf = computeFocusPerformance(candidates as any[], ps.votes, ps.valid);
      totalFocusVotes += perf.focusVotes;
      totalValid += ps.valid || 0;
      if (perf.isFocusLeading) centresLeading++;
    }
    const share = totalValid > 0 ? ((totalFocusVotes / totalValid) * 100).toFixed(1) : '0.0';
    return { totalFocusVotes, share, centresLeading };
  }, [pinkSheets, candidates]);

  // Filtered Centres list
  const filteredCentres = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allStations.filter((st) => {
      const sheet = sheetByStationCode.get(st.code);
      const effectiveStatus = sheet ? (sheet.overVoting ? 'FLAGGED' : sheet.status) : 'AWAITING';

      const matchQ =
        !q ||
        st.name.toLowerCase().includes(q) ||
        st.code.toLowerCase().includes(q) ||
        st.regionName.toLowerCase().includes(q) ||
        (st.stationNo != null && (`ps #${st.stationNo}`.includes(q) || String(st.stationNo) === q));
      const matchReg = regionFilter === 'All' || st.regionName === regionFilter;
      const matchStatus =
        statusFilter === 'All' ||
        (statusFilter === 'FLAGGED' ? Boolean(sheet?.overVoting || sheet?.status === 'REJECTED') : effectiveStatus === statusFilter);

      return matchQ && matchReg && matchStatus;
    });
  }, [allStations, sheetByStationCode, search, regionFilter, statusFilter]);

  // Filtered Submitted Sheets
  const filteredSheets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pinkSheets.filter((ps) => {
      const matchQ =
        !q ||
        ps.stationName.toLowerCase().includes(q) ||
        ps.stationCode.toLowerCase().includes(q) ||
        ps.region.toLowerCase().includes(q) ||
        ps.submittedBy.toLowerCase().includes(q);
      const matchReg = regionFilter === 'All' || ps.region === regionFilter;
      const matchStatus =
        statusFilter === 'All' ||
        statusFilter === 'AWAITING' ||
        (statusFilter === 'FLAGGED' ? ps.overVoting || ps.status === 'REJECTED' : ps.status === statusFilter);
      return matchQ && matchReg && matchStatus;
    });
  }, [pinkSheets, search, regionFilter, statusFilter]);

  // Modal helpers
  function loadStationIntoModal(station: StationItem | null) {
    setSelectedStation(station);
    setErrorMsg('');
    setRevisionReason('');
    setCandidateSearch('');
    setOnlyEnteredCandidates(false);
    setIsStationPickerOpen(false);
    setStationSearch('');

    if (!station) {
      setIsRevisionMode(false);
      setCandidateVotes({});
      setRejectedVotes(0);
      setSpoiledVotes(0);
      return;
    }

    const existing = sheetByStationCode.get(station.code);
    if (existing) {
      setIsRevisionMode(true);
      setCandidateVotes({ ...(existing.votes || {}) });
      setRejectedVotes(existing.rejected || 0);
      setSpoiledVotes(existing.spoiled || 0);
    } else {
      setIsRevisionMode(false);
      setCandidateVotes({});
      setRejectedVotes(0);
      setSpoiledVotes(0);
    }
  }

  // Enter / keyboard "Next" jumps to the next number field (faster mobile entry)
  function focusNextNumericInput(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const all = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')
    ).filter((el) => el.offsetParent !== null && !el.disabled);
    const next = all[all.indexOf(e.currentTarget) + 1];
    if (next) next.focus();
    else e.currentTarget.blur();
  }

  function openSubmitModalForStation(station?: StationItem) {
    clearSelectedPhotos();
    setRetakePhotoIndex(null);
    setAgentPassword('');

    if (userProfile?.assignedStationCode && !isSupervisor) {
      const assigned = allStations.find((s) => s.code === userProfile.assignedStationCode) || {
        id: userProfile.assignedStationCode,
        code: userProfile.assignedStationCode,
        name: userProfile.assignedStationName || 'Assigned Centre',
        regionName: userProfile.assignedRegionName || '',
        constituencyName: userProfile.assignedConstituencyName || '',
        registeredVoters: userProfile.registeredVoters || 0,
      };
      loadStationIntoModal(assigned);
    } else if (station) {
      loadStationIntoModal(station);
    } else {
      const firstUnreported = allStations.find((s) => !sheetByStationCode.has(s.code)) || allStations[0] || null;
      loadStationIntoModal(firstUnreported);
    }

    setShowSubmitModal(true);
  }

  function openDossier(sheet: PinkSheetItem, initialTab: 'tally' | 'diff' | 'history' = 'tally') {
    setSelectedSheet(sheet);
    setDossierTab(initialTab);
    setShowZeroInDossier(false);
    setSupervisorNotes('');
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = 2 - selectedPhotos.length;
    if (remaining <= 0) {
      setErrorMsg('Maximum of 2 pink sheet photos (Page 1 & Page 2) allowed.');
      return;
    }

    const accepted = files.slice(0, remaining).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setSelectedPhotos((prev) => [...prev, ...accepted]);
    if (files.length > remaining) {
      setErrorMsg('Only 2 pink sheet photos are allowed. Extra photos were skipped.');
    } else {
      setErrorMsg('');
    }
  }

  function removePhotoAt(index: number) {
    setSelectedPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  }

  function clearSelectedPhotos() {
    setSelectedPhotos((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
  }

  // Live math calculation in Submit Modal
  const calculatedValidVotes = useMemo(
    () => Object.values(candidateVotes).reduce((sum, v) => sum + (Number(v) || 0), 0),
    [candidateVotes]
  );
  const calculatedTotalCast = calculatedValidVotes + (Number(rejectedVotes) || 0);
  const activeMaxVoters = selectedStation?.registeredVoters || userProfile?.registeredVoters || 0;
  const isOverVoting = activeMaxVoters > 0 && calculatedTotalCast > activeMaxVoters;
  const remainingAlbumVotes = Math.max(0, activeMaxVoters - calculatedTotalCast);
  const castPctOfMax = activeMaxVoters > 0 ? Math.min(100, (calculatedTotalCast / activeMaxVoters) * 100) : 0;

  // Live Ballot #8 performance inside Submit/Revise modal
  const modalFocusPerf = useMemo(
    () => computeFocusPerformance(candidates as any[], candidateVotes, calculatedValidVotes),
    [candidates, candidateVotes, calculatedValidVotes]
  );

  const modalFilteredCandidates = useMemo(() => {
    const q = candidateSearch.trim().toLowerCase();
    return candidates.filter((c: any, idx: number) => {
      const ballotPos = c.ballotPosition ?? idx + 1;
      const votes = candidateVotes[c.code] || 0;
      if (onlyEnteredCandidates && votes <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.shortName.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        String(ballotPos) === q ||
        `#${ballotPos}` === q
      );
    });
  }, [candidates, focusCandidate, candidateSearch, onlyEnteredCandidates, candidateVotes]);

  const pickerFilteredStations = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    if (!q) return allStations;
    return allStations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.regionName.toLowerCase().includes(q) ||
        (s.stationNo != null && (`ps #${s.stationNo}`.includes(q) || String(s.stationNo) === q))
    );
  }, [allStations, stationSearch]);

  const queueCurrentEntryOffline = (station: StationItem, reasonNote?: string) => {
    const entry: OfflinePinkSheetEntry = {
      id: `offline-${station.code}-${Date.now()}`,
      eventId: selectedEvent?.id || '',
      stationCode: station.code,
      stationName: station.name,
      regionName: station.regionName,
      stationNo: station.stationNo ?? null,
      registeredVoters: station.registeredVoters || 0,
      rejectedVotes: rejectedVotes || 0,
      spoiledVotes: spoiledVotes || 0,
      votes: { ...candidateVotes },
      revisionReason: reasonNote,
      savedAt: new Date().toISOString(),
      agentName: userProfile?.name || '',
    };
    const next = upsertOfflineQueueEntry(entry);
    setOfflineQueue(next);
  };

  const handleExportModalCsv = async () => {
    if (!selectedStation) return;
    const csv = buildPinkSheetCsv({
      stationCode: selectedStation.code,
      stationName: selectedStation.name,
      regionName: selectedStation.regionName,
      rejectedVotes: rejectedVotes || 0,
      spoiledVotes: spoiledVotes || 0,
      votes: candidateVotes,
      candidates,
    });
    const filename = buildCsvFilename(selectedStation.code, selectedStation.name);
    const mode = await shareOrDownloadPinkSheetCsv({
      csvContent: csv,
      filename,
      stationName: selectedStation.name,
      regionName: selectedStation.regionName,
    });
    showNotice(
      mode === 'shared'
        ? `Shared CSV for ${selectedStation.name}.`
        : `Downloaded ${filename} — share it to WhatsApp for admin upload.`
    );
  };

  const handleExportOfflineEntryCsv = async (entry: OfflinePinkSheetEntry) => {
    const csv = buildPinkSheetCsv({
      stationCode: entry.stationCode,
      stationName: entry.stationName,
      regionName: entry.regionName,
      rejectedVotes: entry.rejectedVotes || 0,
      spoiledVotes: entry.spoiledVotes || 0,
      votes: entry.votes,
      candidates,
    });
    const filename = buildCsvFilename(entry.stationCode, entry.stationName);
    const mode = await shareOrDownloadPinkSheetCsv({
      csvContent: csv,
      filename,
      stationName: entry.stationName,
      regionName: entry.regionName,
    });
    showNotice(
      mode === 'shared'
        ? `Shared CSV for ${entry.stationName}.`
        : `Downloaded ${filename} — forward it to the admin WhatsApp group.`
    );
  };

  const handleCopyWhatsApp = async (entry: {
    stationCode: string;
    stationName: string;
    regionName: string;
    registeredVoters: number;
    rejectedVotes: number;
    votes: Record<string, number>;
  }) => {
    const summary = buildWhatsAppSummary({
      ...entry,
      candidates,
    });
    try {
      await navigator.clipboard.writeText(summary);
      showNotice(`Copied WhatsApp results summary for ${entry.stationName}.`);
    } catch {
      showNotice('Could not copy automatically — use Export CSV instead.');
    }
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCsvImportError('');
    try {
      const text = await file.text();
      const parsed = parsePinkSheetCsv(text, candidates);
      if (!parsed.data) {
        setCsvImportError(parsed.error || 'Could not parse CSV file.');
        setCsvImportPreview(null);
        showNotice(parsed.error || 'Could not parse CSV file.');
        return;
      }

      const matchedStation = allStations.find(
        (s) =>
          s.code.toUpperCase() === parsed.data!.stationCode.toUpperCase() ||
          (parsed.data!.stationName && s.name.toLowerCase() === parsed.data!.stationName.toLowerCase())
      );

      setCsvImportPreview(parsed.data);
      setCsvImportStationCode(matchedStation?.code || parsed.data.stationCode || allStations[0]?.code || '');
    } catch {
      showNotice('Failed to read CSV file.');
    }
  };

  const handleConfirmCsvImport = async () => {
    if (!csvImportPreview || !csvImportStationCode) return;
    setImportingCsv(true);
    setCsvImportError('');
    try {
      const res = await fetch('/api/pink-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: selectedEvent?.id,
          stationCode: csvImportStationCode,
          submittedById: userProfile?.id,
          rejectedVotes: csvImportPreview.rejectedVotes || 0,
          spoiledVotes: csvImportPreview.spoiledVotes || 0,
          votes: csvImportPreview.votes,
          submissionMethod: 'CSV_IMPORT',
          revisionReason: 'Imported from agent CSV backup',
          imageUrls: [],
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCsvImportError(json.error || 'Failed to upload CSV results.');
        setImportingCsv(false);
        return;
      }

      const matched = allStations.find((s) => s.code === csvImportStationCode);
      setCsvImportPreview(null);
      await fetchAll(false);
      window.dispatchEvent(new Event('incident-updated'));
      showNotice(`Imported results for ${matched?.name || csvImportStationCode} successfully.`);
    } catch {
      setCsvImportError('Network error while uploading CSV results.');
    } finally {
      setImportingCsv(false);
    }
  };

  async function handleSubmitPinkSheet() {
    if (!selectedStation?.code) {
      setErrorMsg('Please select a voting centre.');
      return;
    }

    if (isRevisionMode && !revisionReason.trim()) {
      setErrorMsg('Please enter a reason explaining why you are editing this pink sheet.');
      return;
    }

    // If browser is offline right now, save directly to localStorage offline queue
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      queueCurrentEntryOffline(
        selectedStation,
        isRevisionMode ? revisionReason.trim() || undefined : undefined
      );
      setShowSubmitModal(false);
      showNotice(
        `Offline: ${selectedStation.name} saved in browser cache. It will auto-sync when network returns, or export CSV to WhatsApp.`
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const uploadedUrls: string[] = [];
      if (selectedPhotos.length > 0) {
        setUploadingImage(true);
        for (const photo of selectedPhotos) {
          const fd = new FormData();
          fd.append('file', photo.file);
          fd.append('folder', 'pink-sheets');
          const upRes = await fetch('/api/upload', { method: 'POST', body: fd });
          if (!upRes.ok) {
            setUploadingImage(false);
            const upErr = await upRes.json().catch(() => ({}));
            setErrorMsg(upErr.error || 'Failed to upload pink sheet photo.');
            setSubmitting(false);
            return;
          }
          const upJson = await upRes.json();
          if (upJson.url) uploadedUrls.push(upJson.url);
        }
        setUploadingImage(false);
      }

      const res = await fetch('/api/pink-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: selectedEvent?.id,
          stationCode: selectedStation.code,
          submittedById: userProfile?.id,
          rejectedVotes: rejectedVotes || 0,
          spoiledVotes: spoiledVotes || 0,
          votes: candidateVotes,
          revisionReason: isRevisionMode ? revisionReason.trim() || undefined : undefined,
          imageUrls: uploadedUrls,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to submit pink sheet.');
        setSubmitting(false);
        return;
      }

      await fetchAll(false);
      window.dispatchEvent(new Event('incident-updated'));
      setShowSubmitModal(false);
    } catch (err) {
      console.error('Pink sheet submit network error — saving offline:', err);
      queueCurrentEntryOffline(
        selectedStation,
        isRevisionMode ? revisionReason.trim() || undefined : undefined
      );
      setShowSubmitModal(false);
      showNotice(
        `Network issue detected: ${selectedStation.name} saved safely in browser cache. Auto-syncs when online, or tap Export CSV to send on WhatsApp.`
      );
    } finally {
      setSubmitting(false);
      setUploadingImage(false);
    }
  }

  async function handleSupervisorDecision(sheetId: string, status: 'VERIFIED' | 'REJECTED') {
    setProcessingDecision(true);
    try {
      const res = await fetch('/api/pink-sheets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: sheetId,
          status,
          supervisorNotes: supervisorNotes.trim() || undefined,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json.error || 'Failed to update statement status.');
        return;
      }

      await fetchAll(false);
      setSupervisorNotes('');
    } catch (err) {
      console.error(err);
      alert('Network error while updating statement status.');
    } finally {
      setProcessingDecision(false);
    }
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto font-sans">
      {/* ==================== 1. CLEAN HEADER ==================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-950 tracking-tight">Pink Sheets</h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {isLockedToAssignedCenter
              ? `Designated Centre: ${userProfile?.assignedStationName || userProfile?.assignedStationCode} · ${candidates.length} candidates`
              : `${totalCentres} voting centres · ${candidates.length} candidates · ${submittedCount} reported`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canImportCsv && (
            <>
              <input
                ref={csvFileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={handleExportAllExcelCsv}
                className="h-9 px-3 bg-white hover:bg-slate-50 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download size={13} />
                <span>Export CSV / Excel</span>
              </button>
              <button
                type="button"
                onClick={() => csvFileInputRef.current?.click()}
                className="h-9 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Upload size={13} />
                <span>Import CSV</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => openSubmitModalForStation()}
            className="h-9 px-3.5 bg-[#006B3F] hover:bg-[#005532] text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-1.5 transition-colors border-0 cursor-pointer"
          >
            <Plus size={14} />
            <span>Enter Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => fetchAll(true)}
            aria-label="Refresh pink sheets"
            className="w-9 h-9 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Subtle Feedback Notice */}
      {backupNotice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center justify-between gap-2">
          <span>{backupNotice}</span>
          <button
            type="button"
            onClick={() => setBackupNotice(null)}
            className="text-emerald-700 hover:text-emerald-950 p-0.5 cursor-pointer border-0 bg-transparent"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Offline Status & Local Browser Backup Queue (only visible when offline or items queued) */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-2 flex-wrap border-b border-amber-200/70">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
              <WifiOff size={14} className="text-amber-700 shrink-0" />
              <span>
                {!isOnline
                  ? 'Offline Mode — Results will save in browser cache until network returns'
                  : `${offlineQueue.length} unsynced centre ${offlineQueue.length === 1 ? 'result' : 'results'} saved in browser cache`}
              </span>
            </div>
            {offlineQueue.length > 0 && (
              <button
                type="button"
                disabled={syncingOffline || !isOnline}
                onClick={() => syncOfflineQueue()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer border-0"
              >
                {syncingOffline ? <Loader2 size={12} className="animate-spin" /> : <CloudUpload size={12} />}
                <span>{syncingOffline ? 'Syncing...' : 'Sync All'}</span>
              </button>
            )}
          </div>

          {offlineQueue.length > 0 && (
            <div className="divide-y divide-amber-200/60">
              {offlineQueue.map((entry) => {
                const valid = Object.values(entry.votes).reduce((s, v) => s + (Number(v) || 0), 0);
                return (
                  <div
                    key={entry.id}
                    className="px-4 py-3 bg-white/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {entry.stationName}{' '}
                        <span className="font-mono text-[10px] font-semibold text-slate-400">
                          ({entry.stationCode})
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {entry.regionName} · {valid.toLocaleString()} valid + {entry.rejectedVotes} rejected
                        {entry.lastError && (
                          <span className="text-red-600 font-semibold"> · {entry.lastError}</span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <button
                        type="button"
                        disabled={syncingOffline || !isOnline}
                        onClick={() => syncOfflineQueue(entry.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer border-0"
                      >
                        <CloudUpload size={11} /> Sync
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportOfflineEntryCsv(entry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer"
                      >
                        <Share2 size={11} /> Export CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyWhatsApp(entry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer"
                      >
                        <Copy size={11} /> WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => setOfflineQueue(removeOfflineQueueEntry(entry.id))}
                        aria-label="Remove offline entry"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 border-0 bg-transparent cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 2. QUIET 4-STAT SUMMARY STRIP ==================== */}
      <section className="bg-white border border-slate-200/80 rounded-2xl shadow-xs p-5 grid grid-cols-2 lg:grid-cols-4 gap-5 tabular-nums">
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-400">Centres Reported</p>
            <span className="text-[11px] font-bold text-emerald-700">{coveragePct.toFixed(0)}%</span>
          </div>
          <p className="text-2xl font-black text-slate-950 mt-1 leading-none">
            {submittedCount}
            <span className="text-sm font-semibold text-slate-400"> / {totalCentres}</span>
          </p>
          <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all duration-500"
              style={{ width: `${coveragePct}%` }}
            />
          </div>
        </div>

        <div>
          <p className="text-[11px] font-medium text-slate-400">Ballot #{FOCUS_CANDIDATE.ballotPosition} Votes</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-slate-950 leading-none">
              {focusSheetTotals.totalFocusVotes.toLocaleString()}
            </span>
            <span className="text-xs font-bold text-emerald-700">{focusSheetTotals.share}%</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Leading in {focusSheetTotals.centresLeading}/{submittedCount || totalCentres} centres
          </p>
        </div>

        <div>
          <p className="text-[11px] font-medium text-slate-400">Verified Sheets</p>
          <p className="text-2xl font-black text-emerald-700 mt-1 leading-none">{verifiedCount}</p>
          <p className="text-[11px] text-slate-400 mt-1.5">Counted in live totals</p>
        </div>

        <div>
          <p className="text-[11px] font-medium text-slate-400">Pending Approval</p>
          <p className={`text-2xl font-black mt-1 leading-none ${pendingCount > 0 ? 'text-amber-600' : 'text-slate-950'}`}>
            {pendingCount}
            {flaggedCount > 0 && <span className="text-sm text-red-600 ml-1.5">· {flaggedCount} flag</span>}
          </p>
          <p className="text-[11px] text-slate-400 mt-1.5">
            {pendingCount > 0 ? 'Awaiting admin review' : flaggedCount > 0 ? 'Over-voting flagged' : 'All reviewed'}
          </p>
        </div>
      </section>

      {/* ==================== 3. UNIFIED WORKSPACE CARD ==================== */}
      <section className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
        {/* Clean Toolbar */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center bg-slate-100/90 p-1 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setActiveView('centres')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border-0 cursor-pointer ${activeView === 'centres' ? 'bg-white text-slate-950 shadow-2xs' : 'bg-transparent text-slate-500 hover:text-slate-800'
                }`}
            >
              All Centres ({totalCentres})
            </button>
            <button
              type="button"
              onClick={() => setActiveView('sheets')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border-0 cursor-pointer ${activeView === 'sheets' ? 'bg-white text-slate-950 shadow-2xs' : 'bg-transparent text-slate-500 hover:text-slate-800'
                }`}
            >
              Submitted ({submittedCount})
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 sm:w-52">
              <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search centre or region..."
                className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:outline-none text-xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 border-0 bg-transparent p-0 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {!isLockedToAssignedCenter && (
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer"
              >
                {uniqueRegions.map((r) => (
                  <option key={r} value={r}>
                    {r === 'All' ? 'All Regions' : r}
                  </option>
                ))}
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer"
            >
              <option value="All">All Status</option>
              {activeView === 'centres' && <option value="AWAITING">Awaiting</option>}
              <option value="VERIFIED">Verified</option>
              <option value="PENDING">Pending</option>
              <option value="FLAGGED">Flagged</option>
            </select>
          </div>
        </div>

        {/* Clean List Body */}
        {loading ? (
          <div className="py-20 flex items-center justify-center gap-2 text-slate-400 text-xs">
            <Loader2 size={16} className="animate-spin text-emerald-700" />
            <span>Loading voting centres...</span>
          </div>
        ) : activeView === 'centres' ? (
          filteredCentres.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {filteredCentres.map((st) => {
                const sheet = sheetByStationCode.get(st.code);
                const fp = sheet ? computeFocusPerformance(candidates as any[], sheet.votes, sheet.valid) : null;
                const dotColor = !sheet
                  ? 'bg-slate-300'
                  : sheet.overVoting || sheet.status === 'REJECTED'
                    ? 'bg-red-500'
                    : sheet.status === 'PENDING'
                      ? 'bg-amber-400'
                      : 'bg-emerald-500';
                const rankBadgeClass =
                  fp?.focusRank === 1
                    ? 'bg-emerald-50 text-emerald-700'
                    : fp?.focusRank === 2
                      ? 'bg-amber-50 text-amber-700'
                      : fp?.focusRank === 3
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-slate-100 text-slate-600';

                return (
                  <div
                    key={st.id}
                    className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-slate-900 truncate">{st.name}</p>
                          {sheet?.overVoting && (
                            <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 text-[10px] font-bold shrink-0">
                              Over-voting
                            </span>
                          )}
                          {sheet && !sheet.overVoting && sheet.status === 'PENDING' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold shrink-0">
                              Pending Approval
                            </span>
                          )}
                          {sheet?.isRevised && (
                            <button
                              type="button"
                              onClick={() => openDossier(sheet, 'history')}
                              title="View full revision audit trail"
                              className="px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200/80 text-amber-900 text-[10px] font-bold shrink-0 inline-flex items-center gap-1 border-0 cursor-pointer transition-colors"
                            >
                              <History size={10} />
                              Edited{(sheet.revisionCount ?? 0) > 1 ? ` (${sheet.revisionCount}×)` : ''}
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                          {st.stationNo != null ? `PS #${String(st.stationNo).padStart(2, '0')} · ` : ''}
                          {st.regionName} · {st.registeredVoters.toLocaleString()} album
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-5 sm:pl-0">
                      {sheet && fp ? (
                        <>
                          <div className="flex items-center gap-3 tabular-nums text-xs">
                            <div className="sm:text-right">
                              <span className="font-extrabold text-slate-950">
                                {fp.focusVotes.toLocaleString()}
                              </span>
                              <span className="text-slate-400 ml-1">(#8)</span>
                              {fp.focusRank && (
                                <span className={`ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${rankBadgeClass}`}>
                                  #{fp.focusRank}
                                </span>
                              )}
                            </div>
                            <span className="text-slate-400 hidden md:inline">
                              {sheet.totalCast.toLocaleString()} / {st.registeredVoters.toLocaleString()}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDossier(sheet, 'tally')}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border-0 cursor-pointer ${isSupervisor && sheet.status === 'PENDING'
                                ? 'bg-[#006B3F] hover:bg-[#005532] text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                            >
                              {isSupervisor && sheet.status === 'PENDING' ? 'Review' : 'View'}
                            </button>
                            {isSupervisor && (sheet.auditHistory?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => openDossier(sheet, 'history')}
                                title="Inspect full change audit trail"
                                className="px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <History size={12} />
                                <span className="hidden sm:inline">Audit</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openSubmitModalForStation(st)}
                              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer"
                            >
                              Edit
                            </button>
                          </div>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openSubmitModalForStation(st)}
                          className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-[#006B3F] text-white text-xs font-semibold border-0 cursor-pointer transition-colors"
                        >
                          Enter Results
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-16 text-center text-xs text-slate-400">
              No voting centres match your filter.
            </div>
          )
        ) : filteredSheets.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {filteredSheets.map((ps) => {
              const matchedStation = allStations.find((s) => s.code === ps.stationCode);
              const fp = computeFocusPerformance(candidates as any[], ps.votes, ps.valid);
              const rankBadgeClass =
                fp.focusRank === 1
                  ? 'bg-emerald-50 text-emerald-700'
                  : fp.focusRank === 2
                    ? 'bg-amber-50 text-amber-700'
                    : fp.focusRank === 3
                      ? 'bg-blue-50 text-blue-700'
                      : 'bg-slate-100 text-slate-600';

              return (
                <div
                  key={ps.id}
                  className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${ps.overVoting || ps.status === 'REJECTED' ? 'bg-red-500' : 'bg-emerald-500'
                        }`}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-slate-900 truncate">{ps.stationName}</p>
                        {ps.overVoting && (
                          <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 text-[10px] font-bold shrink-0">
                            Over-voting
                          </span>
                        )}
                        {ps.isRevised && (
                          <button
                            type="button"
                            onClick={() => openDossier(ps, 'history')}
                            title="View full revision audit trail"
                            className="px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200/80 text-amber-900 text-[10px] font-bold shrink-0 inline-flex items-center gap-1 border-0 cursor-pointer transition-colors"
                          >
                            <History size={10} />
                            Edited{(ps.revisionCount ?? 0) > 1 ? ` (${ps.revisionCount}×)` : ''}
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                        {ps.region} · {ps.valid.toLocaleString()} valid · {ps.rejected} rej
                        {(ps.spoiled ?? 0) > 0 ? ` · ${ps.spoiled} spoiled` : ''} · {ps.updatedAt || ps.submittedAt}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-5 sm:pl-0">
                    <div className="tabular-nums text-xs">
                      <span className="font-extrabold text-slate-950">{fp.focusVotes.toLocaleString()}</span>
                      <span className="text-slate-400 ml-1">(#8)</span>
                      {fp.focusRank && (
                        <span className={`ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${rankBadgeClass}`}>
                          #{fp.focusRank}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openDossier(ps, 'tally')}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border-0 cursor-pointer"
                      >
                        View
                      </button>
                      {isSupervisor && (ps.auditHistory?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => openDossier(ps, 'history')}
                          title="Inspect full change audit trail"
                          className="px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <History size={12} />
                          <span className="hidden sm:inline">Audit</span>
                        </button>
                      )}
                      {matchedStation && (
                        <button
                          type="button"
                          onClick={() => openSubmitModalForStation(matchedStation)}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-16 text-center space-y-2">
            <p className="text-xs font-semibold text-slate-500">No pink sheets submitted yet</p>
            <button
              type="button"
              onClick={() => openSubmitModalForStation()}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold border-0 cursor-pointer"
            >
              Enter First Sheet
            </button>
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* SUBMIT / REVISE PINK SHEET MODAL (Mobile-First, 32-Candidate Ready)   */}
      {/* ===================================================================== */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh]">
            {/* Modal Header */}
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 bg-white">
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  {isRevisionMode ? (
                    <>
                      <Edit3 size={14} className="text-amber-600 shrink-0" />
                      Revise Pink Sheet Return
                    </>
                  ) : (
                    <>
                      <FileText size={14} className="text-emerald-700 shrink-0" />
                      Submit Pink Sheet (Statement of Poll)
                    </>
                  )}
                </h2>
                <p className="text-[10px] text-slate-400 truncate mt-0.5">{selectedEvent?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 border-0 bg-transparent cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {/* Sticky Live Math Integrity Bar */}
            <div
              className={`px-4 py-2.5 border-b shrink-0 transition-colors ${isOverVoting
                ? 'bg-red-50 border-red-200'
                : 'bg-slate-50 border-slate-100'
                }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap tabular-nums">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-slate-900 font-extrabold">
                    <span className="text-amber-800">#8 Nii Tan:</span>
                    <span>{modalFocusPerf.focusVotes.toLocaleString()}</span>
                    {calculatedValidVotes > 0 && (
                      <span className="text-[10px] text-amber-800 font-bold">({modalFocusPerf.focusShare}%)</span>
                    )}
                  </span>
                  <span className="text-slate-500">
                    Valid: <strong className="text-slate-900">{calculatedValidVotes.toLocaleString()}</strong>
                  </span>
                  <span className="text-slate-500">
                    Rej: <strong className="text-slate-900">{(rejectedVotes || 0).toLocaleString()}</strong>
                  </span>
                  <span className="text-slate-500">
                    Spoiled: <strong className="text-slate-900">{(spoiledVotes || 0).toLocaleString()}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`font-black ${isOverVoting ? 'text-red-700' : 'text-slate-900'}`}>
                    {calculatedTotalCast.toLocaleString()}
                    {activeMaxVoters > 0 && (
                      <span className="font-semibold text-slate-400"> / {activeMaxVoters.toLocaleString()} max</span>
                    )}
                  </span>
                  {isOverVoting ? (
                    <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-black">
                      OVER BY +{(calculatedTotalCast - activeMaxVoters).toLocaleString()}
                    </span>
                  ) : activeMaxVoters > 0 ? (
                    <span className="text-[10px] text-emerald-700 font-bold">
                      ({remainingAlbumVotes.toLocaleString()} left)
                    </span>
                  ) : null}
                </div>
              </div>
              {activeMaxVoters > 0 && (
                <div className="w-full h-1.5 bg-slate-200/80 rounded-full mt-1.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${isOverVoting ? 'bg-red-600' : 'bg-emerald-600'}`}
                    style={{ width: `${castPctOfMax}%` }}
                  />
                </div>
              )}
            </div>

            {/* Scrollable Form Body */}
            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {errorMsg && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold rounded-xl flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0 text-red-500" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {isOverVoting && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-950 text-[11px] rounded-xl flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 text-amber-600 mt-0.5" />
                  <p className="leading-snug">
                    <strong>Over-Voting / Variance Detected:</strong> Total cast ({calculatedTotalCast.toLocaleString()}) exceeds{' '}
                    <strong>{selectedStation?.name}</strong>&apos;s album max ({activeMaxVoters.toLocaleString()}). Submitting will still send these results into the system for live tracking, with a variance flag logged for Admin review.
                  </p>
                </div>
              )}

              {/* 1. Voting Centre Selection */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                  1. Voting Centre
                </label>

                {userProfile?.assignedStationCode && !isSupervisor ? (
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                    <div>
                      <p className="text-xs font-extrabold text-slate-800">{selectedStation?.name}</p>
                      <p className="text-[10px] text-slate-500">
                        {selectedStation?.regionName} · {selectedStation?.code} · Max Voters: <strong>{activeMaxVoters.toLocaleString()}</strong>
                      </p>
                    </div>
                    <Lock size={13} className="text-slate-400" />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2">
                      {selectedStation ? (
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {selectedStation.stationNo != null && (
                              <span className="font-mono text-[9px] font-black bg-slate-900 text-white px-1.5 py-0.5 rounded">
                                PS #{String(selectedStation.stationNo).padStart(2, '0')}
                              </span>
                            )}
                            <p className="text-xs font-extrabold text-slate-900 truncate">{selectedStation.name}</p>
                          </div>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            {selectedStation.regionName} · {selectedStation.code} · Album Max:{' '}
                            <strong className="text-emerald-700">{selectedStation.registeredVoters.toLocaleString()}</strong>
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Select a voting centre...</span>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsStationPickerOpen((p) => !p)}
                        className="px-2.5 py-1 text-[10px] font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg cursor-pointer shrink-0"
                      >
                        {isStationPickerOpen ? 'Done' : 'Change'}
                      </button>
                    </div>

                    {isStationPickerOpen && (
                      <div className="bg-white border border-slate-200 rounded-xl p-2 shadow-lg space-y-1.5">
                        <div className="relative">
                          <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            value={stationSearch}
                            onChange={(e) => setStationSearch(e.target.value)}
                            placeholder="Search PS #, centre, or region..."
                            className="w-full h-7 pl-7 pr-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none"
                            autoFocus
                          />
                        </div>
                        <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                          {pickerFilteredStations.map((st) => {
                            const hasSheet = sheetByStationCode.has(st.code);
                            const isPicked = selectedStation?.code === st.code;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => loadStationIntoModal(st)}
                                className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 border-0 cursor-pointer ${isPicked ? 'bg-emerald-50 text-emerald-900' : 'bg-transparent hover:bg-slate-50 text-slate-700'
                                  }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold truncate">
                                    {st.stationNo != null ? `PS #${String(st.stationNo).padStart(2, '0')} · ` : ''}
                                    {st.name}
                                  </p>
                                  <p className="text-[9px] text-slate-400">
                                    {st.regionName} · Max: {st.registeredVoters.toLocaleString()}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {hasSheet && (
                                    <span className="text-[8px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                                      Submitted
                                    </span>
                                  )}
                                  {isPicked && <Check size={12} className="text-emerald-600" />}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Official NDC Pink Sheet — Section E (Results of the Poll) & Section F (Summary of Results) */}
              <div className="space-y-3">
                {/* Official Pink Sheet Document Header */}
                <div className="rounded-xl border border-[#cfa8b5] bg-white overflow-hidden">
                  <div className="px-4 py-3 text-center border-b border-[#cfa8b5] bg-[#fdf7f9]">
                    <p className="text-xs sm:text-sm font-black tracking-wide text-slate-900 uppercase">
                      National Democratic Congress
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-bold tracking-wider text-slate-700 uppercase mt-0.5">
                      National Executive Elections, 2026
                    </p>
                    <p className="text-[11px] font-extrabold tracking-wide text-[#7a1f3d] uppercase mt-1">
                      E. Results of the Poll
                    </p>
                    <p className="text-[10px] font-bold text-slate-800 uppercase mt-1 text-left">
                      Position: National Executive Committee Member
                    </p>
                  </div>

                  {/* Quick Filter Bar (optional search inside the sheet) */}
                  <div className="px-3 py-2 bg-[#faf2f5] border-b border-[#cfa8b5] flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7a1f3d]/60" />
                      <input
                        value={candidateSearch}
                        onChange={(e) => setCandidateSearch(e.target.value)}
                        placeholder="Jump to S/N or candidate name..."
                        className="w-full h-7 pl-7 pr-6 bg-white border border-[#d8b8c3] rounded-md text-[11px] text-slate-800 focus:outline-none focus:border-[#7a1f3d]"
                      />
                      {candidateSearch && (
                        <button
                          type="button"
                          onClick={() => setCandidateSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 border-0 bg-transparent p-0 cursor-pointer"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setOnlyEnteredCandidates((p) => !p)}
                      className={`px-2 py-1 text-[10px] font-bold rounded-md border cursor-pointer transition-colors shrink-0 ${onlyEnteredCandidates
                        ? 'bg-[#7a1f3d] text-white border-[#7a1f3d]'
                        : 'bg-white text-[#7a1f3d] border-[#cfa8b5] hover:bg-[#f7e7ec]'
                        }`}
                    >
                      {onlyEnteredCandidates ? 'Scored Only' : 'All 32'}
                    </button>
                  </div>

                  {/* Official Pink Sheet Table (S/N · NAME OF CANDIDATE · VOTES OBTAINED) — Zero horizontal overflow */}
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="bg-[#e8c6d0] text-slate-950 text-[9px] sm:text-[11px] font-extrabold uppercase tracking-wide">
                        <th className="py-2 px-1 sm:px-2.5 border-b border-r border-[#b8929f] text-center w-9 sm:w-12">
                          S/N
                        </th>
                        <th className="py-2 px-2 sm:px-3 border-b border-r border-[#b8929f]">
                          Name of Candidate
                        </th>
                        <th className="py-2 px-1.5 sm:px-2.5 border-b border-[#b8929f] text-center w-20 sm:w-32 leading-tight">
                          Votes
                          <span className="block text-[8px] sm:text-[9px] font-semibold normal-case text-slate-700">
                            (In figures)
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {modalFilteredCandidates.map((c: any, idx: number) => {
                        const ballotPos = c.ballotPosition ?? idx + 1;
                        const val = candidateVotes[c.code] ?? 0;
                        const isFocus = isFocusCandidate(c);
                        return (
                          <tr
                            key={c.id}
                            className={
                              isFocus
                                ? 'bg-[#fdf2f5]'
                                : val > 0
                                  ? 'bg-emerald-50/30'
                                  : 'bg-white hover:bg-slate-50/60'
                            }
                          >
                            <td className="py-1.5 px-1 sm:px-2.5 border-b border-r border-[#cfa8b5] text-center font-bold text-[11px] sm:text-xs text-slate-800 tabular-nums">
                              {ballotPos}
                            </td>
                            <td className="py-1.5 px-2 sm:px-3 border-b border-r border-[#cfa8b5] overflow-hidden">
                              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                                <CandidateAvatar candidate={c} size="xs" />
                                <span
                                  className={`text-[10.5px] sm:text-xs uppercase tracking-tight leading-snug break-words min-w-0 ${isFocus ? 'font-black text-[#7a1f3d]' : 'font-semibold text-slate-900'
                                    }`}
                                >
                                  {c.name}
                                </span>
                              </div>
                            </td>
                            <td className="py-1 px-1.5 sm:px-2 border-b border-[#cfa8b5]">
                              <input
                                type="number"
                                inputMode="numeric"
                                enterKeyHint="next"
                                onFocus={(e) => e.currentTarget.select()}
                                onKeyDown={focusNextNumericInput}
                                min={0}
                                value={val === 0 ? '' : val}
                                onChange={(e) => {
                                  const num = Math.max(0, parseInt(e.target.value, 10) || 0);
                                  setCandidateVotes((prev) => ({ ...prev, [c.code]: num }));
                                }}
                                placeholder="0"
                                className={`w-full h-8 px-1.5 sm:px-2.5 rounded border text-right text-xs sm:text-sm font-extrabold text-slate-950 tabular-nums focus:outline-none focus:ring-2 ${isFocus
                                  ? 'bg-white border-[#b8768c] focus:ring-[#7a1f3d]/25'
                                  : 'bg-white border-slate-200 focus:border-[#7a1f3d] focus:ring-[#7a1f3d]/15'
                                  }`}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Section F. SUMMARY OF RESULTS (Exact Pink Sheet Footer Table) */}
                  <div className="p-2.5 sm:p-3 bg-white space-y-1.5">
                    <p className="text-[10px] sm:text-[11px] font-black text-slate-900 uppercase tracking-wide">
                      F. Summary of Results
                    </p>
                    <table className="w-full table-fixed border-collapse border border-[#b8929f] text-xs">
                      <tbody>
                        <tr className="bg-[#e8c6d0]">
                          <td className="py-2 px-2 sm:px-3 border-b border-r border-[#b8929f] font-extrabold text-slate-950 uppercase text-[10px] sm:text-[11px]">
                            Total Valid Votes
                          </td>
                          <td className="py-2 px-2 sm:px-3 border-b border-[#b8929f] text-right font-black text-xs sm:text-sm text-slate-950 tabular-nums w-20 sm:w-32">
                            {calculatedValidVotes.toLocaleString()}
                          </td>
                        </tr>
                        <tr className="bg-white">
                          <td className="py-1.5 px-2 sm:px-3 border-b border-r border-[#b8929f] font-bold text-slate-800 text-[10px] sm:text-[11px] leading-snug">
                            TOTAL REJECTED BALLOTS <span className="font-normal text-slate-500">(Section D)</span>
                          </td>
                          <td className="py-1 px-1.5 sm:px-2 border-b border-[#b8929f] w-20 sm:w-32">
                            <input
                              type="number"
                              inputMode="numeric"
                                enterKeyHint="next"
                                onFocus={(e) => e.currentTarget.select()}
                                onKeyDown={focusNextNumericInput}
                              min={0}
                              value={rejectedVotes === 0 ? '' : rejectedVotes}
                              onChange={(e) => setRejectedVotes(Math.max(0, parseInt(e.target.value, 10) || 0))}
                              placeholder="0"
                              className="w-full h-8 px-1.5 sm:px-2.5 bg-white border border-slate-200 rounded text-right text-xs sm:text-sm font-extrabold text-slate-950 tabular-nums focus:outline-none focus:border-[#7a1f3d]"
                            />
                          </td>
                        </tr>
                        <tr className={isOverVoting ? 'bg-red-50' : 'bg-[#fdf7f9]'}>
                          <td className="py-2 px-2 sm:px-3 border-b border-r border-[#b8929f] font-extrabold text-slate-900 text-[10px] sm:text-[11px] leading-snug">
                            TOTAL VOTES IN THE BOX <span className="font-normal text-slate-500">(valid + rejected)</span>
                          </td>
                          <td
                            className={`py-2 px-2 sm:px-3 border-b border-[#b8929f] text-right font-black text-xs sm:text-sm tabular-nums w-20 sm:w-32 ${isOverVoting ? 'text-red-700' : 'text-slate-950'
                              }`}
                          >
                            {calculatedTotalCast.toLocaleString()}
                          </td>
                        </tr>
                        <tr className="bg-white">
                          <td className="py-1.5 px-2 sm:px-3 border-r border-[#b8929f] font-bold text-slate-800 text-[10px] sm:text-[11px] leading-snug">
                            TOTAL SPOILED BALLOTS <span className="font-normal text-slate-500">(Section C · not in box)</span>
                          </td>
                          <td className="py-1 px-1.5 sm:px-2 w-20 sm:w-32">
                            <input
                              type="number"
                              inputMode="numeric"
                                enterKeyHint="next"
                                onFocus={(e) => e.currentTarget.select()}
                                onKeyDown={focusNextNumericInput}
                              min={0}
                              value={spoiledVotes === 0 ? '' : spoiledVotes}
                              onChange={(e) => setSpoiledVotes(Math.max(0, parseInt(e.target.value, 10) || 0))}
                              placeholder="0"
                              className="w-full h-8 px-1.5 sm:px-2.5 bg-white border border-slate-200 rounded text-right text-xs sm:text-sm font-extrabold text-slate-950 tabular-nums focus:outline-none focus:border-[#7a1f3d]"
                            />
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* 3. Signed Pink Sheet Document Scan / Photo Upload (Max 2 Photos: Page 1 & Page 2) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                    3. Signed Pink Sheet Photos (Page 1 &amp; Page 2)
                  </label>
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums ${
                      selectedPhotos.length === 2
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {selectedPhotos.length} / 2 photos
                  </span>
                </div>

                {selectedPhotos.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedPhotos.map((photo, idx) => (
                      <div
                        key={photo.previewUrl}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-2.5 flex items-center gap-3"
                      >
                        <img
                          src={photo.previewUrl}
                          alt={`Pink sheet page ${idx + 1}`}
                          className="w-14 h-18 object-cover rounded-lg border border-slate-200 shrink-0 bg-white"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                            Page {idx + 1}
                          </p>
                          <p className="text-xs font-bold text-slate-800 truncate">{photo.file.name}</p>
                          <div className="mt-1.5 flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setRetakePhotoIndex(idx);
                                setShowScanner(true);
                              }}
                              className="text-[10px] font-bold text-emerald-700 hover:underline border-0 bg-transparent p-0 cursor-pointer inline-flex items-center gap-1"
                            >
                              <ScanLine size={11} />
                              Rescan
                            </button>
                            <button
                              type="button"
                              onClick={() => removePhotoAt(idx)}
                              className="text-[10px] font-bold text-red-600 hover:underline border-0 bg-transparent p-0 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {selectedPhotos.length < 2 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRetakePhotoIndex(null);
                        setShowScanner(true);
                      }}
                      className="flex items-center justify-center gap-2 p-3 border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl cursor-pointer transition-colors shadow-xs"
                    >
                      <ScanLine size={16} />
                      <span className="text-xs font-bold">
                        Scan Page {selectedPhotos.length + 1} (Camera)
                      </span>
                    </button>

                    <label className="flex items-center justify-center gap-2 p-3 border border-dashed border-slate-300 hover:border-emerald-600 bg-slate-50/70 hover:bg-emerald-50/30 rounded-xl cursor-pointer transition-colors">
                      <Camera size={15} className="text-slate-500" />
                      <span className="text-xs font-semibold text-slate-600">
                        Upload Photo{selectedPhotos.length === 0 ? 's (Max 2)' : ' (1 left)'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Required Revision Reason (when editing an existing pink sheet) */}
              {isRevisionMode && (
                <div className="space-y-1.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200/90">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[10px] font-extrabold text-amber-900 uppercase tracking-wider">
                      Reason for Change <span className="text-red-600">*</span>
                    </label>
                    <span className="text-[10px] font-semibold text-amber-700">
                      Logged in Admin Audit Trail
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['Recount at centre', 'Typo correction', 'Updated after presiding officer sign-off', 'Added missing votes'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setRevisionReason(preset)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer transition-colors ${
                          revisionReason === preset
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100/70'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={revisionReason}
                    onChange={(e) => setRevisionReason(e.target.value)}
                    placeholder="Explain clearly why the vote figures changed (required for Admin audit)"
                    className="w-full p-2 bg-white border border-amber-300/90 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedStation?.code}
                onClick={handleExportModalCsv}
                title="Download or share CSV to WhatsApp for admin upload"
                className="inline-flex items-center gap-1 px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl disabled:opacity-40 cursor-pointer"
              >
                <Download size={13} />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={handleSubmitPinkSheet}
                disabled={submitting || uploadingImage || !selectedStation?.code}
                className="flex-1 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold rounded-xl disabled:opacity-40 transition-colors border-0 cursor-pointer flex items-center justify-center gap-1.5"
              >
                {submitting || uploadingImage ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>{uploadingImage ? 'Uploading photo...' : 'Saving results...'}</span>
                  </>
                ) : !isOnline ? (
                  'Save Offline (Browser Cache)'
                ) : isRevisionMode ? (
                  'Save Updated Results'
                ) : (
                  'Submit for Approval'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ADMIN CSV IMPORT PREVIEW MODAL                                        */}
      {/* ===================================================================== */}
      {canImportCsv && csvImportPreview && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => !importingCsv && setCsvImportPreview(null)}
        >
          <div
            className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Import Agent CSV Results</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Review matched voting centre &amp; totals before saving
                </p>
              </div>
              <button
                type="button"
                onClick={() => !importingCsv && setCsvImportPreview(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 border-0 bg-transparent cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              {csvImportError && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                  {csvImportError}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Target Voting Centre
                </label>
                <select
                  value={csvImportStationCode}
                  onChange={(e) => setCsvImportStationCode(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-900"
                >
                  {allStations.map((st) => (
                    <option key={st.id} value={st.code}>
                      {st.stationNo ? `PS #${String(st.stationNo).padStart(2, '0')} — ` : ''}
                      {st.name} ({st.regionName} · {st.registeredVoters} album)
                    </option>
                  ))}
                </select>
              </div>

              {(() => {
                const targetStation = allStations.find((s) => s.code === csvImportStationCode);
                const maxV = targetStation?.registeredVoters || 0;
                const isOver = maxV > 0 && csvImportPreview.totalVotesCast > maxV;
                const focusCode = findFocusCandidate(candidates)?.code || FOCUS_CANDIDATE.code;
                const focusVotes = csvImportPreview.votes[focusCode] || 0;
                const nonZeroRows = candidates
                  .map((c: any) => ({
                    code: c.code,
                    name: c.shortName || c.name,
                    pos: c.ballotPosition,
                    votes: csvImportPreview.votes[c.code] || 0,
                  }))
                  .filter((r) => r.votes > 0)
                  .sort((a, b) => (a.pos ?? 999) - (b.pos ?? 999));

                return (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                        <p className="text-[10px] text-slate-400 font-semibold">Valid Votes</p>
                        <p className="text-base font-black text-slate-900 mt-0.5">
                          {csvImportPreview.validVotes.toLocaleString()}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                        <p className="text-[10px] text-slate-400 font-semibold">Rejected</p>
                        <p className="text-base font-black text-slate-900 mt-0.5">
                          {csvImportPreview.rejectedVotes.toLocaleString()}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200/70">
                        <p className="text-[10px] text-emerald-700 font-bold">Ballot #8</p>
                        <p className="text-base font-black text-emerald-900 mt-0.5">
                          {focusVotes.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {isOver && (
                      <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                        <AlertTriangle size={14} className="shrink-0" />
                        <span>
                          Over-voting: {csvImportPreview.totalVotesCast.toLocaleString()} cast exceeds album max ({maxV.toLocaleString()}).
                        </span>
                      </div>
                    )}

                    <div className="border border-slate-100 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto">
                      {nonZeroRows.length > 0 ? (
                        nonZeroRows.map((row) => (
                          <div
                            key={row.code}
                            className="px-3 py-2 flex items-center justify-between text-xs tabular-nums"
                          >
                            <span className="font-semibold text-slate-700">
                              <span className="text-slate-400 font-mono mr-1.5">#{row.pos}</span>
                              {row.name}
                            </span>
                            <span className="font-extrabold text-slate-900">
                              {row.votes.toLocaleString()}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="p-4 text-center text-xs text-slate-400">
                          All candidate votes in this CSV are 0.
                        </p>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                disabled={importingCsv}
                onClick={() => setCsvImportPreview(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importingCsv || !csvImportStationCode}
                onClick={handleConfirmCsvImport}
                className="flex-1 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold rounded-xl disabled:opacity-40 border-0 cursor-pointer flex items-center justify-center gap-1.5"
              >
                {importingCsv ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Uploading CSV...</span>
                  </>
                ) : (
                  <>
                    <Upload size={13} />
                    <span>Confirm &amp; Save Results</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PINK SHEET RESULTS VIEW MODAL                                         */}
      {/* ===================================================================== */}
      {selectedSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => setSelectedSheet(null)}
        >
          <div
            className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedSheet.stationNo != null && (
                    <span className="font-mono text-[9px] font-black bg-slate-900 text-white px-1.5 py-0.5 rounded">
                      PS #{String(selectedSheet.stationNo).padStart(2, '0')}
                    </span>
                  )}
                  <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                    {selectedSheet.stationName}
                  </h2>
                  <StatusBadge status={selectedSheet.status} overVoting={selectedSheet.overVoting} />
                </div>
                <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                  {selectedSheet.region} · {selectedSheet.stationCode} · Submitted by{' '}
                  <strong className="text-slate-600">{selectedSheet.submittedBy}</strong> ({selectedSheet.updatedAt || selectedSheet.submittedAt})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSheet(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 border-0 bg-transparent cursor-pointer shrink-0"
              >
                <X size={15} />
              </button>
            </div>

            {/* Body: Admin Side-by-Side Photo + OCR Check & Results View */}
            <div className="flex-1 overflow-y-auto">
              <div className="p-4 space-y-4">
                {/* Signed Pink Sheet Photo + Admin OCR Comparison */}
                {isSupervisor && (
                  <div className="space-y-3">
                    {selectedSheet.images && selectedSheet.images.length > 0 && (
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1.5">
                            <ImageIcon size={13} className="text-emerald-700" />
                            Signed Pink Sheet Photo ({selectedSheet.images.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setLightboxIndex(0)}
                            className="text-[11px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1 border-0 bg-transparent p-0 cursor-pointer"
                          >
                            Full Size
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {selectedSheet.images.map((img, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => setLightboxIndex(i)}
                              className="block w-full rounded-lg overflow-hidden border border-slate-200 bg-white hover:border-emerald-500 transition-colors cursor-pointer p-0 text-left"
                            >
                              <img
                                src={img}
                                alt={`Signed pink sheet ${i + 1}`}
                                className="w-full max-h-60 object-contain bg-slate-950/5"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <PinkSheetOcrCompare
                      imageUrls={selectedSheet.images || []}
                      candidates={candidates}
                      manualVotes={selectedSheet.votes || {}}
                      manualValid={selectedSheet.valid || 0}
                      manualRejected={selectedSheet.rejected || 0}
                      manualSpoiled={selectedSheet.spoiled || 0}
                    />
                  </div>
                )}
                {/* Ballot #8 Nii Tan Centre Scorecard inside Dossier */}
                {(() => {
                  const fp = computeFocusPerformance(candidates as any[], selectedSheet.votes, selectedSheet.valid);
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

                {/* Compact Math Integrity Strip */}
                <div className="grid grid-cols-4 divide-x divide-slate-100 bg-slate-50 border border-slate-200/80 rounded-xl text-center">
                  <div className="py-2 px-1">
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Valid</p>
                    <p className="text-xs font-black text-slate-900 tabular-nums">{selectedSheet.valid.toLocaleString()}</p>
                  </div>
                  <div className="py-2 px-1">
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Rejected</p>
                    <p className="text-xs font-black text-slate-900 tabular-nums">{selectedSheet.rejected.toLocaleString()}</p>
                  </div>
                  <div className="py-2 px-1">
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Total Cast</p>
                    <p className={`text-xs font-black tabular-nums ${selectedSheet.overVoting ? 'text-red-600' : 'text-slate-900'}`}>
                      {selectedSheet.totalCast.toLocaleString()}
                    </p>
                  </div>
                  <div className="py-2 px-1">
                    <p className="text-[9px] font-bold text-slate-400 uppercase">Album Max</p>
                    <p className="text-xs font-black text-emerald-700 tabular-nums">
                      {(selectedSheet.registeredVoters || 0).toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* Tabs: Tally | Revision Diff | Audit History */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setDossierTab('tally')}
                      className={`px-2 py-1 text-[10px] font-bold rounded-md border-0 cursor-pointer ${dossierTab === 'tally' ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-500'
                        }`}
                    >
                      Vote Tally
                    </button>
                    {selectedSheet.isRevised && (
                      <button
                        type="button"
                        onClick={() => setDossierTab('diff')}
                        className={`px-2 py-1 text-[10px] font-bold rounded-md border-0 cursor-pointer ${dossierTab === 'diff' ? 'bg-white text-amber-800 shadow-2xs' : 'bg-transparent text-slate-500'
                          }`}
                      >
                        Revision Diff
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDossierTab('history')}
                      className={`px-2 py-1 text-[10px] font-bold rounded-md border-0 cursor-pointer ${dossierTab === 'history' ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-500'
                        }`}
                    >
                      Audit ({selectedSheet.auditHistory?.length || 0})
                    </button>
                  </div>

                  {dossierTab === 'tally' && (
                    <button
                      type="button"
                      onClick={() => setShowZeroInDossier((p) => !p)}
                      className="text-[10px] font-bold text-slate-500 hover:text-slate-800 border-0 bg-transparent cursor-pointer"
                    >
                      {showZeroInDossier ? 'Hide 0-vote rows' : `Show all ${candidates.length}`}
                    </button>
                  )}
                </div>

                {/* Tab Content */}
                {dossierTab === 'tally' && (
                  <div className="border border-slate-200/80 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-60 overflow-y-auto">
                    {(() => {
                      const rows = candidates
                        .map((c: any, i: number) => ({
                          ...c,
                          pos: c.ballotPosition ?? i + 1,
                          votes: selectedSheet.votes?.[c.code] || 0,
                        }))
                        .filter((r) => showZeroInDossier || r.votes > 0)
                        .sort((a, b) => a.pos - b.pos);

                      if (rows.length === 0) {
                        return (
                          <div className="py-6 text-center text-[11px] text-slate-400">
                            All candidates have 0 votes. Click &quot;Show all {candidates.length}&quot; to inspect.
                          </div>
                        );
                      }

                      return rows.map((r) => {
                        const pct = selectedSheet.valid > 0 ? ((r.votes / selectedSheet.valid) * 100).toFixed(1) : '0.0';
                        const isFocus = isFocusCandidate(r);
                        return (
                          <div
                            key={r.id}
                            className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] ${isFocus ? 'bg-amber-50/90' : ''
                              }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`font-mono text-[9px] font-bold w-5 shrink-0 text-center rounded ${isFocus ? 'bg-amber-400 text-slate-950 font-black' : 'text-slate-400'
                                  }`}
                              >
                                {String(r.pos).padStart(2, '0')}
                              </span>
                              <CandidateAvatar candidate={r} size="xs" />
                              <span className={`truncate ${isFocus ? 'font-black text-slate-950' : 'font-bold text-slate-800'}`}>
                                {r.name}
                              </span>
                            </div>
                            <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                              <span className="font-extrabold text-slate-900">{r.votes.toLocaleString()}</span>
                              <span className="text-[9px] text-slate-400 font-semibold">{pct}%</span>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                )}

                {dossierTab === 'diff' && (
                  <div className="space-y-2">
                    {selectedSheet.revisionReason && (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-950">
                        <span className="font-extrabold block text-[10px] text-amber-800 uppercase">
                          Latest Revision Reason
                        </span>
                        &quot;{selectedSheet.revisionReason}&quot;
                      </div>
                    )}
                    {(() => {
                      const candDiffs = candidates
                        .map((c: any, idx: number) => {
                          const prev = selectedSheet.beforeVotes?.[c.code] ?? 0;
                          const curr = selectedSheet.afterVotes?.[c.code] ?? selectedSheet.votes?.[c.code] ?? 0;
                          return {
                            key: c.id,
                            label: `#${String(c.ballotPosition ?? idx + 1).padStart(2, '0')} ${c.name}`,
                            prev,
                            curr,
                            diff: curr - prev,
                            isFocus: isFocusCandidate(c),
                          };
                        })
                        .filter((r) => r.diff !== 0);

                      const extraDiffs: { key: string; label: string; prev: number; curr: number; diff: number; isFocus?: boolean }[] = [];
                      if (selectedSheet.beforeVotes && selectedSheet.afterVotes) {
                        const prevRej = selectedSheet.beforeVotes.REJECTED ?? 0;
                        const currRej = selectedSheet.afterVotes.REJECTED ?? selectedSheet.rejected ?? 0;
                        if (currRej !== prevRej) {
                          extraDiffs.push({ key: 'REJECTED', label: 'Rejected Ballots (Section D)', prev: prevRej, curr: currRej, diff: currRej - prevRej });
                        }
                        const prevSp = selectedSheet.beforeVotes.SPOILED ?? 0;
                        const currSp = selectedSheet.afterVotes.SPOILED ?? selectedSheet.spoiled ?? 0;
                        if (currSp !== prevSp) {
                          extraDiffs.push({ key: 'SPOILED', label: 'Spoiled Ballots (Section C)', prev: prevSp, curr: currSp, diff: currSp - prevSp });
                        }
                      }

                      const allDiffs = [...candDiffs, ...extraDiffs];

                      if (allDiffs.length === 0) {
                        return (
                          <div className="py-5 text-center text-[11px] text-slate-400 border border-slate-200/80 rounded-xl">
                            No vote figures changed on the latest edit (photo or note updated).
                          </div>
                        );
                      }

                      return (
                        <div className="border border-slate-200/80 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-60 overflow-y-auto text-[11px]">
                          {allDiffs.map((r) => (
                            <div
                              key={r.key}
                              className={`px-3 py-1.5 flex items-center justify-between gap-2 ${r.isFocus ? 'bg-amber-50/80' : 'bg-white'}`}
                            >
                              <span className={`truncate ${r.isFocus ? 'font-black text-slate-950' : 'font-bold text-slate-800'}`}>
                                {r.label}
                              </span>
                              <div className="flex items-center gap-2 shrink-0 tabular-nums font-mono text-[10px]">
                                <span className="text-slate-400">{r.prev.toLocaleString()}</span>
                                <span className="text-slate-300">&rarr;</span>
                                <span className="font-extrabold text-slate-900">{r.curr.toLocaleString()}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-bold ${
                                    r.diff > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                                  }`}
                                >
                                  {r.diff > 0 ? `+${r.diff}` : r.diff}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {dossierTab === 'history' && (
                  <div className="border border-slate-200/80 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-72 overflow-y-auto bg-white">
                    {selectedSheet.auditHistory && selectedSheet.auditHistory.length > 0 ? (
                      selectedSheet.auditHistory.map((h) => {
                        const rowDiffs: { key: string; label: string; prev: number; curr: number; diff: number; isFocus?: boolean }[] = [];
                        if (h.beforeVotes && h.afterVotes) {
                          candidates.forEach((c: any, idx: number) => {
                            const prev = h.beforeVotes?.[c.code] ?? 0;
                            const curr = h.afterVotes?.[c.code] ?? 0;
                            if (curr !== prev) {
                              rowDiffs.push({
                                key: c.id,
                                label: `#${String(c.ballotPosition ?? idx + 1).padStart(2, '0')} ${c.shortName || c.name}`,
                                prev,
                                curr,
                                diff: curr - prev,
                                isFocus: isFocusCandidate(c),
                              });
                            }
                          });
                          const prevRej = h.beforeVotes.REJECTED ?? 0;
                          const currRej = h.afterVotes.REJECTED ?? 0;
                          if (currRej !== prevRej) {
                            rowDiffs.push({ key: 'REJECTED', label: 'Rejected', prev: prevRej, curr: currRej, diff: currRej - prevRej });
                          }
                          const prevSp = h.beforeVotes.SPOILED ?? 0;
                          const currSp = h.afterVotes.SPOILED ?? 0;
                          if (currSp !== prevSp) {
                            rowDiffs.push({ key: 'SPOILED', label: 'Spoiled', prev: prevSp, curr: currSp, diff: currSp - prevSp });
                          }
                        }

                        const isRevEntry = h.action === 'Pink Sheet Revised';

                        return (
                          <div key={h.id} className="px-3 py-2.5 text-[11px] space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                                    isRevEntry
                                      ? 'bg-amber-100 text-amber-800'
                                      : h.action.includes('Verified')
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : h.action.includes('Rejected')
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {h.actionLabel || h.action}
                                </span>
                                <span className="font-bold text-slate-800 truncate">{h.user}</span>
                              </div>
                              <span className="text-[9px] font-mono text-slate-400 shrink-0">{h.time}</span>
                            </div>

                            {h.reason && (
                              <p
                                className={`text-[10px] leading-snug rounded-lg px-2 py-1 ${
                                  isRevEntry
                                    ? 'bg-amber-50/90 border border-amber-200/80 text-amber-950 font-medium'
                                    : 'text-slate-500 px-0 py-0'
                                }`}
                              >
                                {isRevEntry ? `Reason: "${h.reason}"` : h.reason}
                              </p>
                            )}

                            {rowDiffs.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {rowDiffs.map((d) => (
                                  <span
                                    key={d.key}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono tabular-nums ${
                                      d.isFocus
                                        ? 'bg-amber-50 border-amber-300 text-slate-950 font-bold'
                                        : 'bg-slate-50 border-slate-200 text-slate-700'
                                    }`}
                                  >
                                    <span className="font-sans font-semibold">{d.label}:</span>
                                    <span className="text-slate-400">{d.prev}</span>
                                    <span>&rarr;</span>
                                    <span className="font-extrabold">{d.curr}</span>
                                    <span className={d.diff > 0 ? 'text-emerald-700 font-bold' : 'text-red-600 font-bold'}>
                                      ({d.diff > 0 ? `+${d.diff}` : d.diff})
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-6 text-center text-[11px] text-slate-400">No audit entries yet.</div>
                    )}
                  </div>
                )}

                {/* Supervisor Governance Panel */}
                {isSupervisor && (
                  <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1">
                        <ShieldCheck size={12} className="text-emerald-600" /> Supervisor Verification
                      </span>
                      <span className="text-[9px] text-slate-400 font-semibold">{userProfile?.name}</span>
                    </div>

                    {(() => {
                      const check = canApproveSubmission(userProfile, selectedSheet);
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
                            value={supervisorNotes}
                            onChange={(e) => setSupervisorNotes(e.target.value)}
                            placeholder="Optional verification notes (e.g., Photo matches tally)"
                            className="w-full h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-600/30"
                          />
                          <div className="flex items-center gap-2">
                            {selectedSheet.status !== 'REJECTED' && (
                              <button
                                type="button"
                                disabled={processingDecision}
                                onClick={() => handleSupervisorDecision(selectedSheet.id, 'REJECTED')}
                                className="flex-1 py-1.5 bg-white hover:bg-red-50 text-red-700 border border-red-200 font-bold text-[11px] rounded-lg cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                              >
                                <XCircle size={12} /> Reject
                              </button>
                            )}
                            {selectedSheet.status !== 'VERIFIED' && (
                              <button
                                type="button"
                                disabled={processingDecision}
                                onClick={() => handleSupervisorDecision(selectedSheet.id, 'VERIFIED')}
                                className="flex-[1.5] py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] rounded-lg border-0 cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                              >
                                <CheckCircle2 size={12} /> Verify &amp; Approve
                              </button>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                <MapPin size={10} /> {selectedSheet.region}
              </span>
              <button
                type="button"
                onClick={() => setSelectedSheet(null)}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] rounded-lg border-0 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <PinkSheetImageLightbox
        images={selectedSheet?.images || []}
        initialIndex={lightboxIndex}
        title={selectedSheet ? `${selectedSheet.stationName} (${selectedSheet.stationCode})` : undefined}
        onClose={() => setLightboxIndex(null)}
      />

      {/* WhatsApp-style Document Scanner Modal */}
      <DocumentScannerModal
        open={showScanner}
        onClose={() => {
          setShowScanner(false);
          setRetakePhotoIndex(null);
        }}
        onCapture={(file, url) => {
          setSelectedPhotos((prev) => {
            if (retakePhotoIndex !== null && prev[retakePhotoIndex]) {
              URL.revokeObjectURL(prev[retakePhotoIndex].previewUrl);
              return prev.map((p, i) => (i === retakePhotoIndex ? { file, previewUrl: url } : p));
            }
            if (prev.length >= 2) {
              URL.revokeObjectURL(url);
              return prev;
            }
            return [...prev, { file, previewUrl: url }];
          });
          setRetakePhotoIndex(null);
        }}
      />
    </div>
  );
}
