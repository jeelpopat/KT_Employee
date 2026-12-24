import assert from 'node:assert/strict';
import api from '../src/api/axios.js';
import {
  breakIn,
  breakOut,
  checkIn,
  checkOut,
  getPendingAttendanceCountForDate,
  getTodayAttendance,
} from '../src/services/attendanceService.js';
import { getAttendanceTimelineRecords } from '../src/utils/timelineUtils.js';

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

await getTodayAttendance();
assert.equal(requests[4].url, '/api/employee-panel/attendance/timeline');
assert.deepEqual(requests[4].params, { filter: 'today' });
assert.deepEqual(
  getAttendanceTimelineRecords({ data: { timeline: [{ date: '2026-12-20' }] } }),
  [{ date: '2026-12-20' }]
);
assert.deepEqual(getAttendanceTimelineRecords({ data: { records: [] } }), []);

let pendingCountRequest;
api.defaults.adapter = async (config) => {
  pendingCountRequest = config;
  return {
    data: { success: true, pendingCount: 1 },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};
assert.equal(await getPendingAttendanceCountForDate('2026-12-24'), 1);
assert.equal(pendingCountRequest.url, '/api/attendance/pending');
assert.deepEqual(pendingCountRequest.params, { status: 'all', date: '2026-12-24' });
await assert.rejects(getPendingAttendanceCountForDate('not-a-date'), /Invalid attendance request date/);

console.log('Web check-in requests require approval; web attendance requests omit GPS data.');
