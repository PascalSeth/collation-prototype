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
} from 'lucide-react';

type Point = { x: number; y: number }; // normalized 0..1 relative to source image
type ScanFilter = 'scan' | 'color' | 'original';
type Stage = 'camera' | 'crop' | 'enhance';

interface DocumentScannerModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File, previewUrl: string) => void;
}

/**
 * Solves an 8x8 linear system A * x = b using Gaussian elimination with partial pivoting.
 * Used to compute the exact 3x3 projective homography from destination rectangle -> source quad.
 */
function solveHomography(dst: [Point, Point, Point, Point], src: [Point, Point, Point, Point]): number[] {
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
    // Pivot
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
  cornersNorm: [Point, Point, Point, Point],
  filter: ScanFilter
): HTMLCanvasElement {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  const srcPts: [Point, Point, Point, Point] = [
    { x: cornersNorm[0].x * sw, y: cornersNorm[0].y * sh }, // TL
    { x: cornersNorm[1].x * sw, y: cornersNorm[1].y * sh }, // TR
    { x: cornersNorm[2].x * sw, y: cornersNorm[2].y * sh }, // BR
    { x: cornersNorm[3].x * sw, y: cornersNorm[3].y * sh }, // BL
  ];

  const dist = (p1: Point, p2: Point) => Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const topW = dist(srcPts[0], srcPts[1]);
  const bottomW = dist(srcPts[3], srcPts[2]);
  const leftH = dist(srcPts[0], srcPts[3]);
  const rightH = dist(srcPts[1], srcPts[2]);

  let outW = Math.max(200, Math.round(Math.max(topW, bottomW)));
  let outH = Math.max(200, Math.round(Math.max(leftH, rightH)));

  // Cap max dimension at 1500px so rendering is fast on mobile phones and sharp for OCR
  const maxDim = 1500;
  if (outW > maxDim || outH > maxDim) {
    const scale = maxDim / Math.max(outW, outH);
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }

  const dstPts: [Point, Point, Point, Point] = [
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

  // Perspective warp with bilinear interpolation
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
        // High-contrast crisp document scan (whitened paper + dark sharp ink — ideal for OCR)
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        // Stretch contrast around paper midpoint: light tones snap toward white, dark ink deepens
        let v = (gray - 128) * 1.65 + 158;
        if (v > 225) v = 255;
        else if (v < 35) v = Math.max(0, v * 0.7);
        v = Math.max(0, Math.min(255, v));
        r = g = b = v;
      } else if (filter === 'color') {
        // Color-enhanced document: lift paper brightness + boost contrast while keeping stamps/ink vivid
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

const DEFAULT_CORNERS: [Point, Point, Point, Point] = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

export default function DocumentScannerModal({ open, onClose, onCapture }: DocumentScannerModalProps) {
  const [stage, setStage] = useState<Stage>('camera');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  // Captured/loaded source image canvas + display data URL
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string>('');
  const [sourceAspect, setSourceAspect] = useState<number>(3 / 4);

  // 4 draggable crop corners (TL, TR, BR, BL)
  const [corners, setCorners] = useState<[Point, Point, Point, Point]>(DEFAULT_CORNERS);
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

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setCameraReady(false);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera unavailable in this browser. Tap below to snap or pick a photo.');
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
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
        setCameraReady(true);
      }
    } catch {
      setCameraError('Camera access denied or unavailable. Use your device camera button below.');
    }
  }, []);

  useEffect(() => {
    if (open && stage === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, stage, startCamera, stopCamera]);

  // Reset state whenever modal opens
  useEffect(() => {
    if (open) {
      setStage('camera');
      setCorners(DEFAULT_CORNERS);
      setFilter('scan');
      setEnhancedUrl('');
      setSourcePreviewUrl('');
      setActiveCornerIdx(null);
    }
  }, [open]);

  // Load any HTMLImageElement or HTMLVideoElement into sourceCanvasRef (capped to 1800px for smooth performance)
  const loadSourceToCanvas = (el: HTMLImageElement | HTMLVideoElement, natW: number, natH: number) => {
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

    sourceCanvasRef.current = canvas;
    setSourceAspect(w / h);
    setSourcePreviewUrl(canvas.toDataURL('image/jpeg', 0.9));
    setCorners(DEFAULT_CORNERS);
    stopCamera();
    setStage('crop');
  };

  const handleShutter = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    loadSourceToCanvas(video, video.videoWidth, video.videoHeight);
  };

  const handleGalleryFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      loadSourceToCanvas(img, img.naturalWidth, img.naturalHeight);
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
  };

  // Pointer drag handlers for 4 corners
  const updateCornerFromPointer = (clientX: number, clientY: number, idx: number) => {
    const box = cropBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (clientY - rect.top) / rect.height));
    setCorners((prev) => {
      const next: [Point, Point, Point, Point] = [...prev] as [Point, Point, Point, Point];
      next[idx] = { x: nx, y: ny };
      return next;
    });
  };

  const runWarp = useCallback(
    (targetFilter: ScanFilter) => {
      const src = sourceCanvasRef.current;
      if (!src) return;
      setProcessing(true);
      // Defer 1 frame so spinner renders smoothly
      requestAnimationFrame(() => {
        const out = warpAndEnhanceDocument(src, corners, targetFilter);
        enhancedCanvasRef.current = out;
        setEnhancedUrl(out.toDataURL('image/jpeg', 0.9));
        setProcessing(false);
      });
    },
    [corners]
  );

  const handleProceedToEnhance = () => {
    setStage('enhance');
    runWarp(filter);
  };

  const handleFilterChange = (nextFilter: ScanFilter) => {
    setFilter(nextFilter);
    runWarp(nextFilter);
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

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950 text-white flex flex-col font-sans select-none">
      {/* Top Bar */}
      <div className="h-14 px-3 sm:px-5 flex items-center justify-between border-b border-white/10 bg-slate-950/90 shrink-0">
        <div className="flex items-center gap-2.5">
          {stage !== 'camera' ? (
            <button
              type="button"
              onClick={() => setStage(stage === 'enhance' ? 'crop' : 'camera')}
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
                ? 'Adjust Document Corners'
                : 'Preview Scanned Sheet'}
            </p>
            <p className="text-[10px] text-slate-400 leading-tight">
              {stage === 'camera'
                ? 'Align paper flat inside frame'
                : stage === 'crop'
                ? 'Drag the 4 green corners to match edges'
                : 'Choose Scan mode for clearest OCR'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 border-0 cursor-pointer"
          aria-label="Close scanner"
        >
          <X size={16} />
        </button>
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

      {/* STAGE 1: LIVE CAMERA VIEWFINDER */}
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
                  className="w-full h-full object-cover"
                />
                {/* Document Alignment Guide Overlay */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 sm:p-10">
                  <div className="relative w-full max-w-[340px] aspect-[3/4] max-h-full">
                    <div className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-emerald-400 rounded-tl-md" />
                    <div className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-emerald-400 rounded-tr-md" />
                    <div className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-emerald-400 rounded-bl-md" />
                    <div className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-emerald-400 rounded-br-md" />
                    <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-px bg-emerald-400/35" />
                  </div>
                </div>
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

            {/* Big WhatsApp-style Shutter */}
            <button
              type="button"
              onClick={handleShutter}
              disabled={!cameraReady}
              aria-label="Capture document"
              className="w-16 h-16 rounded-full border-[4px] border-white flex items-center justify-center p-1 bg-transparent cursor-pointer disabled:opacity-40 active:scale-95 transition-transform"
            >
              <span className="w-full h-full rounded-full bg-white hover:bg-emerald-50 block" />
            </button>

            <div className="w-10 text-right">
              <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">DOC</span>
            </div>
          </div>
        </div>
      )}

      {/* STAGE 2: 4-CORNER PERSPECTIVE CROP */}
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

              {/* SVG Quad Overlay + Dimmed Outside Mask */}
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

              {/* 4 Draggable Corner Handles */}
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

          {/* Crop Toolbar */}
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
              <span>Scan &amp; Enhance</span>
            </button>
          </div>
        </div>
      )}

      {/* STAGE 3: ENHANCED DOCUMENT PREVIEW & FILTER PICKER */}
      {stage === 'enhance' && (
        <div className="flex-1 flex flex-col min-h-0 bg-slate-950">
          <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden relative">
            {processing ? (
              <div className="flex flex-col items-center gap-2 text-slate-300">
                <Loader2 size={24} className="animate-spin text-emerald-400" />
                <span className="text-xs font-semibold">Straightening &amp; enhancing document...</span>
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

          {/* Filter Pills + Confirm */}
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

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStage('camera')}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white border-0 cursor-pointer inline-flex items-center gap-1.5"
              >
                <RefreshCw size={13} />
                <span>Retake</span>
              </button>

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
