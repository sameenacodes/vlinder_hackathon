# PaisaProof 3-Minute Hackathon Demo Guide

## Demo Credentials (Simulated Accounts)
- **Business Owner**: `owner@paisaproof.demo` / `Demo@1234`
- **Accountant (RBAC Demo)**: `accountant@paisaproof.demo` / `Demo@1234`
- **Admin**: `admin@paisaproof.demo` / `Demo@1234`
- **Second Tenant (Isolation Demo)**: `pharma@paisaproof.demo` / `Demo@1234`

## 3-Minute Script

### 0:00 – 0:25 | The Problem & Dashboard
- Log in as **Owner** (`owner@paisaproof.demo`) using the one-click Demo button.
- Show the **Dashboard** with real PostgreSQL metrics across 10 orders (₹8,000.00 expected) and 10 transactions (₹7,400.00 received).

### 0:25 – 0:50 | Data Import Center
- Open **Import Center**.
- Show CSV templates and drag-and-drop upload (`sample-data/demo-orders.csv` & `demo-transactions.csv`), live column mapping, invalid row detection, and duplicate import prevention.

### 0:50 – 1:40 | Autonomous AI Reconciliation
- Navigate to **AI Reconciliation Workspace** and click **Start AI Reconciliation**.
- Point out the active engine badge (`Live LLM` or `Deterministic Demo Agent`) and watch the 12-tool loop execute: `getOrders` -> `getTransactions` -> `normalizeTransactionData` -> `matchTransactions` -> `detectDuplicateTransactions` -> `detectPartialPayments` -> `detectAmountMismatches` -> `investigateDiscrepancy` -> `createApprovalRequest` -> `generateReconciliationReport`.
- Open **Agent Activity Monitor** to show step timestamps, latency (`ms`), input/output summaries, and verifiable JSON evidence.

### 1:40 – 2:20 | Discrepancy Breakdown
- Open **Discrepancy Center** and filter through all categories:
  - **Duplicate Payment**: `TXN005` (₹900 repeating `TXN004` 75s later on `ORD004`).
  - **Amount Mismatch**: `ORD005` expected ₹400, received `TXN006` ₹350 (-₹50 shortfall).
  - **Partial Payment**: `ORD006` expected ₹1,500, received `TXN007` (₹900) + `TXN008` (₹400) = ₹1,300 paid, ₹200 remaining.
  - **Uncertain Match**: `TXN009` (₹850) matched to `ORD009` via customer ref `CUST-KIRAN-09` (no `reference_id`).
  - **Unpaid Orders**: `ORD007` (₹600), `ORD008` (₹300), `ORD010` (₹1,000).
  - **Unmatched Payment**: `TXN010` (₹650, unknown UPI payer).

### 2:20 – 2:45 | Human Approval Gate & Verification
- Open **Approval Center**.
- Click **Approve & Verify** on a pending action (e.g., confirming `TXN009` -> `ORD009` or flagging `TXN005` duplicate).
- Show the live `Backend Verified` post-state badge and check **Settings -> Audit Logs** to prove traceability.

### 2:45 – 3:00 | Final Reconciliation Report
- Open **Reports**, show exact DB-calculated figures (4/10 fully matched = 40%, ₹5,000.00 reconciled, ₹3,000.00 outstanding), and click **Download PDF** / **Download CSV**.
