import { pickPreferredPhotoUrl } from './candidate-photo';

export const FOCUS_CANDIDATE = {
  code: 'NEC-08',
  ballotPosition: 8,
  fullName: 'Ephraim Nii Tan Sackey',
  shortName: 'Nii Tan',
  campaignTitle: 'Ballot #8 · Nii Tan',
  overviewName: 'Nii Tan Overview',
  subtitle: 'NDC 2026 National Executive Elections',
  photoUrl: '/candidates/nec-08.jpg',
  accentHex: '#d97706', // Warm campaign gold accent paired with NDC forest emerald
  emeraldHex: '#059669',
} as const;

export interface CandidateLike {
  id: string;
  code?: string;
  name?: string;
  shortName?: string;
  ballotPosition?: number | null;
  photoUrl?: string | null;
  photoPath?: string | null;
  colorHex?: string;
}

export function isFocusCandidate(c?: CandidateLike | null): boolean {
  if (!c) return false;
  if (c.code && c.code.toUpperCase() === FOCUS_CANDIDATE.code) return true;
  if (c.ballotPosition === FOCUS_CANDIDATE.ballotPosition) return true;
  if (c.name && c.name.toLowerCase().includes('nii tan')) return true;
  return false;
}

export function findFocusCandidate<T extends CandidateLike>(candidates: T[]): T | null {
  return candidates.find((c) => isFocusCandidate(c)) || null;
}

/**
 * Resolves Ballot #8 Nii Tan's photo URL with strict Supabase Storage precedence
 * over the bundled local `/candidates/nec-08.jpg` fallback.
 */
export function getFocusCandidatePhotoUrl(
  candidates?: CandidateLike[] | null,
  explicitPhotoUrl?: string | null
): string {
  const focus = candidates ? findFocusCandidate(candidates) : null;
  return (
    pickPreferredPhotoUrl(explicitPhotoUrl, focus?.photoUrl, focus?.photoPath, FOCUS_CANDIDATE.photoUrl) ||
    FOCUS_CANDIDATE.photoUrl
  );
}

export interface CentreFocusSummary {
  focusVotes: number;
  focusShare: number;
  focusRank: number | null;
  leaderName: string;
  leaderVotes: number;
  isFocusLeading: boolean;
  /** Positive = ahead of #2; Negative = behind #1 */
  margin: number;
  rivalName: string;
  rivalVotes: number;
}

/**
 * Computes Ballot #8 Nii Tan's standing within any single centre or region vote map
 * keyed by either candidate.id or candidate.code.
 */
export function computeFocusPerformance(
  candidates: CandidateLike[],
  votesMap: Record<string, number> | undefined | null,
  totalValidOverride?: number
): CentreFocusSummary {
  const safeMap = votesMap || {};
  const entries = candidates.map((c) => {
    const v =
      (c.id && safeMap[c.id] !== undefined ? Number(safeMap[c.id]) : undefined) ??
      (c.code && safeMap[c.code] !== undefined ? Number(safeMap[c.code]) : 0);
    return {
      candidate: c,
      votes: Number.isFinite(v) ? v : 0,
      isFocus: isFocusCandidate(c),
    };
  });

  const sumVotes = entries.reduce((s, e) => s + e.votes, 0);
  const totalValid = totalValidOverride !== undefined && totalValidOverride > 0 ? totalValidOverride : sumVotes;

  if (totalValid <= 0) {
    return {
      focusVotes: 0,
      focusShare: 0,
      focusRank: null,
      leaderName: '',
      leaderVotes: 0,
      isFocusLeading: false,
      margin: 0,
      rivalName: '',
      rivalVotes: 0,
    };
  }

  const ranked = [...entries].sort(
    (a, b) => b.votes - a.votes || (a.candidate.ballotPosition ?? 99) - (b.candidate.ballotPosition ?? 99)
  );

  const focusIdx = ranked.findIndex((r) => r.isFocus);
  const focusEntry = focusIdx >= 0 ? ranked[focusIdx] : null;
  const focusVotes = focusEntry?.votes ?? 0;
  const focusShare = totalValid > 0 ? Number(((focusVotes / totalValid) * 100).toFixed(1)) : 0;

  // Competition rank (ties share same rank)
  const focusRank =
    focusEntry !== null
      ? ranked.filter((r) => r.votes > focusVotes).length + 1
      : null;

  const leader = ranked[0];
  const isFocusLeading = focusRank === 1 && focusVotes > 0;

  let rival = ranked.find((r) => !r.isFocus) || null;
  if (!isFocusLeading && leader && !leader.isFocus) {
    rival = leader;
  }

  const margin = rival ? focusVotes - rival.votes : focusVotes;

  return {
    focusVotes,
    focusShare,
    focusRank,
    leaderName: leader?.candidate.shortName || leader?.candidate.name || '',
    leaderVotes: leader?.votes ?? 0,
    isFocusLeading,
    margin,
    rivalName: rival?.candidate.shortName || rival?.candidate.name || '',
    rivalVotes: rival?.votes ?? 0,
  };
}

export function formatOrdinal(n: number | null): string {
  if (!n || n <= 0) return '—';
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
