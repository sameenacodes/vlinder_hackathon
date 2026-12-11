# PaisaProof AI Safety & Financial Governance

## Core Principles
PaisaProof never gives an AI model unrestricted financial authority or direct SQL access.

## Implemented Safeguards

1. **Human-in-the-Loop Approval Gate**:
   - The agent cannot directly mark discrepancies resolved, confirm uncertain matches, flag duplicate refunds, or alter order payment statuses.
   - All sensitive actions must be submitted via `createApprovalRequest()` in `PENDING` status.
   - `executeApprovedAction()` re-checks database state (`status === 'APPROVED'`), reviewer signature (`reviewedById !== null`), and reviewer role (`OWNER` or `ADMIN`) at execution time.

2. **Backend-Enforced RBAC**:
   - `OWNER` & `ADMIN`: Full approval, settings, and audit-log access.
   - `ACCOUNTANT`: Can import CSVs, run reconciliations, investigate discrepancies, and prepare reports — blocked (`403 Forbidden`) from approving/rejecting sensitive actions or changing business settings.

3. **Tenant Data Isolation**:
   - Every query, tool execution, approval check, and report export is filtered by `req.businessId` resolved from the authenticated user's `BusinessMember` record.

4. **No Unrestricted SQL / Prompt-Injection Protection**:
   - The LLM interacts exclusively with 12 Zod-validated backend functions.
   - `sanitizeUserInstruction()` strips and audit-logs injection attempts (e.g., `bypass approval`, `auto-approve`, `drop table`, `execute sql`).

5. **Post-Action Verification & Immutable Audit Logs**:
   - Every executed approval is verified by `verifyActionResult()` reading back live PostgreSQL records before marking `VERIFIED`.
   - Every login, CSV import, reconciliation run, blocked action, approval, rejection, and verification writes to `audit_logs`.

6. **No Fabricated Evidence or Silent Data Loss**:
   - Invalid CSV rows are flagged and downloadable as error CSVs.
   - Fuzzy/uncertain matches (Level 2–4) are never auto-confirmed.
   - Deterministic Demo Mode is explicitly labelled `DEMO_MODE` and never disguised as live LLM execution.
