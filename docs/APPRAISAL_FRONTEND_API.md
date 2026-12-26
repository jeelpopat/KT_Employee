# Appraisal frontend API integration

## API service and response mapping

The appraisal UI uses `src/services/appraisalService.js` and the shared authenticated Axios client. Responses are unwrapped through `data`, `result`, and `payload` envelopes (and singular dashboard/cycle/record/report wrappers). List responses accept arrays under `items`, `records`, `cycles`, `appraisals`, `results`, `history`, `auditLogs`, or `logs`. Pagination metadata is read from `pagination`/`meta` or top-level `page`, `limit`, `pageSize`, `total`, `totalCount`, `totalPages`, and `pages`.

Cycle start dates are sent at UTC midnight. End dates and deadline dates are sent at the end of their selected UTC calendar day, so a date remains valid for the full day. Frontend deadline names map to the API names:

| Form field | API field |
|---|---|
| `teamLeadDeadline` | `teamLeadReviewDeadline` |
| `hrDeadline` | `hrReviewDeadline` |
| `adminDeadline` | `adminApprovalDeadline` |

Self-assessment ratings are sent as `{ key, rating }` entries using backend criterion keys; text evidence is mapped to `evidenceReferences`. Review ratings use the same array shape, and the HR recommendation field maps to `recommendations`. Review submission has no draft mode in the backend schema, so the UI only offers the supported submit action. All workflow mutations include the current integer `version`; a `409` causes the UI to refresh the selected record while preserving unsent form state.

## Authoritative backend contract

The authoritative API is the public `kevalontechnology/KT-backend` `main` branch, specifically `APPRAISAL_API_CONTRACT.md`, `routes/appraisalRoutes.js`, and `validators/appraisal.validators.js`. The backend exposes Admin and company-authorized HR cycle configuration, preflight, reviewer assignment, and activation routes; the UI does not create reviewer endpoints or select arbitrary reviewers.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/appraisals/dashboard` | Role-scoped counts and recent activity |
| GET | `/api/appraisals/cycles` and `/cycles/:id` | Authorized cycle list and detail |
| POST / PATCH | `/api/appraisals/cycles` / `/cycles/:id` | Create or edit a cycle |
| DELETE | `/api/appraisals/cycles/:id` | Soft-cancel an unused Draft cycle; preserves its audit trail |
| GET | `/api/appraisals/cycles/:id/eligible-employees` | Cycle-eligible employee list |
| GET | `/api/appraisals/cycles/:id/reviewers` | Active, same-company authorized reviewers |
| GET | `/api/appraisals/cycles/:id/reviewer-assignments` | Saved and resolved reviewer assignments |
| PUT | `/api/appraisals/cycles/:id/reviewer-assignments` | Validate/replace cycle overrides in bulk |
| PUT | `/api/appraisals/cycles/:id/reviewer-assignments/:employeeId` | Validate/save one reviewer override |
| GET | `/api/appraisals/cycles/:cycleId/activation-readiness` | Read-only eligibility and reviewer preflight |
| POST | `/api/appraisals/cycles/:id/activate` | Activate and transactionally generate records |
| POST | `/api/appraisals/cycles/:id/close` or `/archive` | Close or archive a cycle |
| GET | `/api/appraisals/records` and `/records/:id` | Role-scoped queue and authorized record detail |
| POST | `/api/appraisals/records/:id/self-assessment` | Save or submit employee self-assessment |
| POST | `/api/appraisals/records/:id/team-lead-review` | Assigned Team Lead review |
| POST | `/api/appraisals/records/:id/hr-review` | HR review |
| POST | `/api/appraisals/records/:id/admin-decision` | Admin final decision |
| POST | `/api/appraisals/records/:id/return-for-correction` | Return from the current review stage |
| POST | `/api/appraisals/records/:id/publish` or `/acknowledge` | Publish or acknowledge a result |
| GET | `/api/appraisals/history/:employeeId` | Authorized employee history |
| GET | `/api/appraisals/reports` | Authorized report aggregates |
| GET | `/api/appraisals/audit` | Company-scoped appraisal audit history |

Audit filters supported by the backend are `entityId`, `actorId`, `action`, `from`, and `to`, plus pagination. Company and role scope come from the authenticated backend request; the client must not require or inject a company ID as an authorization boundary.

Reviewer assignment IDs are strict references: `employeeId` is an Employee ID and `teamLeadId` is an active, authorized Team Lead User ID. The UI matches employees and assignments by stable employee ID (never employee code) and resolves reviewer names/roles from the authorized reviewer list. Bulk requests must include a reason and preserve unaffected saved overrides. The reviewer list marks valid primary reviewers with `canBePrimaryReviewer: true`; backend validation rejects self-review and unauthorized reviewers.

Workflow writes follow the strict backend validators: review requests include `criteriaRatings: [{ key, rating }]` and `version`; admin decisions use `Approved`, `Returned`, or `Rejected` plus a required reason and version; returns use `/return-for-correction` with reason and version; publish requires `{ version }`; acknowledge requires `{ acknowledged: true, version }`. Cycle deletion, close, and archive require a reason. The UI only offers draft removal through the backend's soft-cancel route; that route rejects non-Draft cycles and cycles with appraisal records. The UI does not send review drafts because no review-draft contract is exposed.

## Data visibility and synchronization

- Employee self/history views filter records against the signed-in user identity and only expose published scores. Reviewer details and salary recommendations are not rendered in employee views.
- HR cycle visibility is limited to the backend-authorized company scope; a successful empty result is not evidence that the user should see global/Admin cycles. Record actions honor `allowedActions` when supplied and otherwise use stage/role checks; all mutations still require server-side authorization.
- The UI refreshes the active section on focus/reconnect and every 60 seconds. No appraisal-specific Socket.IO event was present in the inspected web client; therefore periodic refresh is the cross-platform fallback. Flutter and Web must use the same backend records and workflow endpoints.

Activation treats an explicit unsuccessful response, `ready: false`, nonzero `failedRecords`, or a generated-record count different from the eligible employee count as failure. Before activation the UI refreshes backend readiness, displays all four counts plus status and employee-specific issue/action rows, and disables activation when readiness is false. Activation does not automatically retry a timed-out mutation; it reconciles cycle status and generated records with read-only requests. Success is shown only when the backend reports zero failed records, the generated total equals the eligible employee count, and refreshed cycle details confirm Active status. The backend contract commits record generation, notifications, cycle status, and activation audit event together; a readiness rejection leaves the cycle Draft/Scheduled and creates no records or activation event.

Structured error rendering recognizes `REVIEWER_ASSIGNMENT_MISSING`, `REVIEWER_ROLE_INVALID`, and `REVIEWER_INACTIVE` without exposing MongoDB IDs. Appraisal notifications use the existing authenticated notification feeds and are routed to the recipient's role-appropriate appraisal queue; record IDs in notification metadata open the authorized record detail route. Record access remains backend-authorized.
- Logout already clears the shared Axios cache. Appraisal component state is discarded when the active user or role changes.

## Integration-test limits

The backend source and contract define all reviewer-management endpoints used above. No production/staging credentials or live database access are available in this frontend workspace, so Admin/HR/TL/Employee end-to-end execution, notification recipient delivery, production counts, and live report/audit contents still require authorized staging accounts. A failed activation is not expected to create an activation audit event; cycle-creation history must be checked through the corrected `/api/appraisals/audit` route.

Supporting-evidence file upload/storage endpoints are not part of the contract; the self-assessment retains text/evidence references only.

The API contract defines soft cancellation only for an unused Draft cycle. The UI requires a reason and backend confirmation before removing it from the visible cycle list. Editing a cycle refreshes backend readiness; activation remains blocked unless a fresh preflight confirms all required counts and validations.

## Validation performed

`npm run build`, `npm test`, `node test/appraisal-cycle-validation.test.mjs`, `node test/appraisal-self-assessment.test.mjs`, and `node test/announcement-notification.test.mjs` cover the frontend build, cycle date/error mapping, activation/reviewer/audit API mappings, notification destinations, and self-assessment record/version/rating validation. No Admin/HR/TL/Employee staging accounts or backend are included in this repository, so live role workflows, cross-platform updates, publication, acknowledgment, audit records, and unrelated-module regression testing cannot be certified from these checks.
