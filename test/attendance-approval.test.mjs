import assert from 'node:assert/strict';
import {
  isAttendanceApprovalPending,
  isAttendanceRequestPending,
  isCheckInResponseApproved
} from '../src/utils/attendanceApproval.js';

assert.equal(
  isAttendanceRequestPending({ status: 'pending', isApproved: false }, false),
  false,
  'A pending/default approval status without check-in activity is not a request.'
);
assert.equal(
  isAttendanceRequestPending({ status: 'pending' }, true),
  true,
  'An explicit pending status with check-in activity remains pending.'
);
assert.equal(
  isAttendanceRequestPending({ isApproved: false }, false),
  false,
  'An unapproved flag without check-in activity is not a request.'
);
assert.equal(
  isAttendanceRequestPending({ isApproved: false }, true),
  true,
  'An unapproved check-in with activity remains pending.'
);
assert.equal(
  isAttendanceRequestPending({ status: 'present', checkInTime: '09:00' }, true),
  false,
  'A present attendance record without an explicit pending approval is not a request.'
);
assert.equal(
  isAttendanceApprovalPending({
    record: { status: 'present', checkInTime: '09:00' },
    hasCheckInActivity: true,
    isLocallyPending: false,
    isRejected: false,
    isExplicitlyApproved: false
  }),
  false,
  'A default attendance record does not show pending approval before a check-in request.'
);
assert.equal(
  isAttendanceApprovalPending({
    record: null,
    hasCheckInActivity: false,
    isLocallyPending: true,
    isRejected: false,
    isExplicitlyApproved: false
  }),
  true,
  'A successful check-in request remains pending while awaiting the server decision.'
);
assert.equal(
  isAttendanceApprovalPending({
    record: { approvalStatus: 'approved' },
    hasCheckInActivity: true,
    isLocallyPending: true,
    isRejected: false,
    isExplicitlyApproved: true
  }),
  false,
  'An explicit server approval clears stale local pending state.'
);

assert.equal(
  isCheckInResponseApproved({
    data: { approvalStatus: 'approved', checkInTime: '09:55' }
  }),
  true,
  'An explicit approved check-in response is recognized as approved.'
);
assert.equal(
  isCheckInResponseApproved({
    data: { status: 'present', autoApproved: true, checkInTime: '09:55' }
  }),
  true,
  'An auto-approved on-time check-in is recognized as approved.'
);
assert.equal(
  isCheckInResponseApproved({
    data: { approvalStatus: 'pending', status: 'late', checkInTime: '10:11' }
  }),
  false,
  'A late check-in with pending approval remains pending.'
);

console.log('Attendance approval requires check-in activity.');
