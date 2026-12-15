import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';

const currentUser = {
  _id: 'employee-user-1',
  email: 'rana@example.com',
};

globalThis.localStorage = {
  getItem(key) {
    if (key === 'user') return JSON.stringify(currentUser);
    return null;
  },
  removeItem() {},
};

axios.defaults.adapter = async (config) => {
  let data;
  if (config.url === '/api/auth/team-lead') {
    data = { success: true, data: {} };
  } else if (config.url === '/api/teamLead/team') {
    data = {
      success: true,
      data: {
        teams: [{
          teamLeadUser: { _id: 'team-lead-1', name: 'Pallav Suvagiya' },
          team: {
            teamMembers: [{
              employee: {
                user: { _id: 'employee-user-1', email: 'rana@example.com' },
              },
            }],
          },
        }],
      },
    };
  } else {
    throw new Error(`Unexpected API request: ${config.url}`);
  }

  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
    request: {},
  };
};

const {
  fetchEmployeeTeamLead,
  extendUserIdentifiersFromRecords,
  getLoggedInUserIdentifiers,
  isTeamOwnedByLead,
} = await import('../src/utils/teamLeadUtils.js');

test('employee TL lookup resolves nested team-member references', async () => {
  assert.deepEqual(await fetchEmployeeTeamLead(), {
    _id: 'team-lead-1',
    name: 'Pallav Suvagiya',
  });
});

test('team ownership matches nested authenticated employee identifiers', () => {
  const identifiers = getLoggedInUserIdentifiers({
    employee: {
      user: { _id: 'nested-team-lead-user', employeeID: 'TL-EMP-42' },
    },
  });

  assert.ok(identifiers.ids.has('nested-team-lead-user'));
  assert.ok(identifiers.ids.has('tl-emp-42'));
  assert.equal(isTeamOwnedByLead({
    teamLeadEmployee: {
      employeeId: {
        user: { employeeID: 'TL-EMP-42' },
      },
    },
  }, identifiers), true);

  const resolvedIdentifiers = getLoggedInUserIdentifiers({
    _id: 'web-login-user',
    email: 'lead@example.com',
  });
  extendUserIdentifiersFromRecords(resolvedIdentifiers, [{
    _id: 'directory-user',
    email: 'lead@example.com',
    employee: { employeeID: 'TL-EMP-42' },
  }]);

  assert.ok(resolvedIdentifiers.ids.has('directory-user'));
  assert.ok(resolvedIdentifiers.ids.has('tl-emp-42'));
  assert.equal(isTeamOwnedByLead({
    teamLeadEmployee: { employeeID: 'TL-EMP-42' },
  }, resolvedIdentifiers), true);
});
