'use client';

import React, { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  ChevronDown,
  CheckCircle2,
  ShieldAlert,
  LogOut,
  AlertTriangle,
  Menu,
  MapPin,
  Settings,
} from 'lucide-react';
import { useEvent } from '../lib/EventContext';
import { ElectionEvent } from '../lib/events';
import { ROLE_LABELS } from '../lib/rbac';

const statusDot: Record<string, string> = {
  Active: 'bg-emerald-500 animate-pulse',
  Upcoming: 'bg-blue-500',
  Completed: 'bg-slate-400',
  Archived: 'bg-slate-400',
};

const PAGE_TITLES: Array<{ match: (p: string) => boolean; title: string }> = [
  { match: (p) => p === '/', title: 'Overview' },
  { match: (p) => p.startsWith('/pink-sheets'), title: 'Pink Sheets' },
  { match: (p) => p.startsWith('/verification'), title: 'Verification' },
  { match: (p) => p.startsWith('/regions'), title: 'Regional Collation' },
  { match: (p) => p.startsWith('/agents'), title: 'Field Agents' },
  { match: (p) => p.startsWith('/incidents'), title: 'Incidents & Flags' },
  { match: (p) => p.startsWith('/audit'), title: 'Audit Trail' },
  { match: (p) => p.startsWith('/setup/events'), title: 'Setup · Events' },
  { match: (p) => p.startsWith('/setup/candidates'), title: 'Setup · Candidates' },
  { match: (p) => p.startsWith('/setup/regions'), title: 'Setup · Regions & Centres' },
  { match: (p) => p.startsWith('/setup/users'), title: 'Setup · Admin Accounts' },
  { match: (p) => p.startsWith('/setup/system'), title: 'Setup · System Settings' },
  { match: (p) => p.startsWith('/setup'), title: 'Setup' },
];

interface TopbarProps {
  isSidebarCollapsed?: boolean;
  setIsSidebarCollapsed?: React.Dispatch<React.SetStateAction<boolean>>;
  isMobileOpen?: boolean;
  setIsMobileOpen: (open: boolean) => void;
}

interface TopbarProfile {
  name: string;
  role: string;
  email: string;
  assignedStationName?: string | null;
  assignedStationCode?: string | null;
}

interface LiveIncident {
  id: string;
  issue: string;
  severity: string;
  status: string;
  stationName?: string;
  stationCode?: string;
  createdAt: string;
}

function Topbar({ setIsMobileOpen }: TopbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { selectedEvent, setSelectedEvent, allEvents } = useEvent();
  const [profile, setProfile] = useState<TopbarProfile | null>(null);
  const [showEventPicker, setShowEventPicker] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [liveIncidents, setLiveIncidents] = useState<LiveIncident[]>([]);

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
        console.error('Error fetching profile:', err);
      }
    }

    async function fetchLiveIncidents() {
      try {
        const url = selectedEvent?.id ? `/api/incidents?eventId=${selectedEvent.id}` : '/api/incidents';
        const res = await fetch(url);
        if (res.ok && active) {
          const data = await res.json();
          setLiveIncidents(data || []);
        }
      } catch (err) {
        console.error('Error fetching live incidents for topbar:', err);
      }
    }

    void fetchProfile();
    void fetchLiveIncidents();

    const interval = setInterval(() => void fetchLiveIncidents(), 6000);
    const handleUpdate = () => void fetchLiveIncidents();

    window.addEventListener('incident-updated', handleUpdate);
    window.addEventListener('focus', handleUpdate);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('incident-updated', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
    };
  }, [selectedEvent?.id]);

  const handleSignOut = async () => {
    try {
      window.localStorage.removeItem('ndc_profile_cache_v1');
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('Error logging out:', err);
    }
    router.push('/login');
    router.refresh();
  };

  const getInitials = (name?: string) => {
    if (!name) return 'ND';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .substring(0, 2);
  };

  const isFieldAgent = profile?.role === 'COLLATION_AGENT' || profile?.role === 'POLLING_OBSERVER';
  const canSwitchEvents = Boolean(profile && !isFieldAgent);

  const pageTitle = PAGE_TITLES.find((item) => item.match(pathname))?.title || 'Collation';
  const pendingIncidents = liveIncidents.filter((i) => i.status === 'PENDING');
  const uncheckedCount = pendingIncidents.length;

  const reportedPct =
    selectedEvent.totalVotingCenters > 0
      ? Math.round((selectedEvent.reportingCenters / selectedEvent.totalVotingCenters) * 100)
      : 0;
  const dotClass = statusDot[selectedEvent.status] || 'bg-slate-400';

  return (
    <header className="sticky top-0 right-0 z-30 flex flex-col shrink-0 font-sans">
      {/* Ultra-thin NDC accent hairline */}
      <div className="flex h-[2px] w-full shrink-0">
        <div className="flex-1 bg-red-600" />
        <div className="flex-1 bg-white" />
        <div className="flex-1 bg-emerald-600" />
        <div className="flex-1 bg-slate-900" />
      </div>

      {/* Main crisp white frosted bar */}
      <div className="h-14 flex items-center justify-between gap-3 px-3 sm:px-5 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        {/* Left: mobile menu + page title + event badge/switcher */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileOpen(true)}
            aria-label="Open navigation menu"
            className="md:hidden w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-700 transition-colors cursor-pointer shrink-0 flex items-center justify-center border border-slate-200/80"
          >
            <Menu size={16} />
          </button>

          <h1 className="hidden md:block text-[14px] font-bold text-slate-900 tracking-tight whitespace-nowrap">
            {pageTitle}
          </h1>

          <span className="hidden md:block h-4 w-px bg-slate-200 shrink-0" />

          {/* Event pill (interactive switcher for Admins/Coords, locked static badge for Field Agents) */}
          <div className="relative min-w-0">
            {canSwitchEvents ? (
              <button
                type="button"
                onClick={() => {
                  setShowEventPicker(!showEventPicker);
                  setShowNotifications(false);
                  setShowUserDropdown(false);
                }}
                className="flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200/90 hover:border-slate-300 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer max-w-full"
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                <span className="text-slate-700 text-[11px] sm:text-xs font-semibold max-w-[165px] sm:max-w-[240px] truncate">
                  {selectedEvent.name}
                </span>
                <ChevronDown size={13} className="text-slate-400 shrink-0" />
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 rounded-lg max-w-full cursor-default">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                <span className="text-slate-700 text-[11px] sm:text-xs font-semibold max-w-[180px] sm:max-w-[260px] truncate">
                  {selectedEvent.name}
                </span>
              </div>
            )}

            {/* Event Switcher Popover (Admins & Coordinators only) */}
            {canSwitchEvents && showEventPicker && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowEventPicker(false)} />
                <div className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto mt-2 sm:w-80 bg-white border border-slate-200 rounded-2xl shadow-xl shadow-slate-900/10 z-50 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100">
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                      Active Election Event
                    </p>
                  </div>
                  <div className="p-1.5 space-y-1 max-h-72 overflow-y-auto">
                    {allEvents.length > 0 ? (
                      allEvents.map((evt: ElectionEvent) => {
                        const isSelected = evt.id === selectedEvent.id;
                        const evtDot = statusDot[evt.status] || 'bg-slate-400';
                        return (
                          <button
                            key={evt.id}
                            type="button"
                            onClick={() => {
                              setSelectedEvent(evt);
                              setShowEventPicker(false);
                            }}
                            className={`w-full text-left p-2.5 rounded-xl transition-colors flex items-start justify-between gap-2 border-0 cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-50 text-emerald-950'
                                : 'bg-transparent text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${evtDot}`} />
                                <p className="text-xs font-semibold truncate">{evt.name}</p>
                              </div>
                              <p className="text-[10px] text-slate-500 mt-0.5 pl-3">
                                {evt.date} · {evt.type}
                              </p>
                            </div>
                            {isSelected && <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />}
                          </button>
                        );
                      })
                    ) : (
                      <div className="p-4 text-center text-slate-400 text-xs">
                        No election events found
                      </div>
                    )}
                  </div>
                  <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/70">
                    <button
                      type="button"
                      onClick={() => {
                        setShowEventPicker(false);
                        router.push('/setup/events');
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 border-0 bg-transparent cursor-pointer"
                    >
                      <Settings size={12} />
                      <span>Manage Events in Setup</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Designated centre chip for Field Agents */}
          {isFieldAgent && profile?.assignedStationName && (
            <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[11px] font-semibold shrink-0">
              <MapPin size={12} className="text-emerald-600 shrink-0" />
              <span className="truncate max-w-[190px]">{profile.assignedStationName}</span>
            </div>
          )}
        </div>

        {/* Right: progress pill + notifications + user menu */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Compact Reporting Progress Pill (Admins / Coordinators) */}
          {!isFieldAgent && (
            <div
              title={`${selectedEvent.reportingCenters} of ${selectedEvent.totalVotingCenters} voting centres reported`}
              className="hidden lg:flex items-center gap-2.5 bg-slate-50 border border-slate-200/80 px-3 py-1.5 rounded-lg cursor-default"
            >
              <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                {selectedEvent.reportingCenters}/{selectedEvent.totalVotingCenters} Centres
              </span>
              <div className="w-16 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${reportedPct}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-emerald-700 tabular-nums">{reportedPct}%</span>
            </div>
          )}

          {/* Incidents Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowNotifications(!showNotifications);
                setShowEventPicker(false);
                setShowUserDropdown(false);
              }}
              aria-label="Incident alerts"
              className="w-8 h-8 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors relative cursor-pointer border-0 bg-transparent"
              title="Incident Alerts"
            >
              <Bell size={16} />
              {uncheckedCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[15px] h-[15px] px-1 text-[9px] font-bold bg-red-600 text-white rounded-full ring-2 ring-white flex items-center justify-center leading-none">
                  {uncheckedCount > 9 ? '9+' : uncheckedCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowNotifications(false)} />
                <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 mt-2 sm:w-80 bg-white border border-slate-200 rounded-2xl shadow-xl shadow-slate-900/10 z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                    <span className="font-bold text-slate-900 text-xs">Incidents &amp; Flags</span>
                    <span className="text-[10px] bg-red-50 text-red-700 font-semibold px-2 py-0.5 rounded-full border border-red-200/80">
                      {uncheckedCount} Pending
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {liveIncidents.length > 0 ? (
                      liveIncidents.slice(0, 5).map((item) => (
                        <div key={item.id} className="p-3 hover:bg-slate-50/80 transition-colors flex gap-2.5">
                          <div className="mt-0.5 shrink-0">
                            {item.severity === 'CRITICAL' ? (
                              <ShieldAlert className="text-red-500" size={15} />
                            ) : item.severity === 'WARNING' ? (
                              <AlertTriangle className="text-amber-500" size={15} />
                            ) : (
                              <Bell className="text-blue-500" size={15} />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-slate-800 truncate">{item.issue}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {item.stationName || 'General'}
                              {item.stationCode ? ` · ${item.stationCode}` : ''}
                            </p>
                            <div className="flex items-center justify-between mt-1">
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                                  item.status === 'PENDING'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {item.status}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-6 text-center text-slate-400 text-xs">
                        No incidents reported yet.
                      </div>
                    )}
                  </div>
                  <div className="px-3 py-2 text-center bg-slate-50/70 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        router.push('/incidents');
                      }}
                      className="text-xs text-emerald-700 hover:text-emerald-800 font-semibold border-0 bg-transparent cursor-pointer"
                    >
                      View all incidents &rarr;
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* User Profile Menu */}
          <div className="relative pl-1.5 sm:pl-2 border-l border-slate-200">
            <button
              type="button"
              onClick={() => {
                setShowUserDropdown(!showUserDropdown);
                setShowEventPicker(false);
                setShowNotifications(false);
              }}
              className="flex items-center gap-2 py-1 pl-1 pr-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer border-0 bg-transparent"
            >
              <div className="w-7 h-7 rounded-lg bg-emerald-700 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
                {getInitials(profile?.name)}
              </div>
              <div className="hidden sm:flex flex-col text-left leading-tight">
                <span className="text-[11px] font-semibold text-slate-800 max-w-[120px] truncate">
                  {profile?.name || 'Loading...'}
                </span>
                <span className="text-[9px] text-slate-500 font-medium">
                  {ROLE_LABELS[profile?.role || ''] || profile?.role?.replace('_', ' ') || 'Observer'}
                </span>
              </div>
              <ChevronDown size={13} className="text-slate-400 hidden sm:block" />
            </button>

            {showUserDropdown && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowUserDropdown(false)} />
                <div className="absolute right-0 mt-2 top-full w-60 bg-white border border-slate-200 rounded-2xl shadow-xl shadow-slate-900/10 z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
                    <p className="text-xs font-bold text-slate-900 truncate">{profile?.name}</p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{profile?.email}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                        {ROLE_LABELS[profile?.role || ''] || profile?.role}
                      </span>
                      {profile?.assignedStationCode && (
                        <span className="text-[10px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                          {profile.assignedStationCode}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-600 hover:bg-red-50 rounded-xl transition-colors border-0 bg-transparent cursor-pointer font-semibold"
                    >
                      <LogOut size={14} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

export default Topbar;
