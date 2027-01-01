import assert from 'node:assert/strict';
import {
  filterInactiveEmployeeDirectoryResponse,
  filterOutInactiveUsers,
  isUserActive,
} from '../src/utils/roleFilters.js';
import {
  getEmployeeRequestCounts,
  getEmployeeRequestStatus,
} from '../src/utils/employeeRequestCounts.js';

const activeUser = { _id: 'active-user', isActive: true };
const inactiveUser = { _id: 'inactive-user', employeeStatus: 'Inactive' };
const archivedEmployee = {
  _id: 'archived-employee',
  employeeRecord: { status: 'Archived' },
};

assert.equal(isUserActive(activeUser), true);
assert.equal(isUserActive(inactiveUser), false);
assert.equal(isUserActive(archivedEmployee), false);
assert.equal(
  isUserActive({ isActive: true, employee: { isActive: false } }),
  false,
  'inactive nested employee status must not be overridden by an active wrapper'
);
assert.equal(
  isUserActive({ isActive: true, employeeStatus: 'Inactive' }),
  false,
  'an inactive employment status must not be overridden by an active flag'
);
assert.deepEqual(
  filterOutInactiveUsers([activeUser, inactiveUser]),
  [activeUser],
  'inactive people are removed from employee lists'
);
assert.deepEqual(
  filterInactiveEmployeeDirectoryResponse({
    success: true,
    data: {
      employees: [activeUser, inactiveUser],
    },
  }),
  {
    success: true,
    data: {
      employees: [activeUser],
    },
  },
  'nested directory response shape is retained while inactive records are excluded'
);
assert.equal(
  getEmployeeRequestStatus({ isActive: false, isApproved: true, status: 'approved' }),
  'inactive',
  'inactive status takes priority over an old approved flag'
);
assert.equal(
  getEmployeeRequestStatus({ isActive: false, status: 'pending' }),
  'pending',
  'a pending registration remains pending even if inactive flag is false'
);
assert.deepEqual(
  getEmployeeRequestCounts([
    activeUser,
    { ...inactiveUser, isApproved: true },
  ]),
  {
    total: 2,
    pending: 1,
    approved: 0,
    inactive: 1,
    rejected: 0,
  },
  'employee request counts classify revoked approved accounts as inactive'
);

console.log('Inactive employee directory filtering tests passed.');
