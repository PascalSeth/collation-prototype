'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Loader2,
  X,
  ChevronRight,
} from 'lucide-react';

interface DirectCenter {
  id: string;
  code: string;
  name: string;
  centreNo: number | null;
  stationNo: number | null;
  registeredVoters: number;
  regionId: string;
}

interface RegionItem {
  id: string;
  code: string;
  name: string;
  centers: number;
  maxVoters: number;
  coordinator: string;
  directCentersList: DirectCenter[];
}

export default function SetupRegionsPage() {
  const [regions, setRegions] = useState<RegionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Region modal
  const [regionModalOpen, setRegionModalOpen] = useState(false);
  const [savingRegion, setSavingRegion] = useState(false);
  const [regionError, setRegionError] = useState('');
  const [regionForm, setRegionForm] = useState({ id: '', name: '', code: '' });

  // Centre modal
  const [centerModalOpen, setCenterModalOpen] = useState(false);
  const [savingCenter, setSavingCenter] = useState(false);
  const [centerError, setCenterError] = useState('');
  const [centerForm, setCenterForm] = useState({
    id: '',
    regionId: '',
    name: '',
    code: '',
    stationNo: '',
    centreNo: '',
    registeredVoters: '',
  });

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback((p) => (p?.text === text ? null : p)), 3500);
  };

  const fetchRegions = useCallback(async () => {
    try {
      const res = await fetch('/api/setup/regions');
      if (res.ok) {
        const data: RegionItem[] = (await res.json()) || [];
        setRegions(data);
        setSelectedRegionId((prev) => {
          if (prev && data.some((r) => r.id === prev)) return prev;
          return data[0]?.id || null;
        });
      }
    } catch (err) {
      console.error('Error loading regions:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRegions();
  }, [fetchRegions]);

  const totals = useMemo(() => {
    const centersCount = regions.reduce((s, r) => s + (r.centers || 0), 0);
    const maxVoters = regions.reduce((s, r) => s + (r.maxVoters || 0), 0);
    return { regionsCount: regions.length, centersCount, maxVoters };
  }, [regions]);

  const filteredRegions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return regions;
    return regions.filter((r) => {
      if (r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)) return true;
      return (r.directCentersList || []).some(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          (c.stationNo && String(c.stationNo).includes(q))
      );
    });
  }, [regions, search]);

  const selectedRegion = useMemo(() => {
    const match = filteredRegions.find((r) => r.id === selectedRegionId);
    return match || filteredRegions[0] || null;
  }, [filteredRegions, selectedRegionId]);

  // Region CRUD
  const openRegionModal = (reg?: RegionItem) => {
    setRegionError('');
    if (reg) {
      setRegionForm({ id: reg.id, name: reg.name, code: reg.code });
    } else {
      setRegionForm({ id: '', name: '', code: '' });
    }
    setRegionModalOpen(true);
  };

  const saveRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegionError('');
    if (!regionForm.name.trim()) {
      setRegionError('Region name is required.');
      return;
    }
    setSavingRegion(true);
    try {
      const isEdit = Boolean(regionForm.id);
      const res = await fetch('/api/setup/regions', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: regionForm.id } : {}),
          name: regionForm.name.trim(),
          code: regionForm.code.trim().toUpperCase(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRegionError(data.error || 'Could not save region.');
        return;
      }
      setRegionModalOpen(false);
      notify('ok', isEdit ? 'Region updated.' : 'Region added.');
      await fetchRegions();
      if (!isEdit && data.id) setSelectedRegionId(data.id);
    } catch {
      setRegionError('Network error saving region.');
    } finally {
      setSavingRegion(false);
    }
  };

  const deleteRegion = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/setup/regions?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteId(null);
        notify('ok', 'Region removed.');
        await fetchRegions();
      } else {
        const d = await res.json();
        notify('err', d.error || 'Could not delete region.');
      }
    } finally {
      setBusyId(null);
    }
  };

  // Centre CRUD
  const openCenterModal = (region: RegionItem, center?: DirectCenter) => {
    setCenterError('');
    if (center) {
      setCenterForm({
        id: center.id,
        regionId: region.id,
        name: center.name,
        code: center.code,
        stationNo: center.stationNo !== null ? String(center.stationNo) : '',
        centreNo: center.centreNo !== null ? String(center.centreNo) : '',
        registeredVoters: String(center.registeredVoters || 0),
      });
    } else {
      const nextStation = totals.centersCount + 1;
      const nextCentre = (region.directCentersList?.length || 0) + 1;
      setCenterForm({
        id: '',
        regionId: region.id,
        name: `${region.name} Centre ${nextCentre}`,
        code: `NC-PS-${String(nextStation).padStart(2, '0')}`,
        stationNo: String(nextStation),
        centreNo: String(nextCentre),
        registeredVoters: '',
      });
    }
    setCenterModalOpen(true);
  };

  const saveCenter = async (e: React.FormEvent) => {
    e.preventDefault();
    setCenterError('');
    if (!centerForm.name.trim()) {
      setCenterError('Centre name is required.');
      return;
    }
    setSavingCenter(true);
    try {
      const isEdit = Boolean(centerForm.id);
      const res = await fetch('/api/setup/centers', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: centerForm.id } : { regionId: centerForm.regionId }),
          name: centerForm.name.trim(),
          code: centerForm.code.trim().toUpperCase(),
          stationNo: centerForm.stationNo,
          centreNo: centerForm.centreNo,
          registeredVoters: parseInt(centerForm.registeredVoters, 10) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCenterError(data.error || 'Could not save voting centre.');
        return;
      }
      setCenterModalOpen(false);
      notify('ok', isEdit ? 'Voting centre updated.' : 'Voting centre added.');
      await fetchRegions();
    } catch {
      setCenterError('Network error saving voting centre.');
    } finally {
      setSavingCenter(false);
    }
  };

  const deleteCenter = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/setup/centers?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteId(null);
        notify('ok', 'Voting centre deleted.');
        await fetchRegions();
      } else {
        const d = await res.json();
        notify('err', d.error || 'Could not delete voting centre.');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
            Regions &amp; Voting Centres
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {totals.regionsCount} regions · {totals.centersCount} voting centres ·{' '}
            {totals.maxVoters.toLocaleString()} max voters in album
          </p>
        </div>

        <button
          type="button"
          onClick={() => openRegionModal()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
        >
          <Plus size={13} />
          <span>Add region</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search region, PS #, or voting centre..."
          className="w-full pl-8 pr-7 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-slate-900"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 bg-white border border-slate-200/80 rounded-xl text-xs text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading regions...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Regions List */}
          <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl divide-y divide-slate-100 overflow-hidden">
            {filteredRegions.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">No regions match your search.</p>
            ) : (
              filteredRegions.map((reg) => {
                const active = selectedRegion?.id === reg.id;
                return (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => setSelectedRegionId(reg.id)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      active ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold truncate">{reg.name}</span>
                        <span
                          className={`text-[10px] font-mono ${
                            active ? 'text-white/60' : 'text-slate-400'
                          }`}
                        >
                          {reg.code}
                        </span>
                      </div>
                      <p
                        className={`text-[11px] tabular-nums mt-0.5 ${
                          active ? 'text-white/75' : 'text-slate-500'
                        }`}
                      >
                        {reg.centers} {reg.centers === 1 ? 'centre' : 'centres'} ·{' '}
                        {reg.maxVoters.toLocaleString()} max
                      </p>
                    </div>
                    <ChevronRight
                      size={14}
                      className={active ? 'text-white/70 shrink-0' : 'text-slate-300 shrink-0'}
                    />
                  </button>
                );
              })
            )}
          </div>

          {/* Selected Region's Centres */}
          <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-xl overflow-hidden">
            {selectedRegion ? (
              <>
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-slate-900">{selectedRegion.name}</h2>
                      <span className="text-[11px] font-mono text-slate-400">{selectedRegion.code}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                      {selectedRegion.centers} voting {selectedRegion.centers === 1 ? 'centre' : 'centres'} ·{' '}
                      {selectedRegion.maxVoters.toLocaleString()} max voters in album
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openCenterModal(selectedRegion)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium cursor-pointer"
                    >
                      <Plus size={12} /> Add centre
                    </button>
                    <button
                      type="button"
                      onClick={() => openRegionModal(selectedRegion)}
                      aria-label="Edit region"
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                    >
                      <Pencil size={12} />
                    </button>
                    {confirmDeleteId === selectedRegion.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === selectedRegion.id}
                          onClick={() => deleteRegion(selectedRegion.id)}
                          className="px-2 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-medium cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-[11px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedRegion.id)}
                        aria-label="Delete region"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {(selectedRegion.directCentersList || []).length === 0 ? (
                    <div className="p-10 text-center space-y-2">
                      <p className="text-xs text-slate-500">No voting centres in {selectedRegion.name} yet.</p>
                      <button
                        type="button"
                        onClick={() => openCenterModal(selectedRegion)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer"
                      >
                        Add voting centre
                      </button>
                    </div>
                  ) : (
                    selectedRegion.directCentersList.map((c) => (
                      <div
                        key={c.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/60"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold tabular-nums shrink-0">
                            {c.stationNo ? `PS #${String(c.stationNo).padStart(2, '0')}` : c.code}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">{c.name}</p>
                            <p className="text-[11px] text-slate-400 font-mono">
                              {c.code}
                              {c.centreNo ? ` · Centre ${c.centreNo}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right tabular-nums">
                            <p className="text-xs font-semibold text-slate-900">
                              {c.registeredVoters.toLocaleString()}
                            </p>
                            <p className="text-[10px] text-slate-400">max voters</p>
                          </div>

                          <div className="flex items-center gap-1">
                            {confirmDeleteId === c.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === c.id}
                                  onClick={() => deleteCenter(c.id)}
                                  className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-medium cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-1 rounded bg-slate-100 text-slate-600 text-[10px] cursor-pointer"
                                >
                                  No
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openCenterModal(selectedRegion, c)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(c.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <p className="p-12 text-center text-xs text-slate-400">Select a region to manage its voting centres.</p>
            )}
          </div>
        </div>
      )}

      {/* ==================== REGION MODAL ==================== */}
      {regionModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !savingRegion && setRegionModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                {regionForm.id ? 'Edit region' : 'Add region'}
              </h2>
              <button
                type="button"
                onClick={() => setRegionModalOpen(false)}
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={saveRegion} className="p-5 space-y-3.5 text-xs">
              {regionError && (
                <p className="text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                  {regionError}
                </p>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Region name</label>
                <input
                  required
                  value={regionForm.name}
                  onChange={(e) => setRegionForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Ashanti"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Code</label>
                <input
                  value={regionForm.code}
                  onChange={(e) => setRegionForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. ASH"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRegionModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRegion}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-medium cursor-pointer"
                >
                  {savingRegion && <Loader2 size={12} className="animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== VOTING CENTRE MODAL ==================== */}
      {centerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !savingCenter && setCenterModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                {centerForm.id ? 'Edit voting centre' : 'Add voting centre'}
              </h2>
              <button
                type="button"
                onClick={() => setCenterModalOpen(false)}
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={saveCenter} className="p-5 space-y-3.5 text-xs">
              {centerError && (
                <p className="text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                  {centerError}
                </p>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Centre name</label>
                <input
                  required
                  value={centerForm.name}
                  onChange={(e) => setCenterForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Ashanti Centre 1"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Code</label>
                  <input
                    value={centerForm.code}
                    onChange={(e) => setCenterForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                    placeholder="NC-PS-01"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Polling station #</label>
                  <input
                    type="number"
                    min={1}
                    value={centerForm.stationNo}
                    onChange={(e) => setCenterForm((f) => ({ ...f, stationNo: e.target.value }))}
                    placeholder="1"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 tabular-nums focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Centre #</label>
                  <input
                    type="number"
                    min={1}
                    value={centerForm.centreNo}
                    onChange={(e) => setCenterForm((f) => ({ ...f, centreNo: e.target.value }))}
                    placeholder="1"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 tabular-nums focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Max voters in album</label>
                <input
                  required
                  type="number"
                  min={0}
                  value={centerForm.registeredVoters}
                  onChange={(e) => setCenterForm((f) => ({ ...f, registeredVoters: e.target.value }))}
                  placeholder="e.g. 335"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 tabular-nums focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCenterModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCenter}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-medium cursor-pointer"
                >
                  {savingCenter && <Loader2 size={12} className="animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
