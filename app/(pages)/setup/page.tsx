'use client'
import React, { useState, useEffect, useRef } from 'react';
import {
  Settings, CalendarDays, Users, MapPin, ShieldCheck,
  Plus, Search, Pencil, Trash2, ToggleLeft, ToggleRight,
  ChevronRight, ChevronDown, ChevronUp, CheckCircle2, Clock, XCircle, AlertTriangle,
  Globe, Lock, Key, Bell, Database, Save, X, Eye, EyeOff,
  Cpu, Activity, User, UserCheck, UserX, Mail, Phone,
  Flag, Building2, BarChart2, Sliders, Loader2, Upload, Sparkles, Building, Copy, RefreshCw, Send, ArrowLeft, Check
} from 'lucide-react';
import Link from 'next/link';
import { canAccessSetup, canAccessSetupTab, isSuperAdmin, isAdminOrAbove, ROLE_LABELS } from '../../../lib/rbac';
import CandidateAvatar from '../../../components/CandidateAvatar';

// Types
type SetupTab = 'events' | 'eventTypes' | 'candidates' | 'agents' | 'regions' | 'users' | 'system';
type EventStatus = 'Active' | 'Upcoming' | 'Completed' | 'Archived';
type AgentRole = 'Observer' | 'Collation Agent' | 'Regional Coord.' | 'Super Admin';
type UserStatus = 'Active' | 'Suspended' | 'Pending';

interface EventCandidateData {
  id: string;
  name: string;
  shortName: string;
  code: string;
  colorHex: string;
  ballotPosition: number;
}

interface ElectionEvent {
  id: string;
  name: string;
  type: string;
  date: string;
  status: EventStatus;
  totalCenters: number;
  excludedStationCodes?: string[];
  excludedCount?: number;
  totalCandidates: number;
  totalRegions: number;
  isActive: boolean;
  scope: string;
  registeredMembers: number;
  description: string;
  candidates: EventCandidateData[];
}

interface EventTypeData {
  id: string;
  code: string;
  name: string;
  description: string;
  badgeStyle: string;
  scopeLevel: string;
  eventsCount: number;
}

interface CandidateEvent {
  eventId: string;
  eventName: string;
  ballotPosition: number;
}

interface CandidateData {
  id: string;
  name: string;
  shortName: string;
  code: string;
  currentRole: string;
  colorHex: string;
  photoUrl: string;
  events: CandidateEvent[];
}

interface Agent {
  id: string;
  realId?: string;
  name: string;
  email: string;
  phone: string;
  role: AgentRole;
  region: string;
  constituency: string;
  centerCode: string;
  status: UserStatus;
  pin: string;
  submissionsCount: number;
  lastActive: string;
}

interface ConstituencyItem {
  id?: string;
  code: string;
  name: string;
  centersCount?: number;
}

interface PollingCenterItem {
  id: string;
  code: string;
  name: string;
  registeredVoters: number;
  constituencyId: string;
  constituencyName?: string;
}

interface Region {
  id: string;
  code?: string;
  name: string;
  constituencies: number;
  constituenciesList?: ConstituencyItem[];
  centers: number;
  coordinator: string;
  submitted: number;
  pending: number;
}

interface SystemUser {
  id: string;
  name: string;
  email: string;
  role: AgentRole | 'HQ Admin';
  status: UserStatus;
  lastLogin: string;
  twoFA: boolean;
}

// Helpers
const eventStatusStyle: Record<EventStatus, string> = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Upcoming: 'bg-blue-50 text-blue-600 border-blue-200',
  Completed: 'bg-slate-100 text-slate-500 border-slate-200',
  Archived: 'bg-slate-50 text-slate-400 border-slate-100',
};

const userStatusStyle: Record<UserStatus, string> = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Suspended: 'bg-red-50 text-red-600 border-red-200',
  Pending: 'bg-amber-50 text-amber-600 border-amber-200',
};

const roleStyle: Record<string, string> = {
  'Super Admin': 'bg-purple-50 text-purple-700 border-purple-200',
  'HQ Admin': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Regional Coord.': 'bg-blue-50 text-blue-700 border-blue-200',
  'Collation Agent': 'bg-amber-50 text-amber-700 border-amber-200',
  'Observer': 'bg-slate-50 text-slate-600 border-slate-200',
};

const PREMIUM_BADGE_STYLES = [
  { name: 'Emerald', value: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { name: 'Blue', value: 'bg-blue-50 text-blue-700 border-blue-200' },
  { name: 'Indigo', value: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { name: 'Purple', value: 'bg-purple-50 text-purple-700 border-purple-200' },
  { name: 'Amber', value: 'bg-amber-50 text-amber-700 border-amber-200' },
  { name: 'Slate', value: 'bg-slate-50 text-slate-700 border-slate-200' },
];

function TabBtn({ active, onClick, icon: Icon, label, count }: {
  active: boolean; onClick: () => void;
  icon: React.ElementType; label: string; count?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-[12px] font-bold transition-all whitespace-nowrap border-0 cursor-pointer ${active
        ? 'bg-slate-900 text-white shadow-lg'
        : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100 bg-transparent'
        }`}
    >
      <Icon size={14} />
      {label}
      {count !== undefined && (
        <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'}`}>
          {count}
        </span>
      )}
    </button>
  );
}

function SectionHeader({ title, subtitle, onAdd, addLabel }: {
  title: string; subtitle: string; onAdd?: () => void; addLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between mb-4">
      <div>
        <h2 className="text-sm font-extrabold text-slate-800">{title}</h2>
        <p className="text-[11px] text-slate-400 mt-0.5">{subtitle}</p>
      </div>
      {onAdd && (
        <button
          onClick={onAdd}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-[11px] font-bold rounded-lg hover:bg-slate-700 transition-colors shadow-sm border-0 cursor-pointer"
        >
          <Plus size={12} /> {addLabel ?? 'Add New'}
        </button>
      )}
    </div>
  );
}

function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative mb-4">
      <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-8 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
      />
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <p className="text-sm font-extrabold text-slate-800">{title}</p>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors border-0 bg-transparent cursor-pointer">
            <X size={15} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function FormField({ label, children, required }: { label: string; children: React.ReactNode; required?: boolean }) {
  return (
    <div>
      <label className="block text-[11px] font-extrabold text-slate-600 mb-1.5">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

const inputCls = "w-full px-3 py-2 border border-slate-200 rounded-lg text-[12px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/20 bg-white";
const selectCls = "w-full px-3 py-2 border border-slate-200 rounded-lg text-[12px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900/20 bg-white cursor-pointer";

// Searchable Autocomplete Combobox Component
function SearchableCombobox({
  label,
  value,
  onChange,
  options,
  placeholder,
  disabled,
  required,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: { label: string; value: string; sub?: string }[];
  placeholder: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filtered = options.filter(o =>
    o.label.toLowerCase().includes(query.toLowerCase()) ||
    o.value.toLowerCase().includes(query.toLowerCase()) ||
    (o.sub && o.sub.toLowerCase().includes(query.toLowerCase()))
  );

  return (
    <div ref={containerRef} className="relative">
      <FormField label={label} required={required}>
        <div className="relative">
          <input
            className={inputCls + (disabled ? ' opacity-40 cursor-not-allowed' : '')}
            value={query}
            disabled={disabled}
            placeholder={placeholder}
            onFocus={() => !disabled && setIsOpen(true)}
            onChange={e => {
              setQuery(e.target.value);
              onChange(e.target.value);
              setIsOpen(true);
            }}
          />
          {query && !disabled && (
            <button
              type="button"
              onClick={() => { setQuery(''); onChange(''); setIsOpen(true); }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded border-0 bg-transparent cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </FormField>

      {isOpen && !disabled && (
        <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-48 overflow-y-auto py-1 divide-y divide-slate-50">
          {filtered.length > 0 ? (
            filtered.map(opt => (
              <div
                key={opt.value + opt.label}
                onClick={() => {
                  onChange(opt.value);
                  setQuery(opt.label);
                  setIsOpen(false);
                }}
                className={`px-3 py-2 hover:bg-indigo-50/80 cursor-pointer flex items-center justify-between text-[11px] transition-colors ${value === opt.value || query === opt.label ? 'bg-indigo-50/60 text-indigo-700 font-extrabold' : 'text-slate-700 font-medium'
                  }`}
              >
                <span className="truncate">{opt.label}</span>
                {opt.sub && <span className="text-[9px] text-slate-400 font-mono ml-2 shrink-0">{opt.sub}</span>}
              </div>
            ))
          ) : (
            <div className="px-3 py-2 text-[10px] text-slate-400 italic text-center">
              No matching records found
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Tab: Events
function EventsTab({ onDataChange }: { onDataChange: () => void }) {
  const [events, setEvents] = useState<ElectionEvent[]>([]);
  const [eventTypes, setEventTypes] = useState<{ id: string; name: string }[]>([]);
  const [globalCandidates, setGlobalCandidates] = useState<CandidateData[]>([]);
  const [systemCentersCount, setSystemCentersCount] = useState<number>(0);
  const [allStationsList, setAllStationsList] = useState<any[]>([]);

  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ElectionEvent | null>(null);

  const [form, setForm] = useState({
    name: '',
    type: '',
    date: '',
    status: 'Upcoming' as EventStatus,
    scope: '',
    totalVotingCenters: '0',
    registeredMembers: '0',
    excludedStationCodes: [] as string[],
    description: ''
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Candidates Modal State
  const [showCandidatesModal, setShowCandidatesModal] = useState(false);
  const [managingEvent, setManagingEvent] = useState<ElectionEvent | null>(null);
  const [eventCandidatesList, setEventCandidatesList] = useState<{ candidateId: string; ballotPosition: number }[]>([]);
  const [savingCandidates, setSavingCandidates] = useState(false);

  // Excluded Centers Modal State
  const [showExclusionsModal, setShowExclusionsModal] = useState(false);
  const [exclusionSearch, setExclusionSearch] = useState('');
  const [exclusionRegionFilter, setExclusionRegionFilter] = useState('All');
  const [exclusionConstituencyFilter, setExclusionConstituencyFilter] = useState('All');

  const fetchEvents = async () => {
    try {
      const res = await fetch('/api/setup/events');
      if (res.ok) {
        const data = await res.json();
        setEvents(data);
      }

      const typeRes = await fetch('/api/setup/event-types');
      if (typeRes.ok) {
        const typeData = await typeRes.json();
        setEventTypes(typeData);
        if (typeData.length > 0 && !form.type) {
          setForm(p => ({ ...p, type: typeData[0].name }));
        }
      }

      const candRes = await fetch('/api/setup/candidates');
      if (candRes.ok) {
        const candData = await candRes.json();
        setGlobalCandidates(candData);
      }

      const centersRes = await fetch('/api/setup/centers');
      if (centersRes.ok) {
        const centersData = await centersRes.json();
        if (Array.isArray(centersData)) {
          setAllStationsList(centersData);
          setSystemCentersCount(centersData.length);
        }
      }
    } catch (err) {
      console.error('Error fetching events:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const filtered = events.filter(e =>
    e.name.toLowerCase().includes(search.toLowerCase()) ||
    e.type.toLowerCase().includes(search.toLowerCase())
  );

  // Helper to ensure excludedStationCodes strictly matches totalVotingCenters
  function getEffectiveExclusions(
    totalCenters: number,
    existingExclusions: string[] = [],
    allStations: any[] = allStationsList,
    eventName?: string,
    scope?: string
  ): string[] {
    if (existingExclusions && existingExclusions.length > 0) {
      return existingExclusions;
    }
    const totalInSystem = allStations.length || systemCentersCount;
    if (totalCenters > 0 && totalCenters < totalInSystem) {
      let matchedCodes: string[] = [];
      if (scope === 'CONSTITUENCY' || eventName) {
        const q = (eventName || '').toLowerCase();
        const matched = allStations.filter(s =>
          s.constituencyName && q.includes(s.constituencyName.toLowerCase())
        );
        if (matched.length > 0) {
          matchedCodes = matched.map(s => s.code);
        }
      }

      if (matchedCodes.length < totalCenters) {
        for (const s of allStations) {
          if (!matchedCodes.includes(s.code)) {
            matchedCodes.push(s.code);
            if (matchedCodes.length >= totalCenters) break;
          }
        }
      } else if (matchedCodes.length > totalCenters) {
        matchedCodes = matchedCodes.slice(0, totalCenters);
      }

      const matchedSet = new Set(matchedCodes);
      return allStations.filter(s => !matchedSet.has(s.code)).map(s => s.code);
    }
    return [];
  }

  function openAdd() {
    setEditing(null);
    setForm({
      name: '',
      type: eventTypes.length > 0 ? eventTypes[0].name : '',
      date: '',
      status: 'Upcoming',
      scope: 'NATIONAL',
      totalVotingCenters: systemCentersCount > 0 ? String(systemCentersCount) : '0',
      registeredMembers: '0',
      excludedStationCodes: [],
      description: ''
    });
    setExclusionRegionFilter('All');
    setExclusionConstituencyFilter('All');
    setShowModal(true);
  }

  function openEdit(e: ElectionEvent) {
    setEditing(e);
    const eventCenters = e.totalCenters > 0 ? e.totalCenters : systemCentersCount;
    const resolvedExclusions = getEffectiveExclusions(
      eventCenters,
      e.excludedStationCodes || [],
      allStationsList,
      e.name,
      e.scope
    );
    const finalActiveCenters = Math.max(0, systemCentersCount - resolvedExclusions.length);
    setForm({
      name: e.name,
      type: e.type,
      date: e.date,
      status: e.status,
      scope: e.scope || '',
      totalVotingCenters: String(finalActiveCenters > 0 ? finalActiveCenters : eventCenters),
      registeredMembers: String(e.registeredMembers ?? 0),
      excludedStationCodes: resolvedExclusions,
      description: e.description || ''
    });
    setExclusionRegionFilter('All');
    setExclusionConstituencyFilter('All');
    setShowModal(true);
  }

  function openExclusionsFromCard(ev: ElectionEvent) {
    setEditing(ev);
    const eventCenters = ev.totalCenters > 0 ? ev.totalCenters : systemCentersCount;
    const resolvedExclusions = getEffectiveExclusions(
      eventCenters,
      ev.excludedStationCodes || [],
      allStationsList,
      ev.name,
      ev.scope
    );
    const finalActiveCenters = Math.max(0, systemCentersCount - resolvedExclusions.length);
    setForm({
      name: ev.name,
      type: ev.type,
      date: ev.date,
      status: ev.status,
      scope: ev.scope || '',
      totalVotingCenters: String(finalActiveCenters > 0 ? finalActiveCenters : eventCenters),
      registeredMembers: String(ev.registeredMembers ?? 0),
      excludedStationCodes: resolvedExclusions,
      description: ev.description || ''
    });
    setExclusionRegionFilter('All');
    setExclusionConstituencyFilter('All');
    setShowExclusionsModal(true);
  }

  function toggleStationExclusion(stationCode: string) {
    const isCurrentlyExcluded = form.excludedStationCodes.includes(stationCode);
    let updatedExclusions: string[];
    if (isCurrentlyExcluded) {
      updatedExclusions = form.excludedStationCodes.filter(c => c !== stationCode);
    } else {
      updatedExclusions = [...form.excludedStationCodes, stationCode];
    }
    const newActiveCount = Math.max(0, systemCentersCount - updatedExclusions.length);
    setForm(p => ({
      ...p,
      excludedStationCodes: updatedExclusions,
      totalVotingCenters: String(newActiveCount)
    }));
  }

  function excludeAllFilteredStations(stationsToExclude: any[]) {
    const codesToExclude = stationsToExclude.map(s => s.code);
    const set = new Set([...form.excludedStationCodes, ...codesToExclude]);
    const updated = Array.from(set);
    const newActiveCount = Math.max(0, systemCentersCount - updated.length);
    setForm(p => ({
      ...p,
      excludedStationCodes: updated,
      totalVotingCenters: String(newActiveCount)
    }));
  }

  function includeAllFilteredStations(stationsToInclude: any[]) {
    const codesToInclude = new Set(stationsToInclude.map(s => s.code));
    const updated = form.excludedStationCodes.filter(c => !codesToInclude.has(c));
    const newActiveCount = Math.max(0, systemCentersCount - updated.length);
    setForm(p => ({
      ...p,
      excludedStationCodes: updated,
      totalVotingCenters: String(newActiveCount)
    }));
  }

  function isolateOnlyFilteredStations(stationsToKeep: any[]) {
    const codesToKeep = new Set(stationsToKeep.map(s => s.code));
    const allCodes = allStationsList.map(s => s.code);
    const newExclusions = allCodes.filter(c => !codesToKeep.has(c));
    const newActiveCount = stationsToKeep.length;
    setForm(p => ({
      ...p,
      excludedStationCodes: newExclusions,
      totalVotingCenters: String(newActiveCount)
    }));
  }

  function includeAllSystemStations() {
    setForm(p => ({
      ...p,
      excludedStationCodes: [],
      totalVotingCenters: String(systemCentersCount)
    }));
  }

  async function handleApplyExclusions() {
    const activeCount = Math.max(0, systemCentersCount - form.excludedStationCodes.length);
    setForm(p => ({
      ...p,
      totalVotingCenters: String(activeCount)
    }));

    if (editing && !showModal) {
      // Opened directly from Event Card -> save exclusions immediately to database
      setSaving(true);
      try {
        const body = {
          id: editing.id,
          name: editing.name,
          type: editing.type,
          date: editing.date,
          status: editing.status,
          scope: editing.scope,
          totalVotingCenters: activeCount,
          totalCenters: activeCount,
          registeredMembers: editing.registeredMembers,
          excludedStationCodes: form.excludedStationCodes,
          description: editing.description
        };

        const res = await fetch('/api/setup/events', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });

        if (res.ok) {
          await fetchEvents();
          onDataChange();
          window.dispatchEvent(new CustomEvent('election-event-changed'));
          setShowExclusionsModal(false);
        } else {
          const err = await res.json();
          alert(err.error || 'Failed to update event exclusions');
        }
      } catch (err) {
        console.error(err);
        alert('Network or server error while updating event exclusions');
      } finally {
        setSaving(false);
      }
    } else {
      // Opened from inside Create/Edit modal -> update form state and close modal
      setShowExclusionsModal(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const method = editing ? 'PUT' : 'POST';
      const parsedCenters = parseInt(form.totalVotingCenters, 10) || 0;
      const parsedRegMembers = parseInt(form.registeredMembers, 10) || 0;

      if (systemCentersCount > 0 && parsedCenters > systemCentersCount) {
        alert(`Total voting centers (${parsedCenters}) cannot exceed total stations in system (${systemCentersCount})`);
        setSaving(false);
        return;
      }

      const body = {
        ...(editing ? { id: editing.id } : {}),
        ...form,
        totalVotingCenters: parsedCenters,
        totalCenters: parsedCenters,
        registeredMembers: parsedRegMembers,
        excludedStationCodes: form.excludedStationCodes
      };

      const res = await fetch('/api/setup/events', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (res.ok) {
        await fetchEvents();
        onDataChange();
        window.dispatchEvent(new CustomEvent('election-event-changed'));
        setShowModal(false);
        setShowExclusionsModal(false);
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to save event');
      }
    } catch (err) {
      console.error(err);
      alert('Network or server error while saving election event');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this event? All associated pink sheets will be lost.')) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/setup/events?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchEvents();
        onDataChange();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function toggleActive(id: string) {
    setLoading(true);
    try {
      const target = events.find(e => e.id === id);
      const res = await fetch('/api/setup/events', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, isActive: !target?.isActive })
      });
      if (res.ok) {
        await fetchEvents();
        onDataChange();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  function openManageCandidates(ev: ElectionEvent) {
    setManagingEvent(ev);
    setEventCandidatesList(ev.candidates.map(c => ({ candidateId: c.id, ballotPosition: c.ballotPosition })));
    setShowCandidatesModal(true);
  }

  async function saveEventCandidates() {
    if (!managingEvent) return;
    setSavingCandidates(true);
    try {
      const res = await fetch('/api/setup/events/candidates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: managingEvent.id,
          candidateLinks: eventCandidatesList
        })
      });
      if (res.ok) {
        await fetchEvents();
        onDataChange();
        setShowCandidatesModal(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingCandidates(false);
    }
  }

  // Filtered stations for Exclusions Modal
  const uniqueRegions = Array.from(new Set(allStationsList.map(s => s.regionName).filter(Boolean)));
  const uniqueConstituencies = Array.from(
    new Set(
      allStationsList
        .filter(s => exclusionRegionFilter === 'All' || s.regionName === exclusionRegionFilter)
        .map(s => s.constituencyName)
        .filter(Boolean)
    )
  );

  const filteredExclusionStations = allStationsList.filter(s => {
    const q = exclusionSearch.toLowerCase();
    const matchQ = !q || s.name.toLowerCase().includes(q) ||
      s.code.toLowerCase().includes(q) ||
      (s.constituencyName && s.constituencyName.toLowerCase().includes(q)) ||
      (s.regionName && s.regionName.toLowerCase().includes(q));
    const matchReg = exclusionRegionFilter === 'All' || s.regionName === exclusionRegionFilter;
    const matchConst = exclusionConstituencyFilter === 'All' || s.constituencyName === exclusionConstituencyFilter;
    return matchQ && matchReg && matchConst;
  });

  // Unified synchronized count calculation
  const parsedCentersValue = Math.min(Math.max(0, parseInt(form.totalVotingCenters, 10) || 0), systemCentersCount || 9999);
  const activeParticipatingCenters = form.excludedStationCodes.length > 0
    ? Math.max(0, systemCentersCount - form.excludedStationCodes.length)
    : (parsedCentersValue > 0 ? parsedCentersValue : systemCentersCount);
  const activeExcludedCenters = Math.max(0, systemCentersCount - activeParticipatingCenters);
  const isCentersOverLimit = systemCentersCount > 0 && (parseInt(form.totalVotingCenters, 10) || 0) > systemCentersCount;

  return (
    <div>
      {/* Event Create / Edit Modal */}
      {showModal && (
        <Modal title={editing ? 'Edit Election Event' : 'Create New Event'} onClose={() => setShowModal(false)}>
          <div className="space-y-3.5 max-h-[65vh] overflow-y-auto pr-1">
            <FormField label="Event Name" required>
              <input className={inputCls} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. General Election 2028" />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Event Type" required>
                <select className={selectCls} value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
                  {eventTypes.length > 0 ? (
                    eventTypes.map(t => <option key={t.id} value={t.name}>{t.name}</option>)
                  ) : (
                    <option value="">No configured event types</option>
                  )}
                </select>
              </FormField>
              <FormField label="Status">
                <select className={selectCls} value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value as EventStatus }))}>
                  {(['Upcoming', 'Active', 'Completed', 'Archived'] as EventStatus[]).map(s => <option key={s}>{s}</option>)}
                </select>
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Election Date" required>
                <input type="date" className={inputCls} value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} />
              </FormField>
              <FormField label="Scope Tier">
                <select className={selectCls} value={form.scope} onChange={e => setForm(p => ({ ...p, scope: e.target.value }))}>
                  <option value="">No assigned scope</option>
                  {['NATIONAL', 'REGIONAL', 'CONSTITUENCY', 'BRANCH'].map(s => <option key={s}>{s}</option>)}
                </select>
              </FormField>
            </div>

            {/* Total Voting Centers & Center Exclusions */}
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Total Voting Centers" required>
                <div className="space-y-1">
                  <input
                    type="number"
                    className={`${inputCls} ${isCentersOverLimit ? 'border-red-400 focus:ring-red-300' : ''}`}
                    value={form.totalVotingCenters}
                    onChange={e => {
                      const val = e.target.value;
                      const num = parseInt(val, 10);
                      if (!isNaN(num) && num >= 0 && num <= systemCentersCount) {
                        const newExclusions = getEffectiveExclusions(num, [], allStationsList, form.name, form.scope);
                        setForm(p => ({
                          ...p,
                          totalVotingCenters: val,
                          excludedStationCodes: newExclusions
                        }));
                      } else {
                        setForm(p => ({ ...p, totalVotingCenters: val }));
                      }
                    }}
                    placeholder="0"
                    min="0"
                    max={systemCentersCount || undefined}
                  />
                  {systemCentersCount > 0 && (
                    <button
                      type="button"
                      onClick={includeAllSystemStations}
                      className="text-[10px] text-indigo-600 hover:text-indigo-800 font-bold bg-indigo-50 hover:bg-indigo-100/80 px-2 py-0.5 rounded border border-indigo-200/60 transition-colors cursor-pointer block text-left"
                    >
                      Use All System Stations ({systemCentersCount.toLocaleString()})
                    </button>
                  )}
                </div>
              </FormField>
              <FormField label="Registered Members / Voters" required>
                <input
                  type="number"
                  className={inputCls}
                  value={form.registeredMembers}
                  onChange={e => setForm(p => ({ ...p, registeredMembers: e.target.value }))}
                  placeholder="0"
                  min="0"
                />
              </FormField>
            </div>

            {/* Over-Limit Warning */}
            {isCentersOverLimit && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-[11px] font-bold flex items-center gap-2">
                <AlertTriangle size={14} className="text-red-500 shrink-0" />
                <span>Limit Exceeded: Total voting centers ({form.totalVotingCenters}) cannot exceed the total stations in the system ({systemCentersCount}).</span>
              </div>
            )}

            {/* Station Selection / Exclusions Card */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-slate-800">
                    {activeParticipatingCenters} Participating Centers
                  </span>
                  {activeExcludedCenters > 0 && (
                    <span className="text-[9px] font-extrabold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200">
                      {activeExcludedCenters} Excluded
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Total in system: <strong>{systemCentersCount}</strong> · Manage specific participating stations
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExclusionsModal(true)}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-extrabold text-[11px] rounded-lg shadow-sm transition-colors cursor-pointer shrink-0 flex items-center gap-1.5"
              >
                <Sliders size={12} /> Select / Exclude Centers
              </button>
            </div>

            <FormField label="Event Description">
              <textarea className={inputCls + ' h-16 resize-none'} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Details or notes about the election event..." />
            </FormField>
          </div>
          <div className="flex gap-2 pt-4 border-t border-slate-100 mt-4">
            <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[12px] rounded-lg hover:bg-slate-200 transition-colors border-0 cursor-pointer">Cancel</button>
            <button
              onClick={handleSave}
              disabled={saving || !form.name || !form.date || isCentersOverLimit}
              className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-750 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 border-0 cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  {editing ? 'Saving...' : 'Creating...'}
                </>
              ) : (
                <>
                  <Save size={13} />
                  {editing ? 'Save Changes' : 'Create Event'}
                </>
              )}
            </button>
          </div>
        </Modal>
      )}

      {/* Select / Exclude Centers Modal */}
      {showExclusionsModal && (
        <Modal title={`Participating Polling Centers — ${form.name || 'Event Configuration'}`} onClose={() => setShowExclusionsModal(false)}>
          <div className="space-y-3.5 max-h-[65vh] overflow-y-auto pr-1">
            {/* Status Summary Banner */}
            <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-center">
              <div className="p-1.5 bg-white border border-slate-100 rounded-lg">
                <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">System Total</span>
                <span className="text-sm font-black text-slate-800">{allStationsList.length || systemCentersCount}</span>
              </div>
              <div className="p-1.5 bg-emerald-50 border border-emerald-100 rounded-lg">
                <span className="text-[9px] font-extrabold text-emerald-700 uppercase tracking-wider block">Participating</span>
                <span className="text-sm font-black text-emerald-800">{activeParticipatingCenters}</span>
              </div>
              <div className="p-1.5 bg-amber-50 border border-amber-100 rounded-lg">
                <span className="text-[9px] font-extrabold text-amber-700 uppercase tracking-wider block">Excluded</span>
                <span className="text-sm font-black text-amber-800">{activeExcludedCenters}</span>
              </div>
            </div>

            {/* Filter and Search Controls */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 min-w-[150px]">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={exclusionSearch}
                  onChange={e => setExclusionSearch(e.target.value)}
                  placeholder="Search center name, code, constituency..."
                  className="w-full pl-7 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
                />
              </div>
              <select
                value={exclusionRegionFilter}
                onChange={e => {
                  setExclusionRegionFilter(e.target.value);
                  setExclusionConstituencyFilter('All');
                }}
                className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-700 focus:outline-none cursor-pointer"
              >
                <option value="All">All Regions ({allStationsList.length})</option>
                {uniqueRegions.map(reg => (
                  <option key={reg} value={reg}>{reg}</option>
                ))}
              </select>
              <select
                value={exclusionConstituencyFilter}
                onChange={e => setExclusionConstituencyFilter(e.target.value)}
                className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-700 focus:outline-none cursor-pointer max-w-[160px] truncate"
              >
                <option value="All">All Constituencies ({uniqueConstituencies.length})</option>
                {uniqueConstituencies.map(con => (
                  <option key={con} value={con}>{con}</option>
                ))}
              </select>
            </div>

            {/* Bulk Action Buttons */}
            <div className="flex items-center justify-between gap-2 p-2 bg-slate-100/70 rounded-xl text-[10px] flex-wrap">
              <span className="text-slate-500 font-bold">
                Showing {filteredExclusionStations.length} of {allStationsList.length} stations
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {filteredExclusionStations.length > 0 && filteredExclusionStations.length < allStationsList.length && (
                  <button
                    type="button"
                    onClick={() => isolateOnlyFilteredStations(filteredExclusionStations)}
                    title="Keep ONLY these filtered stations and exclude all other stations in system"
                    className="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded transition-colors cursor-pointer"
                  >
                    Include Only Filtered ({filteredExclusionStations.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={includeAllSystemStations}
                  className="px-2 py-0.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-extrabold rounded transition-colors cursor-pointer"
                >
                  Include All ({allStationsList.length})
                </button>
                <button
                  type="button"
                  onClick={() => includeAllFilteredStations(filteredExclusionStations)}
                  className="px-2 py-0.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold rounded transition-colors cursor-pointer"
                >
                  Include Filtered
                </button>
                <button
                  type="button"
                  onClick={() => excludeAllFilteredStations(filteredExclusionStations)}
                  className="px-2 py-0.5 bg-white hover:bg-amber-50 text-amber-700 border border-amber-200 font-extrabold rounded transition-colors cursor-pointer"
                >
                  Exclude Filtered
                </button>
              </div>
            </div>

            {/* Stations List */}
            <div className="space-y-1.5 max-h-72 overflow-y-auto divide-y divide-slate-100">
              {filteredExclusionStations.length > 0 ? (
                filteredExclusionStations.map(station => {
                  const isExcluded = form.excludedStationCodes.includes(station.code);
                  return (
                    <div
                      key={station.id || station.code}
                      onClick={() => toggleStationExclusion(station.code)}
                      className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${isExcluded
                          ? 'bg-amber-50/60 border-amber-200/80 text-amber-950'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                        }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`font-mono text-[9px] font-black px-1.5 py-0.2 rounded ${isExcluded ? 'bg-amber-200 text-amber-900' : 'bg-slate-900 text-white'
                            }`}>
                            {station.code}
                          </span>
                          <p className="text-xs font-bold truncate">{station.name}</p>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {station.constituencyName} · {station.regionName} · Voters: <strong>{station.registeredVoters?.toLocaleString() || 0}</strong>
                        </p>
                      </div>
                      <div className="shrink-0 flex items-center gap-2">
                        <span className={`text-[9px] font-black px-2 py-0.5 rounded border ${isExcluded
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}>
                          {isExcluded ? 'EXCLUDED' : 'PARTICIPATING'}
                        </span>
                        <input
                          type="checkbox"
                          checked={!isExcluded}
                          onChange={() => { }}
                          className="w-4 h-4 text-emerald-600 rounded cursor-pointer"
                        />
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-center py-6 text-slate-400 text-xs italic">No polling stations match the filter.</p>
              )}
            </div>
          </div>

          <div className="flex gap-2 pt-4 border-t border-slate-100 mt-4">
            <button
              type="button"
              onClick={handleApplyExclusions}
              className="w-full py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-800 transition-colors border-0 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Check size={14} /> Apply Center Participation Settings ({activeParticipatingCenters} Stations)
            </button>
          </div>
        </Modal>
      )}

      {showCandidatesModal && managingEvent && (
        <Modal title={`Manage Candidates — ${managingEvent.name}`} onClose={() => setShowCandidatesModal(false)}>
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
            <div>
              <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-2">Contesting Candidates</p>
              {eventCandidatesList.length > 0 ? (
                <div className="space-y-2">
                  {eventCandidatesList.map(item => {
                    const cand = globalCandidates.find(c => c.id === item.candidateId);
                    return (
                      <div key={item.candidateId} className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-100 rounded-lg">
                        <div className="flex items-center gap-2">
                          {cand?.photoUrl ? (
                            <img src={cand.photoUrl} alt={cand.name} className="w-6 h-6 rounded-full object-cover border border-slate-200" />
                          ) : (
                            <span className="w-6 h-6 rounded-full flex items-center justify-center text-white font-bold text-[9px]" style={{ backgroundColor: cand?.colorHex || '#94a3b8' }}>
                              {cand?.shortName.slice(0, 2).toUpperCase() || 'C'}
                            </span>
                          )}
                          <div>
                            <p className="text-[11px] font-bold text-slate-700">{cand?.name || 'Unknown Candidate'}</p>
                            <p className="text-[9px] text-slate-400 font-mono">{cand?.code}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            <span className="text-[9px] text-slate-400">Ballot #</span>
                            <input
                              type="number"
                              className={inputCls + ' w-12 py-0.5 text-center'}
                              value={item.ballotPosition}
                              onChange={e => {
                                const pos = parseInt(e.target.value) || 1;
                                setEventCandidatesList(eventCandidatesList.map(l => l.candidateId === item.candidateId ? { ...l, ballotPosition: pos } : l));
                              }}
                              min="1"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setEventCandidatesList(eventCandidatesList.filter(l => l.candidateId !== item.candidateId))}
                            className="p-1 text-red-500 hover:bg-red-50 rounded border-0 cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 italic">No candidates linked to this event yet.</p>
              )}
            </div>

            <div>
              <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-2">Assign Registered Candidates</p>
              {globalCandidates.filter(c => !eventCandidatesList.some(el => el.candidateId === c.id)).length > 0 ? (
                <div className="space-y-1.5 border border-slate-100 p-3 bg-slate-50/30 rounded-xl max-h-36 overflow-y-auto">
                  {globalCandidates
                    .filter(c => !eventCandidatesList.some(el => el.candidateId === c.id))
                    .map(cand => (
                      <label key={cand.id} className="flex items-center gap-2 text-[11px] font-bold text-slate-700 py-1 hover:bg-slate-50 px-1 rounded cursor-pointer">
                        <input
                          type="checkbox"
                          className="cursor-pointer"
                          onChange={e => {
                            if (e.target.checked) {
                              setEventCandidatesList([...eventCandidatesList, { candidateId: cand.id, ballotPosition: eventCandidatesList.length + 1 }]);
                            }
                          }}
                        />
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cand.colorHex }} />
                        <span>{cand.name} ({cand.code})</span>
                      </label>
                    ))
                  }
                </div>
              ) : (
                <p className="text-[10px] text-slate-400 italic">All registered candidates are already contesting in this event.</p>
              )}
            </div>
          </div>
          <div className="flex gap-2 pt-4 border-t border-slate-100 mt-4">
            <button onClick={() => setShowCandidatesModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[12px] rounded-lg border-0 cursor-pointer">Cancel</button>
            <button onClick={saveEventCandidates} disabled={savingCandidates} className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-750 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 border-0 cursor-pointer">
              {savingCandidates ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Saving Changes
                </>
              ) : (
                <>
                  <Save size={13} /> Save Candidate Links
                </>
              )}
            </button>
          </div>
        </Modal>
      )}

      <SectionHeader
        title="Election Events"
        subtitle={`${events.length} events configured · ${events.filter(e => e.isActive).length} active`}
        onAdd={openAdd}
        addLabel="New Event"
      />
      <SearchBar value={search} onChange={setSearch} placeholder="Search events..." />

      {loading ? (
        <div className="flex justify-center items-center py-10 text-slate-400 text-xs gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading Election Events...
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(ev => (
            <div key={ev.id} className={`bg-white border rounded-xl p-4 shadow-sm transition-all ${ev.isActive ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-slate-100'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-extrabold text-slate-800 truncate">{ev.name}</p>
                    {ev.isActive && (
                      <span className="flex items-center gap-1 text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                        <Activity size={8} /> LIVE
                      </span>
                    )}
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${eventStatusStyle[ev.status]}`}>{ev.status}</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5">{ev.type} · {ev.date}</p>

                  {ev.candidates && ev.candidates.length > 0 && (
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wide">Candidates:</span>
                      {ev.candidates.map(c => (
                        <span key={c.id} className="text-[9px] font-bold px-1.5 py-0.5 bg-slate-50 border border-slate-100 text-slate-600 rounded flex items-center gap-1">
                          <CandidateAvatar candidate={c} size="xs" />
                          #{c.ballotPosition} {c.shortName}
                        </span>
                      ))}
                    </div>
                  )}

                  {ev.description && <p className="text-[10px] text-slate-500 mt-1 italic line-clamp-1">{ev.description}</p>}
                  <div className="flex items-center gap-4 mt-2.5 flex-wrap">
                    {[
                      ...(ev.scope ? [{ label: 'Scope', value: ev.scope }] : []),
                      { label: 'Participating Centers', value: ev.totalCenters.toLocaleString() },
                      ...(ev.excludedCount && ev.excludedCount > 0 ? [{ label: 'Excluded Stations', value: ev.excludedCount }] : []),
                      { label: 'Registered Voters', value: ev.registeredMembers.toLocaleString() },
                      { label: 'Candidates', value: ev.totalCandidates },
                      { label: 'Regions', value: ev.totalRegions },
                    ].map(({ label, value }) => (
                      <div key={label} className="text-left">
                        <p className="text-[11px] font-extrabold text-slate-700">{value}</p>
                        <p className="text-[9px] text-slate-400">{label}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => toggleActive(ev.id)}
                    title={ev.isActive ? 'Deactivate' : 'Set as Active'}
                    className={`p-1.5 rounded-lg border text-[10px] font-bold transition-all cursor-pointer ${ev.isActive ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200'
                      }`}
                  >
                    {ev.isActive ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                  </button>
                  <button onClick={() => openExclusionsFromCard(ev)} title="Select / Exclude Participating Centers" className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 transition-all cursor-pointer">
                    <Sliders size={13} />
                  </button>
                  <button onClick={() => openManageCandidates(ev)} title="Manage Candidates" className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-all cursor-pointer">
                    <Users size={13} />
                  </button>
                  <button onClick={() => openEdit(ev)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition-all cursor-pointer">
                    <Pencil size={13} />
                  </button>
                  <button onClick={() => handleDelete(ev.id)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-all cursor-pointer">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Tab: Event Types
function EventTypesTab({ onDataChange }: { onDataChange: () => void }) {
  const [types, setTypes] = useState<EventTypeData[]>([]);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<EventTypeData | null>(null);
  const [form, setForm] = useState({ name: '', description: '', badgeStyle: PREMIUM_BADGE_STYLES[0].value, scopeLevel: 'NATIONAL' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchTypes = async () => {
    try {
      const res = await fetch('/api/setup/event-types');
      if (res.ok) {
        const data = await res.json();
        setTypes(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTypes();
  }, []);

  const filtered = types.filter(t =>
    t.name.toLowerCase().includes(search.toLowerCase()) ||
    t.code.toLowerCase().includes(search.toLowerCase())
  );

  function openAdd() {
    setEditing(null);
    setForm({ name: '', description: '', badgeStyle: PREMIUM_BADGE_STYLES[0].value, scopeLevel: 'NATIONAL' });
    setErrorMsg('');
    setShowModal(true);
  }

  function openEdit(t: EventTypeData) {
    setEditing(t);
    setForm({ name: t.name, description: t.description, badgeStyle: t.badgeStyle, scopeLevel: t.scopeLevel });
    setErrorMsg('');
    setShowModal(true);
  }

  async function handleSave() {
    setSaving(true);
    setErrorMsg('');
    try {
      const method = editing ? 'PUT' : 'POST';
      const body = editing ? { id: editing.id, ...form } : form;
      const res = await fetch('/api/setup/event-types', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (res.ok) {
        await fetchTypes();
        onDataChange();
        setShowModal(false);
      } else {
        const errData = await res.json();
        setErrorMsg(errData.error || 'Failed to save event type');
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Internal server error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this event type? This cannot be undone.')) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/setup/event-types?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchTypes();
        onDataChange();
      } else {
        const errData = await res.json();
        alert(errData.error || 'Failed to delete event type');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {showModal && (
        <Modal title={editing ? 'Edit Event Type' : 'Configure Event Type'} onClose={() => setShowModal(false)}>
          <div className="space-y-4">
            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-[11px] font-bold flex items-center gap-1.5">
                <AlertTriangle size={13} /> {errorMsg}
              </div>
            )}
            <FormField label="Event Type Name" required>
              <input className={inputCls} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Presidential Primary" />
            </FormField>
            <FormField label="Description">
              <textarea className={inputCls + ' h-16 resize-none'} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Provide details on the target scope & rules" />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Scope Tier Suggestion" required>
                <select className={selectCls} value={form.scopeLevel} onChange={e => setForm(p => ({ ...p, scopeLevel: e.target.value }))}>
                  {['NATIONAL', 'REGIONAL', 'CONSTITUENCY', 'BRANCH'].map(s => <option key={s}>{s}</option>)}
                </select>
              </FormField>
              <FormField label="Badge Color Style" required>
                <select className={selectCls} value={form.badgeStyle} onChange={e => setForm(p => ({ ...p, badgeStyle: e.target.value }))}>
                  {PREMIUM_BADGE_STYLES.map(b => <option key={b.value} value={b.value}>{b.name}</option>)}
                </select>
              </FormField>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
              <div>
                <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest">Badge Preview</p>
                <p className="text-[11px] text-slate-600 font-bold mt-0.5">{form.name || 'Event Type'}</p>
              </div>
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${form.badgeStyle}`}>
                {form.scopeLevel}
              </span>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[12px] rounded-lg hover:bg-slate-200 transition-colors border-0 cursor-pointer">Cancel</button>
              <button onClick={handleSave} disabled={saving || !form.name} className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 border-0 cursor-pointer">
                {saving ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    {editing ? 'Saving...' : 'Creating...'}
                  </>
                ) : (
                  <>
                    <Save size={13} />
                    {editing ? 'Save Changes' : 'Create Event Type'}
                  </>
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}

      <SectionHeader
        title="Election Event Types"
        subtitle={`${types.length} event categories configured in database`}
        onAdd={openAdd}
        addLabel="New Type"
      />
      <SearchBar value={search} onChange={setSearch} placeholder="Search event types..." />

      {loading ? (
        <div className="flex justify-center items-center py-10 text-slate-400 text-xs gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading Event Types...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map(t => (
            <div key={t.id} className="bg-white border border-slate-100 rounded-xl shadow-sm p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full border ${t.badgeStyle}`}>
                      {t.scopeLevel}
                    </span>
                    <p className="text-sm font-extrabold text-slate-800 mt-1.5">{t.name}</p>
                    <p className="text-[9px] text-slate-400 font-mono mt-0.5">Code: {t.code}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => openEdit(t)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition-all cursor-pointer">
                      <Pencil size={12} />
                    </button>
                    <button onClick={() => handleDelete(t.id)} disabled={t.eventsCount > 0} title={t.eventsCount > 0 ? "Cannot delete: associated events exist" : "Delete"} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{t.description || 'No description provided.'}</p>
              </div>
              <div className="mt-4 pt-2.5 border-t border-slate-50 flex items-center justify-between text-[10px] text-slate-400">
                <span>Associated Events</span>
                <span className="font-extrabold text-slate-700">{t.eventsCount}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Tab: Candidates
function CandidatesTab({ onDataChange }: { onDataChange: () => void }) {
  const [candidates, setCandidates] = useState<CandidateData[]>([]);
  const [events, setEvents] = useState<{ id: string; name: string }[]>([]);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<CandidateData | null>(null);
  const [form, setForm] = useState({ name: '', shortName: '', code: '', currentRole: '', colorHex: '#10b981', photoUrl: '' });

  // Deferred file upload state (0 network requests on file select!)
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');

  const [eventLinks, setEventLinks] = useState<{ eventId: string; ballotPosition: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchCandidates = async () => {
    try {
      const res = await fetch('/api/setup/candidates');
      if (res.ok) {
        const data = await res.json();
        setCandidates(data);
      }
      const evRes = await fetch('/api/setup/events');
      if (evRes.ok) {
        const evData = await evRes.json();
        setEvents(evData);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCandidates();
  }, []);

  const filtered = candidates.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.code.toLowerCase().includes(search.toLowerCase())
  );

  function openAdd() {
    setEditing(null);
    setForm({ name: '', shortName: '', code: '', currentRole: '', colorHex: '#10b981', photoUrl: '' });
    setSelectedFile(null);
    setPreviewUrl('');
    setEventLinks([]);
    setErrorMsg('');
    setShowModal(true);
  }

  function openEdit(c: CandidateData) {
    setEditing(c);
    setForm({ name: c.name, shortName: c.shortName, code: c.code, currentRole: c.currentRole, colorHex: c.colorHex, photoUrl: c.photoUrl });
    setSelectedFile(null);
    setPreviewUrl(c.photoUrl || '');
    setEventLinks(c.events.map(e => ({ eventId: e.eventId, ballotPosition: e.ballotPosition })));
    setErrorMsg('');
    setShowModal(true);
  }

  // Handle local file selection with 10MB client-side validation
  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Selected image file is too large (max 10MB). Please select a compressed image.');
      e.target.value = '';
      setSelectedFile(null);
      return;
    }

    setErrorMsg('');
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSave() {
    setSaving(true);
    setErrorMsg('');
    try {
      let finalPhotoUrl = form.photoUrl;

      // Perform deferred file upload ONLY when user clicks Create Candidate / Save Changes
      if (selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('folder', 'candidates');
        const uploadRes = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });

        if (uploadRes.ok) {
          const uploadJson = await uploadRes.json();
          finalPhotoUrl = uploadJson.url;
        } else {
          const errJson = await uploadRes.json();
          setErrorMsg(errJson.error || 'Failed to upload candidate image');
          setSaving(false);
          return;
        }
      }

      const method = editing ? 'PUT' : 'POST';
      const body = editing
        ? { id: editing.id, ...form, photoUrl: finalPhotoUrl, eventLinks }
        : { ...form, photoUrl: finalPhotoUrl, eventLinks };

      const res = await fetch('/api/setup/candidates', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (res.ok) {
        await fetchCandidates();
        onDataChange();
        setShowModal(false);
      } else {
        const errData = await res.json();
        setErrorMsg(errData.error || 'Failed to save candidate');
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Internal server error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this candidate?')) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/setup/candidates?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchCandidates();
        onDataChange();
      } else {
        const errData = await res.json();
        alert(errData.error || 'Failed to delete candidate');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {showModal && (
        <Modal title={editing ? `Edit Candidate — ${editing.name}` : 'Create Candidate Record'} onClose={() => setShowModal(false)}>
          <div className="space-y-3.5 max-h-[65vh] overflow-y-auto pr-1">
            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-[11px] font-bold flex items-center gap-1.5">
                <AlertTriangle size={13} /> {errorMsg}
              </div>
            )}
            <FormField label="Full Name" required>
              <input className={inputCls} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. John Dramani Mahama" />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Ballot Short Name" required>
                <input className={inputCls} value={form.shortName} onChange={e => setForm(p => ({ ...p, shortName: e.target.value }))} placeholder="e.g. Mahama" />
              </FormField>
              <FormField label="Abbreviation Code" required>
                <input className={inputCls} value={form.code} onChange={e => setForm(p => ({ ...p, code: e.target.value }))} placeholder="e.g. JDM" maxLength={5} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Current Role / Title">
                <input className={inputCls} value={form.currentRole} onChange={e => setForm(p => ({ ...p, currentRole: e.target.value }))} placeholder="e.g. Presidential Candidate" />
              </FormField>
              <FormField label="Theme/Badge Color">
                <div className="flex gap-2">
                  <input type="color" className="w-10 h-8 p-0 border border-slate-200 rounded cursor-pointer bg-transparent" value={form.colorHex} onChange={e => setForm(p => ({ ...p, colorHex: e.target.value }))} />
                  <input className={inputCls + ' flex-1'} value={form.colorHex} onChange={e => setForm(p => ({ ...p, colorHex: e.target.value }))} placeholder="#10b981" />
                </div>
              </FormField>
            </div>

            {/* Candidate Photo Selector with Deferred Upload */}
            <FormField label="Candidate Photo">
              <div className="flex items-center gap-3 border border-slate-200 p-2.5 rounded-xl bg-slate-50/50">
                {previewUrl ? (
                  <img src={previewUrl} alt="Candidate Preview" className="w-12 h-12 rounded-full object-cover border border-slate-300 shadow-sm shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-slate-200 border border-slate-300 flex items-center justify-center text-slate-400 text-[10px] font-extrabold shrink-0">
                    NO PHOTO
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelect}
                    className="w-full text-[11px] text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
                  />
                  {selectedFile && (
                    <p className="text-[10px] text-emerald-600 font-bold mt-1 truncate">
                      Selected: {selectedFile.name} (Uploads when saved)
                    </p>
                  )}
                </div>
              </div>
            </FormField>

            <FormField label="Contesting In Elections (Check all that apply)">
              <div className="space-y-2 border border-slate-100 p-3 bg-slate-50/50 rounded-xl max-h-40 overflow-y-auto">
                {events.length > 0 ? (
                  events.map(ev => {
                    const isLinked = eventLinks.some(l => l.eventId === ev.id);
                    const link = eventLinks.find(l => l.eventId === ev.id);
                    const position = link ? link.ballotPosition : 1;

                    return (
                      <div key={ev.id} className="flex gap-2 items-center justify-between py-1 border-b border-slate-100/60 last:border-0">
                        <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            className="cursor-pointer"
                            checked={isLinked}
                            onChange={e => {
                              if (e.target.checked) {
                                setEventLinks([...eventLinks, { eventId: ev.id, ballotPosition: eventLinks.length + 1 }]);
                              } else {
                                setEventLinks(eventLinks.filter(l => l.eventId !== ev.id));
                              }
                            }}
                          />
                          <span className="truncate">{ev.name}</span>
                        </label>
                        {isLinked && (
                          <div className="flex items-center gap-1">
                            <span className="text-[9px] text-slate-400">Ballot #</span>
                            <input
                              type="number"
                              className={inputCls + ' w-14 py-0.5 text-center'}
                              value={position}
                              onChange={e => {
                                const pos = parseInt(e.target.value) || 1;
                                setEventLinks(eventLinks.map(l => l.eventId === ev.id ? { ...l, ballotPosition: pos } : l));
                              }}
                              min="1"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <p className="text-[10px] text-slate-400 italic">No events configured yet</p>
                )}
              </div>
            </FormField>
          </div>
          <div className="flex gap-2 pt-4 border-t border-slate-100 mt-4">
            <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[12px] rounded-lg border-0 cursor-pointer">Cancel</button>
            <button onClick={handleSave} disabled={saving || !form.name || !form.shortName || !form.code} className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-750 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 border-0 cursor-pointer">
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  {editing ? 'Saving...' : 'Creating...'}
                </>
              ) : (
                <>
                  <Save size={13} />
                  {editing ? 'Save Changes' : 'Create Candidate'}
                </>
              )}
            </button>
          </div>
        </Modal>
      )}

      <SectionHeader
        title="Election Candidates"
        subtitle={`${candidates.length} candidates registered in database`}
        onAdd={openAdd}
        addLabel="Add Candidate"
      />
      <SearchBar value={search} onChange={setSearch} placeholder="Search candidates by name or code..." />

      {loading ? (
        <div className="flex justify-center items-center py-10 text-slate-400 text-xs gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading Candidates...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map(c => (
            <div key={c.id} className="bg-white border border-slate-100 rounded-xl shadow-sm p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2.5">
                    <CandidateAvatar candidate={c} size="md" />
                    <div>
                      <p className="text-sm font-extrabold text-slate-800 leading-tight">{c.name}</p>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">{c.code} · {c.currentRole || 'No Title'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition-all cursor-pointer">
                      <Pencil size={12} />
                    </button>
                    <button onClick={() => handleDelete(c.id)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-all cursor-pointer">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div className="mt-3">
                  <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-1.5">Contesting In</p>
                  {c.events.length > 0 ? (
                    <div className="space-y-1">
                      {c.events.map(ev => (
                        <div key={ev.eventId} className="flex justify-between items-center bg-slate-50 px-2 py-1 rounded text-[10px] border border-slate-100">
                          <span className="text-slate-600 font-medium truncate max-w-[180px]">{ev.eventName}</span>
                          <span className="font-extrabold text-slate-700 bg-white px-1.5 py-0.2 rounded border border-slate-200">Ballot #{ev.ballotPosition}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-400 italic">Not linked to any election event.</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Tab: Agents (Fast Type-To-Filter Autocomplete Combobox UI)
function AgentsTab({ onDataChange }: { onDataChange: () => void }) {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [dbRegions, setDbRegions] = useState<Region[]>([]);
  const [availableConstituencies, setAvailableConstituencies] = useState<ConstituencyItem[]>([]);
  const [availableCenters, setAvailableCenters] = useState<PollingCenterItem[]>([]);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Agent | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'Observer' as AgentRole,
    region: '',
    constituency: '',
    centerCode: '',
    resetCredentials: false
  });

  const [loading, setLoading] = useState(true);
  const [loadingCenters, setLoadingCenters] = useState(false);
  const [saving, setSaving] = useState(false);

  const roles = ['All', 'Super Admin', 'Regional Coord.', 'Collation Agent', 'Observer'];

  const fetchAgentsAndRegions = async () => {
    try {
      const res = await fetch('/api/setup/agents');
      if (res.ok) setAgents(await res.json());

      const regRes = await fetch('/api/setup/regions');
      if (regRes.ok) setDbRegions(await regRes.json());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAgentsAndRegions();
  }, []);

  // Dynamic Constituency filtering based on typed/selected region
  useEffect(() => {
    if (!form.region) {
      setAvailableConstituencies([]);
      return;
    }
    const selectedReg = dbRegions.find(r =>
      r.name.toLowerCase() === form.region.toLowerCase() ||
      (r.code && r.code.toLowerCase() === form.region.toLowerCase())
    );
    setAvailableConstituencies(selectedReg?.constituenciesList || []);
  }, [form.region, dbRegions]);

  // Dynamic Voting Center fetching based on typed/selected constituency
  useEffect(() => {
    if (!form.constituency) {
      setAvailableCenters([]);
      return;
    }

    const selectedCon = availableConstituencies.find(c =>
      c.name.toLowerCase() === form.constituency.toLowerCase() ||
      c.code.toLowerCase() === form.constituency.toLowerCase()
    );

    if (!selectedCon?.id) {
      setAvailableCenters([]);
      return;
    }

    setLoadingCenters(true);
    fetch(`/api/setup/centers?constituencyId=${selectedCon.id}`)
      .then(r => r.ok ? r.json() : [])
      .then(data => setAvailableCenters(data))
      .catch(console.error)
      .finally(() => setLoadingCenters(false));
  }, [form.constituency, availableConstituencies]);

  const filtered = agents.filter(a => {
    const q = search.toLowerCase();
    const matchQ = a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q) || a.email.toLowerCase().includes(q) || a.constituency.toLowerCase().includes(q);
    return matchQ && (roleFilter === 'All' || a.role === roleFilter);
  });

  function openAdd() {
    setEditing(null);
    setForm({ name: '', email: '', phone: '', role: 'Observer', region: '', constituency: '', centerCode: '', resetCredentials: false });
    setShowModal(true);
  }

  function openEdit(a: Agent) {
    setEditing(a);
    setForm({ name: a.name, email: a.email, phone: a.phone, role: a.role, region: a.region, constituency: a.constituency, centerCode: a.centerCode, resetCredentials: false });
    setShowModal(true);
  }

  function copyText(text: string, id: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function resendPinEmail(agent: Agent) {
    setSendingEmailId(agent.id);
    try {
      const res = await fetch('/api/setup/agents', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: agent.realId || agent.id,
          name: agent.name,
          email: agent.email,
          phone: agent.phone,
          role: agent.role,
          region: agent.region,
          constituency: agent.constituency,
          centerCode: agent.centerCode,
          resetCredentials: true,
        }),
      });

      if (res.ok) {
        await fetchAgentsAndRegions();
        alert(`ðŸ”‘ Fresh 6-Digit Event PIN generated and emailed to ${agent.email}!`);
      } else {
        alert('Failed to resend PIN email.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSendingEmailId(null);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const method = editing ? 'PUT' : 'POST';
      const body = editing ? { id: editing.realId || editing.id, ...form } : form;
      const res = await fetch('/api/setup/agents', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (res.ok) {
        await fetchAgentsAndRegions();
        onDataChange();
        setShowModal(false);
      } else {
        const errJson = await res.json();
        alert(errJson.error || 'Failed to save agent');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this agent?')) return;
    setLoading(true);
    try {
      await fetch(`/api/setup/agents?id=${id}`, { method: 'DELETE' });
      await fetchAgentsAndRegions();
      onDataChange();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function toggleStatus(id: string) {
    setLoading(true);
    try {
      await fetch('/api/setup/agents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      await fetchAgentsAndRegions();
      onDataChange();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  // Combobox options mapping
  const regionOptions = dbRegions.map(r => ({
    label: r.name,
    value: r.name,
    sub: `${r.code || 'REG'} · ${r.constituencies} Cons`
  }));

  const constituencyOptions = availableConstituencies.map(c => ({
    label: c.name,
    value: c.name,
    sub: `${c.code} · ${c.centersCount || 0} Centers`
  }));

  const centerOptions = availableCenters.map(ps => ({
    label: ps.name,
    value: ps.code,
    sub: `${ps.code} · ${ps.registeredVoters} Voters`
  }));

  return (
    <div>
      {showModal && (
        <Modal title={editing ? `Edit Agent — ${editing.id}` : 'Register New Surveillance Agent'} onClose={() => setShowModal(false)}>
          <div className="space-y-3.5 max-h-[62vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Full Name" required>
                <input className={inputCls} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Kwame Asante" />
              </FormField>
              <FormField label="Assigned Role" required>
                <select className={selectCls} value={form.role} onChange={e => setForm(p => ({ ...p, role: e.target.value as AgentRole }))}>
                  {(['Observer', 'Collation Agent', 'Regional Coord.', 'Super Admin'] as AgentRole[]).map(r => <option key={r}>{r}</option>)}
                </select>
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="Email Address" required>
                <input type="email" className={inputCls} value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="agent@ndc.gh" />
              </FormField>
              <FormField label="Phone Number">
                <input className={inputCls} value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="+233 24 ..." />
              </FormField>
            </div>

            {/* Fast Type-To-Filter Autocomplete Comboboxes for Region & Constituency */}
            <div className="grid grid-cols-2 gap-3">
              <SearchableCombobox
                label="Assigned Region"
                required
                value={form.region}
                placeholder="Type to search region..."
                options={regionOptions}
                onChange={val => setForm(p => ({ ...p, region: val, constituency: '', centerCode: '' }))}
              />

              <SearchableCombobox
                label="Assigned Constituency"
                required
                value={form.constituency}
                disabled={!form.region}
                placeholder={!form.region ? 'Type region first' : availableConstituencies.length === 0 ? 'No constituencies in region' : 'Type to search constituency...'}
                options={constituencyOptions}
                onChange={val => setForm(p => ({ ...p, constituency: val, centerCode: '' }))}
              />
            </div>

            {/* Fast Type-To-Filter Autocomplete Combobox for Voting Center */}
            <SearchableCombobox
              label="Assigned Voting Center"
              value={form.centerCode}
              disabled={!form.constituency || loadingCenters}
              placeholder={!form.constituency ? 'Type constituency first' : loadingCenters ? 'Loading voting stations...' : availableCenters.length === 0 ? 'No voting stations added yet (Optional)' : 'Type center name or code to search...'}
              options={centerOptions}
              onChange={val => setForm(p => ({ ...p, centerCode: val }))}
            />

            {/* Auto-Generated Event PIN Information Banner */}
            <div className="bg-emerald-50/70 border border-emerald-200/80 p-3.5 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold text-emerald-800 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-emerald-600" />
                  Auto-Generated 6-Digit Event PIN
                </p>
                <span className="text-[9px] font-extrabold bg-emerald-200/60 text-emerald-800 px-1.5 py-0.2 rounded">
                  PIN AUTHENTICATION
                </span>
              </div>
              <p className="text-[10px] text-emerald-700/90 leading-normal">
                No password required. The system automatically generates a unique <strong>6-digit Event Security PIN</strong> and dispatches it directly to the agent's email address upon creation.
              </p>
              {editing && (
                <label className="flex items-center gap-2 text-[11px] font-extrabold text-slate-700 pt-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.resetCredentials}
                    onChange={e => setForm(p => ({ ...p, resetCredentials: e.target.checked }))}
                  />
                  <span>Generate New Event PIN &amp; Resend Email</span>
                </label>
              )}
            </div>
          </div>

          <div className="flex gap-2 pt-4 border-t border-slate-100 mt-4">
            <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[12px] rounded-lg hover:bg-slate-200 transition-colors border-0 cursor-pointer">Cancel</button>
            <button onClick={handleSave} disabled={saving || !form.name || !form.email || !form.region} className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-750 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 border-0 cursor-pointer">
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  {editing ? 'Saving...' : 'Registering & Sending Email...'}
                </>
              ) : (
                <>
                  <Send size={13} />
                  {editing ? 'Save Changes' : 'Register Agent & Send PIN'}
                </>
              )}
            </button>
          </div>
        </Modal>
      )}

      <SectionHeader
        title="Agents & Observers"
        subtitle={`Surveillance center: ${agents.length} registered · ${agents.filter(a => a.status === 'Active').length} active`}
        onAdd={openAdd}
        addLabel="Register Agent"
      />

      <div className="flex gap-2 mb-4 flex-wrap">
        <div className="flex-1 min-w-[160px]">
          <SearchBar value={search} onChange={setSearch} placeholder="Search name, ID, email, constituency..." />
        </div>
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 focus:outline-none self-start cursor-pointer">
          {roles.map(r => <option key={r}>{r}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-10 text-slate-400 text-xs gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading Agents...
        </div>
      ) : (
        <div className="bg-white border border-slate-100 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100">
                  {['Agent', 'Role', 'Assignment', '6-Digit Event PIN', 'Status', 'Last Active', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-[9px] font-extrabold text-slate-400 uppercase tracking-widest whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map(a => (
                  <tr key={a.id} className={`hover:bg-slate-50/60 transition-colors ${a.status === 'Suspended' ? 'bg-red-50/20' : ''}`}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-[10px] shrink-0">
                          {a.name.split(' ').map(n => n[0]).join('')}
                        </div>
                        <div>
                          <p className="text-[11px] font-bold text-slate-700 whitespace-nowrap">{a.name}</p>
                          <p className="text-[9px] text-slate-400 font-mono">{a.id} · {a.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${roleStyle[a.role] ?? ''}`}>{a.role}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-[11px] text-slate-600 whitespace-nowrap">{a.constituency || 'Unassigned'}</p>
                      <p className="text-[9px] text-slate-400">{a.region} {a.centerCode && `· ${a.centerCode}`}</p>
                    </td>

                    {/* Auto-Generated Event PIN Column */}
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-mono font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg tracking-widest">
                          {a.pin}
                        </span>
                        <button
                          onClick={() => copyText(a.pin, `pin-${a.id}`)}
                          title="Copy PIN"
                          className="p-1 text-slate-400 hover:text-slate-700 rounded border-0 bg-transparent cursor-pointer"
                        >
                          {copiedId === `pin-${a.id}` ? <CheckCircle2 size={11} className="text-emerald-600" /> : <Copy size={11} />}
                        </button>
                        <button
                          onClick={() => resendPinEmail(a)}
                          disabled={sendingEmailId === a.id}
                          title="Resend Event PIN Email"
                          className="p-1 text-slate-400 hover:text-emerald-600 rounded border-0 bg-transparent cursor-pointer disabled:opacity-40"
                        >
                          {sendingEmailId === a.id ? <Loader2 size={11} className="animate-spin" /> : <Mail size={11} />}
                        </button>
                      </div>
                    </td>

                    <td className="px-4 py-2.5">
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${userStatusStyle[a.status]}`}>{a.status}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-[11px] text-slate-500 whitespace-nowrap">{a.lastActive}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(a)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition-all cursor-pointer"><Pencil size={11} /></button>
                        <button onClick={() => toggleStatus(a.id)} title={a.status === 'Active' ? 'Suspend' : 'Activate'}
                          className={`p-1.5 rounded-lg border transition-all cursor-pointer ${a.status === 'Active' ? 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200' : 'bg-emerald-50 border-emerald-200 text-emerald-600 hover:bg-emerald-100'}`}>
                          {a.status === 'Active' ? <UserX size={11} /> : <UserCheck size={11} />}
                        </button>
                        <button onClick={() => handleDelete(a.id)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-all cursor-pointer"><Trash2 size={11} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// Tab: Regions & Constituencies & Centers (Clean Accordion + Edit Center & Edit Constituency UI)
function RegionsTab({ onDataChange }: { onDataChange: () => void }) {
  const [regions, setRegions] = useState<Region[]>([]);
  const [search, setSearch] = useState('');
  const [expandedRegions, setExpandedRegions] = useState<Record<string, boolean>>({});

  // Region Creation/Editing Modal
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Region | null>(null);
  const [form, setForm] = useState({ name: '', code: '', coordinator: '' });

  // Constituency Editing Modal
  const [showConEditModal, setShowConEditModal] = useState(false);
  const [editingConstituency, setEditingConstituency] = useState<ConstituencyItem | null>(null);
  const [conEditForm, setConEditForm] = useState({ name: '', code: '' });
  const [savingConEdit, setSavingConEdit] = useState(false);

  // Inline constituency creation state per region
  const [inlineConName, setInlineConName] = useState<Record<string, string>>({});
  const [inlineConCode, setInlineConCode] = useState<Record<string, string>>({});

  // Manage Voting Centers Dedicated Modal State
  const [showCentersModal, setShowCentersModal] = useState(false);
  const [activeConstituency, setActiveConstituency] = useState<ConstituencyItem | null>(null);
  const [centersList, setCentersList] = useState<PollingCenterItem[]>([]);
  const [loadingCenters, setLoadingCenters] = useState(false);

  // Center form state (single add OR edit mode)
  const [editingCenterId, setEditingCenterId] = useState<string | null>(null);
  const [newCenterName, setNewCenterName] = useState('');
  const [newCenterCode, setNewCenterCode] = useState('');
  const [newCenterVoters, setNewCenterVoters] = useState('500');
  const [bulkCentersText, setBulkCentersText] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seedingGhana, setSeedingGhana] = useState(false);

  const fetchRegions = async () => {
    try {
      const res = await fetch('/api/setup/regions');
      if (res.ok) {
        const data = await res.json();
        setRegions(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRegions();
  }, []);

  const filtered = regions.filter(r =>
    r.name.toLowerCase().includes(search.toLowerCase()) ||
    r.coordinator.toLowerCase().includes(search.toLowerCase()) ||
    (r.code && r.code.toLowerCase().includes(search.toLowerCase())) ||
    (r.constituenciesList && r.constituenciesList.some(c => c.name.toLowerCase().includes(search.toLowerCase())))
  );

  function toggleAccordion(regionId: string) {
    setExpandedRegions(prev => ({ ...prev, [regionId]: !prev[regionId] }));
  }

  function expandAll() {
    const all: Record<string, boolean> = {};
    regions.forEach(r => all[r.id] = true);
    setExpandedRegions(all);
  }

  function collapseAll() {
    setExpandedRegions({});
  }

  function openAddRegion() {
    setEditing(null);
    setForm({ name: '', code: '', coordinator: '' });
    setShowModal(true);
  }

  function openEditRegion(r: Region) {
    setEditing(r);
    setForm({ name: r.name, code: r.code || '', coordinator: r.coordinator });
    setShowModal(true);
  }

  function openEditConstituency(con: ConstituencyItem) {
    setEditingConstituency(con);
    setConEditForm({ name: con.name, code: con.code });
    setShowConEditModal(true);
  }

  async function handleSaveConstituencyEdit() {
    if (!editingConstituency?.id || !conEditForm.name.trim()) return;
    setSavingConEdit(true);

    try {
      const res = await fetch('/api/setup/constituencies', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingConstituency.id,
          name: conEditForm.name.trim(),
          code: conEditForm.code.trim().toUpperCase(),
        }),
      });

      if (res.ok) {
        await fetchRegions();
        onDataChange();
        setShowConEditModal(false);
      } else {
        const errJson = await res.json();
        alert(errJson.error || 'Failed to update constituency');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingConEdit(false);
    }
  }

  async function openManageCenters(con: ConstituencyItem) {
    if (!con.id) return;
    setActiveConstituency(con);
    setLoadingCenters(true);
    setShowCentersModal(true);
    setEditingCenterId(null);
    setNewCenterName('');
    setNewCenterCode('');
    setNewCenterVoters('500');
    setBulkCentersText('');

    try {
      const res = await fetch(`/api/setup/centers?constituencyId=${con.id}`);
      if (res.ok) {
        const data = await res.json();
        setCentersList(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingCenters(false);
    }
  }

  function openEditCenter(center: PollingCenterItem) {
    setEditingCenterId(center.id);
    setNewCenterName(center.name);
    setNewCenterCode(center.code);
    setNewCenterVoters(String(center.registeredVoters));
  }

  function cancelEditCenter() {
    setEditingCenterId(null);
    setNewCenterName('');
    setNewCenterCode('');
    setNewCenterVoters('500');
  }

  async function handleSaveCenter() {
    if (!activeConstituency?.id || !newCenterName.trim()) return;
    setLoadingCenters(true);

    try {
      if (editingCenterId) {
        // Edit mode (PUT)
        const res = await fetch('/api/setup/centers', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingCenterId,
            name: newCenterName,
            code: newCenterCode,
            registeredVoters: newCenterVoters,
          }),
        });

        if (res.ok) {
          const fetchRes = await fetch(`/api/setup/centers?constituencyId=${activeConstituency.id}`);
          if (fetchRes.ok) setCentersList(await fetchRes.json());
          cancelEditCenter();
          await fetchRegions();
        }
      } else {
        // Add mode (POST)
        const res = await fetch('/api/setup/centers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            constituencyId: activeConstituency.id,
            name: newCenterName,
            code: newCenterCode,
            registeredVoters: newCenterVoters,
          }),
        });

        if (res.ok) {
          const fetchRes = await fetch(`/api/setup/centers?constituencyId=${activeConstituency.id}`);
          if (fetchRes.ok) setCentersList(await fetchRes.json());
          setNewCenterName('');
          setNewCenterCode('');
          setNewCenterVoters('500');
          await fetchRegions();
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingCenters(false);
    }
  }

  async function handleQuickAddConstituency(region: Region) {
    const cName = inlineConName[region.id]?.trim();
    if (!cName) return;

    const cCode = inlineConCode[region.id]?.trim().toUpperCase() || cName.slice(0, 4).toUpperCase();
    const updatedList = [...(region.constituenciesList || []), { name: cName, code: cCode }];

    try {
      const res = await fetch('/api/setup/regions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: region.id,
          name: region.name,
          code: region.code,
          coordinator: region.coordinator,
          constituencies: updatedList,
        }),
      });

      if (res.ok) {
        await fetchRegions();
        setInlineConName(prev => ({ ...prev, [region.id]: '' }));
        setInlineConCode(prev => ({ ...prev, [region.id]: '' }));
        onDataChange();
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleDeleteConstituency(region: Region, index: number) {
    if (!confirm('Are you sure you want to remove this constituency?')) return;
    const updatedList = (region.constituenciesList || []).filter((_, i) => i !== index);

    try {
      const res = await fetch('/api/setup/regions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: region.id,
          name: region.name,
          code: region.code,
          coordinator: region.coordinator,
          constituencies: updatedList,
        }),
      });

      if (res.ok) {
        await fetchRegions();
        onDataChange();
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleBulkImportCenters() {
    if (!activeConstituency?.id || !bulkCentersText.trim()) return;
    setLoadingCenters(true);
    try {
      const names = bulkCentersText.split(/,|\n/).map(s => s.trim()).filter(Boolean);
      const parsedCenters = names.map(n => ({
        name: n,
        registeredVoters: 500,
      }));

      const res = await fetch('/api/setup/centers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          constituencyId: activeConstituency.id,
          centers: parsedCenters,
        }),
      });
      if (res.ok) {
        const fetchRes = await fetch(`/api/setup/centers?constituencyId=${activeConstituency.id}`);
        if (fetchRes.ok) setCentersList(await fetchRes.json());
        setBulkCentersText('');
        await fetchRegions();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingCenters(false);
    }
  }

  async function deleteCenter(id: string) {
    if (!confirm('Are you sure you want to delete this voting center?')) return;
    setLoadingCenters(true);
    try {
      const res = await fetch(`/api/setup/centers?id=${id}`, { method: 'DELETE' });
      if (res.ok && activeConstituency?.id) {
        const fetchRes = await fetch(`/api/setup/centers?constituencyId=${activeConstituency.id}`);
        if (fetchRes.ok) setCentersList(await fetchRes.json());
        if (editingCenterId === id) cancelEditCenter();
        await fetchRegions();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingCenters(false);
    }
  }

  async function seedDefaultGhanaRegions() {
    setSeedingGhana(true);
    try {
      const res = await fetch('/api/setup/regions/seed', { method: 'POST' });
      if (res.ok) {
        await fetchRegions();
        onDataChange();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSeedingGhana(false);
    }
  }

  async function handleSaveRegion() {
    setSaving(true);
    try {
      const method = editing ? 'PUT' : 'POST';
      const body = editing
        ? { id: editing.id, ...form }
        : { ...form, constituencies: [] };

      const res = await fetch('/api/setup/regions', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (res.ok) {
        await fetchRegions();
        onDataChange();
        setShowModal(false);
      } else {
        const errData = await res.json();
        alert(errData.error || 'Failed to save region');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRegion(id: string) {
    if (!confirm('Are you sure you want to delete this region? All associated constituencies and voting centers will be deleted.')) return;
    setLoading(true);
    try {
      await fetch(`/api/setup/regions?id=${id}`, { method: 'DELETE' });
      await fetchRegions();
      onDataChange();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const totalConstituencies = regions.reduce((s, r) => s + r.constituencies, 0);
  const totalCenters = regions.reduce((s, r) => s + r.centers, 0);

  return (
    <div className="space-y-4">
      {/* Region Add/Edit Modal */}
      {showModal && (
        <Modal title={editing ? `Edit Region — ${editing.name}` : 'Add Administrative Region'} onClose={() => setShowModal(false)}>
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Region Name" required>
                <input className={inputCls} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Western North" />
              </FormField>
              <FormField label="Region Code">
                <input className={inputCls} value={form.code} onChange={e => setForm(p => ({ ...p, code: e.target.value }))} placeholder="e.g. WNO" maxLength={5} />
              </FormField>
            </div>
            <FormField label="Regional Coordinator Name">
              <input className={inputCls} value={form.coordinator} onChange={e => setForm(p => ({ ...p, coordinator: e.target.value }))} placeholder="e.g. Abena Asare" />
            </FormField>
          </div>
          <div className="flex gap-2 pt-4 border-t border-slate-100 mt-4">
            <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[12px] rounded-lg border-0 cursor-pointer">Cancel</button>
            <button onClick={handleSaveRegion} disabled={saving || !form.name} className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-750 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 border-0 cursor-pointer">
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Saving Region
                </>
              ) : (
                <>
                  <Save size={13} /> {editing ? 'Save Changes' : 'Create Region'}
                </>
              )}
            </button>
          </div>
        </Modal>
      )}

      {/* Edit Constituency Modal */}
      {showConEditModal && editingConstituency && (
        <Modal title={`Edit Constituency — ${editingConstituency.name}`} onClose={() => setShowConEditModal(false)}>
          <div className="space-y-3.5">
            <FormField label="Constituency Name" required>
              <input
                className={inputCls}
                value={conEditForm.name}
                onChange={e => setConEditForm(p => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Ayawaso West Wuogon"
              />
            </FormField>
            <FormField label="Abbreviation Code">
              <input
                className={inputCls}
                value={conEditForm.code}
                onChange={e => setConEditForm(p => ({ ...p, code: e.target.value }))}
                placeholder="e.g. AYW_WST"
              />
            </FormField>
          </div>
          <div className="flex gap-2 pt-4 border-t border-slate-100 mt-4">
            <button onClick={() => setShowConEditModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[12px] rounded-lg border-0 cursor-pointer">Cancel</button>
            <button onClick={handleSaveConstituencyEdit} disabled={savingConEdit || !conEditForm.name.trim()} className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-750 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 border-0 cursor-pointer">
              {savingConEdit ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save size={13} /> Save Constituency
                </>
              )}
            </button>
          </div>
        </Modal>
      )}

      {/* Dedicated Manage Voting Centers Modal (Supports Edit & Add!) */}
      {showCentersModal && activeConstituency && (
        <Modal title={`Manage Voting Centers — ${activeConstituency.name}`} onClose={() => setShowCentersModal(false)}>
          <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
            <div className={`border p-3 rounded-xl space-y-2 transition-all ${editingCenterId ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-extrabold text-slate-700">
                  {editingCenterId ? 'œï¸ Edit Voting Center' : 'Add Single Voting Center'}
                </p>
                {editingCenterId && (
                  <button
                    type="button"
                    onClick={cancelEditCenter}
                    className="text-[10px] font-bold text-slate-500 hover:text-slate-700 underline border-0 bg-transparent cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  className={inputCls}
                  value={newCenterName}
                  onChange={e => setNewCenterName(e.target.value)}
                  placeholder="Center Name (e.g. Dome Market Square A)"
                />
                <input
                  className={inputCls}
                  value={newCenterCode}
                  onChange={e => setNewCenterCode(e.target.value)}
                  placeholder="Code (optional)"
                />
              </div>
              <div className="flex gap-2 items-center">
                <div className="flex-1">
                  <span className="text-[9px] text-slate-400 font-bold">Registered Voters</span>
                  <input
                    type="number"
                    className={inputCls}
                    value={newCenterVoters}
                    onChange={e => setNewCenterVoters(e.target.value)}
                    placeholder="500"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveCenter}
                  disabled={!newCenterName.trim() || loadingCenters}
                  className={`px-4 py-2 text-white font-bold text-[11px] rounded-lg disabled:opacity-40 border-0 cursor-pointer shrink-0 self-end flex items-center gap-1 ${editingCenterId ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slate-900 hover:bg-slate-800'
                    }`}
                >
                  {loadingCenters ? <Loader2 size={12} className="animate-spin" /> : editingCenterId ? <Save size={12} /> : <Plus size={12} />}
                  {editingCenterId ? 'Save Changes' : 'Add Center'}
                </button>
              </div>
            </div>

            {!editingCenterId && (
              <div className="bg-indigo-50/50 border border-indigo-100 p-3 rounded-xl space-y-2">
                <p className="text-[11px] font-extrabold text-indigo-900 flex items-center gap-1">
                  <Sparkles size={12} /> Bulk Import Voting Centers
                </p>
                <textarea
                  className={inputCls + ' h-16 resize-none font-sans'}
                  value={bulkCentersText}
                  onChange={e => setBulkCentersText(e.target.value)}
                  placeholder="Paste names separated by commas, e.g.: Legon Hall Dining Room, University Primary School, Bawaleshie Presby School"
                />
                <button
                  type="button"
                  onClick={handleBulkImportCenters}
                  disabled={!bulkCentersText.trim() || loadingCenters}
                  className="w-full py-1.5 bg-indigo-600 text-white font-bold text-[11px] rounded-lg disabled:opacity-40 hover:bg-indigo-700 transition-colors border-0 cursor-pointer flex items-center justify-center gap-1"
                >
                  {loadingCenters ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />} Import All Centers
                </button>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest">
                  Voting Centers ({centersList.length})
                </p>
                <p className="text-[10px] font-extrabold text-emerald-700">
                  Total Voters: {centersList.reduce((sum, c) => sum + c.registeredVoters, 0).toLocaleString()}
                </p>
              </div>

              {loadingCenters ? (
                <div className="flex justify-center py-6 text-slate-400 text-xs gap-2">
                  <Loader2 size={14} className="animate-spin" /> Loading Voting Centers...
                </div>
              ) : centersList.length > 0 ? (
                <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-200 rounded-xl p-2 bg-white">
                  {centersList.map(c => (
                    <div
                      key={c.id}
                      className={`flex items-center justify-between p-2.5 rounded-lg text-[11px] border transition-colors ${editingCenterId === c.id ? 'bg-amber-50 border-amber-300 ring-1 ring-amber-200' : 'bg-slate-50 border-slate-100 hover:bg-slate-100/70'
                        }`}
                    >
                      <div>
                        <p className="font-extrabold text-slate-800">{c.name}</p>
                        <p className="text-[9px] text-slate-400 font-mono">
                          Code: {c.code} · {c.registeredVoters.toLocaleString()} Voters
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCenter(c)}
                          title="Edit Voting Center"
                          className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded border-0 cursor-pointer"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCenter(c.id)}
                          title="Delete Voting Center"
                          className="p-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded border-0 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                  No voting centers added to {activeConstituency.name} yet. Use single or bulk import above!
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100 mt-4">
            <button onClick={() => setShowCentersModal(false)} className="px-5 py-2 bg-slate-900 text-white font-bold text-[12px] rounded-lg border-0 cursor-pointer">Done</button>
          </div>
        </Modal>
      )}

      {/* Top Header Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap bg-white border border-slate-100 rounded-2xl p-4 shadow-sm">
        <div>
          <h2 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
            <Globe size={16} className="text-indigo-600" />
            Regions, Constituencies &amp; Voting Centers
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Organized electoral hierarchy: <span className="font-bold text-slate-700">{regions.length} Regions</span> · <span className="font-bold text-slate-700">{totalConstituencies} Constituencies</span> · <span className="font-bold text-slate-700">{totalCenters} Voting Centers</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={expandAll}
            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold rounded-lg border-0 cursor-pointer"
          >
            Expand All
          </button>
          <button
            onClick={collapseAll}
            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold rounded-lg border-0 cursor-pointer"
          >
            Collapse All
          </button>
          <button
            onClick={seedDefaultGhanaRegions}
            disabled={seedingGhana}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold rounded-lg hover:bg-emerald-100 transition-colors shadow-sm cursor-pointer disabled:opacity-40"
          >
            {seedingGhana ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            Seed 16 Ghana Regions
          </button>
          <button
            onClick={openAddRegion}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 text-white text-[11px] font-extrabold rounded-lg hover:bg-slate-800 transition-colors shadow-sm border-0 cursor-pointer"
          >
            <Plus size={13} /> Add Region
          </button>
        </div>
      </div>

      <SearchBar value={search} onChange={setSearch} placeholder="Search regions, constituencies, codes, or coordinators..." />

      {/* Main Accordion Hierarchy View */}
      {loading ? (
        <div className="flex justify-center items-center py-12 text-slate-400 text-xs gap-2">
          <Loader2 size={18} className="animate-spin text-slate-600" /> Loading Electoral Hierarchy...
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(r => {
            const isExpanded = !!expandedRegions[r.id];
            const consList = r.constituenciesList || [];

            return (
              <div
                key={r.id}
                className={`bg-white border rounded-2xl shadow-sm transition-all overflow-hidden ${isExpanded ? 'border-indigo-200 ring-2 ring-indigo-500/10' : 'border-slate-100 hover:border-slate-200'
                  }`}
              >
                {/* Region Card Header Row */}
                <div className="p-4 flex items-center justify-between gap-4 flex-wrap bg-white">
                  <div className="flex items-center gap-3.5 min-w-[220px]">
                    <button
                      onClick={() => toggleAccordion(r.id)}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors border-0 cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono">
                          {r.code || 'REG'}
                        </span>
                        <h3 className="text-sm font-extrabold text-slate-800">{r.name}</h3>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Coordinator: <span className="font-bold text-slate-600">{r.coordinator || 'Unassigned'}</span>
                      </p>
                    </div>
                  </div>

                  {/* Summary Counters */}
                  <div className="flex items-center gap-4 text-left">
                    <div className="bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-xl">
                      <p className="text-xs font-extrabold text-slate-800">{r.constituencies}</p>
                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Constituencies</p>
                    </div>
                    <div className="bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-xl">
                      <p className="text-xs font-extrabold text-slate-800">{r.centers.toLocaleString()}</p>
                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Centers</p>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => toggleAccordion(r.id)}
                      className={`px-3 py-1.5 text-[11px] font-extrabold rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${isExpanded
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                      <MapPin size={12} />
                      {isExpanded ? 'Hide Constituencies' : `View Constituencies (${r.constituencies})`}
                    </button>
                    <button
                      onClick={() => openEditRegion(r)}
                      title="Edit Region"
                      className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition-all cursor-pointer"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={() => handleDeleteRegion(r.id)}
                      title="Delete Region"
                      className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-all cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Expanded Constituencies Section */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest flex items-center gap-1">
                        <Building2 size={12} /> Constituencies in {r.name} ({consList.length})
                      </p>
                      <p className="text-[10px] font-bold text-slate-500 italic">
                        Click "Manage Centers" on any constituency to add/edit/view voting stations
                      </p>
                    </div>

                    {/* Quick Inline Add Constituency Bar */}
                    <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl p-2 shadow-xs">
                      <input
                        className={inputCls + ' flex-[2] border-0 bg-slate-50'}
                        value={inlineConName[r.id] || ''}
                        onChange={e => setInlineConName({ ...inlineConName, [r.id]: e.target.value })}
                        placeholder="Add new constituency name (e.g. Ayawaso West Wuogon)"
                      />
                      <input
                        className={inputCls + ' flex-1 border-0 bg-slate-50'}
                        value={inlineConCode[r.id] || ''}
                        onChange={e => setInlineConCode({ ...inlineConCode, [r.id]: e.target.value })}
                        placeholder="Code (AYW_WST)"
                      />
                      <button
                        onClick={() => handleQuickAddConstituency(r)}
                        disabled={!inlineConName[r.id]?.trim()}
                        className="px-3.5 py-1.5 bg-slate-900 text-white font-extrabold text-[11px] rounded-lg disabled:opacity-40 hover:bg-slate-800 transition-colors border-0 cursor-pointer shrink-0 flex items-center gap-1"
                      >
                        <Plus size={12} /> Quick Add
                      </button>
                    </div>

                    {/* Structured Constituencies List */}
                    {consList.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        {consList.map((c, idx) => (
                          <div
                            key={c.id || c.code}
                            className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-xs hover:border-indigo-300 transition-all flex flex-col justify-between"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-[12px] font-extrabold text-slate-800">{c.name}</p>
                                <span className="text-[9px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded mt-0.5 inline-block">
                                  {c.code}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                {c.id && (
                                  <button
                                    onClick={() => openEditConstituency(c)}
                                    title="Edit Constituency"
                                    className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors border-0 cursor-pointer"
                                  >
                                    <Pencil size={11} />
                                  </button>
                                )}
                                <button
                                  onClick={() => handleDeleteConstituency(r, idx)}
                                  title="Remove Constituency"
                                  className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors border-0 cursor-pointer"
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            </div>

                            <div className="mt-3 pt-2 border-t border-slate-50 flex items-center justify-between">
                              <span className="text-[10px] text-slate-500 font-bold flex items-center gap-1">
                                <Building size={11} className="text-slate-400" />
                                {c.centersCount ?? 0} Centers
                              </span>
                              {c.id && (
                                <button
                                  onClick={() => openManageCenters(c)}
                                  className="px-2.5 py-1 bg-slate-900 text-white text-[10px] font-extrabold rounded-lg hover:bg-indigo-600 transition-colors border-0 cursor-pointer flex items-center gap-1"
                                >
                                  <MapPin size={10} /> Manage Centers
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 bg-white rounded-xl border border-slate-200 text-center">
                        <p className="text-[11px] text-slate-400 italic">No constituencies added to {r.name} yet. Use the Quick Add bar above!</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Tab: Users
function UsersTab({ onDataChange }: { onDataChange: () => void }) {
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SystemUser | null>(null);
  const [form, setForm] = useState({ name: '', email: '', role: 'HQ Admin' as SystemUser['role'], twoFA: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchUsers = async () => {
    try {
      const res = await fetch('/api/setup/users');
      if (res.ok) {
        const data = await res.json();
        setUsers(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const filtered = users.filter(u => u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase()));

  function openEdit(u: SystemUser) { setEditing(u); setForm({ name: u.name, email: u.email, role: u.role, twoFA: u.twoFA }); setShowModal(true); }
  function openAdd() { setEditing(null); setForm({ name: '', email: '', role: 'HQ Admin', twoFA: false }); setShowModal(true); }

  async function handleSave() {
    setSaving(true);
    try {
      const method = editing ? 'PUT' : 'POST';
      const body = editing ? { id: editing.id, ...form } : form;
      await fetch('/api/setup/users', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      await fetchUsers();
      onDataChange();
      setShowModal(false);
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(id: string) {
    setLoading(true);
    try {
      await fetch('/api/setup/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      await fetchUsers();
      onDataChange();
      setShowModal(false);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this user?')) return;
    setLoading(true);
    try {
      await fetch(`/api/setup/users?id=${id}`, { method: 'DELETE' });
      await fetchUsers();
      onDataChange();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {showModal && (
        <Modal title={editing ? 'Edit System User' : 'Invite User'} onClose={() => setShowModal(false)}>
          <div className="space-y-4">
            <FormField label="Full Name" required>
              <input className={inputCls} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="Full name" />
            </FormField>
            <FormField label="Email Address" required>
              <input type="email" className={inputCls} value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="user@ndc.gh" />
            </FormField>
            <FormField label="System Role" required>
              <select className={selectCls} value={form.role} onChange={e => setForm(p => ({ ...p, role: e.target.value as SystemUser['role'] }))}>
                {(['Super Admin', 'HQ Admin', 'Regional Coord.'] as SystemUser['role'][]).map(r => <option key={r}>{r}</option>)}
              </select>
            </FormField>
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <p className="text-[12px] font-bold text-slate-700">Require 2FA</p>
                <p className="text-[10px] text-slate-400">Two-factor authentication on login</p>
              </div>
              <button onClick={() => setForm(p => ({ ...p, twoFA: !p.twoFA }))}
                className={`w-10 h-5 rounded-full transition-all relative shrink-0 border-0 cursor-pointer ${form.twoFA ? 'bg-emerald-500' : 'bg-slate-300'}`}>
                <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${form.twoFA ? 'left-5' : 'left-0.5'}`} />
              </button>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-slate-100 text-slate-600 font-bold text-[12px] rounded-lg border-0 cursor-pointer">Cancel</button>
              <button onClick={handleSave} disabled={saving || !form.name || !form.email} className="flex-[2] py-2 bg-slate-900 text-white font-extrabold text-[12px] rounded-lg hover:bg-slate-750 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 border-0 cursor-pointer">
                {saving ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    {editing ? 'Saving...' : 'Inviting...'}
                  </>
                ) : (
                  <>
                    <Mail size={13} />
                    {editing ? 'Save Changes' : 'Send Invite'}
                  </>
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}

      <SectionHeader
        title="System Users"
        subtitle={`${users.length} users · ${users.filter(u => u.status === 'Active').length} active`}
        onAdd={openAdd}
        addLabel="Invite User"
      />
      <SearchBar value={search} onChange={setSearch} placeholder="Search by name or email..." />

      {loading ? (
        <div className="flex justify-center items-center py-10 text-slate-400 text-xs gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading Users...
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(u => (
            <div key={u.id} className="bg-white border border-slate-100 rounded-xl shadow-sm p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-extrabold text-[11px] shrink-0">
                {u.name.split(' ').map(n => n[0]).join('')}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-[12px] font-extrabold text-slate-700">{u.name}</p>
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${roleStyle[u.role] ?? ''}`}>{u.role}</span>
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${userStatusStyle[u.status]}`}>{u.status}</span>
                  {u.twoFA && <span className="flex items-center gap-0.5 text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded"><Key size={8} /> 2FA</span>}
                </div>
                <p className="text-[10px] text-slate-400 mt-0.5">{u.email} {u.lastLogin && `· Last login: ${u.lastLogin}`}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => openEdit(u)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition-all cursor-pointer"><Pencil size={12} /></button>
                <button onClick={() => toggleStatus(u.id)} title={u.status === 'Active' ? 'Suspend' : 'Activate'}
                  className={`p-1.5 rounded-lg border transition-all cursor-pointer ${u.status === 'Active' ? 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200' : 'bg-emerald-50 border-emerald-200 text-emerald-600 hover:bg-emerald-100'}`}>
                  {u.status === 'Active' ? <UserX size={12} /> : <UserCheck size={12} />}
                </button>
                <button onClick={() => handleDelete(u.id)} className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-all cursor-pointer"><Trash2 size={12} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Tab: System Settings
function SystemTab() {
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState({
    systemName: '',
    supportEmail: '',
    allowSMSEntry: false,
    requirePhotoUpload: false,
    autoFlagOvervoting: false,
    pinExpiry: '',
    maxLoginAttempts: '',
    sessionTimeout: '',
    maintenanceMode: false,
    debugLogging: false,
    resultsLocked: false,
  });

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const res = await fetch('/api/setup/system');
        if (res.ok) {
          const data = await res.json();
          setSettings(p => ({
            ...p,
            ...data
          }));
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  async function save() {
    setSaving(true);
    try {
      await fetch('/api/setup/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  const Toggle = ({ field }: { field: keyof typeof settings }) => (
    <button
      onClick={() => setSettings(p => ({ ...p, [field]: !p[field] }))}
      className={`w-10 h-5 rounded-full transition-all relative shrink-0 border-0 cursor-pointer ${settings[field] ? 'bg-emerald-500' : 'bg-slate-300'}`}
    >
      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${settings[field] ? 'left-5' : 'left-0.5'}`} />
    </button>
  );

  const sections = [
    {
      title: 'General Settings',
      icon: Globe,
      rows: [
        { label: 'System Name', sub: 'Displayed in the browser title & portal header', el: <input className={inputCls + ' max-w-xs'} value={settings.systemName} onChange={e => setSettings(p => ({ ...p, systemName: e.target.value }))} /> },
        { label: 'Support Email', sub: 'Contact address shown to agents and observers', el: <input type="email" className={inputCls + ' max-w-xs'} value={settings.supportEmail} onChange={e => setSettings(p => ({ ...p, supportEmail: e.target.value }))} /> },
      ]
    },
    {
      title: 'Data Entry Rules',
      icon: Database,
      rows: [
        { label: 'Allow SMS Backup Entry', sub: 'Agents can submit via SMS when offline', el: <Toggle field="allowSMSEntry" /> },
        { label: 'Require Pink Sheet Photo', sub: 'Block submission if no photo is attached', el: <Toggle field="requirePhotoUpload" /> },
        { label: 'Auto-flag Over-voting', sub: 'Flag if total exceeds registered members', el: <Toggle field="autoFlagOvervoting" /> },
        { label: 'Lock Results', sub: 'Prevent any new submissions or amendments', el: <Toggle field="resultsLocked" /> },
      ]
    },
    {
      title: 'Security Parameters',
      icon: Lock,
      rows: [
        { label: 'PIN Expiry (hours)', sub: 'Agent PIN expires after this many hours', el: <input type="number" className={inputCls + ' max-w-[80px]'} value={settings.pinExpiry} onChange={e => setSettings(p => ({ ...p, pinExpiry: e.target.value }))} /> },
        { label: 'Max Login Attempts', sub: 'Lock account after N failed attempts', el: <input type="number" className={inputCls + ' max-w-[80px]'} value={settings.maxLoginAttempts} onChange={e => setSettings(p => ({ ...p, maxLoginAttempts: e.target.value }))} /> },
        { label: 'Session Timeout (min)', sub: 'Auto-logout after inactivity', el: <input type="number" className={inputCls + ' max-w-[80px]'} value={settings.sessionTimeout} onChange={e => setSettings(p => ({ ...p, sessionTimeout: e.target.value }))} /> },
      ]
    },
    {
      title: 'Diagnostics',
      icon: Cpu,
      rows: [
        { label: 'Maintenance Mode', sub: 'Block non-admin users from accessing portal', el: <Toggle field="maintenanceMode" /> },
        { label: 'Debug Logging', sub: 'Write full audit trail logs for API calls', el: <Toggle field="debugLogging" /> },
      ]
    }
  ];

  return (
    <div className="space-y-4">
      <SectionHeader title="System Settings" subtitle="Configure system parameters and constraints" />

      {loading ? (
        <div className="flex justify-center items-center py-10 text-slate-400 text-xs gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading System Settings...
        </div>
      ) : (
        <div className="bg-white border border-slate-100 rounded-xl shadow-sm overflow-hidden divide-y divide-slate-100">
          {sections.map(sec => {
            const Icon = sec.icon;
            return (
              <div key={sec.title} className="p-4 sm:p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Icon size={14} className="text-slate-500" />
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-widest">{sec.title}</h3>
                </div>
                <div className="space-y-4">
                  {sec.rows.map(row => (
                    <div key={row.label} className="flex items-start sm:items-center justify-between gap-4 flex-col sm:flex-row pb-4 last:pb-0 border-b border-slate-50 last:border-0">
                      <div>
                        <p className="text-[11px] font-bold text-slate-700">{row.label}</p>
                        <p className="text-[9px] text-slate-400 mt-0.5">{row.sub}</p>
                      </div>
                      <div className="shrink-0 w-full sm:w-auto flex justify-end">
                        {row.el}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex justify-end gap-2 items-center">
        {saved && (
          <p className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
            <CheckCircle2 size={12} /> Settings saved to database!
          </p>
        )}
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-[11px] font-bold rounded-lg hover:bg-slate-750 transition-all border-0 cursor-pointer disabled:opacity-40"
        >
          {saving ? (
            <>
              <Loader2 size={12} className="animate-spin" /> Saving Settings
            </>
          ) : (
            <>
              <Save size={12} /> Save Settings
            </>
          )}
        </button>
      </div>
    </div>
  );
}

// Page
export default function SetupPage() {
  const [tab, setTab] = useState<SetupTab>('events');
  const [profile, setProfile] = useState<{ name: string; role: string } | null>(null);
  const [stats, setStats] = useState({ events: 0, eventTypes: 0, candidates: 0, agents: 0, regions: 0, users: 0, activeEvent: '' });

  const loadProfileAndStats = async () => {
    try {
      const profRes = await fetch('/api/auth/profile');
      if (profRes.ok) {
        const profData = await profRes.json();
        setProfile(profData);
      }

      const evs = await fetch('/api/setup/events').then(r => r.ok ? r.json() : []);
      const evTypes = await fetch('/api/setup/event-types').then(r => r.ok ? r.json() : []);
      const cands = await fetch('/api/setup/candidates').then(r => r.ok ? r.json() : []);
      const ags = await fetch('/api/setup/agents').then(r => r.ok ? r.json() : []);
      const regs = await fetch('/api/setup/regions').then(r => r.ok ? r.json() : []);
      const usrs = await fetch('/api/setup/users').then(r => r.ok ? r.json() : []);

      const activeEv = evs.find((e: any) => e.isActive)?.name || '';

      setStats({
        events: Array.isArray(evs) ? evs.length : 0,
        eventTypes: Array.isArray(evTypes) ? evTypes.length : 0,
        candidates: Array.isArray(cands) ? cands.length : 0,
        agents: Array.isArray(ags) ? ags.length : 0,
        regions: Array.isArray(regs) ? regs.length : 0,
        users: Array.isArray(usrs) ? usrs.length : 0,
        activeEvent: activeEv,
      });
    } catch (err) {
      console.error('Error fetching statistics:', err);
    }
  };

  useEffect(() => {
    loadProfileAndStats();
  }, [tab]);

  // Ensure current tab is permitted for user role
  useEffect(() => {
    if (profile?.role && !canAccessSetupTab(profile.role, tab)) {
      setTab('events');
    }
  }, [profile?.role, tab]);

  const allTabs: { key: SetupTab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'events', label: 'Events', icon: CalendarDays, count: stats.events },
    { key: 'eventTypes', label: 'Event Types', icon: Activity, count: stats.eventTypes },
    { key: 'candidates', label: 'Candidates', icon: UserCheck, count: stats.candidates },
    { key: 'agents', label: 'Agents', icon: Users, count: stats.agents },
    { key: 'regions', label: 'Regions & Constituencies', icon: MapPin, count: stats.regions },
    { key: 'users', label: 'Users', icon: User, count: stats.users },
    { key: 'system', label: 'System', icon: Sliders },
  ];

  const permittedTabs = allTabs.filter(t => canAccessSetupTab(profile?.role, t.key));
  const isSuper = isSuperAdmin(profile?.role);
  const isPermitted = canAccessSetup(profile?.role);

  if (profile && !isPermitted) {
    return (
      <div className="py-16 text-center space-y-4 max-w-md mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200 shadow-sm">
          <Lock size={22} />
        </div>
        <div>
          <h2 className="text-base font-extrabold text-slate-800">Access Restricted</h2>
          <p className="text-xs text-slate-500 mt-1">
            Setup &amp; Administration portal is reserved for Super Administrators and HQ Administrators. Your current role is <strong>{ROLE_LABELS[profile.role] || profile.role}</strong>.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white font-bold text-xs rounded-xl shadow-md hover:bg-slate-800 transition-colors"
        >
          <ArrowLeft size={13} /> Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-base font-extrabold text-slate-800 leading-none flex items-center gap-2">
            <Settings size={15} className="text-slate-600" />
            Setup &amp; Administration
          </h1>
          <p className="text-[11px] text-slate-400 mt-1 font-medium flex items-center gap-1">
            <Lock size={10} className="text-amber-500" />
            {isSuper
              ? 'Super Admin full access — all system configuration active'
              : 'Admin access — operational election management enabled'}
          </p>
        </div>
        {profile && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-xl">
            <ShieldCheck size={13} className="text-amber-600" />
            <p className="text-[11px] font-bold text-amber-700">
              {profile.name} · {ROLE_LABELS[profile.role] || profile.role?.replace('_', ' ')}
            </p>
          </div>
        )}
      </div>

      {/* Stat banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Active Event', value: stats.activeEvent || 'None', icon: CalendarDays, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-100' },
          { label: 'Registered Agents', value: `${stats.agents}`, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50 border-blue-100' },
          { label: 'Regions', value: `${stats.regions}`, icon: Globe, color: 'text-indigo-600', bg: 'bg-indigo-50 border-indigo-100' },
          { label: 'System Users', value: `${stats.users}`, icon: User, color: 'text-slate-600', bg: 'bg-slate-50 border-slate-100' },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className={`bg-white border ${bg} rounded-xl p-3 shadow-sm`}>
            <div className="flex items-center gap-2 mb-1">
              <Icon size={13} className={color} />
              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">{label}</p>
            </div>
            <p className="text-sm font-extrabold text-slate-800 truncate">{value}</p>
          </div>
        ))}
      </div>

      {/* Tab bar */}
      <div className="flex items-center gap-1.5 bg-slate-100/60 rounded-2xl p-1.5 flex-wrap">
        {permittedTabs.map(t => (
          <TabBtn key={t.key} active={tab === t.key} onClick={() => setTab(t.key)} icon={t.icon} label={t.label} count={t.count} />
        ))}
      </div>

      {/* Tab content */}
      <div>
        {tab === 'events' && <EventsTab onDataChange={loadProfileAndStats} />}
        {tab === 'eventTypes' && <EventTypesTab onDataChange={loadProfileAndStats} />}
        {tab === 'candidates' && <CandidatesTab onDataChange={loadProfileAndStats} />}
        {tab === 'agents' && <AgentsTab onDataChange={loadProfileAndStats} />}
        {tab === 'regions' && <RegionsTab onDataChange={loadProfileAndStats} />}
        {tab === 'users' && isSuper && <UsersTab onDataChange={loadProfileAndStats} />}
        {tab === 'system' && isSuper && <SystemTab />}
      </div>
    </div>
  );
}