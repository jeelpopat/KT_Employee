import assert from 'node:assert/strict';
import api from '../src/api/axios.js';
import {
  approveOutsidePermission,
  extractOutsidePermissionRequests,
  getPendingOutsidePermissions,
  rejectOutsidePermission,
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
await approveOutsidePermission('permission/123', '  Approved after review  ');
await rejectOutsidePermission('permission-456');

assert.equal(requests.length, 3);
assert.equal(new URL(api.getUri(requests[0])).pathname, '/api/attendance/outside-permissions/pending');
assert.deepEqual(requests[0].params, { page: 2, limit: 20 });
assert.equal(requests[0].headers.get('Authorization'), 'Bearer outside-permission-test-token');
assert.equal(new URL(api.getUri(requests[1])).pathname, '/api/attendance/outside-permissions/permission%2F123/approve');
assert.deepEqual(JSON.parse(requests[1].data), { remarks: 'Approved after review' });
assert.equal(new URL(api.getUri(requests[2])).pathname, '/api/attendance/outside-permissions/permission-456/reject');
assert.deepEqual(JSON.parse(requests[2].data), {});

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

console.log('Outside permission list, action endpoints, auth and response parsing verified.');
