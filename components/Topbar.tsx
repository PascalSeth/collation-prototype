'use client'
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell, ChevronDown, CheckCircle2, ShieldAlert,
  Radio, User, LogOut, Shield, AlertTriangle
} from 'lucide-react';
import { useEvent } from '../lib/EventContext';
import { ElectionEvent, EventType, EventStatus } from '../lib/events';
import { ROLE_LABELS } from '../lib/rbac';

const statusConfig: Record<string, { color: string; dot: string }> = {
  Active:    { color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', dot: 'bg-emerald-400 animate-pulse' },
  Upcoming:  { color: 'bg-blue-500/20 text-blue-300 border-blue-500/30',          dot: 'bg-blue-400' },
  Completed: { color: 'bg-slate-500/20 text-slate-300 border-slate-500/30',       dot: 'bg-slate-400' },
  Archived:  { color: 'bg-slate-700/20 text-slate-400 border-slate-700/30',       dot: 'bg-slate-500' },
};

const typeConfig: Record<string, string> = {
  'Presidential Primary':  'bg-emerald-900/40 text-emerald-300 border-emerald-700/50',
  'Parliamentary Primary': 'bg-blue-900/40 text-blue-300 border-blue-700/50',
  'National Delegates':    'bg-purple-900/40 text-purple-300 border-purple-700/50',
  'Constituency Executive':'bg-purple-900/40 text-purple-300 border-purple-700/50',
  'Regional Executive':    'bg-amber-900/40 text-amber-300 border-amber-700/50',
  'National Executive':    'bg-cyan-900/40 text-cyan-300 border-cyan-700/50',
  'General Election':      'bg-red-900/40 text-red-300 border-red-700/50',
  'Run-off Election':      'bg-amber-900/40 text-amber-300 border-amber-700/50',
  'By-Election':           'bg-cyan-900/40 text-cyan-300 border-cyan-700/50',
};

interface TopbarProps {
  isSidebarCollapsed?: boolean;
  setIsSidebarCollapsed?: React.Dispatch<React.SetStateAction<boolean>>;
  isMobileOpen?: boolean;
  setIsMobileOpen: (open: boolean) => void;
}

function Topbar({ setIsMobileOpen }: TopbarProps) {
  const router = useRouter();
  const { selectedEvent, setSelectedEvent, allEvents } = useEvent();
  const [profile, setProfile] = useState<{ name: string; role: string; email: string } | null>(null);
  const [showEventPicker, setShowEventPicker] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [liveIncidents, setLiveIncidents] = useState<any[]>([]);

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/auth/profile');
      if (res.ok) {
        const data = await res.json();
        setProfile(data);
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
    }
  };

  const fetchLiveIncidents = async () => {
    try {
      const url = selectedEvent?.id ? `/api/incidents?eventId=${selectedEvent.id}` : '/api/incidents';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setLiveIncidents(data || []);
      }
    } catch (err) {
      console.error('Error fetching live incidents for topbar:', err);
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchLiveIncidents();

    // Auto-detect new incidents every 6 seconds and on update events
    const interval = setInterval(fetchLiveIncidents, 6000);
    const handleUpdate = () => fetchLiveIncidents();

    window.addEventListener('incident-updated', handleUpdate);
    window.addEventListener('focus', handleUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener('incident-updated', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
    };
  }, [selectedEvent?.id]);

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('Error logging out:', err);
    }
    router.push('/login');
    router.refresh();
  };

  const getInitials = (name?: string) => {
    if (!name) return '??';
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .substring(0, 2);
  };

  const pendingIncidents = liveIncidents.filter(i => i.status === 'PENDING');
  const uncheckedCount = pendingIncidents.length;

  const reported_pct = selectedEvent.totalVotingCenters > 0 ? Math.round((selectedEvent.reportingCenters / selectedEvent.totalVotingCenters) * 100) : 0;
  const statusCfg = statusConfig[selectedEvent.status] || { color: 'bg-slate-100 text-slate-500 border-slate-200', dot: 'bg-slate-400' };
  const typeStyle = typeConfig[selectedEvent.type] || 'bg-slate-900/20 text-slate-300 border-slate-700/40';

  return (
    <header className="sticky top-0 right-0 z-30 flex flex-col shrink-0 font-sans">
      {/* NDC Color Stripe */}
      <div className="flex h-[3px] w-full shrink-0">
        <div className="flex-1 bg-red-600"></div>
        <div className="flex-1 bg-white"></div>
        <div className="flex-1 bg-green-500"></div>
        <div className="flex-1 bg-black"></div>
      </div>

      {/* Main bar */}
      <div className="h-16 flex items-center justify-between px-4 sm:px-6 bg-gradient-to-r from-[#0A4925] to-slate-900 border-b border-green-800/50 shadow-lg shadow-green-950/30">

        {/* Left: hamburger + event selector */}
        <div className="flex items-center gap-3">
          {/* Event selector button */}
          <div className="relative">
            <button
              onClick={() => setShowEventPicker(!showEventPicker)}
              className="flex items-center gap-2.5 bg-white/5 hover:bg-white/10 border border-green-700/30 hover:border-green-600/50 px-3 py-1.5 rounded-xl transition-all group cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${statusCfg.dot}`}></span>
                <span className="text-white text-xs sm:text-sm font-bold tracking-tight max-w-[130px] sm:max-w-[240px] truncate">
                  {selectedEvent.name}
                </span>
              </div>
              <ChevronDown size={14} className="text-green-300/70 group-hover:text-white transition-colors shrink-0" />
            </button>

            {/* Event Switcher Dropdown */}
            {showEventPicker && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowEventPicker(false)} />
                <div className="absolute left-0 mt-3 w-80 bg-gradient-to-b from-green-900 to-green-950 border border-green-700/40 rounded-2xl shadow-2xl shadow-green-950/50 z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-green-950/50 border-b border-green-800/40">
                    <p className="text-[10px] uppercase tracking-wider text-green-400 font-bold">Select Active Election Event</p>
                  </div>
                  <div className="p-2 space-y-1 max-h-72 overflow-y-auto">
                    {allEvents.length > 0 ? (
                      allEvents.map((evt: ElectionEvent) => {
                        const isSelected = evt.id === selectedEvent.id;
                        const evtStatus = statusConfig[evt.status] || { color: 'bg-slate-100 text-slate-500 border-slate-200', dot: 'bg-slate-400' };
                        return (
                          <button
                            key={evt.id}
                            onClick={() => {
                              setSelectedEvent(evt);
                              setShowEventPicker(false);
                            }}
                            className={`w-full text-left p-3 rounded-xl transition-all flex flex-col gap-1 border-0 cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-500/20 text-white border-l-4 border-l-emerald-400'
                                : 'bg-transparent text-green-100 hover:bg-white/5'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className={`w-1.5 h-1.5 rounded-full ${evtStatus.dot}`} />
                                  <p className="text-xs font-bold truncate text-white">{evt.name}</p>
                                </div>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="text-[9px] text-green-300/80 font-medium">
                                    {evt.date}
                                  </span>
                                  <span className="text-[9px] text-green-400 font-extrabold uppercase">
                                    {evt.type}
                                  </span>
                                </div>
                                {evt.description && <p className="text-[10px] text-green-300/60 mt-1 truncate">{evt.description}</p>}
                              </div>
                              {isSelected && (
                                <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                              )}
                            </div>
                          </button>
                        );
                      })
                    ) : (
                      <div className="p-4 text-center text-green-300/60 text-[11px] italic">
                        No election events found in database
                      </div>
                    )}
                  </div>
                  <div className="px-4 py-2.5 border-t border-green-800/40 bg-green-950/50">
                    <button onClick={() => { setShowEventPicker(false); router.push('/setup'); }} className="w-full text-center text-[10px] font-bold text-green-300 hover:text-white transition-colors border-0 bg-transparent cursor-pointer">
                      + Configure Events in Setup
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right */}
        <div className="flex items-center gap-2 md:gap-3">

          {/* Progress widget */}
          <div 
            title={`${selectedEvent.reportingCenters} of ${selectedEvent.totalVotingCenters} participating centers reported for ${selectedEvent.name}`}
            className="hidden lg:flex items-center gap-2.5 bg-white/5 border border-green-700/30 px-3 py-1.5 rounded-xl cursor-default"
          >
            <Radio size={12} className="text-green-400 animate-pulse shrink-0" />
            <span className="text-[11px] text-green-200 font-semibold">
              {selectedEvent.reportingCenters}/{selectedEvent.totalVotingCenters} Centers
            </span>
            <div className="w-14 bg-green-950 h-1.5 rounded-full overflow-hidden border border-green-800/50">
              <div
                className="bg-gradient-to-r from-green-500 to-emerald-400 h-full rounded-full transition-all duration-700"
                style={{ width: `${reported_pct}%` }}
              ></div>
            </div>
            <span className="text-[11px] font-black text-green-300">{reported_pct}%</span>
          </div>

          {/* Live badge */}
          {selectedEvent.status === 'Active' && (
            <div className="flex items-center gap-1.5 bg-green-500/10 border border-green-500/20 text-green-300 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">
              <Radio size={11} className="text-green-400 animate-pulse" />
              <span className="hidden sm:inline">Live Collation</span>
            </div>
          )}

          {/* Real-time Dynamic Incidents & Notifications Bell */}
          <div className="relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="p-2 text-green-300 hover:bg-white/10 hover:text-white rounded-xl transition-colors relative cursor-pointer border-0 bg-transparent"
              title="Real-time Incident Alerts"
            >
              <Bell size={18} />
              {uncheckedCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.2 min-w-[18px] text-[9px] font-extrabold bg-red-500 text-white rounded-full ring-2 ring-green-900 leading-tight text-center animate-pulse">
                  {uncheckedCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowNotifications(false)} />
                <div className="absolute right-0 mt-3 w-80 bg-gradient-to-b from-green-900 to-green-950 border border-green-700/40 rounded-2xl shadow-2xl shadow-green-950/50 z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-green-950/50 border-b border-green-800/40 flex items-center justify-between">
                    <span className="font-bold text-white text-sm">Integrity Incidents</span>
                    <span className="text-[10px] bg-red-500/20 text-red-300 font-bold px-2 py-0.5 rounded-full border border-red-500/30">
                      {uncheckedCount} Unchecked
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-green-800/20">
                    {liveIncidents.length > 0 ? (
                      liveIncidents.slice(0, 5).map(item => (
                        <div key={item.id} className="p-3.5 hover:bg-white/5 transition-colors flex gap-3">
                          <div className="mt-0.5 shrink-0">
                            {item.severity === 'CRITICAL' && <ShieldAlert className="text-red-400" size={16} />}
                            {item.severity === 'WARNING' && <AlertTriangle className="text-amber-400" size={16} />}
                            {item.severity === 'INFO' && <Bell className="text-blue-400" size={16} />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-green-100 truncate">{item.issue}</p>
                            <p className="text-[11px] text-green-300/60 mt-0.5 leading-relaxed truncate">
                              {item.stationName || 'General'} ({item.stationCode || 'N/A'})
                            </p>
                            <div className="flex items-center justify-between mt-1">
                              <span className={`text-[8px] font-extrabold px-1.5 py-0.2 rounded uppercase ${
                                item.status === 'PENDING' ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
                              }`}>
                                {item.status}
                              </span>
                              <span className="text-[9px] text-green-500/60 font-medium">
                                {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-6 text-center text-green-300/60 text-xs italic">
                        No security incidents reported.
                      </div>
                    )}
                  </div>
                  <div className="px-4 py-2.5 text-center bg-green-950/50 border-t border-green-800/40">
                    <button
                      onClick={() => {
                        setShowNotifications(false);
                        router.push('/incidents');
                      }}
                      className="text-xs text-green-300 hover:text-white font-bold transition-colors border-0 bg-transparent cursor-pointer"
                    >
                      View all incidents &rarr;
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* User Profile Dropdown */}
          <div className="relative flex items-center gap-2.5 border-l border-green-700/30 pl-3 md:pl-4">
            <button
              onClick={() => setShowUserDropdown(!showUserDropdown)}
              className="flex items-center gap-2 text-left cursor-pointer group border-0 bg-transparent"
            >
              <div className="hidden lg:flex flex-col text-right">
                <span className="text-xs font-bold text-white leading-none group-hover:text-green-300 transition-colors">
                  {profile?.name || 'Loading...'}
                </span>
                <span className="text-[9px] text-green-400/70 font-bold uppercase mt-0.5 tracking-wider">
                  {ROLE_LABELS[profile?.role || ''] || profile?.role?.replace('_', ' ') || 'Observer'}
                </span>
              </div>
              <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-green-500 to-green-700 text-white flex items-center justify-center font-bold text-xs shadow-lg shadow-green-900/50 ring-2 ring-green-700/30 group-hover:scale-105 transition-transform">
                {getInitials(profile?.name)}
              </div>
            </button>

            {/* User Dropdown Menu */}
            {showUserDropdown && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowUserDropdown(false)} />
                <div className="absolute right-0 mt-3 top-full w-56 bg-gradient-to-b from-green-900 to-green-950 border border-green-700/40 rounded-2xl shadow-2xl shadow-green-950/50 z-50 overflow-hidden py-1">
                  <div className="px-4 py-3 border-b border-green-800/40">
                    <p className="text-xs font-bold text-white">{profile?.name}</p>
                    <p className="text-[10px] text-green-300/70 truncate">{profile?.email}</p>
                    <div className="mt-1.5">
                      <span className="text-[9px] font-extrabold bg-green-500/20 text-green-300 border border-green-500/30 px-2 py-0.5 rounded-full">
                        {ROLE_LABELS[profile?.role || ''] || profile?.role}
                      </span>
                    </div>
                  </div>
                  <div className="p-1">
                    <button
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-300 hover:bg-red-500/10 hover:text-red-200 rounded-xl transition-colors border-0 bg-transparent cursor-pointer font-bold"
                    >
                      <LogOut size={14} />
                      <span>Log Out</span>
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