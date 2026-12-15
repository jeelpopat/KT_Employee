import assert from 'node:assert/strict';
import {
  findEmployeeDocumentId,
  getEmployeeList,
  getEmployeeDocumentId,
} from '../src/utils/employeeDeletion.js';

const inactiveEmployee = {
  _id: '64b000000000000000000001',
  status: 'inactive',
  userId: { _id: '64b000000000000000000002' },
  email: 'inactive.employee@example.com',
  employeeCode: 'EMP-104',
};

assert.equal(
  findEmployeeDocumentId(
    { _id: '64b000000000000000000002', email: 'inactive.employee@example.com' },
    [inactiveEmployee]
  ),
  inactiveEmployee._id,
  'an inactive employee can be resolved through its linked account'
);

assert.deepEqual(
  getEmployeeList({
    success: true,
    data: {
      employeesList: [inactiveEmployee],
    },
  }),
  [inactiveEmployee],
  'employee records are extracted from nested API response envelopes'
);

assert.equal(
  findEmployeeDocumentId(
    { _id: '64b000000000000000000002', email: 'inactive.employee@example.com' },
    getEmployeeList({ data: { employees: [inactiveEmployee] } })
  ),
  inactiveEmployee._id,
  'a linked employee ID is resolved from a nested API response'
);

assert.equal(
  findEmployeeDocumentId(
    { email: 'inactive.employee@example.com', employeeCode: 'EMP-104' },
    [inactiveEmployee]
  ),
  inactiveEmployee._id,
  'an inactive employee can be resolved through email and employee code'
);

assert.equal(
  getEmployeeDocumentId({ employeeRecord: { _id: inactiveEmployee._id } }),
  inactiveEmployee._id,
  'the embedded employee record ID is recognized'
);

assert.equal(
  findEmployeeDocumentId({ email: 'missing@example.com' }, [inactiveEmployee]),
  '',
  'unmatched employee records are not selected'
);

const userWithIncorrectEmployeeId = {
  _id: '64b000000000000000000010',
  name: 'Ritik Kumar',
  employeeId: '64b000000000000000000011',
};
const employeeWithMatchingName = {
  _id: '64b000000000000000000012',
  fullName: '  ritik   kumar ',
};

assert.equal(
  findEmployeeDocumentId(userWithIncorrectEmployeeId, [employeeWithMatchingName]),
  employeeWithMatchingName._id,
  'the employee collection ID is resolved by a unique matching name instead of a raw user employeeId'
);

assert.equal(
  getEmployeeDocumentId(userWithIncorrectEmployeeId),
  '',
  'a raw employeeId is not treated as a confirmed employee document ID'
);

assert.equal(
  findEmployeeDocumentId(userWithIncorrectEmployeeId, [
    employeeWithMatchingName,
    { _id: '64b000000000000000000013', name: 'Ritik Kumar' },
  ]),
  '',
  'ambiguous name matches do not select an arbitrary employee record'
);

console.log('Employee permanent-delete identifier tests passed.');
