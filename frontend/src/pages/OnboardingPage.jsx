import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CheckCircle2 } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';

export default function OnboardingPage() {
  const { activeBusiness, refreshMe } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: activeBusiness?.name || '',
    businessType: activeBusiness?.businessType || 'Supermarket & Retail',
    gstin: activeBusiness?.gstin || '',
    currency: activeBusiness?.currency || 'INR',
    timezone: activeBusiness?.timezone || 'Asia/Kolkata',
    amountTolerance: activeBusiness?.settings?.amountTolerance ?? 1.0,
    dateWindowDays: activeBusiness?.settings?.dateWindowDays ?? 3,
    duplicateWindowMinutes: activeBusiness?.settings?.duplicateWindowMinutes ?? 15,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post('/auth/onboarding', {
        name: form.name,
        businessType: form.businessType,
        gstin: form.gstin || null,
        currency: form.currency,
        timezone: form.timezone,
        settings: {
          amountTolerance: Number(form.amountTolerance),
          dateWindowDays: Number(form.dateWindowDays),
          duplicateWindowMinutes: Number(form.duplicateWindowMinutes),
        },
      });
      if (data.token) {
        localStorage.setItem('paisaproof_token', data.token);
      }
      if (data.business?.id) {
        localStorage.setItem('paisaproof_business_id', data.business.id);
      }
      await refreshMe();
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save business profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Building2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Business Profile & Matching Setup</h1>
            <p className="text-sm text-slate-600">
              Configure your merchant tenant and deterministic reconciliation tolerances.
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="onb-name" className="block text-sm font-medium text-slate-700 mb-1">
                Business Name <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <input
                id="onb-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
                placeholder="Sharma Retail & Supermart"
              />
            </div>

            <div>
              <label htmlFor="onb-type" className="block text-sm font-medium text-slate-700 mb-1">
                Business Type <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <input
                id="onb-type"
                required
                value={form.businessType}
                onChange={(e) => setForm({ ...form, businessType: e.target.value })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label htmlFor="onb-gstin" className="block text-sm font-medium text-slate-700 mb-1">
                GSTIN (Optional)
              </label>
              <input
                id="onb-gstin"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
                placeholder="27ABCDE1234F1Z5"
              />
            </div>

            <div>
              <label htmlFor="onb-currency" className="block text-sm font-medium text-slate-700 mb-1">
                Currency
              </label>
              <input
                id="onb-currency"
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <fieldset className="border border-slate-200 rounded-xl p-4">
            <legend className="px-2 text-sm font-semibold text-slate-800">
              Reconciliation Matching Guardrails
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-2">
              <div>
                <label htmlFor="onb-tol" className="block text-xs font-medium text-slate-600 mb-1">
                  Amount Tolerance (₹)
                </label>
                <input
                  id="onb-tol"
                  type="number"
                  step="0.5"
                  min="0"
                  value={form.amountTolerance}
                  onChange={(e) => setForm({ ...form, amountTolerance: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="onb-win" className="block text-xs font-medium text-slate-600 mb-1">
                  Date Window (Days)
                </label>
                <input
                  id="onb-win"
                  type="number"
                  min="0"
                  max="30"
                  value={form.dateWindowDays}
                  onChange={(e) => setForm({ ...form, dateWindowDays: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="onb-dup" className="block text-xs font-medium text-slate-600 mb-1">
                  Duplicate Window (Min)
                </label>
                <input
                  id="onb-dup"
                  type="number"
                  min="1"
                  max="1440"
                  value={form.duplicateWindowMinutes}
                  onChange={(e) => setForm({ ...form, duplicateWindowMinutes: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            </div>
          </fieldset>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            {saving ? 'Saving Profile...' : 'Complete Onboarding & Open Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
}
