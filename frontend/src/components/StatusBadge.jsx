import React from 'react';
import { STATUS_COLORS } from '../utils/format';

export default function StatusBadge({ value, label }) {
  const key = String(value || '').toUpperCase();
  const cls = STATUS_COLORS[key] || 'bg-slate-100 text-slate-700 border-slate-200';
  const text = label || String(value || 'UNKNOWN').replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}
    >
      {text}
    </span>
  );
}
