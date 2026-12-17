'use client';

import React, { useState, useEffect } from 'react';
import { pickPreferredPhotoUrl } from '../lib/candidate-photo';

export interface CandidateAvatarProps {
  candidate?: {
    id?: string;
    name?: string;
    shortName?: string;
    code?: string;
    colorHex?: string;
    colorClass?: string;
    photoUrl?: string | null;
    photoPath?: string | null;
  } | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function CandidateAvatar({
  candidate,
  size = 'md',
  className = '',
}: CandidateAvatarProps) {
  const photoSrc = candidate
    ? pickPreferredPhotoUrl(candidate.photoUrl, candidate.photoPath)
    : '';

  const [imgError, setImgError] = useState(false);

  // Reset error flag whenever the resolved photo URL updates (e.g. fresh Supabase upload)
  useEffect(() => {
    setImgError(false);
  }, [photoSrc]);

  if (!candidate) {
    return (
      <div className={`w-8 h-8 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center font-bold text-xs ${className}`}>
        ?
      </div>
    );
  }

  const dimMap = {
    xs: 'w-5 h-5 text-[8px]',
    sm: 'w-7 h-7 text-[9px]',
    md: 'w-9 h-9 text-[10px]',
    lg: 'w-12 h-12 text-xs',
    xl: 'w-16 h-16 text-sm',
  };

  if (photoSrc && !imgError) {
    return (
      <div className={`relative ${dimMap[size]} rounded-full overflow-hidden border-2 border-slate-700/60 shrink-0 shadow-sm bg-slate-800 flex items-center justify-center ${className}`}>
        <img
          src={photoSrc}
          alt={candidate.name || candidate.code || 'Candidate'}
          className="w-full h-full object-cover object-top"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  const label = candidate.code || candidate.shortName?.slice(0, 3).toUpperCase() || candidate.name?.slice(0, 2).toUpperCase() || 'CAN';
  const bg = candidate.colorHex || '#10b981';

  return (
    <div
      className={`relative ${dimMap[size]} rounded-full text-white flex items-center justify-center font-black shrink-0 shadow-sm border-2 border-slate-700/60 ${className}`}
      style={{ backgroundColor: bg }}
    >
      {label}
    </div>
  );
}

export default CandidateAvatar;
