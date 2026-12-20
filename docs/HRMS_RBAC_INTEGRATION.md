# HRMS RBAC and Backend Integration Status

## Frontend behavior implemented

- Canonical role labels now distinguish `finance`, `it`, and `management`; generic `admin` and `accountant` do not become these roles.
- Finance routes and sidebar entries require an explicit backend permission for the individual Finance module. A missing permission, an `all` grant, or an unknown permission format does not grant access.
- Finance routes wait for a signed-in cached profile's live role/permission refresh before evaluating access.
- The employee-request bank account detail view displays only the last four account-number characters.
- These frontend checks are UX controls only. They are not a substitute for backend authorization or data minimization.

The Finance permission helper currently recognizes explicit strings such as
`finance.customers.view`, `finance:customers:view`, `view_finance_customers`,
and objects such as `{ "module": "finance.customers", "actions": ["view"] }`.
The backend should return a canonical permission schema and the frontend should
be aligned with that schema before rollout. Do not rely on local role values to
authorize API operations.

## Module inventory and status

These are frontend readiness classifications, not a claim that the management
matrix has been fully delivered.

| # | Module | Existing frontend observed | Status / remaining dependency |
|---|---|---|---|
| 1 | Employee profiles | Employee roster, profile and employee-management views | PARTIALLY COMPLETED — backend field/record/branch authorization and field minimization required |
| 2 | Intern records | Trainee role heuristics only | BACKEND REQUIRED — intern lifecycle, mentor, terms and stipend APIs not established |
| 3 | Recruitment | Applications, positions and contacts views | PARTIALLY COMPLETED — assigned assessment, interview, budget and offer approval contracts required |
| 4 | Attendance logs | Attendance logs, adjustments and check-in request views | PARTIALLY COMPLETED — amendment request/history and reviewer authorization contracts required |
| 5 | Leave management | Employee leave and HR/Team Lead leave views | PARTIALLY COMPLETED — staged workflow transitions and idempotent balance posting must be backend-defined |
| 6 | Holiday calendar | Holiday views and dynamic holiday API tests | PARTIALLY COMPLETED — branch-scoped draft/review/publish history requires backend support |
| 7 | Payroll calculation | Salary, deduction and payroll-related functionality | PARTIALLY COMPLETED — backend calculation exists in current flows; maker/checker and release separation need verification |
| 8 | Salary structure | Salary and Finance salary views | PARTIALLY COMPLETED — revision approval, field grants and scoped history required |
| 9 | Bank details | Employee-request detail displays masked account number | PARTIALLY COMPLETED — API response minimization, change request and independent verification APIs required |
| 10 | Payment release | No confirmed employee payroll payment-release integration | BACKEND REQUIRED — provider/reconciliation integration must exist before execution is enabled |
| 11 | Performance management | Performance and appraisal views | PARTIALLY COMPLETED — appeals, management consequence review and history need workflow support |
| 12 | Document management | Employee document views and upload/download flows | PARTIALLY COMPLETED — versioning, issuance approval and restricted-download contracts required |
| 13 | Company policies | HR policy view and policy catalog | PARTIALLY COMPLETED — approval/version/effective-date publication lifecycle needs verification |
| 14 | Warnings and PIP | No confirmed dedicated warning/PIP workflow | BACKEND REQUIRED |
| 15 | Grievance management | No confirmed dedicated confidential case workflow | BACKEND REQUIRED — restricted assignment, alternative reviewer and non-subject access checks required |
| 16 | POSH case management | No confirmed POSH committee-controlled area | MANAGEMENT CONFIRMATION REQUIRED — legal, storage, committee and authorization requirements before production |
| 17 | Employee exit management | Employee requests and employee status management | PARTIALLY COMPLETED — exit approvals, handover/clearance, assets and settlement state need backend workflow |
| 18 | Reports and exports | Existing reports and finance reports | PARTIALLY COMPLETED — server-enforced field/scope filtering and export audit/approval required |
| 19 | Announcements | Announcement/notification functionality and tests | PARTIALLY COMPLETED — approval, audience and expiry behavior must use authoritative backend policy |
| 20 | Finance system | Dedicated Finance workspace with finance masters, transactions and reports | PARTIALLY COMPLETED — explicit per-module grants are now required; configure management-approved backend grants |
| 21 | Client and project data | Project/task management views | PARTIALLY COMPLETED — project/client/billing record scope must be server-enforced |
| 22 | Role administration | Existing role lookup, no confirmed privileged grant workflow | BACKEND REQUIRED — approval, non-self-approval, expiry, revocation and execution audit |
| 23 | CEO e-signature and account | No confirmed signing integration | BACKEND REQUIRED — do not simulate signatures or enable execution without an authorized signing provider |
| 24 | Permanent data deletion | Existing employee deletion request/confirmation flow | PARTIALLY COMPLETED — legal hold/retention/disposal approval must be enforced by backend before irreversible deletion |
| 25 | Audit logs | Admin and Finance audit-log views | PARTIALLY COMPLETED — read-only, scoped, masked server response and export controls must be verified |

## Frontend-to-backend rollout checklist

- [ ] Management confirms the canonical role-to-responsibility mapping. Do not treat generic Admin as Finance, IT, CEO, or authorized Management.
- [ ] Backend supplies effective permissions for the authenticated user and active company, including module, page, action, field, record scope and expiry as applicable.
- [ ] Backend enforces every authorization and scope check on reads, writes, exports, downloads, workflow transitions and sensitive response fields.
- [ ] Backend defines canonical permission identifiers and workflow transition APIs; align frontend permission strings/objects to the actual schema.
- [ ] Backend returns only authorized employee, salary, bank, grievance, POSH and audit fields; masking in this app is not sufficient to protect API payloads.
- [ ] Backend provides idempotency/concurrency protection for requests, approvals, leave balance posting, payroll and release operations.
- [ ] Backend enforces maker-checker separation, no self-approval and authorization expiry/revocation.
- [ ] Backend provides approved payment and e-signature integrations before those execution actions are enabled.
- [ ] Backend provides branch/team/department/organization scope and legal-hold/retention checks.
- [ ] Backend filters notifications by recipient and avoids confidential payloads in previews.
- [ ] Validate 401/403/404/409/422/server-error behavior, direct URL denial, cache invalidation on role change, and web/Flutter compatibility.
- [ ] Run role-by-role integration tests against the deployed backend and confirm audit evidence before enabling sensitive roles.

## Outstanding limitations

No backend source or confirmed API contracts for the missing workflows were
available in this frontend workspace. New endpoints and fake persistence were
therefore not invented. The current patch does not implement all 25 modules,
all module workflow stages, or end-to-end server authorization; those remain
deployment blockers as indicated above.
