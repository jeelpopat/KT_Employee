import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractAssignedTeamEmployees,
  extractTeamLeadRecords,
  getEmployeeTeamLeadReferences,
  getTeamLeadReferenceIds,
  getTeamMemberReferences,
  isLeaveOfAssignedTeam,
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

test('assigned team scope includes nested team members and matches their leave requests', () => {
  const teams = [
    {
      team: {
        teamMembers: [{
          employee: {
            user: { _id: 'employee-user-1', email: 'member@example.com' },
          },
        }],
      },
    },
    { teamLead: { members: ['employee-2'] } },
  ];

  const scope = extractAssignedTeamEmployees(teams);

  assert.ok(scope.memberIds.has('employee-user-1'));
  assert.ok(scope.memberIds.has('employee-2'));
  assert.equal(
    isLeaveOfAssignedTeam({ employee: { _id: 'employee-user-1' } }, scope),
    true,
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
