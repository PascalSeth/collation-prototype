'use client';

import React, { useState, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, RotateCw, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';

interface Props {
  images: string[];
  initialIndex: number | null;
  title?: string;
  onClose: () => void;
}

export default function PinkSheetImageLightbox({ images, initialIndex, title, onClose }: Props) {
  const [index, setIndex] = useState(initialIndex ?? 0);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    if (initialIndex !== null) {
      setIndex(initialIndex);
      setZoom(1);
      setRotation(0);
    }
  }, [initialIndex]);

  useEffect(() => {
    if (initialIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && images.length > 1) {
        setIndex((i) => (i + 1) % images.length);
        setZoom(1);
        setRotation(0);
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        setIndex((i) => (i - 1 + images.length) % images.length);
        setZoom(1);
        setRotation(0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [initialIndex, images.length, onClose]);

  if (initialIndex === null || images.length === 0) return null;

  const currentSrc = images[index] || images[0];

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/90 backdrop-blur-xs flex flex-col"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-3 text-white shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-extrabold truncate">{title || 'Pink Sheet Photo'}</span>
          <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[10px] font-bold tabular-nums shrink-0">
            Page {index + 1} of {images.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => {
                  setIndex((i) => (i - 1 + images.length) % images.length);
                  setZoom(1);
                  setRotation(0);
                }}
                aria-label="Previous photo"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer border-0"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIndex((i) => (i + 1) % images.length);
                  setZoom(1);
                  setRotation(0);
                }}
                aria-label="Next photo"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer border-0"
              >
                <ChevronRight size={15} />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            aria-label="Zoom out"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer border-0"
          >
            <ZoomOut size={15} />
          </button>
          <span className="text-[11px] font-bold text-slate-300 tabular-nums w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            aria-label="Zoom in"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer border-0"
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label="Rotate 90 degrees"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer border-0"
          >
            <RotateCw size={15} />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setRotation(0);
            }}
            aria-label="Reset view"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer border-0"
          >
            <RotateCcw size={14} />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close image viewer"
            className="ml-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer border-0"
          >
            <X size={14} />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Image Canvas */}
      <div
        className="flex-1 overflow-auto flex items-center justify-center p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={currentSrc}
          alt={`Pink sheet page ${index + 1}`}
          onClick={() => setZoom((z) => (z === 1 ? 1.75 : 1))}
          style={{
            transform: `scale(${zoom}) rotate(${rotation}deg)`,
            transformOrigin: 'center center',
            transition: 'transform 150ms ease',
          }}
          className="max-h-[82vh] max-w-[92vw] object-contain rounded-lg shadow-2xl cursor-zoom-in select-none"
        />
      </div>
    </div>
  );
}
