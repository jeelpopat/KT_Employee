import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractLeaveList,
  extractAssignedTeamEmployees,
  extractTeamLeadRecords,
  getEmployeeTeamLeadReferenceIds,
  getEmployeeTeamLeadReferences,
  getTeamLeadReferenceIds,
  getTeamMemberReferences,
  isLeaveOfAssignedTeam,
  isTeamOwnedByLead,
} from '../src/utils/teamLeadUtils.js';

test('leave requests are extracted from nested API response envelopes', () => {
  const leaves = [{ _id: 'leave-1' }];
  assert.deepEqual(extractLeaveList({ success: true, data: { result: { leaves } } }), leaves);
  assert.deepEqual(extractLeaveList({ data: { history: [] } }), []);
});

test('team lists are extracted from nested API response envelopes', () => {
  const teams = [{ _id: 'team-1' }];
  assert.deepEqual(
    extractTeamLeadRecords({ success: true, data: { teams } }),
    teams,
  );
  assert.deepEqual(extractTeamLeadRecords({ data: { teamLeads: teams } }), teams);
  assert.deepEqual(extractTeamLeadRecords({ data: { team: teams } }), teams);
  assert.deepEqual(extractTeamLeadRecords({ results: teams }), teams);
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

test('nested lead references expose the same user and employee IDs as live employee assignments', () => {
  const team = {
    teamLeadEmployee: {
      employeeId: {
        user: { _id: 'lead-user-1' },
        employeeID: 'lead-employee-1',
      },
    },
  };

  assert.deepEqual(
    new Set(getTeamLeadReferenceIds(team)),
    new Set(['lead-user-1', 'lead-employee-1']),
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

test('team members are collected from populated team-lead employee references', () => {
  const members = [{ employee: { _id: 'employee-1' } }];
  assert.deepEqual(
    getTeamMemberReferences({
      teamLeadEmployee: {
        employeeId: {
          teamMembers: members,
        },
      },
    }),
    members,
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

test('employee assignment records provide a safe team scope if the team directory is unavailable', () => {
  const leadIdentifiers = new Set(['lead-user-1']);
  const employeeRecords = [
    { _id: 'member-user-1', teamLeadId: 'lead-user-1' },
    { _id: 'other-user-1', teamLeadId: 'another-lead' },
  ];
  const assignedEmployees = employeeRecords.filter((employee) =>
    getEmployeeTeamLeadReferenceIds(employee).some((id) =>
      leadIdentifiers.has(String(id).toLowerCase().trim())
    )
  );
  const scope = extractAssignedTeamEmployees([{ teamMembers: assignedEmployees }]);

  assert.deepEqual(assignedEmployees.map((employee) => employee._id), ['member-user-1']);
  assert.equal(isLeaveOfAssignedTeam({ employeeId: 'member-user-1' }, scope), true);
  assert.equal(isLeaveOfAssignedTeam({ employeeId: 'other-user-1' }, scope), false);
});

test('team ownership matches a lead nested in the team employee reference', () => {
  const team = {
    team: {
      teamLeadEmployee: {
        employeeId: {
          user: { _id: 'lead-user-1' },
        },
      },
    },
  };
  const userIdent = {
    ids: new Set(['lead-user-1']),
    emails: new Set(),
    names: new Set(['tilak soni']),
  };

  assert.equal(isTeamOwnedByLead(team, userIdent), true);
  assert.equal(isTeamOwnedByLead({ teamLeadName: 'Tilak Soni' }, userIdent), true);
  assert.equal(isTeamOwnedByLead({
    teamLeadUser: { profile: { fullName: 'Tilak Soni' } },
  }, userIdent), true);
  assert.equal(
    isTeamOwnedByLead(team, { ids: new Set(['another-lead']), emails: new Set(), names: new Set() }),
    false,
  );
});

test('employee team-lead aliases are recognized when building live assignments', () => {
  assert.deepEqual(
    getEmployeeTeamLeadReferences({
      teamLeaderId: 'lead-1',
      tlId: 'lead-2',
      reportingManager: 'lead-3',
    }),
    ['lead-2', 'lead-1', 'lead-3'],
  );
});

test('nested employee team-lead references resolve every lead identifier', () => {
  const employee = {
    teamLeadId: {
      _id: 'assignment-ref-1',
      employeeId: {
        user: { _id: 'lead-user-1' },
        employeeID: 'lead-employee-1',
      },
    },
  };

  assert.deepEqual(
    new Set(getEmployeeTeamLeadReferenceIds(employee)),
    new Set(['assignment-ref-1', 'lead-user-1', 'lead-employee-1']),
  );
});
