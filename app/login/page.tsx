'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2, Lock, User, ShieldCheck, ArrowRight } from 'lucide-react';
import { FOCUS_CANDIDATE } from '../../lib/focusCandidate';
import { pickPreferredPhotoUrl } from '../../lib/candidate-photo';

export default function LoginPage() {
  const router = useRouter();
  const [focusPhotoUrl, setFocusPhotoUrl] = useState<string>(FOCUS_CANDIDATE.photoUrl);
  const [formData, setFormData] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public/focus-candidate')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.photoUrl) {
          setFocusPhotoUrl(pickPreferredPhotoUrl(data.photoUrl, FOCUS_CANDIDATE.photoUrl));
        }
      })
      .catch(() => {});
  }, []);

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

      router.push('/');
      router.refresh();
    } catch {
      setError('Connection failed. Please try again.');
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-slate-950 flex flex-col lg:flex-row font-sans">
      {/* Left Brand Showcase Panel (Desktop) / Compact Banner (Mobile) */}
      <div className="relative lg:w-[48%] xl:w-[52%] bg-gradient-to-br from-[#042412] via-[#073a1d] to-slate-950 text-white flex flex-col justify-between overflow-hidden">
        {/* NDC Flag Accent Stripe */}
        <div className="flex h-1 w-full shrink-0">
          <div className="flex-1 bg-red-600" />
          <div className="flex-1 bg-white" />
          <div className="flex-1 bg-emerald-500" />
          <div className="flex-1 bg-black" />
        </div>

        {/* Subtle geometric grid background */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        <div className="relative z-10 px-6 py-6 sm:px-10 lg:px-12 lg:py-10 flex flex-col justify-between flex-1 gap-6">
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shadow-sm">
                <img src="/NDC-Logo.png" alt="NDC" className="w-full h-full object-contain" />
              </div>
              <div>
                <p className="text-[11px] font-bold tracking-wider uppercase text-white leading-none">
                  NDC Congress 2026
                </p>
                <p className="text-[10px] text-emerald-300/80 mt-0.5 leading-none">
                  National Executive Committee
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300 text-[10px] font-bold tracking-wide uppercase">
              Ballot #{FOCUS_CANDIDATE.ballotPosition}
            </span>
          </div>

          {/* Center Candidate Focus Hero */}
          <div className="my-auto py-2 lg:py-6 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-start gap-5">
            <div className="relative shrink-0">
              <div className="w-20 h-20 sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-2xl overflow-hidden border-2 border-amber-400/70 shadow-2xl bg-slate-900">
                <img
                  src={focusPhotoUrl}
                  alt={FOCUS_CANDIDATE.fullName}
                  onError={() => {
                    if (focusPhotoUrl !== FOCUS_CANDIDATE.photoUrl) {
                      setFocusPhotoUrl(FOCUS_CANDIDATE.photoUrl);
                    }
                  }}
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="absolute -bottom-2 -right-2 w-9 h-9 rounded-xl bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center shadow-lg border-2 border-[#073a1d]">
                #{FOCUS_CANDIDATE.ballotPosition}
              </div>
            </div>

            <div className="space-y-2 max-w-md">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                Team Nii Tan · Results Collation Portal
              </p>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-white leading-[1.08]">
                Ephraim Nii Tan Sackey
              </h1>
              <p className="text-xs sm:text-sm text-emerald-100/75 leading-relaxed">
                Live pink sheet entry, head-to-head standings, and regional delegate tracking across all 16 regions and 31 National Congress voting centres.
              </p>
            </div>
          </div>

          {/* Bottom Congress Scope Telemetry */}
          <div className="hidden sm:grid grid-cols-3 gap-3 pt-5 border-t border-white/10">
            <div>
              <p className="text-lg font-black text-white tabular-nums leading-none">16</p>
              <p className="text-[10px] text-emerald-200/70 mt-1 font-medium">Regions Tracked</p>
            </div>
            <div>
              <p className="text-lg font-black text-white tabular-nums leading-none">31</p>
              <p className="text-[10px] text-emerald-200/70 mt-1 font-medium">Voting Centres</p>
            </div>
            <div>
              <p className="text-lg font-black text-amber-300 tabular-nums leading-none">7,577</p>
              <p className="text-[10px] text-emerald-200/70 mt-1 font-medium">Delegates in Album</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-In Form Panel */}
      <div className="flex-1 bg-white flex items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-sm space-y-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Authorized Team Access
            </p>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight mt-1">
              Sign in to Portal
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Enter your assigned campaign username or email and password.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                Username or email
              </label>
              <div className="relative">
                <User size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-username"
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={formData.username}
                  onChange={handleChange}
                  placeholder="e.g. admin or NDC-A-4821"
                  required
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/5 transition-colors"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter password"
                  required
                  className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/5 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || !formData.username.trim() || !formData.password}
              className="w-full py-2.5 px-4 rounded-lg bg-[#073a1d] hover:bg-[#052d16] disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-600" />
              Encrypted session
            </span>
            <span>December 19, 2026</span>
          </div>
        </div>
      </div>
    </div>
  );
}
