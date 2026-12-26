import assert from 'node:assert/strict';
import {
  APPRAISAL_CYCLE_FIELDS,
  isAppraisalDeadlineExpired,
  validateAppraisalCycle,
} from '../src/utils/appraisalCycleValidation.js';
import {
  findAppraisalAssignment,
  findAppraisalReviewer,
  getAppraisalEmployeeId,
  getReviewerAssignmentReviewerId,
} from '../src/utils/appraisalReviewerAssignments.js';
import api from '../src/api/axios.js';
import {
  appraisalApi,
  buildAppraisalReviewPayload,
  buildAppraisalCyclePayload,
  getAppraisalActivationDetails,
  getAppraisalFieldErrors,
  getAppraisalErrorMessage,
  normalizeAppraisalCollection,
  normalizeAppraisalReadiness,
} from '../src/services/appraisalService.js';

const validCycle = {
  name: 'Annual appraisal 2026',
  description: '',
  frequency: 'Yearly',
  startDate: '2026-12-01',
  endDate: '2026-12-15',
  selfAssessmentDeadline: '2026-12-22',
  teamLeadDeadline: '2026-12-23',
  hrDeadline: '2026-12-24',
  adminDeadline: '2026-12-25',
  publicationDeadline: '2026-12-26',
};

assert.deepEqual(validateAppraisalCycle(validCycle), {});
assert.equal(
  isAppraisalDeadlineExpired('2026-12-25', new Date(2026, 11, 26, 12)),
  true,
  'a deadline on a prior calendar day is reported as expired'
);
assert.equal(
  isAppraisalDeadlineExpired('2026-12-26', new Date(2026, 11, 26, 12)),
  false,
  'a deadline remains valid throughout its selected calendar day'
);
assert.equal(
  isAppraisalDeadlineExpired('2026-02-31', new Date(2026, 11, 26)),
  false,
  'invalid date values are not reported as expired'
);
assert.deepEqual(
  APPRAISAL_CYCLE_FIELDS.filter((field) => field.required).map((field) => field.key),
  [
    'name',
    'frequency',
    'startDate',
    'endDate',
    'selfAssessmentDeadline',
    'teamLeadDeadline',
    'hrDeadline',
    'adminDeadline',
    'publicationDeadline',
  ]
);
assert.equal('description' in validateAppraisalCycle({ ...validCycle, description: '' }), false);
assert.match(
  validateAppraisalCycle({ ...validCycle, hrDeadline: '' }).hrDeadline,
  /required/i
);
assert.match(
  validateAppraisalCycle({ ...validCycle, teamLeadDeadline: '2026-12-21' }).teamLeadDeadline,
  /self-assessment deadline/i
);
const screenshotLikeCycle = validateAppraisalCycle({
  ...validCycle,
  teamLeadDeadline: '2026-12-08',
  hrDeadline: '',
  adminDeadline: '',
  publicationDeadline: '',
});
assert.match(screenshotLikeCycle.teamLeadDeadline, /self-assessment deadline/i);
assert.match(screenshotLikeCycle.hrDeadline, /required/i);
assert.match(screenshotLikeCycle.adminDeadline, /required/i);
assert.match(screenshotLikeCycle.publicationDeadline, /required/i);
assert.match(
  validateAppraisalCycle({ ...validCycle, endDate: '2026-11-30' }).endDate,
  /start date/i
);
assert.match(
  validateAppraisalCycle({ ...validCycle, endDate: validCycle.startDate }).endDate,
  /after the start date/i
);
assert.match(
  validateAppraisalCycle({ ...validCycle, selfAssessmentDeadline: '2026-12-14' }).selfAssessmentDeadline,
  /cycle end date/i
);
assert.match(
  validateAppraisalCycle({ ...validCycle, adminDeadline: '2026-12-23' }).adminDeadline,
  /hr review deadline/i
);
assert.equal(
  getAppraisalErrorMessage({
    response: {
      status: 422,
      data: { message: 'Validation failed', errors: { publicationDeadline: 'Required' } },
    },
  }),
  'publicationDeadline: Required'
);
assert.deepEqual(getAppraisalFieldErrors({
  response: { data: { errors: [{ field: 'name', message: 'Required' }] } },
}), { name: 'Required' });
assert.deepEqual(getAppraisalFieldErrors({
  response: { data: { errors: { reviewer: { employeeName: 'Sample Employee', reason: 'No Team Lead assigned' } } } },
}), { reviewer: 'No Team Lead assigned' });
const structuredReadiness = {
  ready: false,
  eligibleEmployees: 37,
  validReviewerAssignments: 26,
  missingReviewerAssignments: 9,
  invalidReviewerAssignments: 2,
  issues: [
    { type: 'missing_reviewer', employeeName: 'Sample Employee', reason: 'No Team Lead assigned' },
    { type: 'invalid_reviewer', employee: { name: 'Another Employee', employeeId: 'E-2' }, reason: 'Reviewer is inactive' },
  ],
};
const structuredActivationError = {
  response: {
    status: 422,
    data: {
      success: false,
      message: { detail: 'Reviewer validation failed' },
      data: structuredReadiness,
    },
  },
};
assert.deepEqual(getAppraisalActivationDetails(structuredActivationError), structuredReadiness);
assert.doesNotMatch(getAppraisalErrorMessage(structuredActivationError), /\[object Object\]/);
assert.match(getAppraisalErrorMessage(structuredActivationError), /review the activation readiness issues/i);
const backendReadinessError = {
  response: {
    status: 422,
    data: {
      success: false,
      message: 'Reviewer assignments are missing or invalid.',
      errorCode: 'APPRAISAL_REVIEWER_ASSIGNMENT_REQUIRED',
      details: {
        readiness: {
          ready: false,
          eligibleEmployees: 33,
          validReviewerAssignments: 22,
          missingReviewerAssignments: 8,
          invalidReviewerAssignments: 3,
          issues: [
            { employeeId: '507f1f77bcf86cd799439011', employeeName: 'Missing Reviewer', employeeCode: 'EMP-101', code: 'REVIEWER_ASSIGNMENT_MISSING', message: 'Assign an authorized reviewer.' },
            { employeeId: '507f1f77bcf86cd799439012', employeeName: 'Invalid Role', employeeCode: 'EMP-102', code: 'REVIEWER_ROLE_INVALID', message: 'Select an authorized Team Lead.' },
            { employeeId: '507f1f77bcf86cd799439013', employeeName: 'Inactive Reviewer', employeeCode: 'EMP-103', code: 'REVIEWER_INACTIVE', message: 'Replace the inactive reviewer.' },
          ],
          errors: [],
        },
      },
    },
  },
};
assert.deepEqual(normalizeAppraisalReadiness(getAppraisalActivationDetails(backendReadinessError)), {
  ready: false,
  eligibleEmployees: 33,
  validReviewerAssignments: 22,
  missingReviewerAssignments: 8,
  invalidReviewerAssignments: 3,
  issues: backendReadinessError.response.data.details.readiness.issues,
  errors: [],
});
assert.doesNotMatch(getAppraisalErrorMessage(backendReadinessError), /\[object Object\]|507f1f77bcf86cd799439011/);
assert.equal(structuredReadiness.eligibleEmployees, 37);
assert.equal(structuredReadiness.validReviewerAssignments, 26);
assert.equal(structuredReadiness.missingReviewerAssignments, 9);
assert.equal(structuredReadiness.invalidReviewerAssignments, 2);
assert.deepEqual(
  normalizeAppraisalReadiness({
    success: true,
    data: {
      cycleId: 'cycle-123',
      readiness: {
        eligibleEmployees: 37,
        validReviewerAssignments: 26,
        missingReviewerAssignments: 9,
        invalidReviewerAssignments: 2,
        ready: false,
        issues: [],
        errors: [],
      },
    },
  }),
  {
    eligibleEmployees: 37,
    validReviewerAssignments: 26,
    missingReviewerAssignments: 9,
    invalidReviewerAssignments: 2,
    ready: false,
    issues: [],
    errors: [],
  }
);
assert.throws(
  () => buildAppraisalCyclePayload({ ...validCycle, startDate: '2026-02-31' }),
  /Invalid appraisal date/
);
assert.deepEqual(
  normalizeAppraisalCollection({
    data: { data: { records: [{ id: 'record-1' }] }, pagination: { page: 2, limit: 1, total: 3 } },
  }),
  {
    items: [{ id: 'record-1' }],
    pagination: { page: 2, limit: 1, total: 3 },
  }
);
const reviewPayload = buildAppraisalReviewPayload({
  fields: {
    strengths: 'Reliable delivery',
    improvementAreas: 'Delegate sooner',
    comments: 'Good progress',
    recommendation: 'Continue development',
  },
  ratings: { Quality: 4, Teamwork: 5 },
  criteria: [
    { key: 'work_quality', name: 'Quality' },
    { key: 'teamwork', name: 'Teamwork' },
  ],
  version: 3,
});
assert.deepEqual(reviewPayload, {
  strengths: 'Reliable delivery',
  improvementAreas: 'Delegate sooner',
  comments: 'Good progress',
  recommendations: 'Continue development',
  criteriaRatings: [
    { key: 'work_quality', rating: 4 },
    { key: 'teamwork', rating: 5 },
  ],
  version: 3,
});
assert.equal('recommendation' in reviewPayload, false);
assert.equal('draft' in reviewPayload, false);

const duplicateCodeEmployees = [
  { employeeId: 'employee-record-1', employeeCode: 'DUP-1', name: 'First employee' },
  { employeeId: 'employee-record-2', employeeCode: 'DUP-1', name: 'Second employee' },
];
const resolvedReviewerAssignments = [
  { employeeId: 'employee-record-1', reviewerId: 'reviewer-user-1', status: 'valid' },
  { employeeId: 'employee-record-2', reviewerId: 'reviewer-user-2', status: 'valid' },
];
const savedReviewerAssignments = [
  { employeeId: 'employee-record-1', teamLeadId: 'reviewer-user-1' },
  { employeeId: 'employee-record-2', teamLeadId: 'reviewer-user-2' },
];
assert.equal(getAppraisalEmployeeId(duplicateCodeEmployees[0]), 'employee-record-1');
assert.equal(
  getReviewerAssignmentReviewerId(findAppraisalAssignment(
    duplicateCodeEmployees[1],
    resolvedReviewerAssignments,
    savedReviewerAssignments
  )),
  'reviewer-user-2',
  'reviewer assignment matching uses stable employee IDs, not duplicate employee codes'
);
assert.deepEqual(
  findAppraisalReviewer('reviewer-user-2', [
    { reviewerId: 'reviewer-user-1', name: 'First reviewer', role: 'Team Lead' },
    { reviewerId: 'reviewer-user-2', name: 'Second reviewer', role: 'Team Lead' },
  ]),
  { reviewerId: 'reviewer-user-2', name: 'Second reviewer', role: 'Team Lead' },
  'resolved reviewer IDs map to the authorized reviewer name and role'
);

let createCycleRequest;
api.defaults.adapter = async (config) => {
  createCycleRequest = config;
  return {
    data: { success: true },
    status: 201,
    statusText: 'Created',
    headers: {},
    config,
  };
};
await appraisalApi.createCycle({ ...validCycle, status: 'Draft' });
const createCycleBody = typeof createCycleRequest.data === 'string'
  ? JSON.parse(createCycleRequest.data)
  : createCycleRequest.data;
assert.equal(createCycleRequest.url, '/api/appraisals/cycles');
assert.equal(createCycleBody.startDate, '2026-12-01T00:00:00.000Z');
assert.equal(createCycleBody.endDate, '2026-12-15T23:59:59.999Z');
assert.equal(createCycleBody.selfAssessmentDeadline, '2026-12-22T23:59:59.999Z');
assert.equal(createCycleBody.teamLeadReviewDeadline, '2026-12-23T23:59:59.999Z');
assert.equal(createCycleBody.hrReviewDeadline, '2026-12-24T23:59:59.999Z');
assert.equal(createCycleBody.adminApprovalDeadline, '2026-12-25T23:59:59.999Z');
assert.equal(createCycleBody.publicationDeadline, '2026-12-26T23:59:59.999Z');
assert.equal('teamLeadDeadline' in createCycleBody, false);
assert.equal('hrDeadline' in createCycleBody, false);
assert.equal('adminDeadline' in createCycleBody, false);

let activationRequest;
api.defaults.adapter = async (config) => {
  activationRequest = config;
  return {
    data: {
      success: true,
      data: {
        eligibleEmployees: 1,
        createdRecords: 1,
        skippedRecords: 0,
        failedRecords: 0,
        totalRecords: 1,
      },
    },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};
await appraisalApi.activateCycle('cycle-123');
assert.equal(activationRequest.url, '/api/appraisals/cycles/cycle-123/activate');

api.defaults.adapter = async (config) => ({
  data: {
    success: false,
    message: 'Reviewer assignments are missing or invalid.',
    data: {
      activationReadiness: {
        ready: false,
        issues: [{ employeeName: 'Sample Employee', reason: 'No HR reviewer assigned' }],
      },
    },
  },
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});
await assert.rejects(appraisalApi.activateCycle('cycle-123'), /Reviewer assignments are missing or invalid/);
assert.deepEqual(getAppraisalActivationDetails({
  response: {
    data: {
      message: 'Reviewer assignments are missing or invalid.',
      data: {
        activationReadiness: {
          ready: false,
          issues: [{ employeeName: 'Sample Employee', reason: 'No HR reviewer assigned' }],
        },
      },
    },
  },
}), {
  ready: false,
  issues: [{ employeeName: 'Sample Employee', reason: 'No HR reviewer assigned' }],
});

api.defaults.adapter = async (config) => ({
  data: {
    success: true,
    data: { activationReadiness: { ready: false, eligibleEmployees: 37 } },
  },
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});
await assert.rejects(appraisalApi.activateCycle('cycle-123'), /server did not confirm/i);

api.defaults.adapter = async (config) => ({
  data: {
    success: true,
    data: { eligibleEmployees: 1, createdRecords: 0, skippedRecords: 0, failedRecords: 1, totalRecords: 1 },
  },
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});
await assert.rejects(appraisalApi.activateCycle('cycle-123'), /failed to generate 1 appraisal record/i);

let cycleDetailRequest;
api.defaults.adapter = async (config) => {
  cycleDetailRequest = config;
  return {
    data: { success: true, data: { id: 'cycle-123', name: validCycle.name } },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};
const cycleDetail = await appraisalApi.getCycle('cycle-123');
assert.equal(cycleDetailRequest.url, '/api/appraisals/cycles/cycle-123');
assert.equal(cycleDetail.id, 'cycle-123');

const reviewerRequests = [];
api.defaults.adapter = async (config) => {
  reviewerRequests.push(config);
  return {
    data: { success: true, data: { items: [], reviewerAssignments: [], assignments: [], readiness: { ready: false } } },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};
await appraisalApi.listEligibleEmployees('cycle-123');
await appraisalApi.listReviewers('cycle-123');
await appraisalApi.getReviewerAssignments('cycle-123');
await appraisalApi.saveReviewerAssignments('cycle-123', { reviewerAssignments: [], reason: 'Reviewed existing assignments' });
await appraisalApi.saveReviewerAssignment('cycle-123', 'employee-1', { teamLeadId: 'reviewer-1', reason: 'Verified team lead' });
assert.deepEqual(reviewerRequests.map(({ method, url }) => [method, url]), [
  ['get', '/api/appraisals/cycles/cycle-123/eligible-employees'],
  ['get', '/api/appraisals/cycles/cycle-123/reviewers'],
  ['get', '/api/appraisals/cycles/cycle-123/reviewer-assignments'],
  ['put', '/api/appraisals/cycles/cycle-123/reviewer-assignments'],
  ['put', '/api/appraisals/cycles/cycle-123/reviewer-assignments/employee-1'],
]);

const workflowRequests = [];
api.defaults.adapter = async (config) => {
  workflowRequests.push(config);
  return {
    data: config.method === 'delete'
      ? { success: true, data: { cycleId: 'cycle-123', status: 'Cancelled' } }
      : { success: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};
await appraisalApi.teamLeadReview('record-1', {
  criteriaRatings: [{ key: 'work_quality', rating: 4 }],
  version: 3,
});
await appraisalApi.hrReview('record-1', {
  criteriaRatings: [{ key: 'work_quality', rating: 5 }],
  recommendations: 'Continue development',
  version: 4,
});
await appraisalApi.adminDecision('record-1', {
  decision: 'Approved',
  reason: 'Meets the expectations',
  version: 5,
});
await appraisalApi.returnForCorrection('record-1', {
  reason: 'Please add supporting evidence',
  version: 6,
});
await appraisalApi.publish('record-1', { version: 7 });
await appraisalApi.acknowledge('record-1', { acknowledged: true, version: 8 });
await appraisalApi.closeCycle('cycle-123', { reason: 'Review period completed' });
await appraisalApi.archiveCycle('cycle-123', { reason: 'Records are finalized' });
await appraisalApi.deleteCycle('cycle-123', { reason: 'Unused duplicate draft' });
const getBody = (config) => typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
assert.deepEqual(workflowRequests.map(({ method, url }) => [method, url]), [
  ['post', '/api/appraisals/records/record-1/team-lead-review'],
  ['post', '/api/appraisals/records/record-1/hr-review'],
  ['post', '/api/appraisals/records/record-1/admin-decision'],
  ['post', '/api/appraisals/records/record-1/return-for-correction'],
  ['post', '/api/appraisals/records/record-1/publish'],
  ['post', '/api/appraisals/records/record-1/acknowledge'],
  ['post', '/api/appraisals/cycles/cycle-123/close'],
  ['post', '/api/appraisals/cycles/cycle-123/archive'],
  ['delete', '/api/appraisals/cycles/cycle-123'],
]);
assert.deepEqual(getBody(workflowRequests[0]).criteriaRatings, [{ key: 'work_quality', rating: 4 }]);
assert.equal(getBody(workflowRequests[1]).recommendations, 'Continue development');
assert.equal(getBody(workflowRequests[2]).decision, 'Approved');
assert.equal(getBody(workflowRequests[2]).version, 5);
assert.equal(getBody(workflowRequests[3]).reason, 'Please add supporting evidence');
assert.deepEqual(getBody(workflowRequests[4]), { version: 7 });
assert.deepEqual(getBody(workflowRequests[5]), { acknowledged: true, version: 8 });
assert.deepEqual(getBody(workflowRequests[6]), { reason: 'Review period completed' });
assert.deepEqual(getBody(workflowRequests[7]), { reason: 'Records are finalized' });
assert.deepEqual(getBody(workflowRequests[8]), { reason: 'Unused duplicate draft' });

api.defaults.adapter = async (config) => ({
  data: { success: true, data: { cycleId: 'cycle-123', status: 'Draft' } },
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});
await assert.rejects(
  appraisalApi.deleteCycle('cycle-123', { reason: 'Unused duplicate draft' }),
  /did not confirm cancellation/i,
  'draft cycle removal requires explicit backend confirmation'
);

let auditRequest;
api.defaults.adapter = async (config) => {
  auditRequest = config;
  return {
    data: { success: true, data: { items: [{ id: 'audit-1' }], pagination: { total: 1 } } },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};
await appraisalApi.audit({ actorId: 'user-1', action: 'ACTIVATE', from: '2026-12-01' });
assert.equal(auditRequest.url, '/api/appraisals/audit');
assert.equal(auditRequest.params.action, 'ACTIVATE');

console.log('Appraisal cycle validation, activation, and backend validation details pass.');
