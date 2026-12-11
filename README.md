# PaisaProof — Autonomous AI-Powered Financial Reconciliation Agent

PaisaProof is an autonomous, multi-tenant financial reconciliation platform built for small businesses (retail shops, supermarkets, pharmacies, restaurants) that accept payments across UPI, bank transfers (NEFT/IMPS/RTGS), cards, and cash.

Instead of a static CRUD dashboard with an attached chatbot, PaisaProof puts an **autonomous tool-calling AI agent** at the center of the financial reconciliation workflow—backed by a **decimal-safe deterministic matching engine**, **strict tenant isolation**, **role-based access control (RBAC)**, and a **mandatory human-in-the-loop approval gate**.

---

## 1. Problem Statement
Small merchants process hundreds of daily orders and payment settlements across fragmented channels, leading to:
- Successful payments failing to match orders (`UNPAID_ORDER` / `UNCERTAIN_MATCH`)
- Duplicate payment gateway/UPI events (`DUPLICATE_PAYMENT`)
- Shortfalls or overpayments (`AMOUNT_MISMATCH`)
- Split/installment payments (`PARTIAL_PAYMENT`)
- Unidentified bank/UPI statement credits (`UNMATCHED_PAYMENT`)
- Hours of error-prone manual spreadsheet reconciliation

## 2. Solution & Key Features
- **Autonomous AI Reconciliation Agent**: Plans, retrieves records, normalizes payment channels, runs 4-level deterministic matching, investigates discrepancies, queues human approvals, and generates verified reports via 12 structured backend tools.
- **Configurable LLM Provider Adapter**: Supports **Gemini**, **OpenAI**, and **Anthropic** tool calling via environment variables, plus a clearly labelled **Deterministic Demo Mode** when no API key is configured.
- **4-Level Financial Matching Engine**:
  - **Level 1**: Exact `order_id` ↔ `reference_id` match (High confidence)
  - **Level 2**: Exact amount + compatible date window + payment method (Medium confidence)
  - **Level 3**: Exact amount + customer/payer reference match (Medium confidence, flagged as `UNCERTAIN_MATCH` until confirmed)
  - **Level 4**: Fuzzy amount/name candidate (Low confidence, never auto-confirmed)
- **Human-in-the-Loop Safety Gate**: AI cannot modify financial records, confirm uncertain matches, or flag refunds without explicit `OWNER` or `ADMIN` approval on the backend.
- **CSV Import Center**: Drag-and-drop upload, live preview, column mapping, invalid-row error reports, and duplicate import prevention.
- **Executive Analytics & Reporting**: Real-time Recharts dashboards and downloadable **CSV** and **PDF** reports calculated strictly from PostgreSQL records.

## 3. Technology Stack
- **Frontend**: React 18, Vite, JavaScript, Tailwind CSS, Recharts, Lucide React, React Router, Axios
- **Backend**: Node.js, Express.js, Zod, Decimal.js, Multer, csv-parse, csv-stringify, PDFKit, JWT, bcryptjs
- **Database**: PostgreSQL + Prisma ORM (14 normalized tables)
- **AI**: Native REST function/tool calling (`gemini` / `openai` / `anthropic` / `demo`)

## 4. Architecture Diagram
See [docs/architecture.md](docs/architecture.md) for the full system diagram and data flow.

```
React UI (11 Pages) ---> Express REST API (JWT + RBAC + Tenant Isolation)
                               |
         +---------------------+---------------------+
         v                                           v
Autonomous Agent Orchestrator               Deterministic Recon Engine
(LLM Adapter + 12 Zod Tools)                (Decimal.js + 4-Level Match)
         |                                           |
         +---------------------+---------------------+
                               v
                   PostgreSQL + Prisma ORM
```

## 5. AI Agent Workflow & 12 Tools
The orchestrator executes an iterative loop constrained by `AGENT_MAX_TOOL_CALLS`, `AGENT_MAX_EXECUTION_MS`, and `AGENT_MAX_RETRIES`:

| Tool | Purpose |
| :--- | :--- |
| `getOrders` | Retrieve tenant-scoped orders with date/status filters |
| `getTransactions` | Retrieve tenant-scoped payment transactions with date/amount filters |
| `normalizeTransactionData` | Standardize dates, references, payment rails, and statuses |
| `matchTransactions` | Execute 4-level deterministic reconciliation and persist run |
| `detectDuplicateTransactions` | Identify exact ID and near-duplicate payment events |
| `detectPartialPayments` | Aggregate partial installments and compute remaining balance |
| `detectAmountMismatches` | Compare expected vs received amounts |
| `investigateDiscrepancy` | Cross-check related orders/transactions and diagnose root cause |
| `generateReconciliationReport` | Compile verifiable totals from DB into `generated_reports` |
| `createApprovalRequest` | Queue sensitive action in `PENDING` state |
| `executeApprovedAction` | Execute ONLY if DB confirms `APPROVED` + `OWNER`/`ADMIN` reviewer |
| `verifyActionResult` | Re-read live DB post-state and record verification proof |

## 6. Safety Mechanisms
See [docs/safety.md](docs/safety.md) for the full security model:
- No unrestricted SQL execution or direct bank/refund API access
- Prompt-injection sanitization (`sanitizeUserInstruction`) with audit logging
- Backend-enforced RBAC (`OWNER`, `ADMIN`, `ACCOUNTANT`)
- Strict tenant isolation via authenticated `BusinessMember` lookup
- Immutable `audit_logs` on logins, imports, runs, approvals, rejections, blocks, and verifications

## 7. Database Schema (14 Tables)
Defined in `backend/prisma/schema.prisma`:
`users`, `businesses`, `business_members`, `import_batches`, `orders`, `payment_transactions`, `reconciliation_runs`, `reconciliation_matches`, `discrepancies`, `agent_tasks`, `agent_tool_logs`, `approval_requests`, `audit_logs`, `generated_reports`.

## 8. Installation & Setup

### Prerequisites
- Node.js 20+
- PostgreSQL 15+

### Steps
1. **Configure Environment**:
   Copy `.env.example` to `backend/.env` and set your PostgreSQL `DATABASE_URL` and `JWT_SECRET` (plus optional `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`, or leave `LLM_PROVIDER="demo"`).
2. **Install Dependencies**:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
3. **Initialize Database & Seed Simulated Demo Data**:
   ```bash
   npm run prisma:generate
   npm run prisma:push
   npm run seed
   ```
4. **Run Backend & Frontend**:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
   Open `http://localhost:5173`.

## 9. Environment Variables
See `.env.example` for all supported variables (`PORT`, `DATABASE_URL`, `JWT_SECRET`, `LLM_PROVIDER`, `LLM_MODEL`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AGENT_MAX_TOOL_CALLS`, `AGENT_MAX_EXECUTION_MS`, `AGENT_MAX_RETRIES`).

## 10. REST API Endpoints
- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/onboarding`
- **Dashboard**: `GET /api/dashboard/overview`
- **Orders**: `GET /api/orders`, `POST /api/orders/import/preview`, `POST /api/orders/import`, `GET /api/orders/:id`
- **Transactions & Imports**: `GET /api/transactions`, `POST /api/transactions/import/preview`, `POST /api/transactions/import`, `GET /api/imports/batches`, `GET /api/imports/batches/:id/errors`
- **Reconciliation**: `POST /api/reconciliation/start`, `GET /api/reconciliation/runs`, `GET /api/reconciliation/runs/:id`
- **AI Agent**: `GET /api/agent/status`, `POST /api/agent/tasks`, `GET /api/agent/tasks`, `GET /api/agent/tasks/:id`, `GET /api/agent/tasks/:id/logs`
- **Discrepancies**: `GET /api/discrepancies`, `GET /api/discrepancies/:id`, `POST /api/discrepancies/:id/request-approval`
- **Approvals**: `GET /api/approvals`, `POST /api/approvals/:id/approve`, `POST /api/approvals/:id/reject`, `POST /api/approvals/:id/execute`
- **Reports**: `GET /api/reports`, `POST /api/reports/generate`, `GET /api/reports/:id/download?format=csv|pdf|json`
- **Settings**: `GET /api/settings`, `PUT /api/settings`, `GET /api/settings/audit-logs`, `PUT /api/settings/members/role`, `POST /api/settings/load-demo-data`

## 11. Demo & Test Coverage
- See [docs/demo-guide.md](docs/demo-guide.md) for the 3-minute hackathon walkthrough and simulated demo credentials.
- **Unit tests** (`backend/tests/reconciliation.test.js`): Verifies exact matching, amount mismatch, duplicate vs partial distinction, missing payment, unmatched payment, decimal math, and CSV validation.
- **Integration tests** (`backend/tests/integration.test.js`): Verifies multi-tenant isolation, Accountant RBAC block (`403`), agent unapproved-execution block, tool error handling, approved execution + live DB verification, and duplicate import prevention.

## 12. Known Limitations
- Live LLM execution requires a valid `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`; without one, the platform runs in clearly labelled `DEMO_MODE`.
- No direct live bank/UPI gateway webhook integration is included (ingestion uses validated CSV/JSON batches for safety).
