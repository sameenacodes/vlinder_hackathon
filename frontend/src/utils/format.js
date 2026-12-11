export function formatINR(value) {
  const num = Number(value || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const CATEGORY_LABELS = {
  UNMATCHED_PAYMENT: 'Unmatched Payment',
  UNPAID_ORDER: 'Unpaid Order',
  DUPLICATE_PAYMENT: 'Duplicate Payment',
  AMOUNT_MISMATCH: 'Amount Mismatch',
  PARTIAL_PAYMENT: 'Partial Payment',
  UNCERTAIN_MATCH: 'Uncertain Match',
};

export const STATUS_COLORS = {
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  SUCCESS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  APPROVED: 'bg-blue-50 text-blue-700 border-blue-200',
  EXECUTED: 'bg-blue-50 text-blue-700 border-blue-200',
  RUNNING: 'bg-blue-50 text-blue-700 border-blue-200',
  HIGH: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  MEDIUM: 'bg-amber-50 text-amber-700 border-amber-200',
  LOW: 'bg-orange-50 text-orange-700 border-orange-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-700 border-amber-200',
  APPROVAL_REQUIRED: 'bg-amber-50 text-amber-700 border-amber-200',
  UNCERTAIN: 'bg-amber-50 text-amber-700 border-amber-200',
  OPEN: 'bg-rose-50 text-rose-700 border-rose-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  BLOCKED: 'bg-rose-50 text-rose-700 border-rose-200',
};
