import assert from 'node:assert/strict';
import {
  findEmployeeDocumentId,
  getEmployeeList,
  getEmployeeDocumentId,
  resolveEmployeeIdByName,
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

assert.deepEqual(
  getEmployeeList({
    data: {
      employeeList: [inactiveEmployee],
    },
  }),
  [inactiveEmployee],
  'employee records are extracted from the employeeList response envelope'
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

const employeeWithVerifiedRawId = {
  _id: '64b000000000000000000016',
  fullName: 'Duplicate Name',
};
assert.equal(
  findEmployeeDocumentId(
    { employeeId: employeeWithVerifiedRawId._id, name: 'Duplicate Name' },
    [
      employeeWithVerifiedRawId,
      { _id: '64b000000000000000000017', fullName: 'Duplicate Name' },
    ]
  ),
  employeeWithVerifiedRawId._id,
  'a raw employeeId is accepted only when it exactly matches a database employee record'
);

const nestedEmployeeRecord = {
  employeeId: {
    _id: '64b000000000000000000014',
    employeeCode: 'EMP-105',
    userId: { _id: '64b000000000000000000015' },
  },
};

assert.equal(
  findEmployeeDocumentId(
    { _id: '64b000000000000000000015', employeeCode: 'EMP-105' },
    [nestedEmployeeRecord]
  ),
  nestedEmployeeRecord.employeeId._id,
  'a nested employee record ID resolves through its linked account and employee code'
);

assert.equal(
  findEmployeeDocumentId(
    { employeeCode: 'EMP-104' },
    [{ _id: inactiveEmployee._id, employeeId: 'EMP-104' }]
  ),
  inactiveEmployee._id,
  'legacy employeeId code fields are used to resolve the database record'
);

const resolvedEmployeeId = '64b000000000000000000020';
let resolutionRequest;
assert.equal(
  await resolveEmployeeIdByName({
    get: async (...args) => {
      resolutionRequest = args;
      return { data: { employeeId: resolvedEmployeeId } };
    },
  }, { fullName: 'Legacy Employee' }),
  resolvedEmployeeId,
  'an employee record can be resolved by name when list matching fails'
);
assert.deepEqual(
  resolutionRequest,
  [
    '/api/employees/resolve-for-deletion',
    { params: { name: 'Legacy Employee' } },
  ],
  'name resolution uses the authenticated API client and requested name'
);

await assert.rejects(
  resolveEmployeeIdByName({
    get: async () => {
      const error = new Error('Not found');
      error.response = { status: 404 };
      throw error;
    },
  }, { name: 'Missing Employee' }),
  /Employee record not found/,
  'a missing employee record is reported clearly'
);

await assert.rejects(
  resolveEmployeeIdByName({
    get: async () => {
      const error = new Error('Ambiguous name');
      error.response = { status: 409 };
      throw error;
    },
  }, { name: 'Duplicate Name' }),
  /Multiple employees have this name.*correct employee ID/,
  'duplicate names require an employee ID and cannot be resolved'
);

console.log('Employee permanent-delete identifier tests passed.');
