'use client';

import React, { useState } from 'react';
import {
  ScanLine,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  OcrCandidateMeta,
  OcrComparisonResult,
  compareOcrTextWithManual,
} from '../lib/pinkSheetOcr';

interface Props {
  imageUrls: string[];
  candidates: OcrCandidateMeta[];
  manualVotes: Record<string, number>;
  manualValid: number;
  manualRejected: number;
  manualSpoiled: number;
}

export default function PinkSheetOcrCompare({
  imageUrls,
  candidates,
  manualVotes,
  manualValid,
  manualRejected,
  manualSpoiled,
}: Props) {
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<OcrComparisonResult | null>(null);
  const [filter, setFilter] = useState<'detected' | 'mismatch' | 'all'>('detected');
  const [showRaw, setShowRaw] = useState(false);

  const runOcr = async () => {
    if (!imageUrls || imageUrls.length === 0) return;
    setScanning(true);
    setError('');
    setProgress(5);
    setStatusText('Initializing OCR engine...');

    try {
      const Tesseract = await import('tesseract.js');
      const combinedTexts: string[] = [];
      let totalConfidence = 0;

      for (let i = 0; i < imageUrls.length; i++) {
        const imgUrl = imageUrls[i];
        setStatusText(
          imageUrls.length > 1
            ? `Scanning photo ${i + 1} of ${imageUrls.length}...`
            : 'Scanning pink sheet photo...'
        );

        const { data } = await Tesseract.recognize(imgUrl, 'eng', {
          logger: (m) => {
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
              const base = (i / imageUrls.length) * 100;
              const slice = (1 / imageUrls.length) * 100;
              setProgress(Math.min(98, Math.round(base + m.progress * slice)));
            }
          },
        });

        combinedTexts.push(data.text || '');
        totalConfidence += data.confidence || 0;
      }

      const avgConfidence = imageUrls.length > 0 ? totalConfidence / imageUrls.length : 0;
      const comparison = compareOcrTextWithManual({
        rawText: combinedTexts.join('\n'),
        confidence: avgConfidence,
        candidates,
        manualVotes,
        manualValid,
        manualRejected,
        manualSpoiled,
      });

      setResult(comparison);
      setFilter(comparison.mismatchCount > 0 ? 'mismatch' : 'detected');
      setProgress(100);
    } catch (err) {
      console.error('OCR scan error:', err);
      setError('Could not scan image. Ensure the photo is clear and try again.');
    } finally {
      setScanning(false);
      setStatusText('');
    }
  };

  if (!imageUrls || imageUrls.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-1">
        <ScanLine size={18} className="mx-auto text-slate-300" />
        <p className="text-xs font-semibold text-slate-600">No pink sheet photo attached</p>
        <p className="text-[11px] text-slate-400">
          OCR comparison activates automatically once a pink sheet photo is uploaded.
        </p>
      </div>
    );
  }

  const visibleCandidateRows = result
    ? result.rows.filter((r) => {
        if (filter === 'mismatch') return r.status === 'mismatch';
        if (filter === 'detected') return r.status !== 'unreadable' || r.manualValue > 0;
        return true;
      })
    : [];

  return (
    <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <ScanLine size={14} className="text-emerald-700 shrink-0" />
          <div>
            <p className="text-xs font-bold text-slate-900 leading-none">OCR Photo vs. Manual Check</p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Reads figures from the uploaded pink sheet photo and compares with agent entry
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={scanning}
          onClick={runOcr}
          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-800 disabled:opacity-50 text-white text-[11px] font-bold border-0 cursor-pointer inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          {scanning ? <Loader2 size={12} className="animate-spin" /> : <ScanLine size={12} />}
          <span>{scanning ? `${progress}%` : result ? 'Re-scan Photo' : 'Run OCR Check'}</span>
        </button>
      </div>

      {/* Progress bar */}
      {scanning && (
        <div className="px-3.5 py-3 space-y-1.5 bg-emerald-50/40 border-b border-slate-100">
          <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-900">
            <span>{statusText || 'Scanning...'}</span>
            <span className="tabular-nums">{progress}%</span>
          </div>
          <div className="w-full h-1.5 bg-emerald-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="px-3.5 py-2.5 bg-red-50 border-b border-red-100 text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {/* Results */}
      {result && !scanning && (
        <div className="p-3.5 space-y-3">
          {/* Summary Badges */}
          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200/70 py-2 px-2">
              <p className="text-[10px] font-semibold text-emerald-700">Matched</p>
              <p className="text-base font-black text-emerald-900">{result.matchedCount}</p>
            </div>
            <div
              className={`rounded-lg border py-2 px-2 ${
                result.mismatchCount > 0
                  ? 'bg-red-50 border-red-200'
                  : 'bg-slate-50 border-slate-200/70'
              }`}
            >
              <p className={`text-[10px] font-semibold ${result.mismatchCount > 0 ? 'text-red-700' : 'text-slate-500'}`}>
                Mismatches
              </p>
              <p className={`text-base font-black ${result.mismatchCount > 0 ? 'text-red-700' : 'text-slate-800'}`}>
                {result.mismatchCount}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200/70 py-2 px-2">
              <p className="text-[10px] font-semibold text-slate-500">Confidence</p>
              <p className="text-base font-black text-slate-800">{result.confidence}%</p>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
              {(
                [
                  { id: 'mismatch', label: `Mismatches (${result.mismatchCount})` },
                  { id: 'detected', label: 'Detected' },
                  { id: 'all', label: 'All 32' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`px-2 py-1 rounded-md border-0 cursor-pointer ${
                    filter === t.id ? 'bg-white text-slate-900 shadow-2xs' : 'bg-transparent text-slate-500'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-slate-900 bg-transparent border-0 cursor-pointer"
            >
              <span>Raw OCR</span>
              {showRaw ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
          </div>

          {showRaw && (
            <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono max-h-36 overflow-auto whitespace-pre-wrap">
              {result.rawText || '(No text extracted)'}
            </pre>
          )}

          {/* Comparison Table */}
          <div className="border border-slate-200/80 rounded-xl overflow-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200/80 text-[10px] font-bold text-slate-500">
                  <th className="py-1.5 px-2.5">Candidate / Total</th>
                  <th className="py-1.5 px-2 text-right w-16">Manual</th>
                  <th className="py-1.5 px-2 text-right w-16">OCR</th>
                  <th className="py-1.5 px-2 text-right w-20">Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {[...result.summaryRows, ...visibleCandidateRows].map((row) => (
                  <tr
                    key={row.key}
                    className={
                      row.status === 'mismatch'
                        ? 'bg-red-50/70'
                        : row.ballotPos === null
                        ? 'bg-slate-50/60 font-semibold'
                        : 'bg-white'
                    }
                  >
                    <td className="py-1.5 px-2.5 truncate">
                      {row.ballotPos !== null && (
                        <span className="font-mono text-[10px] text-slate-400 mr-1">#{row.ballotPos}</span>
                      )}
                      <span className="font-semibold text-slate-800">{row.label}</span>
                    </td>
                    <td className="py-1.5 px-2 text-right font-extrabold text-slate-900">
                      {row.manualValue.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-bold text-slate-700">
                      {row.ocrValue !== null ? row.ocrValue.toLocaleString() : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      {row.status === 'match' ? (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700 font-bold text-[10px]">
                          <CheckCircle2 size={11} /> Match
                        </span>
                      ) : row.status === 'mismatch' ? (
                        <span className="inline-flex items-center gap-0.5 text-red-700 font-extrabold text-[10px]">
                          <AlertTriangle size={11} /> {row.diff && row.diff > 0 ? `+${row.diff}` : row.diff}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-slate-400 text-[10px]">
                          <HelpCircle size={10} /> Unread
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {visibleCandidateRows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-[11px] text-slate-400">
                      {filter === 'mismatch'
                        ? 'No mismatches found between OCR and manual entry.'
                        : 'No candidate rows detected in this filter.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
