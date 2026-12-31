import assert from 'node:assert/strict';
import {
  filterInactiveEmployeeDirectoryResponse,
  filterOutInactiveUsers,
  isUserActive,
} from '../src/utils/roleFilters.js';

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

console.log('Inactive employee directory filtering tests passed.');
