export interface OfflinePinkSheetEntry {
  id: string;
  eventId: string;
  stationCode: string;
  stationName: string;
  regionName: string;
  stationNo: number | null;
  registeredVoters: number;
  rejectedVotes: number;
  spoiledVotes?: number;
  votes: Record<string, number>;
  revisionReason?: string;
  savedAt: string;
  agentName?: string;
  lastError?: string;
}

export interface CsvCandidateMeta {
  code: string;
  name: string;
  shortName?: string;
  ballotPosition?: number;
}

export interface ParsedPinkSheetCsv {
  stationCode: string;
  stationName: string;
  regionName: string;
  rejectedVotes: number;
  spoiledVotes: number;
  votes: Record<string, number>;
  validVotes: number;
  totalVotesCast: number;
  matchedRows: number;
}

const OFFLINE_QUEUE_KEY = 'ndc_offline_pink_sheets_v1';

export function loadOfflineQueue(): OfflinePinkSheetEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistOfflineQueue(entries: OfflinePinkSheetEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(entries));
  } catch {
    // ignore quota errors
  }
}

export function upsertOfflineQueueEntry(entry: OfflinePinkSheetEntry): OfflinePinkSheetEntry[] {
  const existing = loadOfflineQueue();
  const filtered = existing.filter(
    (e) => !(e.stationCode === entry.stationCode && e.eventId === entry.eventId)
  );
  const next = [entry, ...filtered];
  persistOfflineQueue(next);
  return next;
}

export function removeOfflineQueueEntry(id: string): OfflinePinkSheetEntry[] {
  const next = loadOfflineQueue().filter((e) => e.id !== id);
  persistOfflineQueue(next);
  return next;
}

export function markOfflineQueueError(id: string, errorMessage: string): OfflinePinkSheetEntry[] {
  const next = loadOfflineQueue().map((e) =>
    e.id === id ? { ...e, lastError: errorMessage } : e
  );
  persistOfflineQueue(next);
  return next;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function buildPinkSheetCsv(params: {
  stationCode: string;
  stationName: string;
  regionName: string;
  rejectedVotes: number;
  spoiledVotes?: number;
  votes: Record<string, number>;
  candidates: CsvCandidateMeta[];
}): string {
  const header = [
    'StationCode',
    'StationName',
    'Region',
    'BallotPos',
    'CandidateCode',
    'CandidateName',
    'Votes',
  ].join(',');

  const sortedCandidates = [...params.candidates].sort(
    (a, b) => (a.ballotPosition ?? 999) - (b.ballotPosition ?? 999)
  );

  const rows = sortedCandidates.map((c, idx) =>
    [
      escapeCsvCell(params.stationCode),
      escapeCsvCell(params.stationName),
      escapeCsvCell(params.regionName),
      escapeCsvCell(c.ballotPosition ?? idx + 1),
      escapeCsvCell(c.code),
      escapeCsvCell(c.name),
      escapeCsvCell(Math.max(0, Math.floor(Number(params.votes[c.code]) || 0))),
    ].join(',')
  );

  rows.push(
    [
      escapeCsvCell(params.stationCode),
      escapeCsvCell(params.stationName),
      escapeCsvCell(params.regionName),
      '0',
      'REJECTED',
      'Rejected Ballots',
      escapeCsvCell(Math.max(0, Math.floor(Number(params.rejectedVotes) || 0))),
    ].join(',')
  );

  rows.push(
    [
      escapeCsvCell(params.stationCode),
      escapeCsvCell(params.stationName),
      escapeCsvCell(params.regionName),
      '0',
      'SPOILED',
      'Spoiled Ballots',
      escapeCsvCell(Math.max(0, Math.floor(Number(params.spoiledVotes) || 0))),
    ].join(',')
  );

  return [header, ...rows].join('\r\n');
}

export function buildCsvFilename(stationCode: string, stationName: string): string {
  const safeName = stationName
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 36);
  return `${stationCode}_${safeName || 'Centre'}.csv`;
}

export function downloadPinkSheetCsv(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Uses native Web Share API with file attachment on supported phones (so agents can
 * send the CSV straight to WhatsApp in one tap) and falls back to file download on desktop.
 */
export async function shareOrDownloadPinkSheetCsv(params: {
  csvContent: string;
  filename: string;
  stationName: string;
  regionName: string;
}): Promise<'shared' | 'downloaded'> {
  if (typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.share) {
    try {
      const file = new File([params.csvContent], params.filename, { type: 'text/csv' });
      const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await navigator.share({
          title: `NDC Results — ${params.stationName}`,
          text: `Pink sheet CSV for ${params.stationName} (${params.regionName}). Upload via Admin CSV Import.`,
          files: [file],
        });
        return 'shared';
      }
    } catch (err: unknown) {
      // If user cancelled the share sheet, don't force a download
      if (err instanceof Error && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  downloadPinkSheetCsv(params.csvContent, params.filename);
  return 'downloaded';
}

export function buildWhatsAppSummary(params: {
  stationCode: string;
  stationName: string;
  regionName: string;
  registeredVoters: number;
  rejectedVotes: number;
  spoiledVotes?: number;
  votes: Record<string, number>;
  candidates: CsvCandidateMeta[];
}): string {
  const entries = params.candidates
    .map((c, idx) => ({
      pos: c.ballotPosition ?? idx + 1,
      code: c.code,
      name: c.shortName || c.name,
      votes: Math.max(0, Math.floor(Number(params.votes[c.code]) || 0)),
    }))
    .filter((x) => x.votes > 0)
    .sort((a, b) => b.votes - a.votes || a.pos - b.pos);

  const valid = entries.reduce((s, x) => s + x.votes, 0);
  const rej = Math.max(0, Math.floor(Number(params.rejectedVotes) || 0));
  const spoiled = Math.max(0, Math.floor(Number(params.spoiledVotes) || 0));
  const cast = valid + rej;

  const lines = [
    `*NDC 2026 RESULTS — ${params.stationName.toUpperCase()}*`,
    `Centre: ${params.stationCode} | Region: ${params.regionName}`,
    `Valid: ${valid} | Rejected: ${rej} | In Box: ${cast}/${params.registeredVoters} | Spoiled: ${spoiled}`,
    '',
    ...entries.map((e) => `#${e.pos} ${e.name}: *${e.votes}*`),
  ];

  return lines.join('\n');
}

export function parsePinkSheetCsv(
  csvText: string,
  candidates: CsvCandidateMeta[]
): { data: ParsedPinkSheetCsv | null; error?: string } {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { data: null, error: 'CSV file is empty.' };
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { data: null, error: 'CSV file must contain a header row and at least one vote row.' };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const idxStationCode = headers.findIndex((h) => h === 'stationcode' || h === 'centrecode' || h === 'centercode' || h === 'code');
  const idxStationName = headers.findIndex((h) => h === 'stationname' || h === 'centrename' || h === 'centername');
  const idxRegion = headers.findIndex((h) => h === 'region' || h === 'regionname');
  const idxBallotPos = headers.findIndex((h) => h === 'ballotpos' || h === 'ballotposition' || h === 'ballot' || h === 'pos');
  const idxCandCode = headers.findIndex((h) => h === 'candidatecode' || h === 'candcode');
  const idxVotes = headers.findIndex((h) => h === 'votes' || h === 'votescount' || h === 'count');

  if (idxVotes === -1 || (idxCandCode === -1 && idxBallotPos === -1)) {
    return {
      data: null,
      error: 'Invalid CSV format. Expected columns: StationCode, BallotPos, CandidateCode, Votes.',
    };
  }

  const codeByUpper = new Map<string, string>();
  const codeByPos = new Map<number, string>();
  candidates.forEach((c, i) => {
    codeByUpper.set(c.code.toUpperCase(), c.code);
    codeByPos.set(c.ballotPosition ?? i + 1, c.code);
  });

  let stationCode = '';
  let stationName = '';
  let regionName = '';
  let rejectedVotes = 0;
  let spoiledVotes = 0;
  const votes: Record<string, number> = {};
  let matchedRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (!stationCode && idxStationCode !== -1 && cols[idxStationCode]) {
      stationCode = cols[idxStationCode].trim().toUpperCase();
    }
    if (!stationName && idxStationName !== -1 && cols[idxStationName]) {
      stationName = cols[idxStationName].trim();
    }
    if (!regionName && idxRegion !== -1 && cols[idxRegion]) {
      regionName = cols[idxRegion].trim();
    }

    const rawVotes = cols[idxVotes] ?? '0';
    const parsedVotes = Math.floor(Number(rawVotes.replace(/,/g, '')));
    if (Number.isNaN(parsedVotes) || parsedVotes < 0) {
      return { data: null, error: `Invalid vote count "${rawVotes}" on row ${i + 1}.` };
    }

    const rawCandCode = idxCandCode !== -1 ? (cols[idxCandCode] || '').trim().toUpperCase() : '';
    const rawPos = idxBallotPos !== -1 ? parseInt(cols[idxBallotPos] || '', 10) : NaN;

    if (rawCandCode === 'SPOILED' || rawCandCode === 'SPOILED_BALLOTS') {
      spoiledVotes = parsedVotes;
      matchedRows++;
      continue;
    }

    if (rawCandCode === 'REJECTED' || rawCandCode === 'REJECTED_BALLOTS' || rawPos === 0) {
      rejectedVotes = parsedVotes;
      matchedRows++;
      continue;
    }

    const resolvedCode =
      (rawCandCode && codeByUpper.get(rawCandCode)) ||
      (!Number.isNaN(rawPos) && codeByPos.get(rawPos)) ||
      null;

    if (resolvedCode) {
      votes[resolvedCode] = parsedVotes;
      matchedRows++;
    }
  }

  if (matchedRows === 0) {
    return { data: null, error: 'No matching candidate rows found in this CSV.' };
  }

  const validVotes = Object.values(votes).reduce((s, v) => s + v, 0);

  return {
    data: {
      stationCode,
      stationName,
      regionName,
      rejectedVotes,
      spoiledVotes,
      votes,
      validVotes,
      totalVotesCast: validVotes + rejectedVotes,
      matchedRows,
    },
  };
}
