'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  Loader2,
  Plus,
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  UserPlus,
  KeyRound,
  Copy,
  Check,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  UserX,
  UserCheck,
  X,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Building2,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useEvent } from '../../../lib/EventContext';

interface AgentItem {
  id: string;
  realId: string;
  username: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  regionId: string;
  region: string;
  regionCode: string;
  constituency: string;
  centerId: string;
  centerCode: string;
  centerName: string;
  stationNo: number | null;
  centreNo: number | null;
  centerMaxVoters: number;
  status: 'Active' | 'Suspended' | string;
  password?: string;
  submissionsCount: number;
  verifiedSubmissionsCount?: number;
  pendingSubmissionsCount?: number;
  lastActive: string;
  lastActiveAt?: string | null;
}

interface CenterItem {
  id: string;
  code: string;
  name: string;
  centreNo: number | null;
  stationNo: number | null;
  registeredVoters: number;
  regionId: string;
  regionName: string;
  regionCode: string;
  pinkSheetsCount: number;
  hasSubmittedPinkSheet: boolean;
  pinkSheetStatus: string | null;
}

interface RegionItem {
  id: string;
  code: string;
  name: string;
  centers: number;
  maxVoters: number;
  coordinator: string;
}

interface UserProfile {
  id: string;
  name: string;
  role: string;
  assignedRegionId?: string | null;
  assignedRegionName?: string | null;
  assignedRegionCode?: string | null;
}

interface IssuedCredentials {
  agentName: string;
  username: string;
  password: string;
  email: string;
  role: string;
  assignment: string;
  mode: 'deployed' | 'reset';
}

interface AgentFormState {
  id?: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: 'Collation Agent' | 'Observer' | 'Regional Coord.';
  regionId: string;
  centerCode: string;
  username: string;
  password: string;
  resetCredentials: boolean;
}

function RadialStaffingRing({ pct, size = 54 }: { pct: number; size?: number }) {
  const stroke = 4.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(100, Math.max(0, pct)) / 100) * circ;
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={pct === 100 ? '#34d399' : pct > 0 ? '#fbbf24' : 'rgba(255,255,255,0.3)'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <span className="absolute text-[11px] font-black text-white tabular-nums">{pct}%</span>
    </div>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function roleBadgeStyle(role: string): string {
  if (role === 'Regional Coord.') return 'bg-violet-50 text-violet-700 border-violet-200';
  if (role === 'Collation Agent') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return 'bg-sky-50 text-sky-700 border-sky-200';
}

function roleAvatarStyle(role: string): string {
  if (role === 'Regional Coord.') return 'bg-violet-100 text-violet-800';
  if (role === 'Collation Agent') return 'bg-emerald-100 text-emerald-800';
  return 'bg-sky-100 text-sky-800';
}

export default function AgentsPage() {
  const { selectedEvent } = useEvent();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [agents, setAgents] = useState<AgentItem[]>([]);
  const [centers, setCenters] = useState<CenterItem[]>([]);
  const [regions, setRegions] = useState<RegionItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // View & Filter state
  const [viewMode, setViewMode] = useState<'centres' | 'roster'>('centres');
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [centreCoverageFilter, setCentreCoverageFilter] = useState<'ALL' | 'UNSTAFFED' | 'STAFFED'>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'Regional Coord.' | 'Collation Agent' | 'Observer'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Suspended'>('ALL');

  // Credential visibility, copy feedback & inline delete confirm
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyAgentId, setBusyAgentId] = useState<string | null>(null);
  const [issuedCreds, setIssuedCreds] = useState<IssuedCredentials | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Deploy / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<AgentFormState>({
    firstName: '',
    lastName: '',
    phone: '',
    role: 'Collation Agent',
    regionId: '',
    centerCode: '',
    username: '',
    password: '',
    resetCredentials: false,
  });

  const isAdmin = profile?.role === 'SUPER_ADMIN' || profile?.role === 'HQ_ADMIN';
  const isRegCoord = profile?.role === 'REGIONAL_COORD';
  const canManage = isAdmin || isRegCoord;

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToastMsg({ type, text });
    window.setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const selectedEventId = selectedEvent?.id;

  const fetchAll = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const qs = selectedEventId ? `?eventId=${selectedEventId}` : '';
        const [profRes, agentsRes, centersRes, regionsRes] = await Promise.all([
          fetch('/api/auth/profile'),
          fetch(`/api/setup/agents${qs}`),
          fetch(`/api/setup/centers${qs}`),
          fetch('/api/setup/regions'),
        ]);

        let currentProfile: UserProfile | null = null;
        if (profRes.ok) {
          currentProfile = await profRes.json();
          setProfile(currentProfile);
          if (currentProfile?.role === 'REGIONAL_COORD' && currentProfile.assignedRegionId) {
            setRegionFilter(currentProfile.assignedRegionId);
          }
        }
        if (agentsRes.ok) {
          const aData = await agentsRes.json();
          setAgents(Array.isArray(aData) ? aData : []);
        }
        if (centersRes.ok) {
          const cData = await centersRes.json();
          setCenters(Array.isArray(cData) ? cData : []);
        }
        if (regionsRes.ok) {
          const rData = await regionsRes.json();
          setRegions(Array.isArray(rData) ? rData : []);
        }
      } catch (err) {
        console.error('Error loading field force desk:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedEventId]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await fetchAll();
    })();
    return () => {
      active = false;
    };
  }, [fetchAll]);

  // Scope visible centres & regions for Regional Coordinators
  const assignedRegionId = profile?.assignedRegionId;
  const scopedRegions = useMemo(() => {
    if (isRegCoord && assignedRegionId) {
      return regions.filter((r) => r.id === assignedRegionId);
    }
    return regions;
  }, [regions, isRegCoord, assignedRegionId]);

  const scopedCenters = useMemo(() => {
    if (isRegCoord && assignedRegionId) {
      return centers.filter((c) => c.regionId === assignedRegionId);
    }
    return centers;
  }, [centers, isRegCoord, assignedRegionId]);

  // Map centreId/centreCode -> assigned agents
  const agentsByCenterId = useMemo(() => {
    const map = new Map<string, AgentItem[]>();
    for (const a of agents) {
      if (a.centerId) {
        const list = map.get(a.centerId) || [];
        list.push(a);
        map.set(a.centerId, list);
      }
    }
    return map;
  }, [agents]);

  // Map regionId -> Regional Coordinators
  const coordsByRegionId = useMemo(() => {
    const map = new Map<string, AgentItem[]>();
    for (const a of agents) {
      if (a.role === 'Regional Coord.' && a.regionId) {
        const list = map.get(a.regionId) || [];
        list.push(a);
        map.set(a.regionId, list);
      }
    }
    return map;
  }, [agents]);

  // Overall staffing metrics + Delegates Protected
  const stats = useMemo(() => {
    const totalCentres = scopedCenters.length;
    let staffedCentres = 0;
    let delegatesProtected = 0;
    let totalDelegates = 0;
    for (const c of scopedCenters) {
      totalDelegates += c.registeredVoters || 0;
      const assigned = agentsByCenterId.get(c.id) || [];
      if (assigned.some((a) => a.status === 'Active')) {
        staffedCentres++;
        delegatesProtected += c.registeredVoters || 0;
      }
    }
    const unstaffedCentres = Math.max(0, totalCentres - staffedCentres);
    const staffingPct = totalCentres > 0 ? Math.round((staffedCentres / totalCentres) * 100) : 0;
    const activeAgents = agents.filter((a) => a.status === 'Active').length;
    const suspendedAgents = agents.filter((a) => a.status !== 'Active').length;
    const regCoords = agents.filter((a) => a.role === 'Regional Coord.' && a.status === 'Active').length;
    return {
      totalCentres,
      staffedCentres,
      unstaffedCentres,
      staffingPct,
      delegatesProtected,
      totalDelegates,
      activeAgents,
      suspendedAgents,
      regCoords,
    };
  }, [scopedCenters, agentsByCenterId, agents]);

  // 16-Region Mini Skyline data
  const regionSkyline = useMemo(() => {
    return scopedRegions.map((reg) => {
      const regCenters = scopedCenters.filter((c) => c.regionId === reg.id);
      const total = regCenters.length;
      const staffed = regCenters.filter((c) =>
        (agentsByCenterId.get(c.id) || []).some((a) => a.status === 'Active')
      ).length;
      const pct = total > 0 ? Math.round((staffed / total) * 100) : 0;
      const hasCoord = (coordsByRegionId.get(reg.id) || []).some((a) => a.status === 'Active');
      return {
        ...reg,
        total,
        staffed,
        pct,
        hasCoord,
      };
    });
  }, [scopedRegions, scopedCenters, agentsByCenterId, coordsByRegionId]);

  const selectedRegionObj = useMemo(
    () => scopedRegions.find((r) => r.id === regionFilter) || null,
    [scopedRegions, regionFilter]
  );

  // Filtered Centres
  const filteredCenters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedCenters.filter((c) => {
      if (regionFilter !== 'ALL' && c.regionId !== regionFilter) return false;
      const assigned = agentsByCenterId.get(c.id) || [];
      const isStaffed = assigned.some((a) => a.status === 'Active');
      if (centreCoverageFilter === 'STAFFED' && !isStaffed) return false;
      if (centreCoverageFilter === 'UNSTAFFED' && isStaffed) return false;
      if (!q) return true;
      const psLabel = c.stationNo ? `ps #${String(c.stationNo).padStart(2, '0')} ps${c.stationNo}` : '';
      const agentNames = assigned.map((a) => `${a.name} ${a.phone} ${a.username}`).join(' ').toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.regionName.toLowerCase().includes(q) ||
        c.regionCode.toLowerCase().includes(q) ||
        psLabel.includes(q) ||
        agentNames.includes(q)
      );
    });
  }, [scopedCenters, regionFilter, centreCoverageFilter, search, agentsByCenterId]);

  // Filtered Roster
  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (regionFilter !== 'ALL' && a.regionId !== regionFilter) return false;
      if (roleFilter !== 'ALL' && a.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.username.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.region.toLowerCase().includes(q) ||
        a.centerName.toLowerCase().includes(q) ||
        a.centerCode.toLowerCase().includes(q)
      );
    });
  }, [agents, regionFilter, roleFilter, statusFilter, search]);

  // Centres available inside the Deploy/Edit modal for the chosen region
  const modalRegionCenters = useMemo(() => {
    if (!form.regionId) return scopedCenters;
    return scopedCenters.filter((c) => c.regionId === form.regionId);
  }, [scopedCenters, form.regionId]);

  // Open Modal helpers
  const openDeployModal = (prefill?: {
    regionId?: string;
    centerCode?: string;
    role?: 'Collation Agent' | 'Observer' | 'Regional Coord.';
  }) => {
    const lockedRegionId =
      isRegCoord && profile?.assignedRegionId
        ? profile.assignedRegionId
        : prefill?.regionId || (regionFilter !== 'ALL' ? regionFilter : scopedRegions[0]?.id || '');

    setFormError('');
    setForm({
      firstName: '',
      lastName: '',
      phone: '',
      role: prefill?.role || 'Collation Agent',
      regionId: lockedRegionId,
      centerCode: prefill?.centerCode || '',
      username: '',
      password: '',
      resetCredentials: false,
    });
    setModalOpen(true);
  };

  const openEditModal = (agent: AgentItem) => {
    const normalizedRole: 'Collation Agent' | 'Observer' | 'Regional Coord.' =
      agent.role === 'Regional Coord.'
        ? 'Regional Coord.'
        : agent.role === 'Observer'
        ? 'Observer'
        : 'Collation Agent';

    const nameParts = agent.name.trim().split(/\s+/);
    const first = nameParts[0] || '';
    const last = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

    setFormError('');
    setForm({
      id: agent.realId || agent.id,
      firstName: first,
      lastName: last,
      phone: agent.phone,
      role: normalizedRole,
      regionId: agent.regionId || (isRegCoord && profile?.assignedRegionId ? profile.assignedRegionId : ''),
      centerCode: agent.centerCode || '',
      username: agent.username || agent.id,
      password: '',
      resetCredentials: false,
    });
    setModalOpen(true);
  };

  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setFormError('First name and last name are required.');
      return;
    }

    const fullName = `${form.firstName.trim()} ${form.lastName.trim()}`.trim();

    setSaving(true);
    try {
      const isEdit = Boolean(form.id);
      const selectedReg = scopedRegions.find((r) => r.id === form.regionId);
      const selectedCenter = scopedCenters.find((c) => c.code === form.centerCode);

      const payload = {
        ...(isEdit ? { id: form.id } : {}),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        name: fullName,
        phone: form.phone.trim(),
        role: form.role,
        region: selectedReg?.id || form.regionId || '',
        centerCode: form.role === 'Regional Coord.' ? '' : form.centerCode || '',
        username: form.username.trim(),
        password: form.password.trim(),
        resetCredentials: isEdit ? form.resetCredentials : false,
      };

      const res = await fetch('/api/setup/agents', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Failed to save agent.');
        return;
      }

      const assignmentLabel = selectedCenter
        ? `PS #${String(selectedCenter.stationNo ?? '').padStart(2, '0')} · ${selectedCenter.name}`
        : selectedReg
        ? `${selectedReg.name} Region`
        : 'National';

      if (!isEdit && data.plainPassword) {
        setIssuedCreds({
          agentName: data.name || fullName,
          username: data.username || data.customId || '',
          password: data.plainPassword,
          email: data.phone || form.phone.trim() || '',
          role: form.role,
          assignment: assignmentLabel,
          mode: 'deployed',
        });
      } else if (isEdit && form.resetCredentials && data.plainPassword) {
        setIssuedCreds({
          agentName: data.name || fullName,
          username: data.username || data.customId || '',
          password: data.plainPassword,
          email: data.phone || form.phone.trim() || '',
          role: form.role,
          assignment: assignmentLabel,
          mode: 'reset',
        });
      } else {
        showToast('ok', isEdit ? `Updated ${fullName}` : `Deployed ${fullName}`);
      }

      setModalOpen(false);
      await fetchAll();
    } catch (err) {
      console.error('Save agent error:', err);
      setFormError('Network error while saving agent.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (agent: AgentItem) => {
    setBusyAgentId(agent.realId);
    try {
      const res = await fetch('/api/setup/agents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: agent.realId }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Could not update status');
      } else {
        showToast('ok', `${agent.name} is now ${data.status}`);
        await fetchAll();
      }
    } catch {
      showToast('err', 'Network error updating agent status');
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleQuickResetPassword = async (agent: AgentItem) => {
    setBusyAgentId(agent.realId);
    try {
      const res = await fetch('/api/setup/agents', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: agent.realId,
          name: agent.name,
          email: agent.email,
          phone: agent.phone,
          role: agent.role,
          region: agent.regionId || agent.region,
          centerCode: agent.centerCode,
          resetCredentials: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Could not reset password');
      } else {
        if (data.plainPassword) {
          setIssuedCreds({
            agentName: agent.name,
            username: agent.username || agent.email,
            password: data.plainPassword,
            email: agent.email,
            role: agent.role,
            assignment: agent.centerName
              ? `PS #${String(agent.stationNo ?? '').padStart(2, '0')} · ${agent.centerName}`
              : agent.region || 'National',
            mode: 'reset',
          });
        } else {
          showToast('ok', `Fresh password emailed to ${agent.email}`);
        }
        await fetchAll();
      }
    } catch {
      showToast('err', 'Network error resetting credentials');
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleDeleteAgent = async (agent: AgentItem) => {
    setBusyAgentId(agent.realId);
    try {
      const res = await fetch(`/api/setup/agents?id=${encodeURIComponent(agent.realId)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Could not remove agent');
      } else {
        showToast('ok', `Removed ${agent.name} from field registry`);
        setConfirmDeleteId(null);
        await fetchAll();
      }
    } catch {
      showToast('err', 'Network error removing agent');
    } finally {
      setBusyAgentId(null);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      showToast('err', 'Clipboard access blocked by browser');
    }
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Editorial Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#06381c] via-[#0a4a26] to-slate-900 text-white p-3.5 sm:p-5 shadow-md">
        <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-400/10 blur-2xl" />
        <div className="pointer-events-none absolute -left-10 bottom-0 h-28 w-28 rounded-full bg-amber-300/10 blur-2xl" />

        <div className="relative flex flex-col gap-3.5">
          {/* Top Row: Ring + Headline + Actions */}
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <RadialStaffingRing pct={stats.staffingPct} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider">
                    #8 Team Nii Tan
                  </span>
                  {selectedEvent && (
                    <span className="text-[10px] text-white/70 font-medium truncate max-w-[200px] sm:max-w-xs">
                      {selectedEvent.name}
                    </span>
                  )}
                </div>
                <h1 className="text-sm sm:text-lg font-black tracking-tight text-white leading-tight mt-0.5">
                  Team Nii Tan · 31-Centre Field Force
                </h1>
                <div className="flex items-center gap-2 sm:gap-3 mt-1 text-[10px] sm:text-[11px] text-emerald-100/85 flex-wrap tabular-nums">
                  <span>
                    <strong className="text-white font-extrabold">{stats.staffedCentres}</strong>/{stats.totalCentres} Centres Covered
                  </span>
                  <span className="text-white/30">·</span>
                  <span>
                    <strong className="text-amber-300 font-extrabold">{stats.delegatesProtected.toLocaleString()}</strong>/{stats.totalDelegates.toLocaleString()} Delegates Protected
                  </span>
                  <span className="text-white/30 hidden xs:inline">·</span>
                  <span>
                    <strong className="text-white font-extrabold">{stats.activeAgents}</strong> Active Agents
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {canManage && (
                <button
                  onClick={() => openDeployModal()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-extrabold shadow-sm transition-colors cursor-pointer"
                >
                  <UserPlus size={13} />
                  <span>Deploy Agent</span>
                </button>
              )}
              <button
                onClick={() => fetchAll(true)}
                disabled={refreshing}
                aria-label="Sync agents and centres"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 transition-colors cursor-pointer"
              >
                <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* 16-Region Interactive Staffing Skyline */}
          {regionSkyline.length > 1 && (
            <div className="pt-2.5 border-t border-white/10">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[9px] font-bold uppercase tracking-widest text-white/60">
                  16-Region Centre Coverage — Tap region to filter
                </span>
                {regionFilter !== 'ALL' && selectedRegionObj && (
                  <button
                    onClick={() => setRegionFilter('ALL')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[9px] font-bold text-white transition-colors cursor-pointer"
                  >
                    <span>{selectedRegionObj.name}</span>
                    <X size={9} />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-8 sm:grid-cols-[repeat(16,minmax(0,1fr))] gap-1">
                {regionSkyline.map((reg) => {
                  const isSelected = regionFilter === reg.id;
                  const fillColor =
                    reg.pct === 100
                      ? 'bg-emerald-400'
                      : reg.pct > 0
                      ? 'bg-amber-400'
                      : 'bg-white/20';
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => setRegionFilter(isSelected ? 'ALL' : reg.id)}
                      title={`${reg.name}: ${reg.staffed}/${reg.total} centres staffed`}
                      className={`group flex flex-col items-center gap-1 px-1 py-1 rounded-lg transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-white/20 ring-1 ring-emerald-300'
                          : 'bg-white/5 hover:bg-white/10'
                      }`}
                    >
                      <div className="w-full h-5 rounded-sm bg-black/25 flex items-end overflow-hidden p-[1px]">
                        <div
                          className={`w-full rounded-[2px] transition-all duration-500 ${fillColor}`}
                          style={{ height: `${Math.max(14, reg.pct)}%` }}
                        />
                      </div>
                      <span className="text-[8px] font-extrabold tracking-tight text-white/85 group-hover:text-white leading-none">
                        {reg.code.slice(0, 3)}
                      </span>
                      <span className="text-[8px] tabular-nums text-white/55 leading-none">
                        {reg.staffed}/{reg.total}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Toast Feedback */}
      {toastMsg && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[11px] font-semibold shadow-sm ${
            toastMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {toastMsg.type === 'ok' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
            {toastMsg.text}
          </span>
          <button onClick={() => setToastMsg(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
            <X size={12} />
          </button>
        </div>
      )}

      {/* Newly Issued / Reset Credentials Banner */}
      {issuedCreds && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-3 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                <KeyRound size={13} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold text-emerald-950">
                  {issuedCreds.mode === 'deployed' ? 'Agent Deployed — Login Credentials Ready' : 'Fresh Password Generated'}
                </p>
                <p className="text-[10px] text-emerald-800 mt-0.5">
                  <strong>{issuedCreds.agentName}</strong> ({issuedCreds.role}) · {issuedCreds.assignment}
                </p>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-mono text-slate-800">
                    <span className="text-slate-400">User:</span> <strong>{issuedCreds.username}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-mono text-slate-800">
                    <span className="text-slate-400">Pass:</span> <strong>{issuedCreds.password}</strong>
                  </span>
                  <button
                    onClick={() =>
                      copyText(
                        'issued',
                        `NDC Collation Portal Login\nName: ${issuedCreds.agentName}\nRole: ${issuedCreds.role}\nAssignment: ${issuedCreds.assignment}\nUsername: ${issuedCreds.username}\nPassword: ${issuedCreds.password}`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-bold transition-colors cursor-pointer"
                  >
                    {copiedKey === 'issued' ? <Check size={11} /> : <Copy size={11} />}
                    {copiedKey === 'issued' ? 'Copied!' : 'Copy Login Details'}
                  </button>
                </div>
              </div>
            </div>
            <button
              onClick={() => setIssuedCreds(null)}
              className="text-emerald-700/60 hover:text-emerald-900 p-1 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Mode Switcher + Filter Toolbar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 shadow-sm space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {/* Segmented View Toggle */}
          <div className="grid grid-cols-2 sm:inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/70">
            <button
              type="button"
              onClick={() => setViewMode('centres')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-extrabold transition-all cursor-pointer ${
                viewMode === 'centres'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Building2 size={12} />
              <span>Centre Staffing</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[9px] tabular-nums ${
                  viewMode === 'centres' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {stats.staffedCentres}/{stats.totalCentres}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('roster')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-extrabold transition-all cursor-pointer ${
                viewMode === 'roster'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users size={12} />
              <span>Agent Roster</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[9px] tabular-nums ${
                  viewMode === 'roster' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {agents.length}
              </span>
            </button>
          </div>

          {/* Search + Region Select */}
          <div className="flex items-center gap-2 flex-1 sm:max-w-md">
            <div className="relative flex-1 min-w-0">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  viewMode === 'centres'
                    ? 'Search PS #, centre, region, agent...'
                    : 'Search name, username, phone, centre...'
                }
                className="w-full pl-7 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>
            {!isRegCoord && (
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-emerald-500 cursor-pointer max-w-[140px] sm:max-w-[170px]"
              >
                <option value="ALL">All 16 Regions</option>
                {scopedRegions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Sub-filter Pills */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 flex-wrap">
          {viewMode === 'centres' ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['ALL', 'UNSTAFFED', 'STAFFED'] as const).map((f) => {
                const active = centreCoverageFilter === f;
                const label =
                  f === 'ALL'
                    ? `All Centres (${scopedCenters.filter((c) => regionFilter === 'ALL' || c.regionId === regionFilter).length})`
                    : f === 'UNSTAFFED'
                    ? `Unstaffed`
                    : `Staffed`;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setCentreCoverageFilter(f)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? f === 'UNSTAFFED'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['ALL', 'Collation Agent', 'Regional Coord.', 'Observer'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                    roleFilter === r
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {r === 'ALL' ? 'All Roles' : r}
                </button>
              ))}
              <span className="h-3.5 w-px bg-slate-200 mx-0.5 hidden sm:inline-block" />
              {(['ALL', 'Active', 'Suspended'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2 py-1 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                    statusFilter === s
                      ? s === 'Suspended'
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {s === 'ALL' ? 'Any Status' : s}
                </button>
              ))}
            </div>
          )}

          {/* Contextual Regional Coordinator indicator when filtered to a single region */}
          {selectedRegionObj && (
            <div className="flex items-center gap-1.5 text-[10px]">
              <span className="text-slate-400 font-semibold">Regional Coord:</span>
              {(coordsByRegionId.get(selectedRegionObj.id) || []).length > 0 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200 font-bold">
                  <ShieldCheck size={10} />
                  {(coordsByRegionId.get(selectedRegionObj.id) || [])[0].name}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() =>
                    openDeployModal({ regionId: selectedRegionObj.id, role: 'Regional Coord.' })
                  }
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                    isAdmin
                      ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 cursor-pointer'
                      : 'bg-slate-50 text-slate-400 border-slate-200'
                  }`}
                >
                  {isAdmin ? '+ Assign Regional Coord.' : 'Unassigned'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2 bg-white border border-slate-200/80 rounded-xl">
          <Loader2 size={20} className="animate-spin text-emerald-700" />
          <p className="text-[11px] font-semibold">Loading 31 Voting Centres &amp; Field Registry...</p>
        </div>
      ) : viewMode === 'centres' ? (
        /* ==================== VIEW A: 31-CENTRE STAFFING MATRIX ==================== */
        filteredCenters.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center space-y-2">
            <Building2 size={24} className="mx-auto text-slate-300" />
            <p className="text-xs font-bold text-slate-700">No voting centres match your filter</p>
            <button
              onClick={() => {
                setSearch('');
                setCentreCoverageFilter('ALL');
                if (!isRegCoord) setRegionFilter('ALL');
              }}
              className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredCenters.map((center) => {
              const assigned = agentsByCenterId.get(center.id) || [];
              const activeAssigned = assigned.filter((a) => a.status === 'Active');
              const isStaffed = activeAssigned.length > 0;
              const psNum = center.stationNo ? `PS #${String(center.stationNo).padStart(2, '0')}` : center.code;

              const sheetChip =
                center.pinkSheetStatus === 'VERIFIED'
                  ? { text: 'Verified', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                  : center.hasSubmittedPinkSheet
                  ? { text: 'Submitted', cls: 'bg-blue-50 text-blue-700 border-blue-200' }
                  : { text: 'Awaiting', cls: 'bg-slate-50 text-slate-500 border-slate-200' };

              return (
                <div
                  key={center.id}
                  className={`bg-white rounded-xl border p-3 shadow-xs transition-all flex flex-col justify-between gap-2.5 ${
                    isStaffed
                      ? 'border-slate-200/90 hover:border-emerald-300'
                      : 'border-amber-200/90 bg-gradient-to-b from-amber-50/30 to-white hover:border-amber-300'
                  }`}
                >
                  {/* Centre Header */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-black tabular-nums shrink-0">
                          {psNum}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-extrabold uppercase tracking-wide shrink-0">
                          {center.regionCode || center.regionName.slice(0, 3)}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${sheetChip.cls}`}>
                          {sheetChip.text}
                        </span>
                        {assigned.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[9px] font-bold shrink-0">
                            {assigned.length} Agents
                          </span>
                        )}
                        {!isStaffed && center.registeredVoters >= 280 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[8px] font-black uppercase shrink-0">
                            Key Centre
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-extrabold text-slate-600 tabular-nums shrink-0">
                        {center.registeredVoters.toLocaleString()} <span className="text-[9px] font-medium text-slate-400">max</span>
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pt-0.5">
                      <h3 className="text-xs font-extrabold text-slate-900 leading-snug truncate">
                        {center.name}
                      </h3>
                      <span className="text-[9px] font-mono text-slate-400 shrink-0">{center.code}</span>
                    </div>
                    <p className="text-[10px] text-slate-500 flex items-center gap-1">
                      <MapPin size={10} className="text-slate-400 shrink-0" />
                      <span className="truncate">{center.regionName} Region</span>
                    </p>
                  </div>

                  {/* Staffing Slot */}
                  <div className="pt-2 border-t border-slate-100">
                    {assigned.length === 0 ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/70 px-2.5 py-2">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-800">
                          <AlertTriangle size={12} className="text-amber-600 shrink-0" />
                          <span>Unstaffed centre</span>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() =>
                              openDeployModal({
                                regionId: center.regionId,
                                centerCode: center.code,
                                role: 'Collation Agent',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-extrabold transition-colors cursor-pointer shrink-0"
                          >
                            <Plus size={10} /> Assign
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {assigned.map((agent) => (
                          <div
                            key={agent.realId}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 ${
                              agent.status === 'Active'
                                ? 'bg-slate-50/80 border-slate-200/80'
                                : 'bg-red-50/50 border-red-200/70 opacity-80'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className={`w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-black shrink-0 ${roleAvatarStyle(
                                  agent.role
                                )}`}
                              >
                                {getInitials(agent.name)}
                              </div>
                              <div className="min-w-0">
                                <p className="text-[11px] font-bold text-slate-800 truncate leading-tight">
                                  {agent.name}
                                </p>
                                <div className="flex items-center gap-1 text-[9px] text-slate-500">
                                  <span className="font-semibold">{agent.role}</span>
                                  {agent.status !== 'Active' && (
                                    <span className="text-red-600 font-bold">· Suspended</span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {agent.phone && (
                                <a
                                  href={`tel:${agent.phone}`}
                                  title={`Call ${agent.phone}`}
                                  className="w-6 h-6 rounded-md bg-white border border-slate-200 hover:border-emerald-300 hover:text-emerald-700 text-slate-500 flex items-center justify-center transition-colors"
                                >
                                  <Phone size={10} />
                                </a>
                              )}
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(agent)}
                                  title="Edit or reassign agent"
                                  className="w-6 h-6 rounded-md bg-white border border-slate-200 hover:border-slate-400 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Pencil size={10} />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {canManage && (
                          <button
                            type="button"
                            onClick={() =>
                              openDeployModal({
                                regionId: center.regionId,
                                centerCode: center.code,
                                role: 'Collation Agent',
                              })
                            }
                            className="w-full py-1.5 rounded-md border border-dashed border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-[10px] font-bold text-slate-500 hover:text-emerald-700 flex items-center justify-center gap-1 transition-colors cursor-pointer"
                          >
                            <Plus size={10} /> Add Another Agent
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* ==================== VIEW B: MOBILE-FIRST AGENT ROSTER ==================== */
        filteredAgents.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center space-y-2.5">
            <Users size={26} className="mx-auto text-slate-300" />
            <div>
              <p className="text-xs font-extrabold text-slate-800">
                {agents.length === 0 ? 'No field agents deployed yet' : 'No agents match your current filters'}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {agents.length === 0
                  ? 'Deploy Regional Coordinators and Collation Agents to cover the 31 National Congress voting centres.'
                  : 'Try clearing the search query or switching region/role filters.'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {canManage && agents.length === 0 && (
                <button
                  type="button"
                  onClick={() => openDeployModal()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer"
                >
                  <UserPlus size={12} /> Deploy First Agent
                </button>
              )}
              {agents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setRoleFilter('ALL');
                    setStatusFilter('ALL');
                    if (!isRegCoord) setRegionFilter('ALL');
                  }}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {filteredAgents.map((agent) => {
              const isBusy = busyAgentId === agent.realId;
              const isRevealed = Boolean(revealedIds[agent.realId]);
              const isActive = agent.status === 'Active';
              const psPrefix = agent.stationNo ? `PS #${String(agent.stationNo).padStart(2, '0')} · ` : '';

              return (
                <div
                  key={agent.realId}
                  className={`bg-white rounded-xl border p-3.5 shadow-xs transition-all flex flex-col gap-2.5 ${
                    isActive ? 'border-slate-200/90 hover:border-slate-300' : 'border-red-200/80 bg-red-50/15'
                  }`}
                >
                  {/* Top Row: Avatar + Name + Role + Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${roleAvatarStyle(
                          agent.role
                        )}`}
                      >
                        {getInitials(agent.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-xs font-extrabold text-slate-900 truncate">{agent.name}</h3>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${roleBadgeStyle(
                              agent.role
                            )}`}
                          >
                            {agent.role}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5">
                          @{agent.username || agent.id}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-extrabold shrink-0 ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-red-50 text-red-600 border-red-200'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-red-500'}`} />
                      {agent.status}
                    </span>
                  </div>

                  {/* Assignment Banner */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100 text-[10px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin size={11} className="text-emerald-700 shrink-0" />
                      <span className="font-bold text-slate-800 truncate">
                        {agent.centerName
                          ? `${psPrefix}${agent.centerName}`
                          : agent.region
                          ? `${agent.region} Regional Desk`
                          : 'Unassigned'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 text-[9px] text-slate-500 tabular-nums">
                      {agent.regionCode && (
                        <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-extrabold text-slate-600">
                          {agent.regionCode}
                        </span>
                      )}
                      {agent.centerMaxVoters > 0 && (
                        <span className="font-semibold">{agent.centerMaxVoters.toLocaleString()} max</span>
                      )}
                    </div>
                  </div>

                  {/* Contact & Activity Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px]">
                    <a
                      href={agent.phone ? `tel:${agent.phone}` : undefined}
                      className={`flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-100 bg-white truncate ${
                        agent.phone ? 'text-slate-700 hover:border-emerald-300 hover:text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      <Phone size={10} className="shrink-0 text-slate-400" />
                      <span className="truncate font-medium tabular-nums">{agent.phone || 'No phone'}</span>
                    </a>
                    <a
                      href={`mailto:${agent.email}`}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-100 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-700 truncate"
                    >
                      <Mail size={10} className="shrink-0 text-slate-400" />
                      <span className="truncate font-medium">{agent.email}</span>
                    </a>
                    <div className="col-span-2 sm:col-span-1 flex items-center justify-between sm:justify-end gap-2 px-2 py-1 rounded-md bg-slate-50/70 border border-slate-100 text-slate-600 tabular-nums">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                        <FileText size={10} className="text-emerald-600" />
                        {agent.submissionsCount} sheet{agent.submissionsCount === 1 ? '' : 's'}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[9px] text-slate-400">
                        <Clock size={9} /> {agent.lastActive}
                      </span>
                    </div>
                  </div>

                  {/* Admin-Only Credential Row */}
                  {isAdmin && agent.password && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/[0.03] border border-slate-200/70 text-[10px]">
                      <div className="flex items-center gap-1.5 min-w-0 font-mono">
                        <KeyRound size={10} className="text-slate-400 shrink-0" />
                        <span className="text-slate-500">Pass:</span>
                        <span className="font-bold text-slate-800 truncate">
                          {isRevealed ? agent.password : '••••••••'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => ({ ...prev, [agent.realId]: !prev[agent.realId] }))
                          }
                          className="p-1 rounded hover:bg-white text-slate-500 hover:text-slate-800 cursor-pointer"
                          title={isRevealed ? 'Hide password' : 'Show password'}
                        >
                          {isRevealed ? <EyeOff size={11} /> : <Eye size={11} />}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              agent.realId,
                              `Username: ${agent.username || agent.email}\nPassword: ${agent.password}`
                            )
                          }
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:border-emerald-300 text-[9px] font-bold text-slate-700 cursor-pointer"
                        >
                          {copiedKey === agent.realId ? (
                            <>
                              <Check size={9} className="text-emerald-600" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy size={9} /> Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Management Actions */}
                  {canManage && (
                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(agent)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition-colors cursor-pointer"
                        >
                          <Pencil size={10} /> Edit / Reassign
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickResetPassword(agent)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-emerald-300 hover:text-emerald-700 text-slate-600 text-[10px] font-bold transition-colors cursor-pointer"
                        >
                          <KeyRound size={10} /> Reset Pass
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleStatus(agent)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-white border-amber-200 text-amber-700 hover:bg-amber-50'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {isActive ? <UserX size={10} /> : <UserCheck size={10} />}
                          {isActive ? 'Suspend' : 'Activate'}
                        </button>
                      </div>

                      {isAdmin && (
                        <div>
                          {confirmDeleteId === agent.realId ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteAgent(agent)}
                                className="px-2 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-[10px] font-extrabold cursor-pointer"
                              >
                                {isBusy ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(agent.realId)}
                              title="Remove agent"
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* ==================== DEPLOY / EDIT AGENT BOTTOM-SHEET MODAL ==================== */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-[#06381c] to-[#0a4a26] text-white shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center">
                  <UserPlus size={14} />
                </div>
                <div>
                  <h2 className="text-xs sm:text-sm font-black leading-tight">
                    {form.id ? 'Edit & Reassign Field Agent' : 'Deploy Field Agent'}
                  </h2>
                  <p className="text-[10px] text-emerald-200/80">
                    NDC 2026 Congress · {regions.length} Regions · {centers.length} Voting Centres
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSaveAgent} className="overflow-y-auto p-4 space-y-3.5 text-[11px]">
              {formError && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">
                  <AlertTriangle size={13} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Identity: First Name, Last Name & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                    First Name *
                  </label>
                  <input
                    required
                    value={form.firstName}
                    onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                    placeholder="e.g. Kwame"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 focus:outline-none text-xs font-medium text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                    Last Name (Surname) *
                  </label>
                  <input
                    required
                    value={form.lastName}
                    onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                    placeholder="e.g. Mensah"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 focus:outline-none text-xs font-medium text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="e.g. 0244123456"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 focus:outline-none text-xs font-medium text-slate-900"
                  />
                </div>
              </div>

              {/* Role Selector */}
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                  Field Role
                </label>
                <div className={`grid gap-1.5 ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {(['Collation Agent', 'Observer', ...(isAdmin ? ['Regional Coord.'] : [])] as Array<
                    'Collation Agent' | 'Observer' | 'Regional Coord.'
                  >).map((roleOpt) => {
                    const active = form.role === roleOpt;
                    return (
                      <button
                        key={roleOpt}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            role: roleOpt,
                            centerCode: roleOpt === 'Regional Coord.' ? '' : f.centerCode,
                          }))
                        }
                        className={`px-2 py-2 rounded-lg border text-[10px] sm:text-[11px] font-extrabold transition-all cursor-pointer ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {roleOpt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Jurisdiction: Region + Voting Centre */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                    Region
                  </label>
                  <select
                    disabled={isRegCoord}
                    value={form.regionId}
                    onChange={(e) => {
                      const nextRegId = e.target.value;
                      setForm((f) => ({ ...f, regionId: nextRegId, centerCode: '' }));
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:border-emerald-500 focus:outline-none text-[11px] font-semibold text-slate-800 disabled:bg-slate-100"
                  >
                    <option value="">Select region...</option>
                    {scopedRegions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.centers} {r.centers === 1 ? 'centre' : 'centres'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                    Voting Centre {form.role === 'Regional Coord.' ? '(Optional)' : ''}
                  </label>
                  {form.role === 'Regional Coord.' ? (
                    <div className="px-2.5 py-2 rounded-lg border border-dashed border-violet-200 bg-violet-50/60 text-[10px] font-semibold text-violet-800">
                      Oversees all centres in region
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <select
                        value={form.centerCode}
                        onChange={(e) => setForm((f) => ({ ...f, centerCode: e.target.value }))}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:border-emerald-500 focus:outline-none text-[11px] font-semibold text-slate-800"
                      >
                        <option value="">Unassigned / Regional Pool</option>
                        {modalRegionCenters.map((c) => {
                          const existingCount = (agentsByCenterId.get(c.id) || []).filter(
                            (a) => a.status === 'Active' && a.realId !== form.id
                          ).length;
                          return (
                            <option key={c.id} value={c.code}>
                              {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')} · ` : ''}
                              {c.name} ({c.registeredVoters} max)
                              {existingCount > 0
                                ? ` · ${existingCount} ${existingCount === 1 ? 'agent' : 'agents'}`
                                : ''}
                            </option>
                          );
                        })}
                      </select>
                      {(() => {
                        const chosen = modalRegionCenters.find((c) => c.code === form.centerCode);
                        const teammates = chosen
                          ? (agentsByCenterId.get(chosen.id) || []).filter(
                              (a) => a.status === 'Active' && a.realId !== form.id
                            )
                          : [];
                        if (teammates.length === 0) return null;
                        return (
                          <p className="text-[10px] text-emerald-700 font-medium leading-snug">
                            Also assigned here: {teammates.map((t) => t.name).join(', ')} (multiple agents allowed)
                          </p>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>

              {/* Login Credentials */}
              <div className="p-3 rounded-xl bg-emerald-50/40 border border-emerald-200/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-900 uppercase tracking-wide">
                    <Sparkles size={11} className="text-emerald-600" /> Portal Credentials
                  </span>
                  <span className="text-[9px] text-emerald-700 font-medium">
                    {form.id ? 'Leave blank to keep current password' : 'Auto-created from First & Last Name'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">
                      Username (Optional)
                    </label>
                    <input
                      value={form.username}
                      onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                      placeholder={
                        form.firstName || form.lastName
                          ? `Auto: ${form.firstName.toLowerCase().replace(/[^a-z]/g, '')}${form.lastName ? `.${form.lastName.toLowerCase().replace(/[^a-z]/g, '')}` : ''}`
                          : 'Auto: firstname.lastname'
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white focus:border-emerald-500 focus:outline-none text-[11px] font-mono text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">
                      {form.id ? 'New Password (Optional)' : 'Password (Optional)'}
                    </label>
                    <input
                      type="text"
                      disabled={form.resetCredentials}
                      value={form.password}
                      onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                      placeholder="Auto: surname + 3 digits"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white focus:border-emerald-500 focus:outline-none text-[11px] font-mono text-slate-800 disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {form.id && (
                  <label className="flex items-center gap-2 pt-0.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.resetCredentials}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          resetCredentials: e.target.checked,
                          password: e.target.checked ? '' : f.password,
                        }))
                      }
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-[10px] font-semibold text-slate-700">
                      Generate a fresh surname-based password
                    </span>
                  </label>
                )}
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-[11px] font-extrabold shadow-xs transition-colors cursor-pointer"
                >
                  {saving ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                  <span>{form.id ? 'Save Changes' : 'Deploy Agent'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
