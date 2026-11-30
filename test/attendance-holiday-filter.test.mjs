import assert from 'node:assert/strict';
import { isAttendanceHoliday } from '../src/utils/holidayUtils.js';

assert.equal(isAttendanceHoliday('2026-11-14'), true, 'The 2nd Saturday must be a holiday in My Attendance');
assert.equal(isAttendanceHoliday('2026-11-28'), true, 'The 4th Saturday must be a holiday in My Attendance');
assert.equal(isAttendanceHoliday('2026-11-07'), false, 'The 1st Saturday must remain visible');
assert.equal(isAttendanceHoliday('2026-11-21'), false, 'The 3rd Saturday must remain visible');
assert.equal(
  isAttendanceHoliday('2026-11-27', ['2026-11-27']),
  true,
  'Dates declared in Holiday Master must be holidays in My Attendance'
);
assert.equal(isAttendanceHoliday('not-a-date'), false, 'Invalid dates must not be treated as holidays');

console.log('Attendance holiday filtering tests passed.');
