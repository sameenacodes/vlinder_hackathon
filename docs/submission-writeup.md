# PaisaProof — Hackathon Submission Write-Up

**Event:** Beyond the Chat Box – AI Agent Hackathon (Vlinder Campus Recruitment)  
**Project:** PaisaProof — Autonomous AI-Powered Financial Reconciliation Agent for Small Businesses

---

## 1. Problem Statement
Small merchants (retail stores, supermarkets, pharmacies, restaurants) receive daily payments across UPI, NEFT/IMPS bank transfers, cards, and cash. Reconciling payment settlement statements against business orders manually is slow and error-prone, frequently leading to:
- Unmatched bank/UPI statement entries
- Unpaid or misclassified orders
- Duplicate payment gateway/UPI events
- Partial installment payments mixed up with duplicates
- Amount shortfalls or overpayments

## 2. System Architecture
PaisaProof places an **autonomous, tool-calling AI agent** at the center of a full-stack fintech platform (`React + Vite + Tailwind + Recharts` frontend, `Node.js + Express + Zod + Decimal.js` backend, `PostgreSQL + Prisma` 14-table database):

1. **Configurable LLM Provider Adapter (`backend/src/agents/llmAdapter.js`)**: Supports live function/tool calling with Gemini, OpenAI, and Anthropic via environment variables, plus an explicitly labelled Deterministic Demo Mode (`DEMO_MODE`) using identical tool schemas when no live billing key is active.
2. **Autonomous Agent Orchestrator (`backend/src/agents/orchestrator.js`)**: Runs an iterative loop (`getOrders` → `getTransactions` → `normalizeTransactionData` → `matchTransactions` → `detectDuplicateTransactions` / `detectPartialPayments` / `detectAmountMismatches` → `investigateDiscrepancy` → `createApprovalRequest` → `generateReconciliationReport`) bounded by max tool-call limits (`20`), execution timeout (`90s`), and retry limits (`2`).
3. **4-Level Deterministic Reconciliation Engine (`backend/src/reconciliation/engine.js`)**:
   - **Level 1**: Exact `order_id` ↔ `reference_id` (High confidence)
   - **Level 2**: Exact amount + compatible date window + payment method (Medium confidence)
   - **Level 3**: Customer/payer reference + exact amount (Medium confidence, flagged as `UNCERTAIN_MATCH` until human confirmation)
   - **Level 4**: Fuzzy amount/name candidate (Low confidence, never auto-confirmed)
   - Uses `decimal.js` for all monetary math, separates duplicate payment events from legitimate multi-installment partial payments, and preserves raw imported records.

## 3. How Safety Is Handled
- **Mandatory Human-in-the-Loop Approval Gate**: Sensitive actions (resolving discrepancies, confirming uncertain matches, flagging duplicate refunds, updating order statuses) are queued in `approval_requests` as `PENDING`. `executeApprovedAction()` re-verifies in PostgreSQL that `status === 'APPROVED'` and the reviewer holds `OWNER` or `ADMIN` authorization before executing inside a Prisma transaction.
- **Post-Action Verification**: `verifyActionResult()` re-reads live database records after execution and records verification proof before marking `VERIFIED`.
- **Backend RBAC & Tenant Isolation**: JWT + bcrypt auth; `ACCOUNTANT` users are blocked (`403 Forbidden`) from approving/rejecting; every query and tool call is scoped strictly to the authenticated `businessId`.
- **No Unrestricted SQL & Prompt-Injection Protection**: The AI only calls 12 Zod-validated backend tools. `sanitizeUserInstruction()` strips and audit-logs unsafe override attempts.
- **Immutable Audit Logs**: All logins, CSV imports, reconciliation runs, blocked unapproved calls, approvals, rejections, and verifications are logged in `audit_logs`.

## 4. Evidence That It Works
- **Automated Test Suite (`18/18` passing, `0` failed)** across `backend/tests/reconciliation.test.js`, `backend/tests/unit_extra.test.js`, and `backend/tests/integration.test.js`:
  - Verifies exact matching, amount mismatch (`ORD005` ₹400 vs `TXN006` ₹350), duplicate detection (`TXN005` on `ORD004`), multi-installment partial payment balance (`ORD006` ₹1,500 vs ₹900+₹400), unpaid orders, unmatched transactions, cross-tenant `403` isolation, Accountant `403` RBAC block, agent unapproved-execution block, live DB verification, duplicate CSV import prevention, and PDF/CSV report generation.
- **Production Build & Live API**: `vite build` passes cleanly (`0` errors) and live PostgreSQL + Express + React endpoints serve real database-computed metrics and downloadable CSV/PDF reports.
