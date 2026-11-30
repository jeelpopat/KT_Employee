import assert from 'node:assert/strict';
import {
  DEFAULT_SATURDAY_HOLIDAY_WEEKS,
  isAttendanceHoliday,
  normalizeSaturdayHolidayWeeks
} from '../src/utils/holidayUtils.js';

assert.deepEqual(DEFAULT_SATURDAY_HOLIDAY_WEEKS, [2, 4], 'Default schedule must include 2nd and 4th Saturdays');
assert.equal(isAttendanceHoliday('2026-11-14'), true, 'The default 2nd Saturday must be a holiday in My Attendance');
assert.equal(isAttendanceHoliday('2026-11-28'), true, 'The default 4th Saturday must be a holiday in My Attendance');
assert.equal(isAttendanceHoliday('2026-11-07'), false, 'The 1st Saturday must remain visible by default');
assert.equal(isAttendanceHoliday('2026-11-21'), false, 'The 3rd Saturday must remain visible by default');
assert.deepEqual(normalizeSaturdayHolidayWeeks([3, 5, 3, 9]), [3, 5], 'Admin selections must be unique and limited to valid weeks');
assert.equal(
  isAttendanceHoliday('2026-11-21', [], [3, 4]),
  true,
  'Changing the schedule to 3rd and 4th Saturday must make the 2nd Saturday a working day'
);
assert.equal(
  isAttendanceHoliday('2026-11-14', [], [3, 4]),
  false,
  'Admin changes must allow the 2nd Saturday to remain a working day'
);
assert.equal(
  isAttendanceHoliday('2026-11-27', ['2026-11-27']),
  true,
  'Dates declared in Holiday Master must be holidays in My Attendance'
);
assert.equal(isAttendanceHoliday('not-a-date'), false, 'Invalid dates must not be treated as holidays');

console.log('Attendance holiday filtering tests passed.');
