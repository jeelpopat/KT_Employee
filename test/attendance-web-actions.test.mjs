import assert from 'node:assert/strict';
import api from '../src/api/axios.js';
import { breakIn, breakOut, checkIn, checkOut } from '../src/services/attendanceService.js';

const requests = [];
api.defaults.adapter = async (config) => {
  requests.push(config);
  return {
    data: { success: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config
  };
};

for (const action of [checkIn, breakIn, breakOut, checkOut]) {
  await action();
}

assert.equal(requests.length, 4);
for (const [index, request] of requests.entries()) {
  const body = typeof request.data === 'string' ? JSON.parse(request.data) : request.data;
  assert.equal(request.headers.get('x-client-platform'), 'web');
  assert.equal('latitude' in body, false);
  assert.equal('longitude' in body, false);
  assert.equal('accuracy' in body, false);
  assert.deepEqual(body, index === 0 ? { approvalRequired: true } : {});
}

console.log('Web check-in requests require approval; web attendance requests omit GPS data.');
