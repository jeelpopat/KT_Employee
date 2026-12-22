# Appraisal frontend API integration

## API service and response mapping

The appraisal UI uses `src/services/appraisalService.js` and the shared authenticated Axios client. Responses are unwrapped through `data`, `result`, and `payload` envelopes (and singular dashboard/cycle/record/report wrappers). List responses accept arrays under `items`, `records`, `cycles`, `appraisals`, `results`, `history`, `auditLogs`, or `logs`. Pagination metadata is read from `pagination`/`meta` or top-level `page`, `limit`, `pageSize`, `total`, `totalCount`, `totalPages`, and `pages`.

Date-only cycle form values are converted to UTC ISO timestamps. Frontend deadline names map to the API names:

| Form field | API field |
|---|---|
| `teamLeadDeadline` | `teamLeadReviewDeadline` |
| `hrDeadline` | `hrReviewDeadline` |
| `adminDeadline` | `adminApprovalDeadline` |

Review and self-assessment submissions include the record `version` to allow the backend to reject stale writes. A `409` causes the UI to refresh the selected record while preserving unsent form state.

## Endpoints used

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/appraisals/dashboard` | Role-scoped metrics and recent activity |
| GET | `/api/appraisals/cycles` | Cycle list, search and pagination |
| GET | `/api/appraisals/cycles/:id` | Cycle detail |
| POST / PATCH | `/api/appraisals/cycles` / `/api/appraisals/cycles/:id` | Create or edit draft cycle |
| POST | `/api/appraisals/cycles/:id/activate` | Activate a cycle |
| POST | `/api/appraisals/cycles/:id/close` or `/archive` | Close or archive a cycle |
| GET | `/api/appraisals/records` | Role-scoped appraisals and review queues |
| GET | `/api/appraisals/records/:id` | Full record and workflow detail |
| POST | `/api/appraisals/records/:id/self-assessment` | Save or submit self-assessment |
| POST | `/api/appraisals/records/:id/team-lead-review` | Save or submit TL review |
| POST | `/api/appraisals/records/:id/hr-review` | Save or submit HR review |
| POST | `/api/appraisals/records/:id/admin-decision` | Final appraisal decision |
| POST | `/api/appraisals/records/:id/publish` | Publish an approved result |
| POST | `/api/appraisals/records/:id/acknowledge` | Employee acknowledgment |
| GET | `/api/appraisals/history/:employeeId` | Employee history when an employee ID is available |
| GET | `/api/appraisals/reports` | Report aggregates |
| GET | `/api/audit-logs` (fallback `/api/audit-log`) | Read-only audit records |

The generic audit request supplies company, appraisal entity/module, search, actor, action, date, and pagination filters. The server must enforce company and role authorization; frontend filtering is not an authorization boundary.

## Data visibility and synchronization

- Employee self/history views filter records against the signed-in user identity and only expose published scores. Reviewer details and salary recommendations are not rendered in employee views.
- Other roles are restricted to role-appropriate sections. Record actions honor `allowedActions` when supplied and otherwise use stage/role checks; all mutations still require server-side authorization.
- The UI refreshes the active section on focus/reconnect and every 60 seconds. No appraisal-specific Socket.IO event was present in the inspected web client; therefore periodic refresh is the cross-platform fallback. Flutter and Web must use the same backend records and workflow endpoints.

Activation treats an explicit unsuccessful response or `ready: false` readiness result as a failure even when returned with HTTP 200. Before activation, the UI refreshes cycle details and presents the eligible employee/reviewer readiness counts for confirmation. A failed readiness result blocks activation and renders employee-specific missing/invalid reviewer details when returned by the backend. The cycle status is refreshed after success and failure; success is reported only after refreshed cycle details confirm an Active status. Generated-record counts are shown only when explicitly returned.

The activation error mapper accepts readiness results nested under `data`, `result`, or `payload`, including `activationReadiness`, `readiness`, or direct count/issue objects. It displays structured validation messages rather than stringifying objects. Employee detail arrays should include an employee name or identifier plus a reason to enable actionable issue rows.
- Logout already clears the shared Axios cache. Appraisal component state is discarded when the active user or role changes.

## Backend dependencies not verifiable in this repository

The repository contains no appraisal backend source or staging credentials. The frontend API contract currently available here does not define:

- eligibility configuration by employee, department, team, or employment type;
- reviewer assignment and scoring-template authoring for cycle creation;
- a standalone activation-readiness preview endpoint or guaranteed generated-record counts;
- secure supporting-evidence file upload/storage endpoints (the self-assessment can retain text references only);
- increment/promotion approval or rejection as a distinct salary-revision workflow;
- an appraisal-specific audit endpoint or a guarantee that generic audit filtering supports the submitted `appraisal` entity/module filters;
- confirmation that role-scoped cycle/record endpoints expose Admin-created drafts to HR and the correct records to TL/Employee accounts.

Cycle details display eligibility/reviewer/scoring/readiness values if the backend returns them, but cycle creation does not invent an unverified payload for those fields. Employee eligibility selection/filtering and cycle-specific reviewer override controls require documented list/save endpoints, request schemas, and server-side authorization rules before they can be safely enabled.

The current contract also does not define an authorized draft-cycle deletion endpoint or cycle-level dependent-record deletion semantics. The frontend therefore does not offer unrestricted cycle deletion.

## Validation performed

`npm run build`, `node test/appraisal-cycle-validation.test.mjs`, and `node test/appraisal-self-assessment.test.mjs` cover the frontend build, cycle date/error mapping, nested list mapping, and self-assessment record/version/rating validation. No Admin/HR/TL/Employee staging accounts or backend are included in this repository, so live role workflows, cross-platform updates, publication, acknowledgment, audit records, and unrelated-module regression testing cannot be certified from these checks.
