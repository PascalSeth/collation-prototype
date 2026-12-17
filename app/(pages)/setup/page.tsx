'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  Users,
  MapPin,
  ShieldCheck,
  Sliders,
  UserCheck,
  ArrowRight,
  Loader2,
  Lock,
} from 'lucide-react';
import { isSuperAdmin } from '../../../lib/rbac';

interface OverviewStats {
  eventsCount: number;
  activeEventName: string;
  candidatesCount: number;
  regionsCount: number;
  centersCount: number;
  maxVoters: number;
  agentsCount: number;
  adminsCount: number | null;
  resultsLocked: boolean;
  requirePhotoUpload: boolean;
}

export default function SetupOverviewPage() {
  const [role, setRole] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<OverviewStats>({
    eventsCount: 0,
    activeEventName: '',
    candidatesCount: 0,
    regionsCount: 0,
    centersCount: 0,
    maxVoters: 0,
    agentsCount: 0,
    adminsCount: null,
    resultsLocked: false,
    requirePhotoUpload: false,
  });

  useEffect(() => {
    const load = async () => {
      try {
        const profRes = await fetch('/api/auth/profile');
        const prof = profRes.ok ? await profRes.json() : null;
        const userRole = prof?.role || '';
        setRole(userRole);
        const superUser = isSuperAdmin(userRole);

        const [evRes, candRes, regRes, agRes, sysRes, usrRes] = await Promise.all([
          fetch('/api/setup/events'),
          fetch('/api/setup/candidates'),
          fetch('/api/setup/regions'),
          fetch('/api/setup/agents'),
          fetch('/api/setup/system'),
          superUser ? fetch('/api/setup/users') : Promise.resolve(null),
        ]);

        const events = evRes.ok ? await evRes.json() : [];
        const candidates = candRes.ok ? await candRes.json() : [];
        const regions = regRes.ok ? await regRes.json() : [];
        const agents = agRes.ok ? await agRes.json() : [];
        const sys = sysRes.ok ? await sysRes.json() : {};
        const admins = usrRes && usrRes.ok ? await usrRes.json() : null;

        const activeEvent = Array.isArray(events) ? events.find((e: { isActive?: boolean }) => e.isActive) : null;
        const totalCenters = Array.isArray(regions)
          ? regions.reduce((s: number, r: { centers?: number }) => s + (r.centers || 0), 0)
          : 0;
        const totalMaxVoters = Array.isArray(regions)
          ? regions.reduce((s: number, r: { maxVoters?: number }) => s + (r.maxVoters || 0), 0)
          : 0;

        setStats({
          eventsCount: Array.isArray(events) ? events.length : 0,
          activeEventName: activeEvent?.name || 'None active',
          candidatesCount: Array.isArray(candidates) ? candidates.length : 0,
          regionsCount: Array.isArray(regions) ? regions.length : 0,
          centersCount: totalCenters,
          maxVoters: totalMaxVoters,
          agentsCount: Array.isArray(agents) ? agents.length : 0,
          adminsCount: Array.isArray(admins) ? admins.length : null,
          resultsLocked: Boolean(sys?.resultsLocked),
          requirePhotoUpload: Boolean(sys?.requirePhotoUpload),
        });
      } catch (err) {
        console.error('Error loading setup overview:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const isSuper = isSuperAdmin(role);

  const cards = [
    {
      href: '/setup/events',
      title: 'Events & Ballot Scope',
      description: 'Manage election events, active status, event types, and participating centres.',
      metric: `${stats.eventsCount} ${stats.eventsCount === 1 ? 'event' : 'events'}`,
      sub: stats.activeEventName,
      icon: CalendarDays,
      show: true,
    },
    {
      href: '/setup/candidates',
      title: 'Candidates',
      description: 'Maintain contesting candidates, ballot positions, codes, and portraits.',
      metric: `${stats.candidatesCount} candidates`,
      sub: 'Ballot lineup & portraits',
      icon: Users,
      show: true,
    },
    {
      href: '/setup/regions',
      title: 'Regions & Voting Centres',
      description: 'Configure regions, polling stations, centre numbers, and max voters in album.',
      metric: `${stats.regionsCount} regions · ${stats.centersCount} centres`,
      sub: `${stats.maxVoters.toLocaleString()} max voters in album`,
      icon: MapPin,
      show: true,
    },
    {
      href: '/agents',
      title: 'Field Agents & Staffing',
      description: 'Deploy Regional Coordinators, Collation Agents, and Observers across centres.',
      metric: `${stats.agentsCount} deployed`,
      sub: 'Opens Field Command desk',
      icon: UserCheck,
      show: true,
    },
    {
      href: '/setup/users',
      title: 'Admin Accounts',
      description: 'Create and manage Super Admin and HQ Admin accounts, passwords, and access.',
      metric: stats.adminsCount !== null ? `${stats.adminsCount} admins` : 'Super Admin',
      sub: 'Credentials & account status',
      icon: ShieldCheck,
      show: isSuper,
    },
    {
      href: '/setup/system',
      title: 'System Settings',
      description: 'Global submission rules, photo requirements, result locks, and security timeouts.',
      metric: stats.resultsLocked ? 'Submissions locked' : 'Submissions open',
      sub: stats.requirePhotoUpload ? 'Pink sheet photo required' : 'Photo upload optional',
      icon: Sliders,
      show: isSuper,
    },
  ].filter((c) => c.show);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Setup</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Select a module to configure election data, regions, accounts, or system rules.
          </p>
        </div>
        {stats.resultsLocked && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold">
            <Lock size={11} /> Submissions locked
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 bg-white border border-slate-200/80 rounded-xl text-xs text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading configuration summary...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group bg-white border border-slate-200/80 hover:border-slate-400 rounded-xl p-4 transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 group-hover:bg-slate-900 text-slate-700 group-hover:text-white flex items-center justify-center transition-colors">
                      <Icon size={15} />
                    </div>
                    <ArrowRight
                      size={14}
                      className="text-slate-300 group-hover:text-slate-800 group-hover:translate-x-0.5 transition-all"
                    />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">{card.title}</h2>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{card.description}</p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-800 tabular-nums">{card.metric}</span>
                  <span className="text-slate-400 truncate max-w-[160px]">{card.sub}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
