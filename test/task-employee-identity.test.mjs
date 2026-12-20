import assert from 'node:assert/strict';
import { extractTaskList, getEmployeeTaskIdentity } from '../src/utils/taskUtils.js';

const employeeId = '64b000000000000000000001';
const userId = '64b000000000000000000002';

assert.equal(
  getEmployeeTaskIdentity({
    _id: userId,
    employeeId: 'EMP-104',
  }),
  '',
  'a user ID or employee code is not sent as an Employee ObjectId'
);

assert.equal(
  getEmployeeTaskIdentity({
    _id: userId,
    employee: { _id: employeeId },
  }),
  employeeId,
  'the linked Employee document ID is used for employee-specific task requests'
);

assert.deepEqual(
  extractTaskList({ success: true, data: { assignedTasks: [{ _id: 'task-1' }] } }),
  [{ _id: 'task-1' }],
  'assigned tasks are extracted from nested API envelopes'
);
assert.deepEqual(
  extractTaskList({ data: { tasks: [] } }),
  [],
  'an empty assigned-task response is a valid result'
);

console.log('Employee task identity and response tests passed.');
