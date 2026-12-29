import assert from 'node:assert/strict';
import {
  getDisplayEmployeeRequestId,
  getEmployeeArchiveEndpoint,
  isEmployeeArchived,
} from '../src/utils/employeeArchive.js';

const userId = '64b000000000000000000002';

assert.equal(
  getEmployeeArchiveEndpoint({ _id: userId, employeeId: '64b000000000000000000003' }, 'archive'),
  `/api/employee/archive/${userId}`,
  'archive endpoint uses the user _id instead of the employee document ID'
);
assert.equal(
  getEmployeeArchiveEndpoint({ employeeId: userId, email: 'person@example.com' }, 'restore'),
  '',
  'archive and restore endpoints are not resolved from employee IDs or email'
);
assert.equal(
  getEmployeeArchiveEndpoint({ _id: userId }, 'restore'),
  `/api/employee/restore/${userId}`,
  'restore endpoint uses the user _id'
);
assert.equal(
  getEmployeeArchiveEndpoint({ _id: 'user/id' }, 'archive'),
  '/api/employee/archive/user%2Fid',
  'user IDs are safely encoded as a single path segment'
);
assert.equal(isEmployeeArchived({ isArchived: true }), true);
assert.equal(isEmployeeArchived({ status: 'Archived' }), true);
assert.equal(isEmployeeArchived({ isActive: false, status: 'inactive' }), false);
assert.equal(getDisplayEmployeeRequestId({ _id: userId }), '');
assert.equal(getDisplayEmployeeRequestId({ _id: userId, requestId: userId }), '');
assert.equal(getDisplayEmployeeRequestId({ requestId: 'REQ-1042' }), 'REQ-1042');

console.log('Employee archive identity tests passed.');
