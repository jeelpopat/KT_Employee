# Shift Management & WFH API Contract

The frontend uses the existing Axios client and authentication token. Set `VITE_API_BASE_URL` to the backend API origin. The existing development convention uses same-origin `/api` routes.

## Authorization

- `admin`: company-wide configuration, assignments, approvals, reports, history and audit
- `hr`: authorized HR operations and WFH policy management
- `team_leader`: only the mapped team's records and authorized approval actions
- `employee`: only the authenticated employee's records

The backend must enforce role and record scope. The frontend role checks are presentation guards only.

## Standard response shape

Mutation responses may use `{ data: ... }`, `{ success: true, data: ... }`, or the direct resource. List responses should use one of:

- `{ data: [...] }`
- `{ items: [...] }`
- `{ records: [...] }`
- `{ results: [...] }`
- A direct array

Mutations should return the saved resource or `{ success: true, data: { ... } }`.

## Shift endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/shifts/dashboard` | Shift dashboard metrics |
| GET | `/api/shifts` | Shift list |
| POST | `/api/shifts` | Create shift |
| GET | `/api/shifts/:id` | Shift detail |
| PUT | `/api/shifts/:id` | Update shift configuration |
| PATCH | `/api/shifts/:id/status` | Activate/deactivate shift |
| GET | `/api/shifts/:id/history` | Configuration history |
| GET | `/api/shift-history` | Company/authorized shift history |

Create/update shift payload:

```json
{
  "name": "Night Shift",
  "code": "NS-01",
  "description": "Optional",
  "shiftType": "Night",
  "startTime": "22:00",
  "endTime": "06:00",
  "breakDuration": 60,
  "workingHours": 8,
  "minimumWorkingHours": 7,
  "gracePeriod": 15,
  "weeklyOffs": ["Saturday", "Sunday"],
  "timezone": "Asia/Kolkata",
  "effectiveFrom": "2026-12-01",
  "status": "active"
}
```

## Assignment and rotation endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/shift-assignments` | Authorized assignment list |
| POST | `/api/shift-assignments` | Assign one employee |
| POST | `/api/shift-assignments/bulk` | Assign multiple employees |
| GET | `/api/shift-assignments/history/:employeeId` | Employee assignment history |
| GET | `/api/shift-assignments/history` | Authorized assignment history |
| GET | `/api/shift-rotations` | Rotation list |
| POST | `/api/shift-rotations` | Create rotation |
| PUT | `/api/shift-rotations/:id` | Update rotation |
| POST | `/api/shift-rotations/preview` | Preview rotation calendar |

Bulk assignment payload:

```json
{
  "employeeIds": ["employee-id-1", "employee-id-2"],
  "shiftId": "shift-id",
  "assignmentType": "permanent",
  "effectiveFrom": "2026-12-01",
  "effectiveTo": "2027-01-31",
  "reason": "Operational requirement"
}
```

The backend must reject inactive employees, unknown shifts, overlapping primary assignments and expired active assignments.

## Shift change requests

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/shift-change-requests` | Authorized requests |
| POST | `/api/shift-change-requests` | Employee application |
| PATCH | `/api/shift-change-requests/:id/action` | Approve/reject/reassign/clarify |
| POST | `/api/shift-change-requests/:id/withdraw` | Withdraw eligible request |

Action payload:

```json
{
  "action": "approve",
  "remarks": "Approved",
  "reassignTo": null
}
```

## WFH endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/wfh/dashboard` | Dashboard metrics |
| GET | `/api/wfh/requests` | Authorized WFH requests |
| GET | `/api/wfh/requests/:id` | Request detail |
| POST | `/api/wfh/requests` | Create request (`multipart/form-data`) |
| PATCH | `/api/wfh/requests/:id/action` | Approval workflow action |
| POST | `/api/wfh/requests/:id/withdraw` | Withdraw request |
| POST | `/api/wfh/requests/:id/cancel` | Cancel approved WFH |
| GET | `/api/wfh/history` | Authorized history |
| GET | `/api/wfh/calendar` | Role-scoped WFH calendar |

WFH form fields:

- `startDate`
- `endDate`
- `durationType`: `full_day` or `half_day`
- `half`: `first` or `second`
- `reason`
- `attachment`: optional file

Backend policy validation is mandatory. The frontend must not determine eligibility.

Approval action payload:

```json
{
  "action": "reject",
  "remarks": "Coverage is not sufficient.",
  "reassignTo": null
}
```

`remarks` is mandatory when `action` is `reject`.

## Policy endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/wfh/policies` | Authorized policies |
| GET | `/api/wfh/policies/:id` | Policy detail |
| POST | `/api/wfh/policies` | Create policy |
| PUT | `/api/wfh/policies/:id` | Update policy |

Policy payload:

```json
{
  "name": "Standard WFH",
  "eligibleEmployees": [],
  "eligibleDepartments": [],
  "eligibleDesignations": [],
  "maximumWfhDays": 12,
  "fullDayRules": {},
  "halfDayRules": {},
  "attachmentRequired": false,
  "approvalHierarchy": ["team_leader", "hr"],
  "weeklyOffRules": {},
  "holidayRules": {},
  "editingRules": {},
  "cancellationRules": {},
  "effectiveDate": "2026-12-01",
  "status": "active"
}
```

## Exceptions and reports

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/wfh-exceptions` | Role-scoped exceptions |
| PATCH | `/api/wfh-exceptions/:id/resolve` | Resolve exception with history |
| GET | `/api/shift-reports` | Shift reports |
| GET | `/api/wfh-reports` | WFH reports |

## Environment

```env
VITE_API_BASE_URL=https://your-backend-domain.com/api
```

In Vite development, same-origin `/api` routes are preferred. The frontend must not silently enable mock production data.
