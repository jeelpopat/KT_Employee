import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';

const calls = [];
let accessToken = '';

globalThis.localStorage = {
  getItem(key) {
    return key === 'auth_token' ? accessToken : null;
  },
  removeItem() {},
};

axios.defaults.adapter = async (config) => {
  calls.push({
    method: config.method.toUpperCase(),
    url: config.url,
    params: config.params || {},
    body: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
    authorization: config.headers.get('Authorization'),
  });
  return {
    data: { success: true, message: 'ok', data: { id: 'resource-1' }, pagination: null },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
    request: {},
  };
};

const {
  getShiftWfhErrorMessage,
  shiftApi,
  shiftWfhCollection,
  shiftWfhPagination,
  wfhApi,
} = await import('../src/services/shiftWfhService.js');

const takeCalls = () => calls.splice(0, calls.length);
const assertAuthorized = (requestCalls, expectedToken) => {
  assert.ok(requestCalls.length > 0);
  for (const call of requestCalls) {
    assert.equal(call.authorization, `Bearer ${expectedToken}`);
  }
};

test('employee self-service flow uses JWT-scoped reads and required request payloads', async () => {
  accessToken = 'employee-access-token';
  await shiftApi.assignments();
  await shiftApi.assignmentHistory();
  await shiftApi.changeRequests();
  await shiftApi.applyChange({ requestedShiftId: 'shift-1', requestedDate: '2026-12-10', reason: 'Commute' });
  await wfhApi.list();
  await wfhApi.get('wfh-1');
  await wfhApi.apply({
    startDate: '2026-12-10',
    endDate: '2026-12-10',
    duration: 'full-day',
    reason: 'Delivery work',
    attachments: [],
    workLocation: 'Home',
  });
  await wfhApi.withdraw('wfh-1', { reason: 'No longer needed' });
  await wfhApi.cancel('wfh-2', { reason: 'Work location changed' });

  const employeeCalls = takeCalls();
  assertAuthorized(employeeCalls, accessToken);
  assert.ok(employeeCalls.some((call) => call.url === '/api/shift-assignments/history'));
  assert.ok(employeeCalls.some((call) => call.url === '/api/wfh/requests'));
  assert.ok(employeeCalls.every((call) => !Object.hasOwn(call.params, 'employeeId')));
  const wfhSubmit = employeeCalls.find((call) => call.method === 'POST' && call.url === '/api/wfh/requests');
  assert.deepEqual(wfhSubmit.body, {
    startDate: '2026-12-10',
    endDate: '2026-12-10',
    duration: 'full-day',
    reason: 'Delivery work',
    attachments: [],
    workLocation: 'Home',
  });
  assert.equal(employeeCalls.find((call) => call.url.endsWith('/wfh-2/cancel')).method, 'PATCH');
});

test('team leader approval flow uses stage-specific request routes', async () => {
  accessToken = 'team-leader-access-token';
  await shiftApi.assignments({ page: 1, limit: 20 });
  await shiftApi.changeRequests();
  await shiftApi.approveChange('change-1', { reason: 'Team coverage confirmed' });
  await shiftApi.rejectChange('change-2', { rejectionReason: 'Schedule conflict' });
  await wfhApi.list();
  await wfhApi.approve('wfh-1', { reason: 'Team coverage confirmed' });
  await wfhApi.reject('wfh-2', { rejectionReason: 'Coverage requirement not met' });
  await wfhApi.clarification('wfh-3', { reason: 'Please provide handover details' });

  const teamCalls = takeCalls();
  assertAuthorized(teamCalls, accessToken);
  assert.ok(teamCalls.some((call) => call.url === '/api/shift-assignments'));
  assert.ok(teamCalls.some((call) => call.url === '/api/wfh/requests/wfh-1/approve' && call.method === 'PATCH'));
  assert.deepEqual(teamCalls.find((call) => call.url.endsWith('/wfh-2/reject')).body, {
    rejectionReason: 'Coverage requirement not met',
  });
  assert.deepEqual(teamCalls.find((call) => call.url.endsWith('/wfh-3/clarification')).body, {
    reason: 'Please provide handover details',
  });
});

test('HR final approval, policy, reports, and audit calls use documented endpoints', async () => {
  accessToken = 'hr-access-token';
  await wfhApi.approve('wfh-hr', { reason: 'Final HR approval' });
  await wfhApi.policies({ page: 1, limit: 20 });
  await wfhApi.policy('policy-1');
  await wfhApi.createPolicy({ name: 'Standard WFH' });
  await wfhApi.updatePolicy('policy-1', { name: 'Updated policy' });
  await wfhApi.setPolicyStatus('policy-1', 'inactive');
  await wfhApi.reports({ page: 1, limit: 20 });
  await wfhApi.auditLogs({ page: 1, limit: 20 });

  const hrCalls = takeCalls();
  assertAuthorized(hrCalls, accessToken);
  assert.ok(hrCalls.some((call) => call.url === '/api/wfh/requests/wfh-hr/approve'));
  assert.ok(hrCalls.some((call) => call.url === '/api/wfh/policies/policy-1/status' && call.method === 'PATCH'));
  assert.ok(hrCalls.some((call) => call.url === '/api/shift-wfh/reports'));
  assert.ok(hrCalls.some((call) => call.url === '/api/shift-wfh/audit-logs'));
});

test('admin shift lifecycle, assignment, rotation, exception, and dashboard calls use documented endpoints', async () => {
  accessToken = 'admin-access-token';
  await shiftApi.dashboard();
  await shiftApi.list({ page: 1, limit: 20 });
  await shiftApi.create({ name: 'Night Shift', crossesMidnight: true, timezone: 'Asia/Kolkata' });
  await shiftApi.get('shift-1');
  await shiftApi.update('shift-1', { name: 'Night Shift Updated' });
  await shiftApi.setStatus('shift-1', 'inactive');
  await shiftApi.history('shift-1');
  await shiftApi.assign({ employeeId: 'employee-1', shiftId: 'shift-1', confirmed: true });
  await shiftApi.bulkAssign({ employeeIds: ['employee-1', 'employee-2'], shiftId: 'shift-1', confirmed: true });
  await shiftApi.assignment('assignment-1');
  await shiftApi.updateAssignment('assignment-1', { shiftId: 'shift-2', assignmentType: 'temporary' });
  await shiftApi.rotations();
  await shiftApi.createRotation({ name: 'Weekly rotation' });
  await shiftApi.updateRotation('rotation-1', { name: 'Updated rotation' });
  await shiftApi.previewRotation('rotation-1', {});
  await shiftApi.assignRotation('rotation-1', { confirmed: true });
  await wfhApi.exceptions();
  await wfhApi.resolveException('exception-1', { reason: 'Resolved after review' });

  const adminCalls = takeCalls();
  assertAuthorized(adminCalls, accessToken);
  assert.ok(adminCalls.some((call) => call.url === '/api/shift-wfh/dashboard'));
  assert.ok(adminCalls.some((call) => call.url === '/api/shift-assignments/bulk' && call.method === 'POST'));
  assert.ok(adminCalls.some((call) => call.url === '/api/shift-assignments/assignment-1' && call.method === 'PUT'));
  assert.ok(adminCalls.some((call) => call.url === '/api/shift-rotations/rotation-1/preview'));
  assert.ok(adminCalls.some((call) => call.url === '/api/shift-rotations/rotation-1/assign'));
  assert.ok(adminCalls.some((call) => call.url === '/api/shift-wfh/exceptions/exception-1/resolve'));
});

test('response envelopes, pagination, and API error statuses are normalized', () => {
  assert.deepEqual(shiftWfhCollection({
    success: true,
    data: { requests: [{ id: 'request-1' }] },
    pagination: { page: 1, total: 1 },
  }), [{ id: 'request-1' }]);
  assert.deepEqual(shiftWfhPagination({
    success: true,
    data: [],
    pagination: { page: 1, total: 1 },
  }), { page: 1, total: 1 });
  assert.match(getShiftWfhErrorMessage({ response: { status: 401 } }), /session expired/i);
  assert.match(getShiftWfhErrorMessage({ response: { status: 403 } }), /permission/i);
  assert.match(getShiftWfhErrorMessage({ response: { status: 409, data: { message: 'Conflict' } } }), /Conflict/);
  assert.match(getShiftWfhErrorMessage({ response: { status: 400, data: { errors: [{ field: 'reason', message: 'Required' }] } } }), /Required/);
});
