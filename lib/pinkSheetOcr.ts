export interface OcrCandidateMeta {
  code: string;
  name: string;
  shortName?: string;
  ballotPosition?: number;
}

export interface OcrComparisonRow {
  key: string;
  label: string;
  ballotPos: number | null;
  manualValue: number;
  ocrValue: number | null;
  status: 'match' | 'mismatch' | 'unreadable';
  diff: number | null;
  rawLine?: string;
}

export interface OcrComparisonResult {
  rawText: string;
  confidence: number;
  rows: OcrComparisonRow[];
  summaryRows: OcrComparisonRow[];
  matchedCount: number;
  mismatchCount: number;
  unreadableCount: number;
}

function normalizeText(s: string): string {
  return s
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts the trailing figure (vote count) from a pink sheet OCR line,
 * handling common OCR digit substitutions (O -> 0, l/I -> 1, S -> 5).
 */
function extractTrailingVoteNumber(line: string, ballotPos?: number): number | null {
  const cleaned = line
    .replace(/[|,;:\[\](){}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Look for standalone numbers at the end of the line (after the candidate name)
  const tokens = cleaned.split(' ');
  for (let i = tokens.length - 1; i >= 1; i--) {
    const raw = tokens[i];
    // Skip obvious words unless they look like OCR-garbled short numbers (e.g. "O", "I2", "l0")
    if (/^\d{1,4}$/.test(raw)) {
      const n = parseInt(raw, 10);
      // Avoid mistaking the leading S/N itself when it's the only number
      if (i === 0 && ballotPos && n === ballotPos) continue;
      if (n >= 0 && n <= 9999) return n;
    }
    if (/^[0-9OlI]{1,4}$/.test(raw) && /\d/.test(raw)) {
      const fixed = raw.replace(/O/g, '0').replace(/[lI]/g, '1');
      const n = parseInt(fixed, 10);
      if (!Number.isNaN(n) && n >= 0 && n <= 9999) return n;
    }
  }
  return null;
}

/**
 * Parses raw OCR text from an NDC Pink Sheet photo and compares it line-by-line
 * against the agent's manually entered vote counts.
 */
export function compareOcrTextWithManual(params: {
  rawText: string;
  confidence: number;
  candidates: OcrCandidateMeta[];
  manualVotes: Record<string, number>;
  manualValid: number;
  manualRejected: number;
  manualSpoiled: number;
}): OcrComparisonResult {
  const lines = params.rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const normalizedLines = lines.map((raw) => ({
    raw,
    norm: normalizeText(raw),
  }));

  const sortedCandidates = [...params.candidates].sort(
    (a, b) => (a.ballotPosition ?? 999) - (b.ballotPosition ?? 999)
  );

  const rows: OcrComparisonRow[] = sortedCandidates.map((cand, idx) => {
    const ballotPos = cand.ballotPosition ?? idx + 1;
    const manualValue = Number(params.manualVotes[cand.code]) || 0;

    // Build distinctive name tokens (length >= 4) from candidate name
    const nameTokens = normalizeText(cand.name)
      .split(' ')
      .filter((t) => t.length >= 4 && !['LAWYER', 'DR', 'REV'].includes(t));

    // Score each OCR line to find the best match for this candidate row
    let bestLine: { raw: string; norm: string; score: number } | null = null;
    for (const ln of normalizedLines) {
      let score = 0;
      // Strong signal: line starts with exact S/N (e.g. "8 EPHRAIM..." or "08 EPHRAIM...")
      const snRegex = new RegExp(`^0?${ballotPos}\\b`);
      if (snRegex.test(ln.norm)) {
        score += 4;
      }
      // Name token hits
      for (const tok of nameTokens) {
        if (ln.norm.includes(tok)) {
          score += 3;
        }
      }
      if (score >= 4 && (!bestLine || score > bestLine.score)) {
        bestLine = { ...ln, score };
      }
    }

    const ocrValue = bestLine ? extractTrailingVoteNumber(bestLine.raw, ballotPos) : null;
    let status: OcrComparisonRow['status'] = 'unreadable';
    let diff: number | null = null;

    if (ocrValue !== null) {
      diff = manualValue - ocrValue;
      status = diff === 0 ? 'match' : 'mismatch';
    }

    return {
      key: cand.code,
      label: cand.name,
      ballotPos,
      manualValue,
      ocrValue,
      status,
      diff,
      rawLine: bestLine?.raw,
    };
  });

  // Match Section F summary rows (Total Valid, Total Rejected, Total Spoiled)
  const findSummaryNumber = (patterns: RegExp[]): { value: number | null; raw?: string } => {
    for (const ln of normalizedLines) {
      if (patterns.some((re) => re.test(ln.norm))) {
        const val = extractTrailingVoteNumber(ln.raw);
        if (val !== null) return { value: val, raw: ln.raw };
      }
    }
    return { value: null };
  };

  const validOcr = findSummaryNumber([/TOTAL VALID VOTES?/, /VALID VOTES?/]);
  const rejectedOcr = findSummaryNumber([/TOTAL REJECTED/, /REJECTED BALLOTS?/]);
  const spoiledOcr = findSummaryNumber([/TOTAL SPOILED/, /SPOILED BALLOTS?/]);

  const buildSummaryRow = (
    key: string,
    label: string,
    manualValue: number,
    hit: { value: number | null; raw?: string }
  ): OcrComparisonRow => ({
    key,
    label,
    ballotPos: null,
    manualValue,
    ocrValue: hit.value,
    status: hit.value === null ? 'unreadable' : manualValue === hit.value ? 'match' : 'mismatch',
    diff: hit.value === null ? null : manualValue - hit.value,
    rawLine: hit.raw,
  });

  const summaryRows: OcrComparisonRow[] = [
    buildSummaryRow('TOTAL_VALID', 'Total Valid Votes', params.manualValid, validOcr),
    buildSummaryRow('TOTAL_REJECTED', 'Total Rejected Ballots', params.manualRejected, rejectedOcr),
    buildSummaryRow('TOTAL_SPOILED', 'Total Spoiled Ballots', params.manualSpoiled, spoiledOcr),
  ];

  const allRows = [...rows, ...summaryRows];
  const matchedCount = allRows.filter((r) => r.status === 'match').length;
  const mismatchCount = allRows.filter((r) => r.status === 'mismatch').length;
  const unreadableCount = allRows.filter((r) => r.status === 'unreadable').length;

  return {
    rawText: params.rawText,
    confidence: Math.round(params.confidence),
    rows,
    summaryRows,
    matchedCount,
    mismatchCount,
    unreadableCount,
  };
}
