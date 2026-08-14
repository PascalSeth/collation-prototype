'use client'
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';

function Login() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    username: '',
    eventPin: ''
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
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
          username: formData.username,
          eventPin: formData.eventPin
        }),
      });

      if (!loginRes.ok) {
        const data = await loginRes.json();
        setError(data.error || 'Invalid username or Event Security PIN');
        setIsLoading(false);
        return;
      }

      router.push('/');
      router.refresh();
    } catch (err: any) {
      console.error('Authentication error:', err);
      setError('An unexpected error occurred. Please try again.');
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen pt-12 pb-12 w-full flex items-center justify-center bg-gradient-to-br from-green-900 via-emerald-800 to-teal-100 relative font-sans overflow-hidden">
      {/* Background NDC Small Spaced Umbrella SVG Pattern */}
      <div
        className="absolute inset-0 opacity-[0.40] pointer-events-none"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='96' height='96' viewBox='0 0 96 96' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform='translate(16, 16) scale(0.85)'%3E%3Cpath d='M12 2v2M12 4a9 9 0 0 0-9 9h18a9 9 0 0 0-9-9zm0 9v9a2.5 2.5 0 0 1-5 0' stroke='%23047857' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3C/g%3E%3Cg transform='translate(64, 64) scale(0.85)'%3E%3Cpath d='M12 2v2M12 4a9 9 0 0 0-9 9h18a9 9 0 0 0-9-9zm0 9v9a2.5 2.5 0 0 1-5 0' stroke='%23047857' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3C/g%3E%3C/svg%3E")`,
        }}
      />

      {/* Decorative Ambient Glowing Orbs */}
      <div className="absolute top-10 left-10 w-96 h-96 bg-emerald-300/40 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-[30rem] h-[30rem] bg-emerald-500/25 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-teal-200/30 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-sm px-4">
        <div className="bg-white rounded-3xl shadow-xl overflow-hidden border border-slate-200/80">
          {/* Single Top Accent Stripe - NDC Colors */}
          <div className="h-1.5 flex">
            <div className="flex-1 bg-emerald-600" />
            <div className="flex-1 bg-white" />
            <div className="flex-1 bg-red-600" />
            <div className="flex-1 bg-black" />
          </div>

          {/* Header Banner with Real NDC Logo Image */}
          <div className="bg-gradient-to-b from-emerald-100/50 to-white px-6 pt-7 pb-4 flex flex-col items-center text-center">
            <img
              src="/NDC-Logo.png"
              alt="NDC Logo"
              className="w-20 h-20 object-contain drop-shadow-sm"
            />
            <h1 className="mt-3 text-base font-extrabold text-slate-800">
              National Results Collation Portal
            </h1>
            <p className="text-[10px] text-emerald-700 uppercase tracking-widest font-extrabold mt-0.5">
              Agent PIN Security Gateway
            </p>
          </div>

          <div className="px-6 pb-7">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-xl flex items-center gap-2">
                  <svg className="w-4 h-4 shrink-0 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              {/* Username or Email Address */}
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider mb-1.5">
                  Username or Email Address
                </label>
                <div className="relative">
                  <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <input
                    type="text"
                    name="username"
                    value={formData.username}
                    onChange={handleChange}
                    placeholder="e.g. agent@ndc.gh or NDC-O-4821"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 font-semibold"
                    required
                  />
                </div>
              </div>

              {/* 6-Digit Event Security PIN */}
              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider mb-1.5">
                  6-Digit Event Security PIN
                </label>
                <div className="relative">
                  <input
                    type="text"
                    name="eventPin"
                    value={formData.eventPin}
                    onChange={handleChange}
                    placeholder="000000"
                    maxLength={6}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-black tracking-widest text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 text-center"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading || !formData.username || !formData.eventPin}
                className="w-full py-3 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold rounded-xl shadow-md transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 border-0 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Verifying Event PIN...
                  </>
                ) : (
                  'Access Vote Collation'
                )}
              </button>
            </form>

            <div className="mt-5 flex items-center justify-center gap-1.5 text-[10px] text-slate-400 font-medium">
              <svg className="w-3.5 h-3.5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              <span>Encrypted Agent Collation Gateway</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Login;