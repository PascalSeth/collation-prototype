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
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';
import { isSupervisorOrAbove, canApproveSubmission, ROLE_LABELS } from '../../../lib/rbac';
import CandidateAvatar from '../../../components/CandidateAvatar';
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
  valid: number;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'FLAGGED';
  overVoting: boolean;
  images: string[];
  submissionMethod: string;
  votes: Record<string, number>;
  isRevised?: boolean;
  revisionReason?: string | null;
  revisionDate?: string | null;
  beforeVotes?: Record<string, number> | null;
  afterVotes?: Record<string, number> | null;
  auditHistory?: { id: string; user: string; action: string; actionLabel?: string | null; reason?: string | null; time: string }[];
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
  const [revisionReason, setRevisionReason] = useState('');
  const [agentPassword, setAgentPassword] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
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

  const fetchAll = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const evQuery = selectedEvent?.id ? `?eventId=${selectedEvent.id}` : '';
      const [sheetsRes, stationsRes, profRes] = await Promise.all([
        fetch(`/api/pink-sheets${evQuery}`),
        fetch(`/api/setup/centers${evQuery}`),
        fetch('/api/auth/profile'),
      ]);

      if (sheetsRes.ok) {
        const data: PinkSheetItem[] = (await sheetsRes.json()) || [];
        setPinkSheets(data);
        setSelectedSheet((prev) => (prev ? data.find((p) => p.id === prev.id) || null : null));
      }
      if (stationsRes.ok) {
        setAllStations((await stationsRes.json()) || []);
      }
      if (profRes.ok) {
        setUserProfile(await profRes.json());
      }
    } catch (err) {
      console.error('Error loading pink sheets workspace:', err);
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

  // Clean up object preview URL on change/unmount
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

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
      return;
    }

    const existing = sheetByStationCode.get(station.code);
    if (existing) {
      setIsRevisionMode(true);
      setCandidateVotes({ ...(existing.votes || {}) });
      setRejectedVotes(existing.rejected || 0);
    } else {
      setIsRevisionMode(false);
      setCandidateVotes({});
      setRejectedVotes(0);
    }
  }

  function openSubmitModalForStation(station?: StationItem) {
    setSelectedFile(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
    }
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
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setErrorMsg('');
  }

  function clearSelectedFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl('');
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
      if (focusCandidate && c.id === focusCandidate.id) return false;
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
      const res = await fetch('/api/pink-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: selectedEvent?.id,
          stationCode: selectedStation.code,
          submittedById: userProfile?.id,
          rejectedVotes: rejectedVotes || 0,
          votes: candidateVotes,
          revisionReason: isRevisionMode ? revisionReason.trim() || undefined : undefined,
          imageUrls: [],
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
    <div className="space-y-3 sm:space-y-4 font-sans">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <FileText size={15} className="text-emerald-700 shrink-0" />
            <span className="truncate">Pink Sheets &amp; Centre Returns</span>
          </h1>
          <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-0.5 truncate">
            {selectedEvent?.name || 'Active Election'} · {totalCentres} voting centres · {candidates.length} candidates
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={csvFileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => csvFileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200/90 text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
          >
            <Upload size={12} />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={() => openSubmitModalForStation()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-bold rounded-lg shadow-2xs transition-colors border-0 cursor-pointer"
          >
            <Plus size={12} />
            <span>Submit Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => fetchAll(true)}
            aria-label="Refresh pink sheets"
            className="p-1.5 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-800 border border-slate-200/80 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Subtle Feedback Notice */}
      {backupNotice && (
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center justify-between gap-2">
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
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl overflow-hidden">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap border-b border-amber-200/70">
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer border-0"
              >
                {syncingOffline ? <Loader2 size={11} className="animate-spin" /> : <CloudUpload size={11} />}
                <span>{syncingOffline ? 'Syncing...' : 'Sync All Now'}</span>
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
                    className="px-3.5 py-2.5 bg-white/75 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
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
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer border-0"
                      >
                        <CloudUpload size={11} /> Sync
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportOfflineEntryCsv(entry)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer"
                      >
                        <Share2 size={11} /> Export CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyWhatsApp(entry)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer"
                      >
                        <Copy size={11} /> WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => setOfflineQueue(removeOfflineQueueEntry(entry.id))}
                        aria-label="Remove offline entry"
                        className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 border-0 bg-transparent cursor-pointer"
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

      {/* Unified Segmented KPI Strip */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-slate-100">
          <div className="px-3.5 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Centres In</span>
              <span className="text-[10px] font-bold text-emerald-700 tabular-nums">{coveragePct.toFixed(0)}%</span>
            </div>
            <p className="text-sm sm:text-base font-black text-slate-900 mt-0.5 tabular-nums leading-tight">
              {submittedCount}
              <span className="text-xs font-semibold text-slate-400"> / {totalCentres}</span>
            </p>
            <div className="w-full h-1 bg-slate-100 rounded-full mt-1.5 overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${coveragePct}%` }} />
            </div>
          </div>

          <div className="px-3.5 py-2.5 bg-amber-50/60">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black text-amber-800 uppercase tracking-wider">
                Ballot #{FOCUS_CANDIDATE.ballotPosition} Nii Tan
              </span>
              <span className="text-[10px] font-bold text-amber-700 tabular-nums">
                {focusSheetTotals.share}%
              </span>
            </div>
            <p className="text-sm sm:text-base font-black text-slate-900 mt-0.5 tabular-nums leading-tight">
              {focusSheetTotals.totalFocusVotes.toLocaleString()}{' '}
              <span className="text-[10px] font-semibold text-slate-500">votes</span>
            </p>
            <p className="text-[10px] text-amber-800/80 font-semibold mt-0.5 tabular-nums">
              Leading in {focusSheetTotals.centresLeading}/{submittedCount || totalCentres} centres
            </p>
          </div>

          <div className="px-3.5 py-2.5">
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Verified</span>
            <p className="text-sm sm:text-base font-black text-emerald-700 mt-0.5 tabular-nums leading-tight">
              {verifiedCount}
            </p>
            <p className="text-[10px] text-slate-400 font-medium mt-0.5">Confirmed by supervisor</p>
          </div>

          <div className="px-3.5 py-2.5">
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Pending / Flagged</span>
            <p className={`text-sm sm:text-base font-black mt-0.5 tabular-nums leading-tight ${flaggedCount > 0 ? 'text-red-600' : 'text-amber-600'}`}>
              {pendingCount}
              {flaggedCount > 0 && <span className="text-xs text-red-600"> · {flaggedCount} flag</span>}
            </p>
            <p className="text-[10px] text-slate-400 font-medium mt-0.5">
              {flaggedCount > 0 ? 'Flagged excluded from totals' : 'Awaiting supervisor check'}
            </p>
          </div>
        </div>
      </div>

      {/* Mode Switcher + Compact Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-2.5 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="grid grid-cols-2 sm:flex bg-slate-100 p-0.5 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setActiveView('centres')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all border-0 cursor-pointer ${
              activeView === 'centres' ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Centres ({totalCentres})
          </button>
          <button
            type="button"
            onClick={() => setActiveView('sheets')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all border-0 cursor-pointer ${
              activeView === 'sheets' ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Submitted ({submittedCount})
          </button>
        </div>

        <div className="relative flex-1 min-w-[160px]">
          <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search centre, PS #, region..."
            className="w-full h-7 pl-7 pr-3 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-600/30 focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="h-7 px-2 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] font-semibold text-slate-600 focus:outline-none cursor-pointer"
          >
            {uniqueRegions.map((r) => (
              <option key={r} value={r}>
                {r === 'All' ? 'All Regions' : r}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-7 px-2 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] font-semibold text-slate-600 focus:outline-none cursor-pointer"
          >
            <option value="All">All Status</option>
            {activeView === 'centres' && <option value="AWAITING">Awaiting</option>}
            <option value="PENDING">Pending</option>
            <option value="VERIFIED">Verified</option>
            <option value="FLAGGED">Flagged / Rejected</option>
          </select>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="bg-white border border-slate-200/80 rounded-xl py-12 flex items-center justify-center gap-2 text-slate-400 text-xs">
          <Loader2 size={16} className="animate-spin text-emerald-700" />
          <span className="font-semibold">Loading voting centres &amp; pink sheets...</span>
        </div>
      ) : activeView === 'centres' ? (
        /* 31 Regional Voting Centres Coverage Grid */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {filteredCentres.length > 0 ? (
            filteredCentres.map((st) => {
              const sheet = sheetByStationCode.get(st.code);
              const castPct =
                sheet && st.registeredVoters > 0
                  ? Math.min(100, Math.round((sheet.totalCast / st.registeredVoters) * 100))
                  : 0;
              const isLockedForUser = false;

              return (
                <div
                  key={st.id}
                  className={`bg-white rounded-xl border p-3 shadow-2xs transition-colors flex flex-col justify-between gap-2.5 ${
                    sheet?.overVoting
                      ? 'border-red-200 bg-red-50/20'
                      : sheet?.status === 'VERIFIED'
                      ? 'border-emerald-200/80'
                      : 'border-slate-200/80 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {st.stationNo != null && (
                            <span className="font-mono text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-900 text-white shrink-0">
                              PS #{String(st.stationNo).padStart(2, '0')}
                            </span>
                          )}
                          <p className="text-xs font-extrabold text-slate-900 truncate">{st.name}</p>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {st.regionName}
                          {st.centreNo != null ? ` · Centre ${st.centreNo}` : ''} · {st.code}
                        </p>
                      </div>
                      <StatusBadge status={sheet ? sheet.status : 'AWAITING'} overVoting={sheet?.overVoting} />
                    </div>

                    {/* Album Max vs Cast Meter */}
                    <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1">
                      <div className="flex items-center justify-between text-[10px] tabular-nums">
                        <span className="text-slate-500 font-semibold">
                          {sheet ? (
                            <>
                              Cast: <strong className={sheet.overVoting ? 'text-red-600' : 'text-slate-800'}>{sheet.totalCast.toLocaleString()}</strong>
                              <span className="text-slate-400"> / {st.registeredVoters.toLocaleString()}</span>
                            </>
                          ) : (
                            <>
                              Max Voters (Album): <strong className="text-slate-800">{st.registeredVoters.toLocaleString()}</strong>
                            </>
                          )}
                        </span>
                        {sheet ? (
                          <span className={`font-bold ${sheet.overVoting ? 'text-red-600' : 'text-emerald-700'}`}>
                            {castPct}%
                          </span>
                        ) : (
                          <span className="text-[9px] text-slate-400 font-medium">No return yet</span>
                        )}
                      </div>
                      <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            sheet?.overVoting ? 'bg-red-500' : sheet ? 'bg-emerald-500' : 'bg-slate-200'
                          }`}
                          style={{ width: `${sheet ? castPct : 0}%` }}
                        />
                      </div>

                      {/* Ballot #8 Nii Tan Centre Score Strip */}
                      {sheet && (() => {
                        const fp = computeFocusPerformance(candidates as any[], sheet.votes, sheet.valid);
                        return (
                          <div
                            className={`mt-2 px-2 py-1 rounded-lg border flex items-center justify-between gap-2 text-[10px] tabular-nums ${
                              fp.isFocusLeading
                                ? 'bg-amber-50/90 border-amber-300 text-slate-900'
                                : 'bg-slate-50 border-slate-200/80 text-slate-700'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1 font-extrabold">
                              <span className="px-1 py-0.2 rounded bg-amber-400 text-slate-950 text-[8px] font-black">
                                #8
                              </span>
                              <span>Nii Tan</span>
                            </span>
                            <span className="font-black text-slate-900">
                              {fp.focusVotes.toLocaleString()}{' '}
                              <span className="font-semibold text-slate-500">({fp.focusShare}%)</span>
                              {fp.focusRank && (
                                <span
                                  className={`ml-1 px-1 py-0.2 rounded text-[8px] font-extrabold ${
                                    fp.isFocusLeading
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  #{fp.focusRank}
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="flex items-center justify-between gap-1.5 pt-1">
                    {sheet ? (
                      <>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 min-w-0">
                          {sheet.images.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded">
                              <ImageIcon size={9} /> Photo
                            </span>
                          )}
                          {sheet.isRevised && (
                            <span className="inline-flex items-center gap-0.5 text-amber-700 font-bold bg-amber-50 px-1.5 py-0.5 rounded">
                              <History size={9} /> Revised
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openDossier(sheet, 'tally')}
                            className="px-2 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border-0 cursor-pointer inline-flex items-center gap-1"
                          >
                            <Eye size={10} /> Inspect
                          </button>
                          {!isLockedForUser && (
                            <button
                              type="button"
                              onClick={() => openSubmitModalForStation(st)}
                              className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg cursor-pointer inline-flex items-center gap-1"
                            >
                              <Edit3 size={10} /> Revise
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openSubmitModalForStation(st)}
                        className="w-full py-1.5 bg-slate-900 hover:bg-emerald-800 text-white text-[10px] font-bold rounded-lg transition-colors border-0 cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Plus size={11} /> Submit Pink Sheet
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="col-span-full bg-white rounded-xl border border-slate-200/80 py-10 text-center text-xs text-slate-400">
              No voting centres match your filters.
            </div>
          )}
        </div>
      ) : (
        /* Submitted Pink Sheets List */
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
          {filteredSheets.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {filteredSheets.map((ps) => {
                const maxV = ps.registeredVoters || 0;
                const matchedStation = allStations.find((s) => s.code === ps.stationCode);
                const topScored = candidates
                  .map((c: any) => ({ ...c, v: ps.votes?.[c.code] || 0 }))
                  .filter((c) => c.v > 0)
                  .sort((a, b) => b.v - a.v)
                  .slice(0, 3);
                const isLockedForUser = false;

                return (
                  <div
                    key={ps.id}
                    className="p-3 sm:px-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {ps.stationNo != null && (
                          <span className="font-mono text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-900 text-white">
                            PS #{String(ps.stationNo).padStart(2, '0')}
                          </span>
                        )}
                        <p className="text-xs font-extrabold text-slate-900 truncate">{ps.stationName}</p>
                        <StatusBadge status={ps.status} overVoting={ps.overVoting} />
                        {ps.isRevised && (
                          <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-50 text-amber-700 border border-amber-200">
                            Revised
                          </span>
                        )}
                        {ps.images.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] font-bold rounded bg-emerald-50 text-emerald-700">
                            <ImageIcon size={9} /> Photo
                          </span>
                        )}
                      </div>

                      <p className="text-[10px] text-slate-400">
                        {ps.region} · By <strong className="text-slate-600">{ps.submittedBy}</strong> · {ps.updatedAt || ps.submittedAt}
                      </p>

                      {(() => {
                        const fp = computeFocusPerformance(candidates as any[], ps.votes, ps.valid);
                        const otherTop = topScored.filter((c) => !isFocusCandidate(c)).slice(0, 2);
                        return (
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded font-extrabold border tabular-nums ${
                                fp.isFocusLeading
                                  ? 'bg-amber-50 text-slate-950 border-amber-300'
                                  : 'bg-amber-50/50 text-slate-800 border-amber-200/80'
                              }`}
                            >
                              <span className="text-amber-700 font-black">#8 Nii Tan</span>
                              <span>{fp.focusVotes}</span>
                              {fp.focusRank && (
                                <span className="text-[9px] text-emerald-700 font-bold">· Rank #{fp.focusRank}</span>
                              )}
                            </span>
                            {otherTop.map((c) => (
                              <span
                                key={c.code}
                                className="inline-flex items-center gap-1 text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-semibold"
                              >
                                <span className="truncate max-w-[90px]">{c.shortName}</span>
                                <strong className="text-slate-900 tabular-nums">{c.v}</strong>
                              </span>
                            ))}
                          </div>
                        );
                      })()}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                      <div className="text-left sm:text-right tabular-nums">
                        <p className={`text-xs font-black ${ps.overVoting ? 'text-red-600' : 'text-slate-900'}`}>
                          {ps.totalCast.toLocaleString()}
                          {maxV > 0 && <span className="text-[10px] font-semibold text-slate-400"> / {maxV.toLocaleString()}</span>}
                        </p>
                        <p className="text-[9px] text-slate-400">
                          {ps.valid.toLocaleString()} valid · {ps.rejected.toLocaleString()} rej
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDossier(ps, 'tally')}
                          className="px-2.5 py-1.5 text-[10px] font-bold bg-slate-900 hover:bg-emerald-800 text-white rounded-lg border-0 cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye size={11} />
                          <span>{isSupervisor && ps.status === 'PENDING' ? 'Verify' : 'Inspect'}</span>
                        </button>
                        {!isLockedForUser && matchedStation && (
                          <button
                            type="button"
                            onClick={() => openSubmitModalForStation(matchedStation)}
                            className="p-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg cursor-pointer"
                            title="Revise Pink Sheet"
                          >
                            <Edit3 size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-12 text-center space-y-2">
              <p className="text-xs font-bold text-slate-500">No pink sheets submitted yet</p>
              <p className="text-[11px] text-slate-400">
                Switch to Centres view or click &quot;Submit Sheet&quot; to record the first voting centre return.
              </p>
            </div>
          )}
        </div>
      )}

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
              className={`px-4 py-2.5 border-b shrink-0 transition-colors ${
                isOverVoting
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
                    <strong>Over-Voting Detected:</strong> Total cast ({calculatedTotalCast.toLocaleString()}) exceeds{' '}
                    <strong>{selectedStation?.name}</strong>&apos;s album max ({activeMaxVoters.toLocaleString()}). Submitting will auto-flag this sheet as <strong>REJECTED</strong> and log a Critical Incident.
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
                                className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 border-0 cursor-pointer ${
                                  isPicked ? 'bg-emerald-50 text-emerald-900' : 'bg-transparent hover:bg-slate-50 text-slate-700'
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

              {/* 2. Ballot #8 Priority Entry + Remaining 31 Candidates */}
              <div className="space-y-2.5">
                {focusCandidate && (
                  <div className="rounded-xl border-2 border-amber-300 bg-amber-50/80 p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <CandidateAvatar candidate={focusCandidate} size="md" />
                        <span className="absolute -bottom-1 -right-1 px-1 py-0.2 rounded bg-amber-400 text-slate-950 text-[8px] font-black leading-tight">
                          #8
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9px] font-black uppercase tracking-wider text-amber-800">
                            Ballot #8 · Priority Entry
                          </span>
                          {calculatedValidVotes > 0 && modalFocusPerf.focusRank && (
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9px] font-extrabold ${
                                modalFocusPerf.isFocusLeading
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-white border border-amber-300 text-slate-800'
                              }`}
                            >
                              {modalFocusPerf.isFocusLeading
                                ? `Leading #1 (${modalFocusPerf.margin >= 0 ? `+${modalFocusPerf.margin}` : modalFocusPerf.margin})`
                                : `Rank #${modalFocusPerf.focusRank} (${modalFocusPerf.margin})`}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-black text-slate-950 truncate mt-0.5">
                          {focusCandidate.name}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end shrink-0">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={(candidateVotes[focusCandidate.code || FOCUS_CANDIDATE.code] ?? 0) === 0 ? '' : candidateVotes[focusCandidate.code || FOCUS_CANDIDATE.code]}
                        onChange={(e) => {
                          const num = Math.max(0, parseInt(e.target.value, 10) || 0);
                          const code = focusCandidate.code || FOCUS_CANDIDATE.code;
                          setCandidateVotes((prev) => ({ ...prev, [code]: num }));
                        }}
                        placeholder="0"
                        className="w-20 h-9 px-2.5 bg-white border-2 border-amber-400 rounded-lg text-right text-sm font-black text-slate-950 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                      />
                      <span className="text-[9px] font-semibold text-amber-800 mt-0.5 tabular-nums">
                        {calculatedValidVotes > 0 ? `${modalFocusPerf.focusShare}% share` : 'Enter #8 votes'}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                  <label className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                    2. Other Contesting Candidates ({Math.max(0, candidates.length - (focusCandidate ? 1 : 0))})
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOnlyEnteredCandidates((p) => !p)}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded-md border cursor-pointer transition-colors ${
                        onlyEnteredCandidates
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {onlyEnteredCandidates ? 'Showing Scored' : 'Scored Only'}
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={candidateSearch}
                    onChange={(e) => setCandidateSearch(e.target.value)}
                    placeholder="Quick-filter by ballot # or candidate name..."
                    className="w-full h-7 pl-7 pr-6 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-600/30 focus:bg-white"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {modalFilteredCandidates.map((c: any, idx: number) => {
                    const ballotPos = c.ballotPosition ?? idx + 1;
                    const val = candidateVotes[c.code] ?? 0;
                    return (
                      <div
                        key={c.id}
                        className={`px-2 py-1.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                          val > 0 ? 'bg-emerald-50/40 border-emerald-200/80' : 'bg-slate-50/60 border-slate-200/70'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[9px] font-black text-slate-400 w-5 shrink-0 text-center">
                            {String(ballotPos).padStart(2, '0')}
                          </span>
                          <CandidateAvatar candidate={c} size="xs" />
                          <span className="text-[11px] font-bold text-slate-800 truncate">{c.name}</span>
                        </div>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={val === 0 ? '' : val}
                          onChange={(e) => {
                            const num = Math.max(0, parseInt(e.target.value, 10) || 0);
                            setCandidateVotes((prev) => ({ ...prev, [c.code]: num }));
                          }}
                          placeholder="0"
                          className="w-16 h-7 px-2 bg-white border border-slate-200 rounded-md text-right text-xs font-extrabold text-slate-900 tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-600/40 shrink-0"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Rejected Ballots Row */}
                <div className="px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold text-slate-700">Rejected / Spoilt Ballots</p>
                    <p className="text-[9px] text-slate-400">Added to valid votes to compute total cast</p>
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={rejectedVotes === 0 ? '' : rejectedVotes}
                    onChange={(e) => setRejectedVotes(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    placeholder="0"
                    className="w-20 h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-right text-xs font-extrabold text-slate-900 tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-600/40"
                  />
                </div>
              </div>

              {/* Optional Revision Note (if revising) */}
              {isRevisionMode && (
                <div className="space-y-1">
                  <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                    Revision Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={revisionReason}
                    onChange={(e) => setRevisionReason(e.target.value)}
                    placeholder="Optional note for audit trail (e.g., Recount verified)"
                    className="w-full p-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-600/40"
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
                disabled={submitting || !selectedStation?.code}
                className="flex-1 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold rounded-xl disabled:opacity-40 transition-colors border-0 cursor-pointer flex items-center justify-center gap-1.5"
              >
                {submitting ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Saving results...</span>
                  </>
                ) : !isOnline ? (
                  'Save Offline (Browser Cache)'
                ) : isRevisionMode ? (
                  'Save Updated Results'
                ) : (
                  'Save Results'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ADMIN CSV IMPORT PREVIEW MODAL                                        */}
      {/* ===================================================================== */}
      {csvImportPreview && (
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
                  .sort((a, b) => b.votes - a.votes);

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
      {/* SIDE-BY-SIDE VERIFICATION DOSSIER MODAL (Photo Proof vs. Numbers)     */}
      {/* ===================================================================== */}
      {selectedSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white w-full sm:max-w-4xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh]">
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

            {/* Body: Side-by-Side Photo Proof (Left) & Numbers/Governance (Right) */}
            <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-y-auto md:overflow-hidden">
              {/* Left 5 Cols: Physical Pink Sheet Photo Viewer */}
              <div className="md:col-span-5 bg-slate-900/5 border-b md:border-b-0 md:border-r border-slate-200/80 p-3.5 flex flex-col gap-2.5 md:overflow-y-auto">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                    <ImageIcon size={11} /> Signed Pink Sheet Photo
                  </span>
                  {selectedSheet.images[0] && (
                    <a
                      href={selectedSheet.images[0]}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                    >
                      Full Size <ExternalLink size={10} />
                    </a>
                  )}
                </div>

                {selectedSheet.images && selectedSheet.images.length > 0 ? (
                  <div className="space-y-2">
                    {selectedSheet.images.map((img, i) => (
                      <a
                        key={i}
                        href={img}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-xl overflow-hidden border border-slate-200 bg-white shadow-2xs"
                      >
                        <img
                          src={img}
                          alt={`Signed pink sheet ${i + 1}`}
                          className="w-full max-h-72 md:max-h-96 object-contain bg-slate-950/5"
                        />
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="flex-1 min-h-[140px] rounded-xl border border-dashed border-slate-300 bg-white/70 flex flex-col items-center justify-center p-4 text-center">
                    <ImageIcon size={20} className="text-slate-300 mb-1.5" />
                    <p className="text-[11px] font-bold text-slate-500">No photo attached</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Ask the centre agent to upload a photo via Revise for visual verification.
                    </p>
                  </div>
                )}
              </div>

              {/* Right 7 Cols: Math Integrity, Tally / Diff / History, Supervisor Decision */}
              <div className="md:col-span-7 p-3.5 space-y-3 md:overflow-y-auto">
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
                      className={`px-2 py-1 text-[10px] font-bold rounded-md border-0 cursor-pointer ${
                        dossierTab === 'tally' ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-500'
                      }`}
                    >
                      Vote Tally
                    </button>
                    {selectedSheet.isRevised && (
                      <button
                        type="button"
                        onClick={() => setDossierTab('diff')}
                        className={`px-2 py-1 text-[10px] font-bold rounded-md border-0 cursor-pointer ${
                          dossierTab === 'diff' ? 'bg-white text-amber-800 shadow-2xs' : 'bg-transparent text-slate-500'
                        }`}
                      >
                        Revision Diff
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDossierTab('history')}
                      className={`px-2 py-1 text-[10px] font-bold rounded-md border-0 cursor-pointer ${
                        dossierTab === 'history' ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-500'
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
                        .sort((a, b) => b.votes - a.votes || a.pos - b.pos);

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
                            className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                              isFocus ? 'bg-amber-50/90' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`font-mono text-[9px] font-bold w-5 shrink-0 text-center rounded ${
                                  isFocus ? 'bg-amber-400 text-slate-950 font-black' : 'text-slate-400'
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
                        <span className="font-extrabold block text-[10px] text-amber-800 uppercase">Revision Reason</span>
                        &quot;{selectedSheet.revisionReason}&quot;
                      </div>
                    )}
                    <div className="border border-slate-200/80 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-52 overflow-y-auto text-[11px]">
                      {candidates
                        .map((c: any) => {
                          const prev = selectedSheet.beforeVotes?.[c.code] ?? 0;
                          const curr = selectedSheet.votes?.[c.code] ?? 0;
                          return { ...c, prev, curr, diff: curr - prev };
                        })
                        .filter((r) => r.diff !== 0)
                        .map((r) => (
                          <div key={r.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800 truncate">{r.name}</span>
                            <div className="flex items-center gap-2 shrink-0 tabular-nums font-mono text-[10px]">
                              <span className="text-slate-400">{r.prev}</span>
                              <span className="text-slate-300">&rarr;</span>
                              <span className="font-extrabold text-slate-900">{r.curr}</span>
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
                  </div>
                )}

                {dossierTab === 'history' && (
                  <div className="border border-slate-200/80 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-56 overflow-y-auto">
                    {selectedSheet.auditHistory && selectedSheet.auditHistory.length > 0 ? (
                      selectedSheet.auditHistory.map((h) => (
                        <div key={h.id} className="px-3 py-2 text-[11px] space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800">{h.action}</span>
                            <span className="text-[9px] font-mono text-slate-400 shrink-0">{h.time}</span>
                          </div>
                          <p className="text-[10px] text-slate-500">
                            By <strong>{h.user}</strong>
                            {h.reason ? ` — ${h.reason}` : ''}
                          </p>
                        </div>
                      ))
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
                                <CheckCircle2 size={12} /> Verify &amp; Lock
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
    </div>
  );
}
