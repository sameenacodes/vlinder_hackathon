import Decimal from 'decimal.js';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export function toDecimal(value) {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  if (value instanceof Decimal) {
    return value;
  }
  const cleaned = typeof value === 'string' ? value.replace(/[₹,\s]/g, '') : value;
  return new Decimal(cleaned);
}

export function toMoneyNumber(value) {
  return Number(toDecimal(value).toFixed(2));
}

export function toMoneyString(value) {
  return toDecimal(value).toFixed(2);
}

export function addMoney(a, b) {
  return toDecimal(a).plus(toDecimal(b));
}

export function subMoney(a, b) {
  return toDecimal(a).minus(toDecimal(b));
}

export function absDiffMoney(a, b) {
  return toDecimal(a).minus(toDecimal(b)).abs();
}

export function isWithinTolerance(a, b, tolerance = 0.01) {
  return absDiffMoney(a, b).lte(toDecimal(tolerance));
}

export function formatINR(value) {
  const num = toMoneyNumber(value);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}
