# Shift Management and WFH frontend integration

The Shift/WFH pages use the shared authenticated Axios client. It adds
`Authorization: Bearer <accessToken>` to protected requests. Set either
`VITE_API_BASE_URL` or `NEXT_PUBLIC_API_BASE_URL` to the backend origin or API
base URL; for example `http://localhost:5000/api`. The client normalizes an
optional trailing `/api` because application endpoints include that prefix.
Without an override, Vite development uses the existing `/api` proxy.

The standard response envelope is:

```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {},
  "pagination": null
}
```

List responses may place the list in `data`, `items`, `records`, or `results`.
The UI sends `page` and `limit` on list requests and follows pagination
metadata when provided. API errors are surfaced with specific handling for
401, 403, 409, and 400 responses.

## Authorization and record scope

- `admin` and `hr` see administrative Shift/WFH tools according to backend role
  permissions.
- `team_leader` views and approves only the assigned team's records.
- `employee` views only self-service records.
- Employee requests never include `employeeId`; the backend derives the user
  from the bearer token. Team views also rely on backend team scoping rather
  than client-supplied employee or team filters.
- Frontend controls and route checks are presentation safeguards only. The
  backend must enforce authorization and record ownership on every endpoint.

## Shifts

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/shifts` | Role-scoped shift list |
| POST | `/api/shifts` | Create shift |
| GET | `/api/shifts/:id` | Shift details |
| PUT | `/api/shifts/:id` | Update shift |
| PATCH | `/api/shifts/:id/status` | Activate/deactivate shift |
| GET | `/api/shifts/:id/history` | Shift configuration history |

Shift create/update payloads include `name`, `code`, `shiftType`,
`startTime`, `endTime`, `crossesMidnight`, `breakDuration`, `workingHours`,
`minimumWorkingHours`, `gracePeriod`, `timezone`, and `effectiveFrom`.
Dates are submitted in UTC and displayed in `Asia/Kolkata`.

## Assignments and rotations

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/shift-assignments` | Role-scoped current assignments |
| POST | `/api/shift-assignments` | Assign one employee |
| POST | `/api/shift-assignments/bulk` | Bulk assignment (confirmed in UI) |
| GET | `/api/shift-assignments/:id` | Assignment details |
| PUT | `/api/shift-assignments/:id` | Update assignment |
| GET | `/api/shift-assignments/employee/:employeeId` | Employee assignment list (not used by self-service) |
| GET | `/api/shift-assignments/history` | Role-scoped assignment history |
| GET | `/api/shift-rotations` | List rotations |
| POST | `/api/shift-rotations` | Create rotation |
| PUT | `/api/shift-rotations/:id` | Update rotation |
| POST | `/api/shift-rotations/:id/preview` | Preview a rotation |
| POST | `/api/shift-rotations/:id/assign` | Assign a rotation |

Bulk payloads include `employeeIds`, `shiftId`, `assignmentType`,
`effectiveFrom`, `effectiveTo`, `assignmentReason`, and `confirmed: true`.
Single assignment payloads use `employeeId` instead of `employeeIds`.
Temporary assignments use the temporary assignment type and/or an
`effectiveTo` date as supported by backend validation.

## Shift change requests

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/shift-change-requests` | Role-scoped requests |
| POST | `/api/shift-change-requests` | Submit a self-service request |
| GET | `/api/shift-change-requests/:id` | Request details and history |
| PATCH | `/api/shift-change-requests/:id/approve` | Approve |
| PATCH | `/api/shift-change-requests/:id/reject` | Reject (reason required) |
| PATCH | `/api/shift-change-requests/:id/cancel` | Cancel (reason required) |

## WFH requests and approvals

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/wfh/requests` | Role-scoped requests |
| POST | `/api/wfh/requests` | Submit WFH request |
| GET | `/api/wfh/requests/:id` | Request details and approval history |
| PATCH | `/api/wfh/requests/:id/approve` | Current approver approves |
| PATCH | `/api/wfh/requests/:id/reject` | Reject (reason required) |
| PATCH | `/api/wfh/requests/:id/clarification` | Request clarification (reason required) |
| PATCH | `/api/wfh/requests/:id/withdraw` | Withdraw eligible request |
| PATCH | `/api/wfh/requests/:id/cancel` | Cancel eligible request (reason required) |

Submission payload:

```json
{
  "startDate": "2026-12-10",
  "endDate": "2026-12-10",
  "duration": "full-day",
  "reason": "Project delivery work",
  "attachments": [],
  "workLocation": "Home"
}
```

`duration` accepts `full-day`, `first-half`, or `second-half`. The Team Leader
acts at the first approval stage and HR at the final stage. The UI shows the
current approver and approval history when returned by the API, and only
offers approval actions to the current stage. Approval actions are available
only while the request is actionable. Approved WFH is displayed separately
from Present attendance and never changes attendance status in the frontend.

## WFH policies

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/wfh/policies` | List applicable/authorized policies |
| POST | `/api/wfh/policies` | Create policy |
| GET | `/api/wfh/policies/:id` | Policy details |
| PUT | `/api/wfh/policies/:id` | Update policy |
| PATCH | `/api/wfh/policies/:id/status` | Activate/deactivate policy |

Policy eligibility and allowance are always validated by the backend.

## Dashboard, exceptions, reports, and audit

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/shift-wfh/dashboard` | Role-scoped Shift/WFH dashboard |
| GET | `/api/shift-wfh/exceptions` | Role-scoped attendance exceptions |
| PATCH | `/api/shift-wfh/exceptions/:id/resolve` | Resolve exception |
| GET | `/api/shift-wfh/reports` | Role-scoped reports |
| GET | `/api/shift-wfh/audit-logs` | Authorized audit history |

The frontend does not modify existing Attendance APIs.
