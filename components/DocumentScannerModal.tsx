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
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

/**
 * Fast pure-TS real-time document quadrilateral detector (~3-5ms per frame on 180px canvas).
 * Finds the largest bright paper region contrasted against a darker background and extracts its 4 corners.
 */
function detectDocumentQuad(analysisCanvas: HTMLCanvasElement): Quad | null {
  const w = analysisCanvas.width;
  const h = analysisCanvas.height;
  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w < 40 || h < 40) return null;

  const data = ctx.getImageData(0, 0, w, h).data;
  const total = w * h;
  const lum = new Uint8Array(total);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const y = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    lum[p] = y;
    hist[y]++;
  }

  // Otsu threshold to separate bright paper sheet from darker desk/background
  let sumTotal = 0;
  for (let t = 0; t < 256; t++) sumTotal += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 140;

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

  // Require real brightness separation between paper and background
  if (threshold < 95 || threshold > 235) return null;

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

  if (brightCount < total * 0.14 || brightCount > total * 0.92 || darkCount === 0) {
    return null;
  }

  const contrast = brightSum / brightCount - darkSum / darkCount;
  if (contrast < 24) return null;

  // Largest connected component of bright pixels (4-connected BFS)
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  let bestCount = 0;
  let bestTL = { x: w, y: h, score: Infinity };
  let bestTR = { x: 0, y: h, score: -Infinity };
  let bestBR = { x: 0, y: 0, score: -Infinity };
  let bestBL = { x: w, y: 0, score: Infinity };

  for (let start = 0; start < total; start++) {
    if (mask[start] === 0 || visited[start] === 1) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;

    let count = 0;
    let tl = { x: w, y: h, score: Infinity };
    let tr = { x: 0, y: h, score: -Infinity };
    let br = { x: 0, y: 0, score: -Infinity };
    let bl = { x: w, y: 0, score: Infinity };

    while (head < tail) {
      const idx = queue[head++];
      count++;
      const x = idx % w;
      const y = (idx - x) / w;

      const sSum = x + y;
      const sDiff = x - y;
      if (sSum < tl.score) tl = { x, y, score: sSum };
      if (sDiff > tr.score) tr = { x, y, score: sDiff };
      if (sSum > br.score) br = { x, y, score: sSum };
      if (sDiff < bl.score) bl = { x, y, score: sDiff };

      if (x + 1 < w) {
        const n = idx + 1;
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (x - 1 >= 0) {
        const n = idx - 1;
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y + 1 < h) {
        const n = idx + w;
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y - 1 >= 0) {
        const n = idx - w;
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    if (count > bestCount) {
      bestCount = count;
      bestTL = tl;
      bestTR = tr;
      bestBR = br;
      bestBL = bl;
    }
  }

  // Document region must occupy a reasonable share of the frame
  if (bestCount < total * 0.14 || bestCount > total * 0.92) return null;

  const quad: Quad = [
    { x: Math.max(0.01, Math.min(0.99, bestTL.x / w)), y: Math.max(0.01, Math.min(0.99, bestTL.y / h)) },
    { x: Math.max(0.01, Math.min(0.99, bestTR.x / w)), y: Math.max(0.01, Math.min(0.99, bestTR.y / h)) },
    { x: Math.max(0.01, Math.min(0.99, bestBR.x / w)), y: Math.max(0.01, Math.min(0.99, bestBR.y / h)) },
    { x: Math.max(0.01, Math.min(0.99, bestBL.x / w)), y: Math.max(0.01, Math.min(0.99, bestBL.y / h)) },
  ];

  // Validate minimum edge lengths & non-degenerate quad
  const d = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
  const minEdge = Math.min(d(quad[0], quad[1]), d(quad[1], quad[2]), d(quad[2], quad[3]), d(quad[3], quad[0]));
  if (minEdge < 0.22) return null;

  // Ensure TL is left of TR and above BL
  if (quad[0].x >= quad[1].x - 0.12 || quad[3].x >= quad[2].x - 0.12) return null;
  if (quad[0].y >= quad[3].y - 0.12 || quad[1].y >= quad[2].y - 0.12) return null;

  return quad;
}

function quadDelta(a: Quad, b: Quad): number {
  let maxD = 0;
  for (let i = 0; i < 4; i++) {
    const dist = Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y);
    if (dist > maxD) maxD = dist;
  }
  return maxD;
}

function lerpQuad(prev: Quad, next: Quad, alpha = 0.4): Quad {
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
 * Warps the 4-corner quadrilateral from `sourceCanvas` onto a flat rectangular document canvas
 * and applies the chosen WhatsApp-style document filter.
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

      let r = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      let g = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      let b = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;

      if (filter === 'scan') {
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        let v = (gray - 128) * 1.65 + 158;
        if (v > 225) v = 255;
        else if (v < 35) v = Math.max(0, v * 0.7);
        v = Math.max(0, Math.min(255, v));
        r = g = b = v;
      } else if (filter === 'color') {
        const boost = (c: number) => {
          let v = (c - 120) * 1.32 + 148;
          if (v > 240) v = 255;
          return Math.max(0, Math.min(255, v));
        };
        r = boost(r);
        g = boost(g);
        b = boost(b);
      }

      outData[idx] = r;
      outData[idx + 1] = g;
      outData[idx + 2] = b;
      outData[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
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

      // Auto-detect corners if not already detected live
      let bestQuad = predetectedQuad || null;
      if (!bestQuad) {
        const aCanvas = document.createElement('canvas');
        const aw = 180;
        aCanvas.width = aw;
        aCanvas.height = Math.max(60, Math.round((h / w) * aw));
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

      // Jump straight to enhanced preview (WhatsApp-style — zero stressful manual cropping!)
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
          if (!cancelled) setCameraReady(true);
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

  // Live Auto-Detect & Hold-Steady Auto-Capture Loop (~6.5 fps)
  useEffect(() => {
    if (stage !== 'camera' || !cameraReady) return;

    if (!analysisCanvasRef.current) {
      analysisCanvasRef.current = document.createElement('canvas');
    }

    const REQUIRED_STEADY_TICKS = 6; // ~0.9s steady hold triggers auto-capture

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const aCanvas = analysisCanvasRef.current;
      if (!video || !aCanvas || !video.videoWidth || !video.videoHeight) return;

      const aw = 180;
      const ah = Math.max(60, Math.round((video.videoHeight / video.videoWidth) * aw));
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
      const smoothed = prev ? lerpQuad(prev, rawQuad, 0.42) : rawQuad;
      smoothedQuadRef.current = smoothed;
      setDetectedQuad(smoothed);

      if (autoCapture) {
        if (prev && quadDelta(prev, rawQuad) < 0.04) {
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
    }, 150);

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
                : 'Auto-cropped & straightened · Ready to attach'}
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

      {/* STAGE 1: LIVE CAMERA VIEWFINDER WITH AUTO-DETECT & AUTO-CAPTURE */}
      {stage === 'camera' && (
        <div className="flex-1 flex flex-col min-h-0 relative bg-black">
          <div className="flex-1 relative overflow-hidden flex items-center justify-center">
            {!cameraError ? (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-contain bg-black"
                />

                {/* Live Detected Document Quad Overlay (WhatsApp-style tracking) */}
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
                      strokeWidth="0.9"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}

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
                              {steadyProgress > 25 ? 'Hold steady — capturing...' : 'Pink sheet detected'}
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
                          <span>Document detected · Tap shutter</span>
                        )
                      ) : (
                        <span>Point camera at pink sheet on a darker surface</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Subtle shutter flash */}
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

            {/* Manual Shutter (always works immediately if user doesn't want to wait) */}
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
                <span className="text-xs font-semibold">Auto-cropping &amp; enhancing document...</span>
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
