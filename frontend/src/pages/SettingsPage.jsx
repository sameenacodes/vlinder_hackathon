import React, { useEffect, useState } from 'react';
import { Save, Users, Shield, Sparkles } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import StatusBadge from '../components/StatusBadge';
import { formatDateTime } from '../utils/format';

export default function SettingsPage() {
  const { activeBusiness, refreshMe } = useAuth();
  const [business, setBusiness] = useState(null);
  const [members, setMembers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [form, setForm] = useState({
    name: '',
    businessType: '',
    gstin: '',
    amountTolerance: 1,
    dateWindowDays: 3,
    duplicateWindowMinutes: 15,
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [newMember, setNewMember] = useState({ name: '', email: '', password: '', role: 'ACCOUNTANT' });
  const [addingMember, setAddingMember] = useState(false);

  const canManage = ['OWNER', 'ADMIN'].includes(activeBusiness?.role);

  const loadAll = async () => {
    try {
      const { data } = await api.get('/settings');
      setBusiness(data.business);
      setMembers(data.members || []);
      setForm({
        name: data.business.name || '',
        businessType: data.business.businessType || '',
        gstin: data.business.gstin || '',
        amountTolerance: data.business.settings?.amountTolerance ?? 1,
        dateWindowDays: data.business.settings?.dateWindowDays ?? 3,
        duplicateWindowMinutes: data.business.settings?.duplicateWindowMinutes ?? 15,
      });

      if (canManage) {
        const auditRes = await api.get('/settings/audit-logs');
        setAuditLogs(auditRes.data.logs || []);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load settings.');
    }
  };

  useEffect(() => {
    loadAll();
  }, [canManage]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await api.put('/settings', {
        name: form.name,
        businessType: form.businessType,
        gstin: form.gstin || null,
        settings: {
          amountTolerance: Number(form.amountTolerance),
          dateWindowDays: Number(form.dateWindowDays),
          duplicateWindowMinutes: Number(form.duplicateWindowMinutes),
        },
      });
      setMessage('Business settings and reconciliation tolerances saved.');
      await refreshMe();
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (userId, role) => {
    setError('');
    setMessage('');
    try {
      await api.put('/settings/members/role', { userId, role });
      setMessage('Team member role updated.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update role.');
    }
  };

  const handleLoadDemo = async () => {
    setError('');
    setMessage('');
    try {
      const { data } = await api.post('/settings/load-demo-data');
      setMessage(data.message);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load demo dataset.');
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setAddingMember(true);
    try {
      await api.post('/settings/members', newMember);
      setMessage(`Added ${newMember.email} as ${newMember.role}.`);
      setNewMember({ name: '', email: '', password: '', role: 'ACCOUNTANT' });
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add business member.');
    } finally {
      setAddingMember(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Business & Safety Settings</h1>
          <p className="text-sm text-slate-600">
            Configure matching tolerances, role-based access control, and inspect immutable audit logs.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={handleLoadDemo}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            Reload Simulated 10-Order Demo Data
          </button>
        )}
      </div>

      {message && (
        <div role="status" className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Business & Matching Settings */}
      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900">Business Profile & Matching Guardrails</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-xs font-semibold text-slate-600 mb-1">
              Business Name
            </label>
            <input
              id="set-name"
              disabled={!canManage}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
            />
          </div>
          <div>
            <label htmlFor="set-type" className="block text-xs font-semibold text-slate-600 mb-1">
              Business Type
            </label>
            <input
              id="set-type"
              disabled={!canManage}
              value={form.businessType}
              onChange={(e) => setForm({ ...form, businessType: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
            />
          </div>
          <div>
            <label htmlFor="set-gst" className="block text-xs font-semibold text-slate-600 mb-1">
              GSTIN
            </label>
            <input
              id="set-gst"
              disabled={!canManage}
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
            />
          </div>
          <div>
            <label htmlFor="set-tol" className="block text-xs font-semibold text-slate-600 mb-1">
              Amount Tolerance (INR)
            </label>
            <input
              id="set-tol"
              type="number"
              step="0.5"
              disabled={!canManage}
              value={form.amountTolerance}
              onChange={(e) => setForm({ ...form, amountTolerance: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
            />
          </div>
          <div>
            <label htmlFor="set-win" className="block text-xs font-semibold text-slate-600 mb-1">
              Date Window (Days)
            </label>
            <input
              id="set-win"
              type="number"
              disabled={!canManage}
              value={form.dateWindowDays}
              onChange={(e) => setForm({ ...form, dateWindowDays: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
            />
          </div>
          <div>
            <label htmlFor="set-dup" className="block text-xs font-semibold text-slate-600 mb-1">
              Duplicate Window (Minutes)
            </label>
            <input
              id="set-dup"
              type="number"
              disabled={!canManage}
              value={form.duplicateWindowMinutes}
              onChange={(e) => setForm({ ...form, duplicateWindowMinutes: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
            />
          </div>
        </div>
        {canManage && (
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        )}
      </form>

      {/* Team Members */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-600" aria-hidden="true" />
          Business Members & RBAC Roles ({business?.name})
        </h2>
        <div className="divide-y divide-slate-100">
          {members.map((m) => (
            <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900">{m.user.name}</div>
                <div className="text-xs text-slate-500">{m.user.email}</div>
              </div>
              <div className="flex items-center gap-2">
                {canManage ? (
                  <select
                    aria-label={`Role for ${m.user.name}`}
                    value={m.role}
                    onChange={(e) => handleRoleChange(m.user.id, e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                  >
                    <option value="OWNER">OWNER</option>
                    <option value="ACCOUNTANT">ACCOUNTANT</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                ) : (
                  <StatusBadge value={m.role} />
                )}
              </div>
            </div>
          ))}
        </div>

        {canManage && (
          <form onSubmit={handleAddMember} className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label htmlFor="mem-name" className="block text-xs font-semibold text-slate-600 mb-1">
                Name
              </label>
              <input
                id="mem-name"
                required
                value={newMember.name}
                onChange={(e) => setNewMember((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                placeholder="Priya Accountant"
              />
            </div>
            <div>
              <label htmlFor="mem-email" className="block text-xs font-semibold text-slate-600 mb-1">
                Email
              </label>
              <input
                id="mem-email"
                type="email"
                required
                value={newMember.email}
                onChange={(e) => setNewMember((p) => ({ ...p, email: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                placeholder="staff@business.in"
              />
            </div>
            <div>
              <label htmlFor="mem-pw" className="block text-xs font-semibold text-slate-600 mb-1">
                Initial Password
              </label>
              <input
                id="mem-pw"
                type="password"
                minLength={8}
                required
                value={newMember.password}
                onChange={(e) => setNewMember((p) => ({ ...p, password: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                placeholder="Min 8 chars"
              />
            </div>
            <div>
              <label htmlFor="mem-role" className="block text-xs font-semibold text-slate-600 mb-1">
                Role
              </label>
              <select
                id="mem-role"
                value={newMember.role}
                onChange={(e) => setNewMember((p) => ({ ...p, role: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value="ACCOUNTANT">ACCOUNTANT</option>
                <option value="OWNER">OWNER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={addingMember}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {addingMember ? 'Adding...' : 'Add User'}
            </button>
          </form>
        )}
      </div>

      {/* Audit Logs (Admin & Owner only) */}
      {canManage && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            Immutable Audit Logs
          </h2>
          <div className="table-wrapper border border-slate-200 rounded-xl max-h-96" tabIndex={0} role="region" aria-labelledby="audit-cap">
            <table className="text-xs text-left">
              <caption id="audit-cap" className="visually-hidden">
                System and financial audit log entries
              </caption>
              <thead className="bg-slate-50 uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-2.5 border-b border-slate-200">Timestamp</th>
                  <th scope="col" className="px-4 py-2.5 border-b border-slate-200">Actor</th>
                  <th scope="col" className="px-4 py-2.5 border-b border-slate-200">Action</th>
                  <th scope="col" className="px-4 py-2.5 border-b border-slate-200">Entity</th>
                  <th scope="col" className="px-4 py-2.5 border-b border-slate-200">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                      {formatDateTime(l.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-semibold">
                      {l.actorType} {l.user ? `(${l.user.name})` : ''}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-blue-700">{l.action}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {l.entityType} {l.entityId ? `#${l.entityId.slice(0, 6)}` : ''}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 max-w-md truncate">
                      {l.details ? JSON.stringify(l.details) : '—'}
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
