'use client'
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  FileText,
  ShieldCheck,
  Globe,
  Users,
  AlertTriangle,
  History,
  LogOut,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  X,
  Settings,
  Lock,
  CalendarDays,
  MapPin,
  Sliders,
} from 'lucide-react';
import { ROLE_LABELS, canAccessSetup, isSuperAdmin, canAccessVerification, canAccessAuditTrail, canAccessAgents, isAgentOrObserver } from '../lib/rbac';
import { FOCUS_CANDIDATE, getFocusCandidatePhotoUrl } from '../lib/focusCandidate';
import { useEvent } from '../lib/EventContext';

interface SidebarProps {
  isCollapsed: boolean;
  setIsCollapsed: (collapsed: boolean) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

function Sidebar({ isCollapsed, setIsCollapsed, isMobileOpen, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { selectedEvent } = useEvent();
  const focusPhotoUrl = getFocusCandidatePhotoUrl(selectedEvent?.candidates);
  const [profile, setProfile] = useState<{ name: string; role: string; email: string } | null>(null);

  const [pendingIncidentsCount, setPendingIncidentsCount] = useState<number>(0);

  useEffect(() => {
    let active = true;

    async function fetchProfile() {
      try {
        const res = await fetch('/api/auth/profile');
        if (res.ok && active) {
          const data = await res.json();
          setProfile(data);
        }
      } catch (err) {
        console.error('Error loading profile in sidebar:', err);
      }
    }

    async function fetchIncidentsCount() {
      try {
        const res = await fetch('/api/incidents');
        if (res.ok && active) {
          const data = await res.json();
          const pendingCount = (data || []).filter((i: { status?: string }) => i.status === 'PENDING').length;
          setPendingIncidentsCount(pendingCount);
        }
      } catch (err) {
        console.error('Error fetching dynamic incident count:', err);
      }
    }

    void fetchProfile();
    void fetchIncidentsCount();

    // Real-time automatic detection of new unchecked incidents every 6 seconds
    const interval = setInterval(() => void fetchIncidentsCount(), 6000);
    const handleUpdate = () => void fetchIncidentsCount();

    window.addEventListener('incident-updated', handleUpdate);
    window.addEventListener('focus', handleUpdate);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('incident-updated', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
    };
  }, []);

  const handleLogout = async () => {
    try {
      window.localStorage.removeItem('ndc_profile_cache_v1');
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('Error logging out from sidebar:', err);
    }
    router.push('/login');
    router.refresh();
  };

  const menuItems = [
    { href: '/', label: 'Overview', icon: LayoutDashboard },
    { href: '/pink-sheets', label: 'Pink Sheets', icon: FileText },
    { href: '/verification', label: 'Verification', icon: ShieldCheck },
    { href: '/regions', label: 'Regional Map', icon: Globe },
    { href: '/agents', label: 'Agents', icon: Users },
    {
      href: '/incidents',
      label: 'Incidents & Flags',
      icon: AlertTriangle,
      badge: pendingIncidentsCount > 0 ? String(pendingIncidentsCount) : undefined
    },
    { href: '/audit', label: 'Audit Trail', icon: History },
  ];

  const adminItems = [
    { href: '/setup', label: 'Setup Overview', icon: Settings, exact: true, superOnly: false },
    { href: '/setup/events', label: 'Events', icon: CalendarDays, exact: false, superOnly: false },
    { href: '/setup/candidates', label: 'Candidates', icon: UserCheck, exact: false, superOnly: false },
    { href: '/setup/regions', label: 'Regions & Centres', icon: MapPin, exact: false, superOnly: false },
    { href: '/setup/users', label: 'Admin Accounts', icon: ShieldCheck, exact: false, superOnly: true },
    { href: '/setup/system', label: 'System Settings', icon: Sliders, exact: false, superOnly: true },
  ];

  const isActive = (href: string, exact = false) => {
    if (href === '/' || exact) return pathname === href;
    return pathname.startsWith(href);
  };

  const getInitials = (name?: string) => {
    if (!name) return 'ND';
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .substring(0, 2);
  };

  const hasSetupAccess = canAccessSetup(profile?.role);
  const isSuper = isSuperAdmin(profile?.role);
  const isFieldAgent = isAgentOrObserver(profile?.role);

  // Renders sidebar content — collapsed=true gives icon-only desktop view
  // Mobile always passes collapsed=false for full labels
  const renderContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex flex-col h-full bg-gradient-to-b from-green-900 via-green-900 to-green-950 border-r border-green-800/50 text-green-100/80 relative font-sans">
      {/* NDC Color Stripe - Top */}
      <div className="flex h-[3px] w-full shrink-0 select-none">
        <div className="flex-1 bg-red-600"></div>
        <div className="flex-1 bg-white"></div>
        <div className="flex-1 bg-green-500"></div>
        <div className="flex-1 bg-black"></div>
      </div>

      {/* Brand Header — Ballot #8 Nii Tan Collation */}
      <div className={`h-16 flex items-center border-b border-green-800/40 bg-green-950/35 transition-all duration-300 ${
        collapsed ? 'justify-center px-2' : 'justify-between px-4'
      }`}>
        <Link href={isFieldAgent ? '/pink-sheets' : '/'} onClick={isMobile ? onCloseMobile : undefined} className="flex items-center gap-2.5 overflow-hidden shrink-0 no-underline">
          <div className="relative shrink-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 shadow flex items-center justify-center overflow-hidden border border-amber-400/70">
              <img
                src={focusPhotoUrl}
                alt={FOCUS_CANDIDATE.shortName}
                className="w-full h-full object-cover object-top"
              />
            </div>
            <span className="absolute -bottom-1 -right-1 px-1 py-0.2 rounded bg-amber-400 text-slate-950 text-[8px] font-black leading-tight shadow">
              #{FOCUS_CANDIDATE.ballotPosition}
            </span>
          </div>
          {!collapsed && (
            <div className="flex flex-col select-none min-w-0">
              <span className="text-white font-extrabold text-[13px] tracking-tight leading-none truncate">
                Nii Tan · #8
              </span>
              <span className="text-amber-300/90 text-[9px] font-bold tracking-wider uppercase mt-1 leading-none truncate">
                2026 Collation
              </span>
            </div>
          )}
        </Link>

        {/* Mobile: show close button */}
        {isMobile && (
          <button
            onClick={onCloseMobile}
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-green-300 hover:text-white transition-all cursor-pointer border-0"
            title="Close"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-5 space-y-0.5 overflow-y-auto flex flex-col">
        {!collapsed && (
          <p className="px-3 mb-3 text-[9px] font-bold text-green-400/60 uppercase tracking-[0.2em]">
            Main Menu
          </p>
        )}

        {menuItems
          .filter(item => {
            if (isFieldAgent) {
              return item.href === '/pink-sheets' || item.href === '/incidents';
            }
            if (item.href === '/verification') return canAccessVerification(profile?.role);
            if (item.href === '/audit') return canAccessAuditTrail(profile?.role);
            if (item.href === '/agents') return canAccessAgents(profile?.role);
            return true;
          })
          .map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={isMobile ? onCloseMobile : undefined}
              className={`group flex items-center rounded-xl text-[13px] font-medium transition-all duration-150 relative ${
                collapsed ? 'justify-center px-2 py-3' : 'gap-3.5 px-3 py-2.5'
              } ${active
                  ? 'bg-white/10 text-white font-semibold'
                  : 'text-green-100/70 hover:bg-white/5 hover:text-white'
                }`}
            >
              {active && (
                <div className="absolute left-0 top-2 bottom-2 w-[3px] bg-green-400 rounded-r-full" />
              )}
              <div className={`transition-colors shrink-0 ${
                active ? 'text-green-300' : 'text-green-400/70 group-hover:text-white'
              }`}>
                <Icon size={18} />
              </div>
              {!collapsed && (
                <span className="flex-1 truncate">{item.label}</span>
              )}
              {collapsed && (
                <div className="absolute left-[4.5rem] scale-0 group-hover:scale-100 bg-green-950 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-lg shadow-2xl border border-green-800 transition-all duration-150 origin-left z-[60] pointer-events-none whitespace-nowrap">
                  {item.label}
                  {item.badge && (
                    <span className="ml-1.5 px-1.5 py-0.5 text-[9px] bg-red-500 rounded-full font-bold">{item.badge}</span>
                  )}
                </div>
              )}
              {!collapsed && item.badge && (
                <span className="px-1.5 py-0.5 text-[10px] font-extrabold bg-red-500 text-white rounded-md shrink-0 leading-none">{item.badge}</span>
              )}
            </Link>
          );
        })}

        {/* Administration Section (Role Guarded: Super Admin & HQ Admin only) */}
        {hasSetupAccess && (
          <div className="mt-auto pt-4">
            {!collapsed && (
              <div className="flex items-center gap-1.5 px-3 mb-2">
                <Lock size={8} className="text-amber-400/70" />
                <p className="text-[9px] font-bold text-amber-400/70 uppercase tracking-[0.2em]">
                  {isSuper ? 'Super Admin' : 'Admin Operations'}
                </p>
              </div>
            )}
            {collapsed && <div className="border-t border-green-800/40 mb-2 mx-2" />}

            {adminItems
              .filter((item) => !item.superOnly || isSuper)
              .map((item) => {
              const active = isActive(item.href, item.exact);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={isMobile ? onCloseMobile : undefined}
                  className={`group flex items-center rounded-xl text-[13px] font-medium transition-all duration-150 relative ${
                    collapsed ? 'justify-center px-2 py-2.5' : 'gap-3.5 px-3 py-2'
                  } ${active
                      ? 'bg-amber-500/15 text-amber-300 font-semibold'
                      : 'text-amber-200/65 hover:bg-amber-500/10 hover:text-amber-200'
                    }`}
                >
                  {active && (
                    <div className="absolute left-0 top-2 bottom-2 w-[3px] bg-amber-400 rounded-r-full" />
                  )}
                  <div className={`transition-colors shrink-0 ${
                    active ? 'text-amber-300' : 'text-amber-400/60 group-hover:text-amber-200'
                  }`}>
                    <Icon size={17} />
                  </div>
                  {!collapsed && (
                    <span className="flex-1 truncate">{item.label}</span>
                  )}
                  {collapsed && (
                    <div className="absolute left-[4.5rem] scale-0 group-hover:scale-100 bg-green-950 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-lg shadow-2xl border border-green-800 transition-all duration-150 origin-left z-[60] pointer-events-none whitespace-nowrap">
                      {item.label}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </nav>

      {/* NDC Color Stripe - Bottom */}
      <div className="flex h-[3px] w-full shrink-0 select-none">
        <div className="flex-1 bg-red-600"></div>
        <div className="flex-1 bg-white"></div>
        <div className="flex-1 bg-green-500"></div>
        <div className="flex-1 bg-black"></div>
      </div>

      {/* Dynamic Authenticated User Footer & Door Logout Action */}
      <div className={`p-3 border-t border-green-800/40 bg-green-950/20 flex items-center gap-2.5 ${
        collapsed ? 'flex-col justify-center' : 'justify-between'
      }`}>
        <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-green-500 to-green-700 text-white flex items-center justify-center shrink-0 shadow-lg shadow-green-900/50 font-bold text-xs select-none" title={profile?.name}>
          {getInitials(profile?.name)}
        </div>
        {!collapsed && (
          <div className="flex-1 min-w-0">
            <p className="text-[12px] font-bold text-white truncate leading-none">
              {profile?.name || 'Loading...'}
            </p>
            <p className="text-[9px] text-green-300 font-semibold truncate mt-1 leading-none">
              {ROLE_LABELS[profile?.role || ''] || profile?.role?.replace('_', ' ') || 'Field Observer'}
            </p>
          </div>
        )}
        <button
          onClick={handleLogout}
          className="p-1.5 rounded-lg hover:bg-red-500/20 hover:text-red-300 text-green-300/70 transition-all shrink-0 cursor-pointer border-0 bg-transparent flex items-center justify-center group relative"
          title="Log Out (Return to Login)"
        >
          <LogOut size={16} className="group-hover:translate-x-0.5 transition-transform" />
          {collapsed && (
            <div className="absolute left-[4.5rem] scale-0 group-hover:scale-100 bg-red-950 text-red-200 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg shadow-2xl border border-red-800 transition-all duration-150 origin-left z-[60] pointer-events-none whitespace-nowrap">
              Log Out
            </div>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity duration-300 md:hidden ${
          isMobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onCloseMobile}
      />

      {/* Mobile Drawer — always fully expanded, never uses isCollapsed */}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-[260px] transform transition-transform duration-300 ease-in-out md:hidden ${
          isMobileOpen ? 'translate-x-0 shadow-2xl shadow-black/50' : '-translate-x-full'
        }`}
      >
        {renderContent(false, true)}
      </div>

      {/* Desktop Sidebar — respects isCollapsed */}
      <div
        className={`hidden md:block h-screen sticky top-0 shrink-0 transition-all duration-300 ease-in-out z-40 relative ${
          isCollapsed ? 'w-[72px]' : 'w-[220px]'
        }`}
      >
        {/* Floating collapse toggle */}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="absolute -right-3 top-5 w-6 h-6 flex items-center justify-center rounded-full border border-green-700 bg-green-800 text-green-300 hover:text-white shadow-md hover:bg-green-700 transition-all z-50 cursor-pointer"
          title={isCollapsed ? 'Expand' : 'Collapse'}
        >
          {isCollapsed ? <ChevronRight size={12} /> : <ChevronLeft size={12} />}
        </button>

        {renderContent(isCollapsed, false)}
      </div>
    </>
  );
}

export default Sidebar;
