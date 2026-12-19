'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Loader2,
  X,
  Eye,
  EyeOff,
  Copy,
  Check,
  KeyRound,
  UserX,
  UserCheck,
} from 'lucide-react';

interface AdminUser {
  id: string;
  realId: string;
  username: string;
  name: string;
  email: string;
  phone: string;
  role: 'Super Admin' | 'HQ Admin';
  status: 'Active' | 'Suspended' | string;
  lastLogin: string;
  twoFA: boolean;
  password: string;
}

export default function SetupUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    id: '',
    firstName: '',
    lastName: '',
    phone: '',
    username: '',
    password: '',
    role: 'HQ Admin' as 'Super Admin' | 'HQ Admin',
    twoFA: false,
    resetCredentials: false,
  });

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback((p) => (p?.text === text ? null : p)), 4000);
  };

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch('/api/setup/users');
      if (res.ok) {
        const data = await res.json();
        setUsers(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Error loading admin accounts:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/setup/users');
        if (res.ok && active) {
          const data = await res.json();
          setUsers(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Error loading admin accounts:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const openModal = (u?: AdminUser) => {
    setFormError('');
    if (u) {
      const parts = u.name.trim().split(/\s+/);
      setForm({
        id: u.realId || u.id,
        firstName: parts[0] || '',
        lastName: parts.length > 1 ? parts.slice(1).join(' ') : '',
        phone: u.phone || '',
        username: u.username || u.id,
        password: '',
        role: u.role === 'Super Admin' ? 'Super Admin' : 'HQ Admin',
        twoFA: Boolean(u.twoFA),
        resetCredentials: false,
      });
    } else {
      setForm({
        id: '',
        firstName: '',
        lastName: '',
        phone: '',
        username: '',
        password: '',
        role: 'HQ Admin',
        twoFA: false,
        resetCredentials: false,
      });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setFormError('First name and last name are required.');
      return;
    }
    setSaving(true);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch('/api/setup/users', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
          phone: form.phone.trim(),
          username: form.username.trim(),
          password: form.password.trim(),
          role: form.role,
          twoFA: form.twoFA,
          resetCredentials: isEdit ? form.resetCredentials : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not save admin account.');
        return;
      }
      setModalOpen(false);
      if (!isEdit && data.username && data.plainPassword) {
        notify('ok', `Created login — Username: ${data.username} · Password: ${data.plainPassword}`);
      } else if (isEdit && form.resetCredentials && data.plainPassword) {
        notify('ok', `Fresh password set — Username: ${data.username || form.username} · Password: ${data.plainPassword}`);
      } else {
        notify('ok', isEdit ? 'Admin account updated.' : 'Admin account created.');
      }
      await fetchUsers();
    } catch {
      setFormError('Network error saving account.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (u: AdminUser) => {
    setBusyId(u.realId);
    try {
      const res = await fetch('/api/setup/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: u.realId }),
      });
      if (res.ok) {
        notify('ok', `${u.name} status updated.`);
        await fetchUsers();
      } else {
        const d = await res.json();
        notify('err', d.error || 'Could not update status.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const resetPass = async (u: AdminUser) => {
    setBusyId(u.realId);
    try {
      const res = await fetch('/api/setup/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: u.realId,
          name: u.name,
          phone: u.phone,
          role: u.role,
          twoFA: u.twoFA,
          resetCredentials: true,
        }),
      });
      if (res.ok) {
        const d = await res.json();
        notify('ok', `Fresh password generated for ${u.name}: ${d.plainPassword || '(updated)'}`);
        await fetchUsers();
      } else {
        const d = await res.json();
        notify('err', d.error || 'Could not reset password.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const deleteUser = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/setup/users?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteId(null);
        notify('ok', 'Admin account deleted.');
        await fetchUsers();
      } else {
        const d = await res.json();
        notify('err', d.error || 'Could not delete account.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const copyCreds = async (u: AdminUser) => {
    try {
      await navigator.clipboard.writeText(`Username: ${u.username || u.email}\nPassword: ${u.password}`);
      setCopiedId(u.realId);
      window.setTimeout(() => setCopiedId((p) => (p === u.realId ? null : p)), 1800);
    } catch {
      notify('err', 'Clipboard unavailable.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Admin accounts</h1>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold tabular-nums">
              {users.length}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage Super Admin and HQ Admin logins, passwords, and account status.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openModal()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
        >
          <Plus size={13} />
          <span>Add admin</span>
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

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 bg-white border border-slate-200/80 rounded-xl text-xs text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading admin accounts...</span>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/80 rounded-xl divide-y divide-slate-100 overflow-hidden">
          {users.length === 0 ? (
            <p className="p-10 text-center text-xs text-slate-400">No admin accounts found.</p>
          ) : (
            users.map((u) => {
              const isActive = u.status === 'Active';
              const isBusy = busyId === u.realId;
              const isShown = Boolean(revealed[u.realId]);

              return (
                <div
                  key={u.realId}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-slate-900">{u.name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                          u.role === 'Super Admin'
                            ? 'bg-violet-50 text-violet-700 border-violet-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {u.role}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                          isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                        }`}
                      >
                        {u.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
                      <span className="font-mono text-slate-700">@{u.username || u.id}</span>
                      {u.phone && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-slate-600">{u.phone}</span>
                        </>
                      )}
                      {u.lastLogin && (
                        <>
                          <span>·</span>
                          <span className="text-slate-400">Last active {u.lastLogin}</span>
                        </>
                      )}
                    </div>

                    {u.password && (
                      <div className="inline-flex items-center gap-1.5 pt-1 text-[11px] font-mono text-slate-600">
                        <span className="text-slate-400 font-sans">Password:</span>
                        <span>{isShown ? u.password : '••••••••'}</span>
                        <button
                          type="button"
                          onClick={() => setRevealed((p) => ({ ...p, [u.realId]: !p[u.realId] }))}
                          className="p-0.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                        >
                          {isShown ? <EyeOff size={11} /> : <Eye size={11} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyCreds(u)}
                          className="inline-flex items-center gap-0.5 text-[10px] font-sans font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          {copiedId === u.realId ? (
                            <Check size={10} className="text-emerald-600" />
                          ) : (
                            <Copy size={10} />
                          )}
                          <span>{copiedId === u.realId ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openModal(u)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      <Pencil size={11} /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => resetPass(u)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      <KeyRound size={11} /> Reset pass
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => toggleStatus(u)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                    >
                      {isActive ? <UserX size={11} /> : <UserCheck size={11} />}
                      {isActive ? 'Suspend' : 'Activate'}
                    </button>

                    {confirmDeleteId === u.realId ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => deleteUser(u.realId)}
                          className="px-2 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-medium cursor-pointer"
                        >
                          Confirm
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
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(u.realId)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ==================== ADD / EDIT ADMIN MODAL ==================== */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                {form.id ? 'Edit admin account' : 'Add admin account'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-3.5 text-xs">
              {formError && (
                <p className="text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">First name *</label>
                  <input
                    required
                    value={form.firstName}
                    onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                    placeholder="e.g. Kwaku"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Last name *</label>
                  <input
                    required
                    value={form.lastName}
                    onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                    placeholder="e.g. Mensah"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone number</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="e.g. 0244123456"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Username</label>
                  <input
                    value={form.username}
                    onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                    placeholder={
                      form.firstName || form.lastName
                        ? `Auto: ${form.firstName.toLowerCase().replace(/[^a-z]/g, '')}${form.lastName ? `.${form.lastName.toLowerCase().replace(/[^a-z]/g, '')}` : ''}`
                        : 'Auto: first.last'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as 'Super Admin' | 'HQ Admin' }))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-slate-900"
                  >
                    <option value="HQ Admin">HQ Admin</option>
                    <option value="Super Admin">Super Admin</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {form.id ? 'New password (optional)' : 'Password (optional)'}
                </label>
                <input
                  type="text"
                  disabled={form.resetCredentials}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder={form.id ? 'Leave blank to keep current' : 'Auto: surname + 3 digits'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono focus:outline-none focus:border-slate-900 disabled:bg-slate-100"
                />
              </div>

              {form.id && (
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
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
                    className="rounded border-slate-300"
                  />
                  <span>Generate a fresh surname-based password</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-medium cursor-pointer"
                >
                  {saving && <Loader2 size={12} className="animate-spin" />}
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
