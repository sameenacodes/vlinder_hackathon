# PaisaProof System Architecture

## Overview
PaisaProof is an autonomous AI-powered financial reconciliation platform designed for small businesses (retail, supermarkets, pharmacies, restaurants). It combines a deterministic decimal-safe matching engine with an iterative LLM tool-calling orchestrator and a mandatory human-in-the-loop approval gate.

## Component Architecture

```
+-------------------------------------------------------------------+
|                        React + Vite + Tailwind                    |
|  Dashboard | Import Center | AI Workspace | Activity Monitor      |
|  Discrepancies | Approval Center | History | Reports | Settings   |
+-------------------------------------------------------------------+
                                  | REST API (JWT + x-business-id)
                                  v
+-------------------------------------------------------------------+
|                    Express.js REST API + RBAC                     |
|  Auth/JWT | Tenant Isolation | Zod Validators | Multer CSV | PDF  |
+-------------------------------------------------------------------+
          |                                         |
          v                                         v
+---------------------------------+   +-----------------------------+
|  Autonomous Agent Orchestrator  |   | Deterministic Recon Engine  |
|  - Configurable LLM Adapter     |-->| - Decimal.js monetary math  |
|    (Gemini / OpenAI / Anthropic |   | - 4-Level priority matching |
|     + Explicit Demo Mode)       |   | - Duplicate vs Partial split|
|  - 12 Zod-validated Tools       |   | - Confidence scoring        |
|  - Guardrails (Max calls/time)  |   +-----------------------------+
+---------------------------------+                 |
          |                                         v
          |                           +-----------------------------+
          +-------------------------->|     PostgreSQL + Prisma     |
                                      | 14 Normalized Tenant Tables |
                                      +-----------------------------+
```

## Agent Iterative Tool-Calling Loop
1. **Task Received**: User submits a reconciliation instruction; `sanitizeUserInstruction()` screens prompt-injection directives.
2. **Data Retrieval**: Agent invokes `getOrders()` and `getTransactions()` scoped strictly to `businessId`.
3. **Normalization**: `normalizeTransactionData()` standardizes dates, payment rails (`NEFT`/`IMPS` -> `BANK_TRANSFER`), references, and statuses without mutating raw amounts.
4. **Matching**: `matchTransactions()` runs the 4-level engine and persists a `ReconciliationRun`.
5. **Anomaly Investigation**: Agent selectively calls `detectDuplicateTransactions()`, `detectPartialPayments()`, `detectAmountMismatches()`, and `investigateDiscrepancy()` based on actual findings.
6. **Approval Gate**: Agent calls `createApprovalRequest()` for sensitive actions (marking discrepancies resolved, flagging duplicate refunds, confirming uncertain matches).
7. **Report Generation**: `generateReconciliationReport()` calculates totals strictly from persisted database rows.
8. **Execution & Verification**: Only after an `OWNER` or `ADMIN` approves the request can `executeApprovedAction()` and `verifyActionResult()` run and verify live post-state.
