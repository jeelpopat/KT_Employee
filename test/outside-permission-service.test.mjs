import assert from 'node:assert/strict';
import api from '../src/api/axios.js';
import {
  approveOutsidePermission,
  extractOutsidePermissionEmployees,
  extractOutsidePermissionRequests,
  getOutsidePermissionEmployees,
  getOutsidePermissionRequests,
  getPendingOutsidePermissions,
  resolveOutsidePermissionEmployee,
  rejectOutsidePermission,
  revokeOutsidePermission,
} from '../src/services/outsidePermissionService.js';

globalThis.localStorage = {
  getItem: (key) => key === 'token' ? 'outside-permission-test-token' : null,
};

const requests = [];
api.defaults.adapter = async (config) => {
  requests.push(config);
  return {
    data: { success: true, data: { items: [] } },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};

await getPendingOutsidePermissions({ page: 2, limit: 20 });
await getOutsidePermissionEmployees();
await getOutsidePermissionRequests({ status: 'APPROVED' });
await getOutsidePermissionRequests();
await approveOutsidePermission('permission/123', '  Approved after review  ');
await rejectOutsidePermission('permission-456');
await revokeOutsidePermission('permission-789', '  Permission no longer required  ');

assert.equal(requests.length, 7);
assert.equal(new URL(api.getUri(requests[0])).pathname, '/api/attendance/outside-permissions/pending');
assert.deepEqual(requests[0].params, { page: 2, limit: 20 });
assert.equal(requests[0].headers.get('Authorization'), 'Bearer outside-permission-test-token');
assert.equal(new URL(api.getUri(requests[1])).pathname, '/api/users/all');
assert.equal(new URL(api.getUri(requests[2])).pathname, '/api/attendance/outside-permissions');
assert.deepEqual(requests[2].params, { page: 1, limit: 20, status: 'APPROVED' });
assert.equal(new URL(api.getUri(requests[3])).pathname, '/api/attendance/outside-permissions');
assert.deepEqual(requests[3].params, { page: 1, limit: 20 });
assert.equal(new URL(api.getUri(requests[4])).pathname, '/api/attendance/outside-permissions/permission%2F123/approve');
assert.deepEqual(JSON.parse(requests[4].data), { remarks: 'Approved after review' });
assert.equal(new URL(api.getUri(requests[5])).pathname, '/api/attendance/outside-permissions/permission-456/reject');
assert.deepEqual(JSON.parse(requests[5].data), {});
assert.equal(new URL(api.getUri(requests[6])).pathname, '/api/attendance/outside-permissions/permission-789/revoke');
assert.deepEqual(JSON.parse(requests[6].data), { reason: 'Permission no longer required' });

const sampleRequest = { _id: 'permission-1', reason: 'Bank Work' };
assert.deepEqual(
  extractOutsidePermissionRequests({ success: true, data: { items: [sampleRequest] } }),
  [sampleRequest]
);
assert.deepEqual(
  extractOutsidePermissionRequests({ data: { outsidePermissions: [sampleRequest] } }),
  [sampleRequest]
);
assert.deepEqual(extractOutsidePermissionRequests({ data: { items: [] } }), []);

const employee = {
  _id: 'user-123',
  name: 'Aarav Patel',
  uniqueID: 'EMP01',
  email: 'aarav@example.com',
  department: { departmentName: 'Engineering' },
};
assert.deepEqual(
  extractOutsidePermissionEmployees({ data: { users: [employee] } }),
  [employee]
);
assert.deepEqual(
  resolveOutsidePermissionEmployee({ userId: 'user-123', reason: 'Bank Work' }, [employee]),
  {
    id: 'user-123',
    name: 'Aarav Patel',
    employeeId: 'EMP01',
    department: 'Engineering',
    email: 'aarav@example.com',
  }
);
assert.equal(
  resolveOutsidePermissionEmployee({ userId: { _id: 'user-123', name: 'Inline Name' } }, [employee]).name,
  'Inline Name',
  'A populated request user name takes priority over directory data.'
);
await assert.rejects(() => revokeOutsidePermission('permission-789', '  '), /reason is required/i);

console.log('Outside permission list, action endpoints, auth and response parsing verified.');
