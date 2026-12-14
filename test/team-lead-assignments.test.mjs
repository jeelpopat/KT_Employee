import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractTeamLeadRecords,
  getEmployeeTeamLeadReferences,
  getTeamLeadReferenceIds,
  getTeamMemberReferences,
} from '../src/utils/teamLeadUtils.js';

test('team lists are extracted from nested API response envelopes', () => {
  const teams = [{ _id: 'team-1' }];
  assert.deepEqual(
    extractTeamLeadRecords({ success: true, data: { teams } }),
    teams,
  );
  assert.deepEqual(extractTeamLeadRecords({ data: { teamLeads: teams } }), teams);
});

test('team lead identity includes user and employee references', () => {
  assert.deepEqual(
    getTeamLeadReferenceIds({
      teamLeadUser: { _id: 'user-1' },
      teamLeadEmployee: { employeeId: 'employee-1' },
    }),
    ['user-1', 'employee-1'],
  );
});

test('team members are collected from supported team document fields', () => {
  const members = [{ _id: 'employee-1' }, 'employee-2'];
  assert.deepEqual(
    getTeamMemberReferences({
      team: { teamMembers: members },
      teamLead: { members: ['employee-3'] },
    }),
    [...members, 'employee-3'],
  );
});

test('employee team-lead aliases are recognized when building live assignments', () => {
  assert.deepEqual(
    getEmployeeTeamLeadReferences({
      teamLeaderId: 'lead-1',
      tlId: 'lead-2',
    }),
    ['lead-2', 'lead-1'],
  );
});
