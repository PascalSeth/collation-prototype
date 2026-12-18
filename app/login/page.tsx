'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2, Lock, User, ShieldCheck, HelpCircle, X } from 'lucide-react';
import { FOCUS_CANDIDATE } from '../../lib/focusCandidate';

const UMBRELLA_PATTERN_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88" fill="none">
    <g stroke="rgba(255,255,255,0.11)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
      <path d="M29 45a15 15 0 0 1 30 0Z"/>
      <path d="M44 30v15"/>
      <path d="M44 45v11a3 3 0 0 1-6 0"/>
      <path d="M44 27v3"/>
      <path d="M36.5 45c0-6.2 3.3-11.5 7.5-15"/>
      <path d="M51.5 45c0-6.2-3.3-11.5-7.5-15"/>
    </g>
  </svg>`
);

const BLACK_STAR_POINTS =
  '0,-13.5 3.06,-4.21 12.84,-4.17 4.95,1.61 7.93,10.92 0,5.2 -7.93,10.92 -4.95,1.61 -12.84,-4.17 -3.06,-4.21';

function GhanaCornerTopRight() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 320"
      className="pointer-events-none select-none fixed top-0 right-0 z-10 w-32 h-32 sm:w-52 sm:h-52 lg:w-72 lg:h-72 xl:w-80 xl:h-80"
    >
      <defs>
        <linearGradient id="gh-tr-red" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E11D32" />
          <stop offset="100%" stopColor="#B80D20" />
        </linearGradient>
        <linearGradient id="gh-tr-gold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE14D" />
          <stop offset="55%" stopColor="#FCD116" />
          <stop offset="100%" stopColor="#EAB308" />
        </linearGradient>
        <linearGradient id="gh-tr-green" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00834F" />
          <stop offset="100%" stopColor="#005532" />
        </linearGradient>
        <filter id="gh-tr-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="-4" dy="6" stdDeviation="7" floodColor="#022c1d" floodOpacity="0.34" />
        </filter>
      </defs>

      {/* Delicate outer ceremonial gold accent arc */}
      <path
        d="M 32 -32 C 122 92, 262 165, 352 288"
        fill="none"
        stroke="rgba(252, 209, 22, 0.38)"
        strokeWidth="1.5"
        strokeDasharray="4 6"
      />

      <g filter="url(#gh-tr-shadow)">
        {/* Green sweep */}
        <path
          d="M 44 -44 C 134 80, 274 153, 364 276 L 420 -100 Z"
          fill="url(#gh-tr-green)"
        />
        <path
          d="M 44 -44 C 134 80, 274 153, 364 276"
          fill="none"
          stroke="rgba(255, 255, 255, 0.35)"
          strokeWidth="1.5"
        />

        {/* Gold sweep */}
        <path
          d="M 72 -72 C 162 52, 302 125, 392 248 L 420 -100 Z"
          fill="url(#gh-tr-gold)"
        />
        <path
          d="M 72 -72 C 162 52, 302 125, 392 248"
          fill="none"
          stroke="rgba(255, 255, 255, 0.45)"
          strokeWidth="1.2"
        />

        {/* Red corner sweep */}
        <path
          d="M 100 -100 C 190 24, 330 97, 420 220 L 420 -100 Z"
          fill="url(#gh-tr-red)"
        />
        <path
          d="M 100 -100 C 190 24, 330 97, 420 220"
          fill="none"
          stroke="rgba(255, 255, 255, 0.32)"
          strokeWidth="1.2"
        />

        {/* Iconic Black Star of Ghana centered in the gold sweep */}
        <g transform="translate(246, 74.4) rotate(8)">
          <polygon points={BLACK_STAR_POINTS} fill="#111827" />
        </g>
      </g>
    </svg>
  );
}

function GhanaCornerBottomLeft() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 320"
      className="pointer-events-none select-none fixed bottom-0 left-0 z-10 w-32 h-32 sm:w-52 sm:h-52 lg:w-72 lg:h-72 xl:w-80 xl:h-80"
    >
      <defs>
        <linearGradient id="gh-bl-red" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E11D32" />
          <stop offset="100%" stopColor="#B80D20" />
        </linearGradient>
        <linearGradient id="gh-bl-gold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFE14D" />
          <stop offset="55%" stopColor="#FCD116" />
          <stop offset="100%" stopColor="#EAB308" />
        </linearGradient>
        <linearGradient id="gh-bl-green" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00834F" />
          <stop offset="100%" stopColor="#005532" />
        </linearGradient>
        <filter id="gh-bl-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="4" dy="-6" stdDeviation="7" floodColor="#022c1d" floodOpacity="0.34" />
        </filter>
      </defs>

      {/* Delicate outer ceremonial gold accent arc */}
      <path
        d="M -32 32 C 58 155, 198 228, 288 352"
        fill="none"
        stroke="rgba(252, 209, 22, 0.42)"
        strokeWidth="1.5"
        strokeDasharray="4 6"
      />

      <g filter="url(#gh-bl-shadow)">
        {/* Top stripe: Red (true top-to-bottom Red-Gold-Green order) */}
        <path
          d="M -44 44 C 46 167, 186 240, 276 364 L -100 420 Z"
          fill="url(#gh-bl-red)"
        />
        <path
          d="M -44 44 C 46 167, 186 240, 276 364"
          fill="none"
          stroke="rgba(255, 255, 255, 0.35)"
          strokeWidth="1.5"
        />

        {/* Middle stripe: Gold */}
        <path
          d="M -72 72 C 18 195, 158 268, 248 392 L -100 420 Z"
          fill="url(#gh-bl-gold)"
        />
        <path
          d="M -72 72 C 18 195, 158 268, 248 392"
          fill="none"
          stroke="rgba(255, 255, 255, 0.45)"
          strokeWidth="1.2"
        />

        {/* Bottom corner: Green */}
        <path
          d="M -100 100 C -10 223, 130 296, 220 420 L -100 420 Z"
          fill="url(#gh-bl-green)"
        />
        <path
          d="M -100 100 C -10 223, 130 296, 220 420"
          fill="none"
          stroke="rgba(255, 255, 255, 0.32)"
          strokeWidth="1.2"
        />

        {/* Iconic Black Star of Ghana upright and centered in the gold sweep */}
        <g transform="translate(74, 245.6) rotate(-8)">
          <polygon points={BLACK_STAR_POINTS} fill="#111827" />
        </g>
      </g>
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const loginRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: formData.username.trim(),
          password: formData.password,
        }),
      });

      if (!loginRes.ok) {
        const data = await loginRes.json();
        setError(data.error || 'Invalid username or password');
        setIsLoading(false);
        return;
      }

      const loginData = await loginRes.json().catch(() => ({}));
      const userRole = loginData?.user?.role;
      const isFieldAgent = userRole === 'COLLATION_AGENT' || userRole === 'POLLING_OBSERVER';
      router.push(isFieldAgent ? '/pink-sheets' : '/');
      router.refresh();
    } catch {
      setError('Connection failed. Please try again.');
      setIsLoading(false);
    }
  };

  const isReady = Boolean(formData.username.trim() && formData.password);

  return (
    <main
      className="relative h-dvh w-full overflow-hidden flex items-center justify-center px-4 font-sans"
      style={{
        background:
          'linear-gradient(135deg, #065739 0%, #0d744d 38%, #1a9165 68%, #90d5b8 100%)',
      }}
    >
      {/* Subtle repeating umbrella watermark pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage: `url("data:image/svg+xml,${UMBRELLA_PATTERN_SVG}")`,
          backgroundRepeat: 'repeat',
          backgroundSize: '88px 88px',
        }}
      />

      {/* Ghana Flag Ceremonial Corner Aesthetics (Top-Right & Bottom-Left) */}
      <GhanaCornerTopRight />
      <GhanaCornerBottomLeft />

      {/* Centered Single-Viewport Login Card */}
      <div className="relative z-20 w-full max-w-[400px] rounded-[24px] bg-white shadow-[0_24px_64px_-12px_rgba(3,48,30,0.42)] overflow-hidden">
        {/* NDC 4-Color Top Accent Strip */}
        <div className="flex h-1.5 w-full">
          <div className="flex-1 bg-[#007A4D]" />
          <div className="flex-1 bg-white" />
          <div className="flex-1 bg-[#D91E2A]" />
          <div className="flex-1 bg-[#111827]" />
        </div>

        <div className="px-6 sm:px-8 pt-7 pb-6">
          {/* Single Centered Emblem & Title */}
          <div className="flex flex-col items-center text-center mb-6">
            <img
              src="/NDC-Logo.png"
              alt="NDC Umbrella Emblem"
              className="h-14 w-auto object-contain mb-3.5"
            />
            <h1 className="text-[20px] sm:text-[21px] font-extrabold tracking-tight text-slate-900 leading-snug">
              National Results Collation Portal
            </h1>
            <p className="mt-1 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#0c724c]">
              Ballot #{FOCUS_CANDIDATE.ballotPosition} · Secure Access Gateway
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="px-3.5 py-2 rounded-xl bg-red-50 border border-red-200/80 text-red-700 text-xs font-medium text-center">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="login-username"
                className="block text-[10.5px] font-bold uppercase tracking-[0.06em] text-slate-500 mb-1.5"
              >
                Username or Email Address
              </label>
              <div className="relative">
                <User
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="login-username"
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={formData.username}
                  onChange={handleChange}
                  placeholder="e.g. agent@ndc.gh or NDC-A-4821"
                  required
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/75 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#0c724c] focus:ring-3 focus:ring-[#0c724c]/12 transition-all"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-[10.5px] font-bold uppercase tracking-[0.06em] text-slate-500 mb-1.5"
              >
                Account Password
              </label>
              <div className="relative">
                <Lock
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter your password"
                  required
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/75 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#0c724c] focus:ring-3 focus:ring-[#0c724c]/12 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || !isReady}
              className={`w-full mt-1.5 py-3 px-4 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-2 transition-all cursor-pointer ${
                isReady && !isLoading
                  ? 'bg-[#0b6f49] hover:bg-[#085a3b] shadow-md shadow-emerald-900/20'
                  : 'bg-[#98b8ab] cursor-not-allowed'
              }`}
            >
              {isLoading ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Access Vote Collation</span>
              )}
            </button>
          </form>

          {/* Compact Footer */}
          <div className="mt-5 flex flex-col items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <ShieldCheck size={13} className="text-[#0c724c]" />
              <span>Encrypted Agent Collation Gateway</span>
            </div>

            {showHelp ? (
              <div className="w-full rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] text-slate-600 flex items-start justify-between gap-2">
                <span>
                  Sign in with the username, badge ID, or email and password issued by your campaign administrator.
                </span>
                <button
                  type="button"
                  onClick={() => setShowHelp(false)}
                  aria-label="Close help"
                  className="text-slate-400 hover:text-slate-600 shrink-0 mt-0.5 cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowHelp(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-[#0c724c] transition-colors cursor-pointer"
              >
                <HelpCircle size={12} />
                <span>Need Help?</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
