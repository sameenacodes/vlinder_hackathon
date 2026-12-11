import prisma from '../database/prisma.js';
import {
  addMoney,
  subMoney,
  absDiffMoney,
  isWithinTolerance,
  toDecimal,
  toMoneyNumber,
  toMoneyString,
} from '../utils/money.js';
import { normalizeOrderRecord, normalizeTransactionRecord } from './normalizer.js';
import { recordAuditLog } from '../utils/audit.js';

export const DEFAULT_RECONCILIATION_SETTINGS = {
  amountTolerance: 1.0,
  dateWindowDays: 3,
  duplicateWindowMinutes: 15,
  fuzzyAmountPercent: 0.15,
};

function daysBetween(dateA, dateB) {
  if (!dateA || !dateB) return Infinity;
  const ms = Math.abs(new Date(dateA).getTime() - new Date(dateB).getTime());
  return ms / (1000 * 60 * 60 * 24);
}

function minutesBetween(dateA, dateB) {
  if (!dateA || !dateB) return Infinity;
  const ms = Math.abs(new Date(dateA).getTime() - new Date(dateB).getTime());
  return ms / (1000 * 60);
}

function tokenOverlapScore(strA, strB) {
  if (!strA || !strB) return 0;
  const aTokens = String(strA)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  const bLower = String(strB).toLowerCase();
  if (aTokens.length === 0) return 0;
  let hits = 0;
  for (const token of aTokens) {
    if (bLower.includes(token)) hits += 1;
  }
  return hits / aTokens.length;
}

/**
 * Pure deterministic reconciliation engine operating on orders & transactions.
 * Enforces decimal-safe math, 4-level priority matching, duplicate vs partial separation,
 * and explainable confidence/evidence without mutating original records.
 */
export function reconcileDataset(rawOrders, rawTransactions, customSettings = {}) {
  const settings = { ...DEFAULT_RECONCILIATION_SETTINGS, ...customSettings };
  const orders = rawOrders.map(normalizeOrderRecord);
  const transactions = rawTransactions.map(normalizeTransactionRecord);

  const orderByCode = new Map();
  for (const order of orders) {
    if (order.normalizedCode) {
      orderByCode.set(order.normalizedCode, order);
    }
  }

  // Track which transactions and orders have been assigned
  const consumedTxnIds = new Set();
  const duplicateTxnIds = new Set();
  const orderAssignedTxns = new Map(); // orderId -> array of { txn, matchLevel, confidence, confidenceScore, status, isPartial, evidence }
  const matches = [];
  const discrepancies = [];

  // Filter valid credit transactions for matching
  const eligibleTxns = transactions.filter((t) => {
    const type = String(t.transactionType || 'CREDIT').toUpperCase();
    return (
      (type === 'CREDIT' || type === 'PAYMENT') &&
      (t.normalizedStatus === 'SUCCESS' || t.normalizedStatus === 'PARTIAL')
    );
  });

  // ---------------------------------------------------------------------------
  // STEP 1: Duplicate Transaction Detection
  // Distinguish confirmed duplicates from legitimate partial payments.
  // ---------------------------------------------------------------------------
  const seenTxnCodes = new Set();
  const sortedEligible = [...eligibleTxns].sort((a, b) => {
    const da = a.normalizedDate ? a.normalizedDate.getTime() : 0;
    const db = b.normalizedDate ? b.normalizedDate.getTime() : 0;
    return da - db;
  });

  const duplicateGroups = new Map();
  for (const txn of sortedEligible) {
    // Exact duplicate transactionCode check
    if (seenTxnCodes.has(txn.normalizedCode)) {
      duplicateTxnIds.add(txn.id || txn.transactionCode);
      consumedTxnIds.add(txn.id || txn.transactionCode);
      discrepancies.push({
        orderId: null,
        transactionId: txn.id || null,
        transactionCode: txn.transactionCode,
        category: 'DUPLICATE_PAYMENT',
        expectedAmount: 0,
        receivedAmount: txn.amountNum,
        differenceAmount: txn.amountNum,
        detectionReason: `Duplicate transaction ID ${txn.transactionCode} detected.`,
        agentRecommendation:
          'Hold duplicate transaction record and verify with payment gateway settlement report before marking resolved.',
        supportingEvidence: {
          rule: 'EXACT_DUPLICATE_TRANSACTION_ID',
          transactionCode: txn.transactionCode,
          amount: txn.amountNum,
        },
      });
      continue;
    }
    seenTxnCodes.add(txn.normalizedCode);

    // Near-duplicate event signature: same reference + same amount + same payer + same method
    const sig = [
      txn.normalizedRef || 'NO_REF',
      toMoneyString(txn.amountDecimal),
      txn.normalizedPayer || 'NO_PAYER',
      txn.normalizedMethod,
    ].join('|');

    if (!duplicateGroups.has(sig)) {
      duplicateGroups.set(sig, []);
    }
    duplicateGroups.get(sig).push(txn);
  }

  for (const [, group] of duplicateGroups.entries()) {
    if (group.length <= 1) continue;
    const primary = group[0];
    const targetOrder = primary.normalizedRef ? orderByCode.get(primary.normalizedRef) : null;

    for (let i = 1; i < group.length; i += 1) {
      const candidate = group[i];
      const minsApart = minutesBetween(primary.normalizedDate, candidate.normalizedDate);
      const isMarkedPartial = candidate.normalizedStatus === 'PARTIAL' || primary.normalizedStatus === 'PARTIAL';

      // Check if legitimate equal-amount installment (partial payments summing <= expectedAmount)
      const combinedAmount = addMoney(primary.amountDecimal, candidate.amountDecimal);
      const couldBeLegitPartial =
        targetOrder &&
        (isMarkedPartial || minsApart > settings.duplicateWindowMinutes) &&
        combinedAmount.lte(addMoney(targetOrder.expectedAmountDecimal, settings.amountTolerance));

      if (!couldBeLegitPartial) {
        const key = candidate.id || candidate.transactionCode;
        duplicateTxnIds.add(key);
        consumedTxnIds.add(key);
        discrepancies.push({
          orderId: targetOrder?.id || null,
          orderCode: targetOrder?.orderCode || null,
          transactionId: candidate.id || null,
          transactionCode: candidate.transactionCode,
          category: 'DUPLICATE_PAYMENT',
          expectedAmount: targetOrder ? targetOrder.expectedAmountNum : 0,
          receivedAmount: candidate.amountNum,
          differenceAmount: candidate.amountNum,
          detectionReason: `Confirmed duplicate payment event: ${candidate.transactionCode} repeats ${primary.transactionCode} (₹${toMoneyString(candidate.amountDecimal)}) ${Number.isFinite(minsApart) ? `${minsApart.toFixed(1)} min apart` : 'with identical metadata'} for ${primary.normalizedRef || 'same payer'}.`,
          agentRecommendation:
            'Flag duplicate charge for customer refund approval and verify bank settlement batch.',
          supportingEvidence: {
            rule: 'DUPLICATE_PAYMENT_EVENT',
            primaryTransactionCode: primary.transactionCode,
            duplicateTransactionCode: candidate.transactionCode,
            referenceId: candidate.referenceId,
            payerReference: candidate.payerReference,
            amount: candidate.amountNum,
            minutesApart: Number.isFinite(minsApart) ? Number(minsApart.toFixed(2)) : null,
          },
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // STEP 2: Level 1 Matching — Exact referenceId -> orderCode
  // ---------------------------------------------------------------------------
  const refBuckets = new Map();
  for (const txn of sortedEligible) {
    const key = txn.id || txn.transactionCode;
    if (consumedTxnIds.has(key)) continue;
    if (txn.normalizedRef && orderByCode.has(txn.normalizedRef)) {
      if (!refBuckets.has(txn.normalizedRef)) {
        refBuckets.set(txn.normalizedRef, []);
      }
      refBuckets.get(txn.normalizedRef).push(txn);
    }
  }

  for (const [orderCodeKey, bucket] of refBuckets.entries()) {
    const order = orderByCode.get(orderCodeKey);
    let totalBucketAmount = toDecimal(0);
    for (const txn of bucket) {
      totalBucketAmount = addMoney(totalBucketAmount, txn.amountDecimal);
    }

    const diff = subMoney(totalBucketAmount, order.expectedAmountDecimal);
    const absDiff = diff.abs();
    const isExactTotal = isWithinTolerance(totalBucketAmount, order.expectedAmountDecimal, settings.amountTolerance);
    const isMultiTxn = bucket.length > 1;
    const anyPartialStatus = bucket.some((t) => t.normalizedStatus === 'PARTIAL');

    const bucketMatches = [];
    for (const txn of bucket) {
      const key = txn.id || txn.transactionCode;
      consumedTxnIds.add(key);

      const isPartial = isMultiTxn || anyPartialStatus || (!isExactTotal && totalBucketAmount.lt(order.expectedAmountDecimal) && anyPartialStatus);
      const score = isExactTotal ? (absDiff.eq(0) ? 100 : 97) : 88;
      const evidence = {
        rule: 'LEVEL_1_EXACT_REFERENCE',
        matchedOrderCode: order.orderCode,
        transactionReference: txn.referenceId,
        expectedAmount: order.expectedAmountNum,
        transactionAmount: txn.amountNum,
        bucketTotalReceived: toMoneyNumber(totalBucketAmount),
        methodMatch: order.normalizedMethod === txn.normalizedMethod,
        dateDeltaDays: Number(daysBetween(order.normalizedDate, txn.normalizedDate).toFixed(2)),
      };

      const matchObj = {
        orderId: order.id || null,
        orderCode: order.orderCode,
        transactionId: txn.id || null,
        transactionCode: txn.transactionCode,
        matchLevel: 1,
        confidence: 'HIGH',
        confidenceScore: score,
        matchedAmount: txn.amountNum,
        isPartial,
        status: 'CONFIRMED',
        evidence,
      };
      matches.push(matchObj);
      bucketMatches.push(matchObj);
    }

    orderAssignedTxns.set(order.id || order.orderCode, bucketMatches);

    if (!isExactTotal) {
      if (isMultiTxn || anyPartialStatus) {
        const remaining = subMoney(order.expectedAmountDecimal, totalBucketAmount);
        discrepancies.push({
          orderId: order.id || null,
          orderCode: order.orderCode,
          transactionId: bucket[bucket.length - 1].id || null,
          transactionCode: bucket.map((b) => b.transactionCode).join(', '),
          category: 'PARTIAL_PAYMENT',
          expectedAmount: order.expectedAmountNum,
          receivedAmount: toMoneyNumber(totalBucketAmount),
          differenceAmount: toMoneyNumber(remaining),
          detectionReason: `Order ${order.orderCode} received ${bucket.length} partial payment(s) totaling ₹${toMoneyString(totalBucketAmount)} against expected ₹${toMoneyString(order.expectedAmountDecimal)}. Remaining balance: ₹${toMoneyString(remaining)}.`,
          agentRecommendation:
            remaining.gt(0)
              ? `Follow up with ${order.customerName} for remaining balance of ₹${toMoneyString(remaining)} or approve partial settlement.`
              : `Over-collection via multiple payments by ₹${toMoneyString(remaining.abs())}; initiate refund approval.`,
          supportingEvidence: {
            rule: 'PARTIAL_PAYMENT_AGGREGATION',
            orderCode: order.orderCode,
            transactions: bucket.map((b) => ({
              transactionCode: b.transactionCode,
              amount: b.amountNum,
              date: b.transactionDate,
              status: b.paymentStatus,
            })),
            totalPaid: toMoneyNumber(totalBucketAmount),
            remainingBalance: toMoneyNumber(remaining),
          },
        });
      } else {
        const signedDiff = toMoneyNumber(subMoney(totalBucketAmount, order.expectedAmountDecimal));
        const shortfallOrExcess = signedDiff < 0 ? `shortfall of ₹${toMoneyString(absDiff)}` : `excess of ₹${toMoneyString(absDiff)}`;
        discrepancies.push({
          orderId: order.id || null,
          orderCode: order.orderCode,
          transactionId: bucket[0].id || null,
          transactionCode: bucket[0].transactionCode,
          category: 'AMOUNT_MISMATCH',
          expectedAmount: order.expectedAmountNum,
          receivedAmount: toMoneyNumber(totalBucketAmount),
          differenceAmount: toMoneyNumber(absDiff),
          detectionReason: `Order ${order.orderCode} expected ₹${toMoneyString(order.expectedAmountDecimal)}, but ${bucket[0].transactionCode} settled ₹${toMoneyString(totalBucketAmount)} (${shortfallOrExcess}).`,
          agentRecommendation:
            signedDiff < 0
              ? `Request balance payment of ₹${toMoneyString(absDiff)} from ${order.customerName} or request approval to write off minor variance.`
              : `Verify overpayment of ₹${toMoneyString(absDiff)} and create refund approval request if required.`,
          supportingEvidence: {
            rule: 'AMOUNT_MISMATCH',
            orderCode: order.orderCode,
            transactionCode: bucket[0].transactionCode,
            expectedAmount: order.expectedAmountNum,
            receivedAmount: toMoneyNumber(totalBucketAmount),
            signedDifference: signedDiff,
          },
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // STEP 3: Level 2 & Level 3 Matching (No exact order ref; use amount, date, customer ref)
  // NOTE: Matches without an exact order reference are NOT auto-confirmed if uncertain;
  // Level 2/3/4 matches are recorded with explainable confidence and flagged for verification.
  // ---------------------------------------------------------------------------
  const unmatchedOrders = () =>
    orders.filter((o) => !orderAssignedTxns.has(o.id || o.orderCode));

  for (const txn of sortedEligible) {
    const txnKey = txn.id || txn.transactionCode;
    if (consumedTxnIds.has(txnKey)) continue;

    const candidates = [];
    for (const order of unmatchedOrders()) {
      const exactAmt = isWithinTolerance(txn.amountDecimal, order.expectedAmountDecimal, settings.amountTolerance);
      const dayDelta = daysBetween(order.normalizedDate, txn.normalizedDate);
      const withinDateWindow = dayDelta <= settings.dateWindowDays;
      const custRefMatch =
        Boolean(order.normalizedCustomerRef) &&
        Boolean(txn.normalizedPayer) &&
        (txn.normalizedPayer.includes(order.normalizedCustomerRef) ||
          order.normalizedCustomerRef.includes(txn.normalizedPayer));
      const nameOverlap = tokenOverlapScore(order.customerName, txn.payerReference);
      const methodMatch = order.normalizedMethod === txn.normalizedMethod;

      if (exactAmt && (custRefMatch || nameOverlap >= 0.5) && withinDateWindow) {
        candidates.push({
          order,
          matchLevel: 3,
          confidence: 'MEDIUM',
          confidenceScore: custRefMatch ? 82 : 72,
          reason: custRefMatch
            ? `Exact amount ₹${toMoneyString(txn.amountDecimal)} + customer reference match (${order.customerReference}) within ${dayDelta.toFixed(1)}d, but transaction lacks order reference_id.`
            : `Exact amount ₹${toMoneyString(txn.amountDecimal)} + payer name overlap within ${dayDelta.toFixed(1)}d, missing order reference_id.`,
          custRefMatch,
          nameOverlap,
          methodMatch,
          dayDelta,
        });
      } else if (exactAmt && withinDateWindow && methodMatch) {
        candidates.push({
          order,
          matchLevel: 2,
          confidence: 'MEDIUM',
          confidenceScore: 68,
          reason: `Exact amount ₹${toMoneyString(txn.amountDecimal)} + compatible ${txn.normalizedMethod} method within ${dayDelta.toFixed(1)}d, but missing reference_id.`,
          custRefMatch: false,
          nameOverlap,
          methodMatch,
          dayDelta,
        });
      } else if (
        !exactAmt &&
        withinDateWindow &&
        (custRefMatch || nameOverlap >= 0.5) &&
        absDiffMoney(txn.amountDecimal, order.expectedAmountDecimal).lte(
          order.expectedAmountDecimal.times(settings.fuzzyAmountPercent)
        )
      ) {
        candidates.push({
          order,
          matchLevel: 4,
          confidence: 'LOW',
          confidenceScore: 48,
          reason: `Fuzzy candidate: customer signal matches ${order.customerName}, date delta ${dayDelta.toFixed(1)}d, amount differs (₹${txn.amountNum} vs ₹${order.expectedAmountNum}).`,
          custRefMatch,
          nameOverlap,
          methodMatch,
          dayDelta,
        });
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.confidenceScore - a.confidenceScore);
      const best = candidates[0];
      const order = best.order;
      consumedTxnIds.add(txnKey);

      const matchObj = {
        orderId: order.id || null,
        orderCode: order.orderCode,
        transactionId: txn.id || null,
        transactionCode: txn.transactionCode,
        matchLevel: best.matchLevel,
        confidence: best.confidence,
        confidenceScore: best.confidenceScore,
        matchedAmount: txn.amountNum,
        isPartial: false,
        status: 'UNCERTAIN',
        evidence: {
          rule: `LEVEL_${best.matchLevel}_CANDIDATE_MATCH`,
          reason: best.reason,
          customerReferenceMatch: best.custRefMatch,
          nameOverlapScore: Number(best.nameOverlap.toFixed(2)),
          methodMatch: best.methodMatch,
          dateDeltaDays: Number(best.dayDelta.toFixed(2)),
          candidateCount: candidates.length,
        },
      };

      matches.push(matchObj);
      orderAssignedTxns.set(order.id || order.orderCode, [matchObj]);

      const diffAmt = toMoneyNumber(absDiffMoney(order.expectedAmountDecimal, txn.amountDecimal));
      discrepancies.push({
        orderId: order.id || null,
        orderCode: order.orderCode,
        transactionId: txn.id || null,
        transactionCode: txn.transactionCode,
        category: 'UNCERTAIN_MATCH',
        expectedAmount: order.expectedAmountNum,
        receivedAmount: txn.amountNum,
        differenceAmount: diffAmt,
        detectionReason: best.reason,
        agentRecommendation: `Review evidence linking ${txn.transactionCode} to ${order.orderCode} (${order.customerName}) and approve match confirmation.`,
        supportingEvidence: matchObj.evidence,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // STEP 4: Remaining Unpaid Orders & Unmatched Transactions
  // ---------------------------------------------------------------------------
  for (const order of orders) {
    const key = order.id || order.orderCode;
    if (!orderAssignedTxns.has(key)) {
      discrepancies.push({
        orderId: order.id || null,
        orderCode: order.orderCode,
        transactionId: null,
        transactionCode: null,
        category: 'UNPAID_ORDER',
        expectedAmount: order.expectedAmountNum,
        receivedAmount: 0,
        differenceAmount: order.expectedAmountNum,
        detectionReason: `Order ${order.orderCode} (${order.customerName}, ₹${toMoneyString(order.expectedAmountDecimal)}) has no matching payment record.`,
        agentRecommendation: `Verify whether ${order.paymentMethod} payment from ${order.customerName} is pending settlement or mark order unpaid after customer follow-up.`,
        supportingEvidence: {
          rule: 'NO_PAYMENT_RECORD',
          orderCode: order.orderCode,
          customerName: order.customerName,
          customerReference: order.customerReference,
          orderDate: order.orderDate,
          paymentMethod: order.paymentMethod,
        },
      });
    }
  }

  for (const txn of eligibleTxns) {
    const key = txn.id || txn.transactionCode;
    if (!consumedTxnIds.has(key)) {
      discrepancies.push({
        orderId: null,
        orderCode: null,
        transactionId: txn.id || null,
        transactionCode: txn.transactionCode,
        category: 'UNMATCHED_PAYMENT',
        expectedAmount: 0,
        receivedAmount: txn.amountNum,
        differenceAmount: txn.amountNum,
        detectionReason: `Unidentified payment ${txn.transactionCode} of ₹${toMoneyString(txn.amountDecimal)} (ref: ${txn.referenceId || 'NONE'}, payer: ${txn.payerReference || 'UNKNOWN'}) could not be matched to any business order.`,
        agentRecommendation:
          'Investigate bank/UPI narration with customer or link to an offline invoice via human approval.',
        supportingEvidence: {
          rule: 'UNMATCHED_TRANSACTION',
          transactionCode: txn.transactionCode,
          referenceId: txn.referenceId,
          payerReference: txn.payerReference,
          amount: txn.amountNum,
          paymentMethod: txn.paymentMethod,
          transactionDate: txn.transactionDate,
        },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // STEP 5: Exact Decimal-Safe Totals
  // ---------------------------------------------------------------------------
  let totalExpected = toDecimal(0);
  for (const o of orders) {
    totalExpected = addMoney(totalExpected, o.expectedAmountDecimal);
  }

  let totalReceived = toDecimal(0);
  for (const t of eligibleTxns) {
    totalReceived = addMoney(totalReceived, t.amountDecimal);
  }

  let totalReconciled = toDecimal(0);
  let matchedOrdersCount = 0;
  for (const o of orders) {
    const assigned = orderAssignedTxns.get(o.id || o.orderCode) || [];
    const confirmed = assigned.filter((m) => m.status === 'CONFIRMED');
    if (confirmed.length > 0) {
      let sumConfirmed = toDecimal(0);
      for (const m of confirmed) {
        sumConfirmed = addMoney(sumConfirmed, m.matchedAmount);
      }
      const capped = sumConfirmed.gt(o.expectedAmountDecimal) ? o.expectedAmountDecimal : sumConfirmed;
      totalReconciled = addMoney(totalReconciled, capped);
      if (isWithinTolerance(sumConfirmed, o.expectedAmountDecimal, settings.amountTolerance)) {
        matchedOrdersCount += 1;
      }
    }
  }

  let totalDiscrepancy = toDecimal(0);
  for (const d of discrepancies) {
    totalDiscrepancy = addMoney(totalDiscrepancy, absDiffMoney(d.differenceAmount, 0));
  }

  const completionPct =
    orders.length > 0
      ? Number(((matchedOrdersCount / orders.length) * 100).toFixed(2))
      : 0;

  const counts = {
    totalOrders: orders.length,
    totalTransactions: transactions.length,
    matchedCount: matchedOrdersCount,
    confirmedMatchesCount: matches.filter((m) => m.status === 'CONFIRMED').length,
    unmatchedCount: discrepancies.filter((d) => d.category === 'UNMATCHED_PAYMENT').length,
    unpaidOrderCount: discrepancies.filter((d) => d.category === 'UNPAID_ORDER').length,
    duplicateCount: discrepancies.filter((d) => d.category === 'DUPLICATE_PAYMENT').length,
    mismatchCount: discrepancies.filter((d) => d.category === 'AMOUNT_MISMATCH').length,
    partialCount: discrepancies.filter((d) => d.category === 'PARTIAL_PAYMENT').length,
    uncertainCount: discrepancies.filter((d) => d.category === 'UNCERTAIN_MATCH').length,
  };

  return {
    settings,
    counts,
    totals: {
      totalExpectedAmount: toMoneyNumber(totalExpected),
      totalReceivedAmount: toMoneyNumber(totalReceived),
      totalReconciledAmount: toMoneyNumber(totalReconciled),
      totalDiscrepancyAmount: toMoneyNumber(totalDiscrepancy),
      completionPct,
    },
    matches,
    discrepancies,
    duplicateTransactionCodes: [...duplicateTxnIds],
  };
}

/**
 * Normalize transactions in the database without mutating raw amounts or dates.
 */
export async function normalizeBusinessTransactions(businessId) {
  const txns = await prisma.paymentTransaction.findMany({
    where: { businessId },
    orderBy: { transactionDate: 'asc' },
  });

  let updatedCount = 0;
  for (const txn of txns) {
    const norm = normalizeTransactionRecord(txn);
    await prisma.paymentTransaction.update({
      where: { id: txn.id },
      data: {
        normalizedDate: norm.normalizedDate,
        normalizedRef: norm.normalizedRef,
        normalizedPayer: norm.normalizedPayer,
        normalizedMethod: norm.normalizedMethod,
        normalizedStatus: norm.normalizedStatus,
        isNormalized: true,
      },
    });
    updatedCount += 1;
  }

  return {
    normalizedCount: updatedCount,
    sample: txns.slice(0, 5).map((t) => {
      const n = normalizeTransactionRecord(t);
      return {
        transactionCode: t.transactionCode,
        normalizedRef: n.normalizedRef,
        normalizedMethod: n.normalizedMethod,
        normalizedStatus: n.normalizedStatus,
      };
    }),
  };
}

/**
 * Execute reconciliation against persisted PostgreSQL records for a single tenant
 * and store the resulting ReconciliationRun, ReconciliationMatch, and Discrepancy rows.
 */
export async function runReconciliationInDb({ businessId, triggeredById, settingsOverride = {} }) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
  });
  if (!business) {
    throw new Error('Business not found');
  }

  const [orders, transactions] = await Promise.all([
    prisma.order.findMany({ where: { businessId }, orderBy: { orderCode: 'asc' } }),
    prisma.paymentTransaction.findMany({ where: { businessId }, orderBy: { transactionDate: 'asc' } }),
  ]);

  const mergedSettings = {
    ...DEFAULT_RECONCILIATION_SETTINGS,
    ...(typeof business.settings === 'object' && business.settings ? business.settings : {}),
    ...settingsOverride,
  };

  const result = reconcileDataset(orders, transactions, mergedSettings);

  const run = await prisma.$transaction(async (tx) => {
    const createdRun = await tx.reconciliationRun.create({
      data: {
        businessId,
        triggeredById,
        status: result.discrepancies.length > 0 ? 'APPROVAL_REQUIRED' : 'COMPLETED',
        totalOrders: result.counts.totalOrders,
        totalTransactions: result.counts.totalTransactions,
        matchedCount: result.counts.matchedCount,
        unmatchedCount: result.counts.unmatchedCount,
        duplicateCount: result.counts.duplicateCount,
        mismatchCount: result.counts.mismatchCount,
        partialCount: result.counts.partialCount,
        uncertainCount: result.counts.uncertainCount,
        unpaidOrderCount: result.counts.unpaidOrderCount,
        totalExpectedAmount: toMoneyString(result.totals.totalExpectedAmount),
        totalReceivedAmount: toMoneyString(result.totals.totalReceivedAmount),
        totalReconciledAmount: toMoneyString(result.totals.totalReconciledAmount),
        totalDiscrepancyAmount: toMoneyString(result.totals.totalDiscrepancyAmount),
        completionPct: result.totals.completionPct.toFixed(2),
        summary: {
          counts: result.counts,
          totals: result.totals,
          settings: result.settings,
        },
        completedAt: new Date(),
      },
    });

    if (result.matches.length > 0) {
      await tx.reconciliationMatch.createMany({
        data: result.matches.map((m) => ({
          runId: createdRun.id,
          businessId,
          orderId: m.orderId,
          transactionId: m.transactionId,
          matchLevel: m.matchLevel,
          confidence: m.confidence,
          confidenceScore: m.confidenceScore.toFixed(2),
          matchedAmount: toMoneyString(m.matchedAmount),
          isPartial: m.isPartial,
          status: m.status,
          evidence: m.evidence,
        })),
      });
    }

    if (result.discrepancies.length > 0) {
      await tx.discrepancy.createMany({
        data: result.discrepancies.map((d) => ({
          runId: createdRun.id,
          businessId,
          orderId: d.orderId,
          transactionId: d.transactionId,
          category: d.category,
          expectedAmount: toMoneyString(d.expectedAmount),
          receivedAmount: toMoneyString(d.receivedAmount),
          differenceAmount: toMoneyString(d.differenceAmount),
          detectionReason: d.detectionReason,
          agentRecommendation: d.agentRecommendation,
          supportingEvidence: d.supportingEvidence,
          resolutionStatus: 'OPEN',
        })),
      });
    }

    await recordAuditLog({
      businessId,
      userId: triggeredById,
      actorType: 'SYSTEM',
      action: 'RECONCILIATION_RUN_CREATED',
      entityType: 'ReconciliationRun',
      entityId: createdRun.id,
      details: {
        counts: result.counts,
        totals: result.totals,
      },
      tx,
    });

    return createdRun;
  });

  const fullRun = await prisma.reconciliationRun.findUnique({
    where: { id: run.id },
    include: {
      matches: {
        include: { order: true, transaction: true },
      },
      discrepancies: {
        include: { order: true, transaction: true },
      },
    },
  });

  return fullRun;
}
