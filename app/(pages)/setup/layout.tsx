'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutGrid,
  CalendarDays,
  Users,
  MapPin,
  ShieldCheck,
  Sliders,
  Lock,
  ArrowLeft,
  Loader2,
} from 'lucide-react';
import { canAccessSetup, isSuperAdmin, ROLE_LABELS } from '../../../lib/rbac';

const NAV_ITEMS = [
  { href: '/setup', label: 'Overview', icon: LayoutGrid, superOnly: false, exact: true },
  { href: '/setup/events', label: 'Events', icon: CalendarDays, superOnly: false, exact: false },
  { href: '/setup/candidates', label: 'Candidates', icon: Users, superOnly: false, exact: false },
  { href: '/setup/regions', label: 'Regions & Centres', icon: MapPin, superOnly: false, exact: false },
  { href: '/setup/users', label: 'Admins', icon: ShieldCheck, superOnly: true, exact: false },
  { href: '/setup/system', label: 'Settings', icon: Sliders, superOnly: true, exact: false },
];

export default function SetupLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [profile, setProfile] = useState<{ name: string; role: string } | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    fetch('/api/auth/profile')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setProfile(data);
      })
      .catch(() => {})
      .finally(() => setChecked(true));
  }, []);

  if (!checked) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-xs text-slate-400">
        <Loader2 size={16} className="animate-spin" />
        <span>Checking access...</span>
      </div>
    );
  }

  if (!canAccessSetup(profile?.role)) {
    return (
      <div className="py-16 text-center space-y-4 max-w-md mx-auto">
        <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200">
          <Lock size={20} />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Setup access restricted</h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            System setup is restricted to HQ Administrators and Super Administrators.
          </p>
          {profile?.role && (
            <p className="text-[11px] text-slate-400 mt-2">
              Signed in as <strong>{ROLE_LABELS[profile.role] || profile.role}</strong>
            </p>
          )}
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white font-semibold text-xs rounded-lg hover:bg-slate-800 transition-colors"
        >
          <ArrowLeft size={13} /> Back to Dashboard
        </Link>
      </div>
    );
  }

  const isSuper = isSuperAdmin(profile?.role);
  const visibleNav = NAV_ITEMS.filter((item) => !item.superOnly || isSuper);

  const isSuperRoute = pathname.startsWith('/setup/users') || pathname.startsWith('/setup/system');
  if (isSuperRoute && !isSuper) {
    return (
      <div className="space-y-4">
        <SetupNavBar items={visibleNav} pathname={pathname} />
        <div className="py-14 text-center bg-white border border-slate-200/80 rounded-xl space-y-2 max-w-md mx-auto px-4">
          <Lock size={18} className="mx-auto text-slate-400" />
          <p className="text-xs font-semibold text-slate-800">Super Admin required</p>
          <p className="text-[11px] text-slate-500">
            Only Super Administrators can manage admin accounts and global system settings.
          </p>
          <Link
            href="/setup"
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 underline pt-1"
          >
            Return to Setup Overview
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SetupNavBar items={visibleNav} pathname={pathname} />
      <div>{children}</div>
    </div>
  );
}

function SetupNavBar({
  items,
  pathname,
}: {
  items: typeof NAV_ITEMS;
  pathname: string;
}) {
  return (
    <nav className="border-b border-slate-200/80 -mx-1 px-1 overflow-x-auto">
      <div className="flex items-center gap-1 min-w-max">
        {items.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-slate-900 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
              }`}
            >
              <Icon size={13} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
