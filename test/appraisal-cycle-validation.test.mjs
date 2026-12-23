import assert from 'node:assert/strict';
import {
  APPRAISAL_CYCLE_FIELDS,
  validateAppraisalCycle,
} from '../src/utils/appraisalCycleValidation.js';
import api from '../src/api/axios.js';
import {
  appraisalApi,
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
assert.equal(createCycleBody.endDate, '2026-12-15T00:00:00.000Z');
assert.equal(createCycleBody.teamLeadReviewDeadline, '2026-12-23T00:00:00.000Z');
assert.equal(createCycleBody.hrReviewDeadline, '2026-12-24T00:00:00.000Z');
assert.equal(createCycleBody.adminApprovalDeadline, '2026-12-25T00:00:00.000Z');
assert.equal('teamLeadDeadline' in createCycleBody, false);
assert.equal('hrDeadline' in createCycleBody, false);
assert.equal('adminDeadline' in createCycleBody, false);

let activationRequest;
api.defaults.adapter = async (config) => {
  activationRequest = config;
  return {
    data: { success: true },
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

console.log('Appraisal cycle validation, activation, and backend validation details pass.');
