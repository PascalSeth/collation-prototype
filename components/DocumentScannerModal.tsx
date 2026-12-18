'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Camera,
  X,
  RotateCw,
  Check,
  Image as ImageIcon,
  ScanLine,
  ArrowLeft,
  Sparkles,
  RefreshCw,
  Maximize2,
  Loader2,
  Crop,
  Zap,
} from 'lucide-react';

type Point = { x: number; y: number }; // normalized 0..1 relative to source image
type Quad = [Point, Point, Point, Point]; // TL, TR, BR, BL
type ScanFilter = 'scan' | 'color' | 'original';
type Stage = 'camera' | 'crop' | 'enhance';

interface DocumentScannerModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File, previewUrl: string) => void;
}

const DEFAULT_CORNERS: Quad = [
  { x: 0.06, y: 0.06 },
  { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 },
  { x: 0.06, y: 0.94 },
];

function polygonArea(pts: Point[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) * 0.5;
}

/**
 * Andrew's Monotone Chain Convex Hull — O(n log n) on boundary points.
 */
function convexHull(points: Point[]): Point[] {
  if (points.length <= 3) return points;
  const pts = [...points].sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

/**
 * Finds the maximum-area 4-vertex quadrilateral on a convex hull (hull typically has 12-35 vertices).
 * Orders the 4 corners strictly as [TL, TR, BR, BL].
 */
function bestQuadFromHull(hull: Point[]): Quad | null {
  const n = hull.length;
  if (n < 4) return null;

  // Subsample hull if unexpectedly huge
  let pts = hull;
  if (n > 40) {
    const step = n / 40;
    pts = Array.from({ length: 40 }, (_, i) => hull[Math.floor(i * step)]);
  }
  const m = pts.length;

  let bestArea = 0;
  let bestQuad: [Point, Point, Point, Point] | null = null;

  // O(m^3) rotating-calipers style: fix i, k (diagonal) and find max triangle on each side
  for (let i = 0; i < m; i++) {
    for (let k = i + 2; k < m; k++) {
      if (i === 0 && k === m - 1) continue;
      const pI = pts[i];
      const pK = pts[k];

      let bestJArea = -1;
      let bestJ = -1;
      for (let j = i + 1; j < k; j++) {
        const pJ = pts[j];
        const a = Math.abs((pK.x - pI.x) * (pJ.y - pI.y) - (pK.y - pI.y) * (pJ.x - pI.x));
        if (a > bestJArea) {
          bestJArea = a;
          bestJ = j;
        }
      }

      let bestLArea = -1;
      let bestL = -1;
      for (let l = k + 1; l < m + i; l++) {
        const idx = l % m;
        const pL = pts[idx];
        const a = Math.abs((pK.x - pI.x) * (pL.y - pI.y) - (pK.y - pI.y) * (pL.x - pI.x));
        if (a > bestLArea) {
          bestLArea = a;
          bestL = idx;
        }
      }

      if (bestJ !== -1 && bestL !== -1) {
        const totalArea = (bestJArea + bestLArea) * 0.5;
        if (totalArea > bestArea) {
          bestArea = totalArea;
          bestQuad = [pI, pts[bestJ], pK, pts[bestL]];
        }
      }
    }
  }

  if (!bestQuad) return null;

  // Sort strictly into [TL, TR, BR, BL]
  const sortedByY = [...bestQuad].sort((a, b) => a.y - b.y);
  const topTwo = sortedByY.slice(0, 2).sort((a, b) => a.x - b.x);
  const bottomTwo = sortedByY.slice(2, 4).sort((a, b) => a.x - b.x);

  return [topTwo[0], topTwo[1], bottomTwo[1], bottomTwo[0]];
}

/**
 * Expands a quad slightly outward from its centroid (~1.5% safety margin) so outer text is never clipped.
 */
function padQuad(quad: Quad, padRatio = 0.015): Quad {
  const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) / 4;
  const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) / 4;
  return quad.map((p) => ({
    x: Math.max(0.005, Math.min(0.995, cx + (p.x - cx) * (1 + padRatio))),
    y: Math.max(0.005, Math.min(0.995, cy + (p.y - cy) * (1 + padRatio))),
  })) as Quad;
}

/**
 * Accurate pure-TS document quadrilateral detector (~5-7ms per frame):
 * 1. Box blur (suppresses printed text & table gridlines)
 * 2. Otsu thresholding with contrast check
 * 3. Morphological closing (dilate + erode) so dark ink/headers merge into one solid sheet
 * 4. Largest connected component + boundary extraction
 * 5. Convex hull + maximum-area inscribed quadrilateral + rectangularity validation
 */
function detectDocumentQuad(analysisCanvas: HTMLCanvasElement): Quad | null {
  const w = analysisCanvas.width;
  const h = analysisCanvas.height;
  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w < 50 || h < 50) return null;

  const data = ctx.getImageData(0, 0, w, h).data;
  const total = w * h;
  const rawLum = new Uint8Array(total);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    rawLum[p] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
  }

  // 3x3 box blur to smooth out printed lines & sensor noise
  const lum = new Uint8Array(total);
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    const yPrev = Math.max(0, y - 1) * w;
    const yCurr = y * w;
    const yNext = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const xPrev = Math.max(0, x - 1);
      const xNext = Math.min(w - 1, x + 1);
      const sum =
        rawLum[yPrev + xPrev] + rawLum[yPrev + x] + rawLum[yPrev + xNext] +
        rawLum[yCurr + xPrev] + rawLum[yCurr + x] + rawLum[yCurr + xNext] +
        rawLum[yNext + xPrev] + rawLum[yNext + x] + rawLum[yNext + xNext];
      const v = (sum / 9) | 0;
      lum[yCurr + x] = v;
      hist[v]++;
    }
  }

  // Otsu threshold
  let sumTotal = 0;
  for (let t = 0; t < 256; t++) sumTotal += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 135;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumTotal - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }

  if (threshold < 85 || threshold > 235) return null;

  let brightSum = 0;
  let brightCount = 0;
  let darkSum = 0;
  let darkCount = 0;
  const mask = new Uint8Array(total);

  for (let p = 0; p < total; p++) {
    if (lum[p] >= threshold) {
      mask[p] = 1;
      brightSum += lum[p];
      brightCount++;
    } else {
      darkSum += lum[p];
      darkCount++;
    }
  }

  if (brightCount < total * 0.14 || brightCount > total * 0.92 || darkCount === 0) return null;
  if (brightSum / brightCount - darkSum / darkCount < 22) return null;

  // Morphological closing (radius 2 dilate -> erode) to fill printed text, signatures & dark table lines
  const dilated = new Uint8Array(total);
  const closed = new Uint8Array(total);
  const r = 2;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let found = 0;
      for (let dy = -r; dy <= r && !found; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        const row = ny * w;
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < w && mask[row + nx]) {
            found = 1;
            break;
          }
        }
      }
      dilated[y * w + x] = found;
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let allSet = 1;
      for (let dy = -r; dy <= r && allSet; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        const row = ny * w;
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < w && !dilated[row + nx]) {
            allSet = 0;
            break;
          }
        }
      }
      closed[y * w + x] = allSet;
    }
  }

  // Largest connected component + collect its boundary pixels
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  let bestCount = 0;
  let bestBoundary: Point[] = [];

  for (let start = 0; start < total; start++) {
    if (!closed[start] || visited[start]) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;

    let count = 0;
    const boundary: Point[] = [];

    while (head < tail) {
      const idx = queue[head++];
      count++;
      const x = idx % w;
      const y = (idx - x) / w;

      let isEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      if (!isEdge) {
        if (!closed[idx - 1] || !closed[idx + 1] || !closed[idx - w] || !closed[idx + w]) {
          isEdge = true;
        }
      }
      if (isEdge) {
        boundary.push({ x: x / w, y: y / h });
      }

      if (x + 1 < w && closed[idx + 1] && !visited[idx + 1]) {
        visited[idx + 1] = 1;
        queue[tail++] = idx + 1;
      }
      if (x - 1 >= 0 && closed[idx - 1] && !visited[idx - 1]) {
        visited[idx - 1] = 1;
        queue[tail++] = idx - 1;
      }
      if (y + 1 < h && closed[idx + w] && !visited[idx + w]) {
        visited[idx + w] = 1;
        queue[tail++] = idx + w;
      }
      if (y - 1 >= 0 && closed[idx - w] && !visited[idx - w]) {
        visited[idx - w] = 1;
        queue[tail++] = idx - w;
      }
    }

    if (count > bestCount) {
      bestCount = count;
      bestBoundary = boundary;
    }
  }

  const areaFrac = bestCount / total;
  if (areaFrac < 0.14 || areaFrac > 0.93 || bestBoundary.length < 16) return null;

  // Convex hull -> maximum-area 4-corner quadrilateral
  const hull = convexHull(bestBoundary);
  const quad = bestQuadFromHull(hull);
  if (!quad) return null;

  // Rectangularity check: quad area must closely match actual paper component area
  const qArea = polygonArea(quad);
  const fillRatio = areaFrac / Math.max(1e-6, qArea);
  if (qArea < 0.14 || fillRatio < 0.72 || fillRatio > 1.25) return null;

  // Validate minimum edge lengths & non-degenerate aspect
  const d = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
  const minEdge = Math.min(d(quad[0], quad[1]), d(quad[1], quad[2]), d(quad[2], quad[3]), d(quad[3], quad[0]));
  if (minEdge < 0.22) return null;

  return padQuad(quad, 0.015);
}

function quadDelta(a: Quad, b: Quad): number {
  let maxD = 0;
  for (let i = 0; i < 4; i++) {
    const dist = Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y);
    if (dist > maxD) maxD = dist;
  }
  return maxD;
}

function lerpQuad(prev: Quad, next: Quad, alpha = 0.35): Quad {
  return [0, 1, 2, 3].map((i) => ({
    x: prev[i].x + (next[i].x - prev[i].x) * alpha,
    y: prev[i].y + (next[i].y - prev[i].y) * alpha,
  })) as Quad;
}

/**
 * Solves an 8x8 linear system A * x = b using Gaussian elimination with partial pivoting.
 */
function solveHomography(dst: Quad, src: Quad): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const dx = dst[i].x;
    const dy = dst[i].y;
    const sx = src[i].x;
    const sy = src[i].y;

    A.push([dx, dy, 1, 0, 0, 0, -dx * sx, -dy * sx]);
    b.push(sx);
    A.push([0, 0, 0, dx, dy, 1, -dx * sy, -dy * sy]);
    b.push(sy);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[maxRow][col])) maxRow = row;
    }
    [A[col], A[maxRow]] = [A[maxRow], A[col]];
    [b[col], b[maxRow]] = [b[maxRow], b[col]];

    const pivot = A[col][col] || 1e-12;
    for (let j = col; j < n; j++) A[col][j] /= pivot;
    b[col] /= pivot;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
      b[row] -= factor * b[col];
    }
  }

  return [...b, 1];
}

/**
 * Warps the 4-corner quadrilateral onto a flat rectangular document canvas and applies
 * local adaptive paper illumination normalization (removes shadows cleanly like WhatsApp/Adobe Scan).
 */
function warpAndEnhanceDocument(
  sourceCanvas: HTMLCanvasElement,
  cornersNorm: Quad,
  filter: ScanFilter
): HTMLCanvasElement {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  const srcPts: Quad = [
    { x: cornersNorm[0].x * sw, y: cornersNorm[0].y * sh },
    { x: cornersNorm[1].x * sw, y: cornersNorm[1].y * sh },
    { x: cornersNorm[2].x * sw, y: cornersNorm[2].y * sh },
    { x: cornersNorm[3].x * sw, y: cornersNorm[3].y * sh },
  ];

  const dist = (p1: Point, p2: Point) => Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const topW = dist(srcPts[0], srcPts[1]);
  const bottomW = dist(srcPts[3], srcPts[2]);
  const leftH = dist(srcPts[0], srcPts[3]);
  const rightH = dist(srcPts[1], srcPts[2]);

  let outW = Math.max(200, Math.round(Math.max(topW, bottomW)));
  let outH = Math.max(200, Math.round(Math.max(leftH, rightH)));

  const maxDim = 1500;
  if (outW > maxDim || outH > maxDim) {
    const scale = maxDim / Math.max(outW, outH);
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }

  const dstPts: Quad = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  const H = solveHomography(dstPts, srcPts);

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!srcCtx || !outCtx) return outCanvas;

  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;
  const outImg = outCtx.createImageData(outW, outH);
  const outData = outImg.data;

  // Step 1: Bilinear perspective warp into clean RGB
  for (let y = 0; y < outH; y++) {
    const hy0 = H[1] * y + H[2];
    const hy1 = H[4] * y + H[5];
    const hy2 = H[7] * y + H[8];

    for (let x = 0; x < outW; x++) {
      const denom = H[6] * x + hy2;
      const sx = (H[0] * x + hy0) / denom;
      const sy = (H[3] * x + hy1) / denom;

      const idx = (y * outW + x) * 4;

      if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
        outData[idx] = 255;
        outData[idx + 1] = 255;
        outData[idx + 2] = 255;
        outData[idx + 3] = 255;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const fx1 = 1 - fx;
      const fy1 = 1 - fy;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;

      const w00 = fx1 * fy1;
      const w10 = fx * fy1;
      const w01 = fx1 * fy;
      const w11 = fx * fy;

      outData[idx] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      outData[idx + 1] = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      outData[idx + 2] = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
      outData[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  if (filter === 'original') return outCanvas;

  // Step 2: Local Illumination Normalization (estimates local paper white even under uneven shadows!)
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = 24;
  bgCanvas.height = 24;
  const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true });

  const bgUpCanvas = document.createElement('canvas');
  bgUpCanvas.width = outW;
  bgUpCanvas.height = outH;
  const bgUpCtx = bgUpCanvas.getContext('2d', { willReadFrequently: true });

  if (bgCtx && bgUpCtx) {
    bgCtx.drawImage(outCanvas, 0, 0, 24, 24);
    bgUpCtx.imageSmoothingEnabled = true;
    bgUpCtx.imageSmoothingQuality = 'high';
    bgUpCtx.drawImage(bgCanvas, 0, 0, outW, outH);
    const bgData = bgUpCtx.getImageData(0, 0, outW, outH).data;

    for (let i = 0; i < outData.length; i += 4) {
      const r = outData[i];
      const g = outData[i + 1];
      const b = outData[i + 2];

      // Local white paper reference (clamped >= 70 so dark borders never blow up)
      const wr = Math.max(70, bgData[i]);
      const wg = Math.max(70, bgData[i + 1]);
      const wb = Math.max(70, bgData[i + 2]);

      if (filter === 'scan') {
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        const wGray = 0.299 * wr + 0.587 * wg + 0.114 * wb;
        // Ratio against local paper illumination: paper -> ~1.0 (white), ink -> <0.75 (crisp dark)
        const ratio = gray / wGray;
        let v = (ratio - 0.82) * 520 + 215;
        if (v > 235) v = 255;
        v = Math.max(0, Math.min(255, v));
        outData[i] = outData[i + 1] = outData[i + 2] = v;
      } else {
        // Color scan: remove shadows while preserving red/green stamps & blue pen ink
        const nr = Math.min(255, (r / wr) * 248);
        const ng = Math.min(255, (g / wg) * 248);
        const nb = Math.min(255, (b / wb) * 248);
        const boost = (c: number) => Math.max(0, Math.min(255, (c - 128) * 1.2 + 138));
        outData[i] = boost(nr);
        outData[i + 1] = boost(ng);
        outData[i + 2] = boost(nb);
      }
    }
    outCtx.putImageData(outImg, 0, 0);
  }

  return outCanvas;
}

export default function DocumentScannerModal({ open, onClose, onCapture }: DocumentScannerModalProps) {
  if (!open) return null;
  return <DocumentScannerInner onClose={onClose} onCapture={onCapture} />;
}

function DocumentScannerInner({ onClose, onCapture }: Omit<DocumentScannerModalProps, 'open'>) {
  const [stage, setStage] = useState<Stage>('camera');
  const [autoCapture, setAutoCapture] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [videoAspect, setVideoAspect] = useState<number>(3 / 4);
  const [flashActive, setFlashActive] = useState(false);

  // Live auto-detection tracking state
  const [detectedQuad, setDetectedQuad] = useState<Quad | null>(null);
  const [steadyProgress, setSteadyProgress] = useState(0); // 0..100
  const smoothedQuadRef = useRef<Quad | null>(null);
  const steadyTicksRef = useRef(0);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Captured/loaded source image canvas + display data URL
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string>('');
  const [sourceAspect, setSourceAspect] = useState<number>(3 / 4);

  // 4 corners (auto-detected by default, optional manual adjust)
  const [corners, setCorners] = useState<Quad>(DEFAULT_CORNERS);
  const [activeCornerIdx, setActiveCornerIdx] = useState<number | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);

  // Enhanced output
  const [filter, setFilter] = useState<ScanFilter>('scan');
  const [enhancedUrl, setEnhancedUrl] = useState<string>('');
  const enhancedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [processing, setProcessing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const runWarpWithCorners = useCallback((src: HTMLCanvasElement, targetCorners: Quad, targetFilter: ScanFilter) => {
    setProcessing(true);
    requestAnimationFrame(() => {
      const out = warpAndEnhanceDocument(src, targetCorners, targetFilter);
      enhancedCanvasRef.current = out;
      setEnhancedUrl(out.toDataURL('image/jpeg', 0.9));
      setProcessing(false);
    });
  }, []);

  const captureFromElement = useCallback(
    (el: HTMLImageElement | HTMLVideoElement, natW: number, natH: number, predetectedQuad?: Quad | null) => {
      const maxDim = 1800;
      let w = natW;
      let h = natH;
      if (w > maxDim || h > maxDim) {
        const s = maxDim / Math.max(w, h);
        w = Math.round(w * s);
        h = Math.round(h * s);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(el, 0, 0, w, h);

      // Run high-accuracy detector on the captured frame if not already locked live
      let bestQuad = predetectedQuad || null;
      if (!bestQuad) {
        const aCanvas = document.createElement('canvas');
        const aw = 220;
        aCanvas.width = aw;
        aCanvas.height = Math.max(70, Math.round((h / w) * aw));
        const aCtx = aCanvas.getContext('2d');
        if (aCtx) {
          aCtx.drawImage(canvas, 0, 0, aCanvas.width, aCanvas.height);
          bestQuad = detectDocumentQuad(aCanvas);
        }
      }

      const finalCorners = bestQuad || DEFAULT_CORNERS;
      sourceCanvasRef.current = canvas;
      setSourceAspect(w / h);
      setSourcePreviewUrl(canvas.toDataURL('image/jpeg', 0.9));
      setCorners(finalCorners);

      stopStream();
      setCameraReady(false);
      setDetectedQuad(null);
      setSteadyProgress(0);
      smoothedQuadRef.current = null;
      steadyTicksRef.current = 0;

      setStage('enhance');
      runWarpWithCorners(canvas, finalCorners, filter);
    },
    [filter, runWarpWithCorners, stopStream]
  );

  const triggerShutter = useCallback(
    (quadOverride?: Quad | null) => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) return;
      setFlashActive(true);
      window.setTimeout(() => setFlashActive(false), 180);
      captureFromElement(video, video.videoWidth, video.videoHeight, quadOverride ?? smoothedQuadRef.current);
    },
    [captureFromElement]
  );

  // Camera initialization effect
  useEffect(() => {
    if (stage !== 'camera') {
      stopStream();
      return;
    }

    let cancelled = false;

    const initCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        await Promise.resolve();
        if (!cancelled) {
          setCameraError('Live camera unavailable in this browser. Tap below to snap or pick a photo.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          if (!cancelled) {
            if (videoRef.current.videoWidth && videoRef.current.videoHeight) {
              setVideoAspect(videoRef.current.videoWidth / videoRef.current.videoHeight);
            }
            setCameraReady(true);
          }
        }
      } catch {
        if (!cancelled) {
          setCameraError('Camera access denied or unavailable. Use your device camera button below.');
        }
      }
    };

    void initCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [stage, stopStream]);

  // Live Auto-Detect & Hold-Steady Auto-Capture Loop (~6 fps)
  useEffect(() => {
    if (stage !== 'camera' || !cameraReady) return;

    if (!analysisCanvasRef.current) {
      analysisCanvasRef.current = document.createElement('canvas');
    }

    const REQUIRED_STEADY_TICKS = 6; // ~1.0s steady hold triggers auto-capture

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const aCanvas = analysisCanvasRef.current;
      if (!video || !aCanvas || !video.videoWidth || !video.videoHeight) return;

      const currentAspect = video.videoWidth / video.videoHeight;
      setVideoAspect((prev) => (Math.abs(prev - currentAspect) > 0.01 ? currentAspect : prev));

      const aw = 200;
      const ah = Math.max(70, Math.round((video.videoHeight / video.videoWidth) * aw));
      if (aCanvas.width !== aw || aCanvas.height !== ah) {
        aCanvas.width = aw;
        aCanvas.height = ah;
      }

      const aCtx = aCanvas.getContext('2d', { willReadFrequently: true });
      if (!aCtx) return;
      aCtx.drawImage(video, 0, 0, aw, ah);

      const rawQuad = detectDocumentQuad(aCanvas);
      if (!rawQuad) {
        smoothedQuadRef.current = null;
        steadyTicksRef.current = 0;
        setDetectedQuad(null);
        setSteadyProgress(0);
        return;
      }

      const prev = smoothedQuadRef.current;
      const smoothed = prev ? lerpQuad(prev, rawQuad, 0.35) : rawQuad;
      smoothedQuadRef.current = smoothed;
      setDetectedQuad(smoothed);

      if (autoCapture) {
        if (prev && quadDelta(prev, rawQuad) < 0.032) {
          steadyTicksRef.current += 1;
        } else {
          steadyTicksRef.current = Math.max(0, steadyTicksRef.current - 1);
        }
        const pct = Math.min(100, Math.round((steadyTicksRef.current / REQUIRED_STEADY_TICKS) * 100));
        setSteadyProgress(pct);

        if (steadyTicksRef.current >= REQUIRED_STEADY_TICKS) {
          window.clearInterval(timer);
          triggerShutter(smoothed);
        }
      } else {
        steadyTicksRef.current = 0;
        setSteadyProgress(0);
      }
    }, 160);

    return () => window.clearInterval(timer);
  }, [stage, cameraReady, autoCapture, triggerShutter]);

  const goToCameraStage = () => {
    setCameraReady(false);
    setCameraError(null);
    setDetectedQuad(null);
    setSteadyProgress(0);
    smoothedQuadRef.current = null;
    steadyTicksRef.current = 0;
    setStage('camera');
  };

  const handleGalleryFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      captureFromElement(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(url);
    };
    img.src = url;
    e.target.value = '';
  };

  const handleRotate90 = () => {
    const src = sourceCanvasRef.current;
    if (!src) return;
    const rot = document.createElement('canvas');
    rot.width = src.height;
    rot.height = src.width;
    const ctx = rot.getContext('2d');
    if (!ctx) return;
    ctx.translate(rot.width / 2, rot.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    sourceCanvasRef.current = rot;
    setSourceAspect(rot.width / rot.height);
    setSourcePreviewUrl(rot.toDataURL('image/jpeg', 0.9));
    setCorners(DEFAULT_CORNERS);
    if (stage === 'enhance') {
      runWarpWithCorners(rot, DEFAULT_CORNERS, filter);
    }
  };

  const updateCornerFromPointer = (clientX: number, clientY: number, idx: number) => {
    const box = cropBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (clientY - rect.top) / rect.height));
    setCorners((prev) => {
      const next: Quad = [...prev] as Quad;
      next[idx] = { x: nx, y: ny };
      return next;
    });
  };

  const handleProceedToEnhance = () => {
    const src = sourceCanvasRef.current;
    if (!src) return;
    setStage('enhance');
    runWarpWithCorners(src, corners, filter);
  };

  const handleFilterChange = (nextFilter: ScanFilter) => {
    setFilter(nextFilter);
    const src = sourceCanvasRef.current;
    if (src) runWarpWithCorners(src, corners, nextFilter);
  };

  const handleConfirmScan = () => {
    const canvas = enhancedCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `pink-sheet-scan-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const preview = URL.createObjectURL(blob);
        onCapture(file, preview);
        onClose();
      },
      'image/jpeg',
      0.88
    );
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950 text-white flex flex-col font-sans select-none">
      {/* Top Bar */}
      <div className="h-14 px-3 sm:px-5 flex items-center justify-between border-b border-white/10 bg-slate-950/90 shrink-0">
        <div className="flex items-center gap-2.5">
          {stage !== 'camera' ? (
            <button
              type="button"
              onClick={() => (stage === 'crop' ? setStage('enhance') : goToCameraStage())}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center text-white border-0 cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft size={16} />
            </button>
          ) : (
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <ScanLine size={16} />
            </div>
          )}
          <div>
            <p className="text-xs sm:text-sm font-bold leading-tight">
              {stage === 'camera'
                ? 'Scan Pink Sheet'
                : stage === 'crop'
                ? 'Fine-Tune Corners'
                : 'Scanned Pink Sheet'}
            </p>
            <p className="text-[10px] text-slate-400 leading-tight">
              {stage === 'camera'
                ? autoCapture
                  ? 'Point at pink sheet — auto-captures when steady'
                  : 'Manual mode — tap shutter to capture'
                : stage === 'crop'
                ? 'Optional: drag green handles if edges need tweaking'
                : 'Auto-cropped & shadow-corrected · Ready to attach'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {stage === 'camera' && !cameraError && (
            <button
              type="button"
              onClick={() => {
                setAutoCapture((p) => !p);
                steadyTicksRef.current = 0;
                setSteadyProgress(0);
              }}
              className={`px-2.5 py-1 rounded-full text-[10px] font-bold border cursor-pointer inline-flex items-center gap-1 transition-colors ${
                autoCapture
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                  : 'bg-white/5 text-slate-300 border-white/15'
              }`}
            >
              <Zap size={11} />
              <span>{autoCapture ? 'Auto' : 'Manual'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 border-0 cursor-pointer"
            aria-label="Close scanner"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Hidden Gallery / Native Camera Input */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleGalleryFile}
        className="hidden"
      />

      {/* STAGE 1: LIVE CAMERA VIEWFINDER WITH 1:1 ASPECT-LOCKED OVERLAY */}
      {stage === 'camera' && (
        <div className="flex-1 flex flex-col min-h-0 relative bg-black">
          <div className="flex-1 relative overflow-hidden flex items-center justify-center">
            {!cameraError ? (
              <>
                {/* Aspect-locked container so SVG coordinates match video pixels 1:1 with zero letterbox drift */}
                <div
                  className="relative max-w-full max-h-full overflow-hidden"
                  style={{ aspectRatio: `${videoAspect}` }}
                >
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-fill block"
                  />

                  {detectedQuad && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 w-full h-full"
                    >
                      <polygon
                        points={detectedQuad.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                        fill="rgba(16, 185, 129, 0.16)"
                        stroke="#34d399"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      />
                      {detectedQuad.map((c, idx) => (
                        <circle
                          key={idx}
                          cx={c.x * 100}
                          cy={c.y * 100}
                          r="1.4"
                          fill="#34d399"
                          stroke="#ffffff"
                          strokeWidth="0.4"
                        />
                      ))}
                    </svg>
                  )}
                </div>

                {/* Status Pill at top of viewfinder */}
                {cameraReady && (
                  <div className="pointer-events-none absolute top-4 inset-x-0 flex justify-center px-4">
                    <div
                      className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold backdrop-blur-md border shadow-lg transition-all flex items-center gap-2 ${
                        detectedQuad
                          ? 'bg-emerald-600/90 text-white border-emerald-400/50'
                          : 'bg-slate-950/75 text-slate-200 border-white/15'
                      }`}
                    >
                      {detectedQuad ? (
                        autoCapture ? (
                          <>
                            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                            <span>
                              {steadyProgress > 20 ? 'Hold steady — capturing...' : 'Pink sheet locked'}
                            </span>
                            {steadyProgress > 0 && (
                              <span className="w-10 h-1.5 bg-black/30 rounded-full overflow-hidden">
                                <span
                                  className="block h-full bg-white rounded-full transition-all duration-150"
                                  style={{ width: `${steadyProgress}%` }}
                                />
                              </span>
                            )}
                          </>
                        ) : (
                          <span>Document locked · Tap shutter</span>
                        )
                      ) : (
                        <span>Place pink sheet flat on a darker surface</span>
                      )}
                    </div>
                  </div>
                )}

                {flashActive && <div className="pointer-events-none absolute inset-0 bg-white/80" />}

                {!cameraReady && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70">
                    <div className="flex items-center gap-2 text-xs text-slate-300">
                      <Loader2 size={16} className="animate-spin text-emerald-400" />
                      <span>Starting camera...</span>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="p-6 text-center max-w-sm space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                  <Camera size={26} />
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold border-0 cursor-pointer inline-flex items-center gap-2"
                >
                  <Camera size={15} />
                  <span>Take Photo / Choose Image</span>
                </button>
              </div>
            )}
          </div>

          {/* Bottom Camera Controls */}
          <div className="h-24 px-6 bg-slate-950 border-t border-white/10 flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="flex flex-col items-center gap-1 text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
                <ImageIcon size={18} />
              </div>
              <span className="text-[10px] font-semibold">Gallery</span>
            </button>

            <button
              type="button"
              onClick={() => triggerShutter()}
              disabled={!cameraReady}
              aria-label="Capture document now"
              className={`w-16 h-16 rounded-full border-[4px] flex items-center justify-center p-1 bg-transparent cursor-pointer disabled:opacity-40 active:scale-95 transition-all ${
                detectedQuad ? 'border-emerald-400' : 'border-white'
              }`}
            >
              <span
                className={`w-full h-full rounded-full block transition-colors ${
                  detectedQuad ? 'bg-emerald-400' : 'bg-white'
                }`}
              />
            </button>

            <div className="w-12 text-right">
              <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                {autoCapture ? 'AUTO' : 'DOC'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* STAGE 2 (OPTIONAL): FINE-TUNE CORNERS */}
      {stage === 'crop' && (
        <div className="flex-1 flex flex-col min-h-0 bg-slate-950">
          <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden">
            <div
              ref={cropBoxRef}
              className="relative max-w-full max-h-full touch-none"
              style={{ aspectRatio: `${sourceAspect}` }}
              onPointerMove={(e) => {
                if (activeCornerIdx !== null) {
                  e.preventDefault();
                  updateCornerFromPointer(e.clientX, e.clientY, activeCornerIdx);
                }
              }}
              onPointerUp={() => setActiveCornerIdx(null)}
              onPointerCancel={() => setActiveCornerIdx(null)}
            >
              <img
                src={sourcePreviewUrl}
                alt="Captured sheet"
                draggable={false}
                className="w-full h-full object-contain rounded-lg block pointer-events-none"
              />

              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <defs>
                  <mask id="doc-crop-mask">
                    <rect x="0" y="0" width="100" height="100" fill="white" />
                    <polygon
                      points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                      fill="black"
                    />
                  </mask>
                </defs>
                <rect
                  x="0"
                  y="0"
                  width="100"
                  height="100"
                  fill="rgba(0,0,0,0.48)"
                  mask="url(#doc-crop-mask)"
                />
                <polygon
                  points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="0.7"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>

              {corners.map((pt, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Corner ${idx + 1}`}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setActiveCornerIdx(idx);
                  }}
                  style={{
                    left: `${pt.x * 100}%`,
                    top: `${pt.y * 100}%`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center bg-transparent border-0 cursor-grab active:cursor-grabbing touch-none ${
                    activeCornerIdx === idx ? 'scale-125' : ''
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full border-2 border-white shadow-md transition-colors ${
                      activeCornerIdx === idx ? 'bg-emerald-400' : 'bg-emerald-500'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-900 border-t border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRotate90}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white border-0 cursor-pointer inline-flex items-center gap-1.5"
              >
                <RotateCw size={14} />
                <span>Rotate</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setCorners([
                    { x: 0.02, y: 0.02 },
                    { x: 0.98, y: 0.02 },
                    { x: 0.98, y: 0.98 },
                    { x: 0.02, y: 0.98 },
                  ])
                }
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white border-0 cursor-pointer inline-flex items-center gap-1.5"
              >
                <Maximize2 size={13} />
                <span>Full</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleProceedToEnhance}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold border-0 cursor-pointer inline-flex items-center gap-1.5 shadow-lg"
            >
              <Sparkles size={14} />
              <span>Apply Crop</span>
            </button>
          </div>
        </div>
      )}

      {/* STAGE 3 (DEFAULT AFTER AUTO-CAPTURE): ENHANCED DOCUMENT PREVIEW */}
      {stage === 'enhance' && (
        <div className="flex-1 flex flex-col min-h-0 bg-slate-950">
          <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden relative">
            {processing ? (
              <div className="flex flex-col items-center gap-2 text-slate-300">
                <Loader2 size={24} className="animate-spin text-emerald-400" />
                <span className="text-xs font-semibold">Straightening &amp; removing shadows...</span>
              </div>
            ) : (
              enhancedUrl && (
                <img
                  src={enhancedUrl}
                  alt="Scanned pink sheet preview"
                  className="max-w-full max-h-full object-contain rounded-lg shadow-2xl border border-white/10 bg-white"
                />
              )
            )}
          </div>

          <div className="px-4 py-3 bg-slate-900 border-t border-white/10 space-y-3 shrink-0">
            <div className="flex items-center justify-center gap-2">
              {(
                [
                  { id: 'scan', label: 'Scan (Crisp B&W)' },
                  { id: 'color', label: 'Color Scan' },
                  { id: 'original', label: 'Original' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleFilterChange(opt.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                    filter === opt.id
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                      : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={goToCameraStage}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white border-0 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={13} />
                  <span>Retake</span>
                </button>
                <button
                  type="button"
                  onClick={handleRotate90}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white border-0 cursor-pointer inline-flex items-center gap-1.5"
                  title="Rotate 90°"
                >
                  <RotateCw size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setStage('crop')}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200 border-0 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Crop size={13} />
                  <span>Adjust</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleConfirmScan}
                disabled={processing || !enhancedUrl}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold border-0 cursor-pointer inline-flex items-center gap-1.5 shadow-lg"
              >
                <Check size={15} />
                <span>Use Scanned Sheet</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
