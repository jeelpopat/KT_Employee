const PENDING_STATUS_FIELDS = [
  'status',
  'approvalStatus',
  'adminStatus',
  'checkInStatus',
  'checkInApprovalStatus',
  'adminDecision'
];

export const isAttendanceRequestPending = (record, hasCheckInActivity) => {
  if (!record || !hasCheckInActivity) return false;

  const hasPendingStatus = PENDING_STATUS_FIELDS.some((field) =>
    String(record[field] || '').toLowerCase().trim().includes('pending')
  );

  return hasPendingStatus || record.isApproved === false;
};

export const isAttendanceApprovalPending = ({
  record,
  hasCheckInActivity,
  isLocallyPending,
  isRejected,
  isExplicitlyApproved
}) => {
  if (isRejected || isExplicitlyApproved) return false;

  return Boolean(
    isLocallyPending || isAttendanceRequestPending(record, hasCheckInActivity)
  );
};

export const isCheckInResponseApproved = (responseData) => {
  if (!responseData || typeof responseData !== 'object') return false;

  const attObj =
    responseData.attendance ||
    responseData.data?.attendance ||
    responseData.data ||
    responseData;

  if (
    attObj?.isApproved === true ||
    attObj?.isApprovedCheckIn === true ||
    attObj?.autoApproved === true ||
    attObj?.isAutoApproved === true ||
    attObj?.autoApprovedCheckIn === true
  ) return true;

  const approvalStatus = String(
    attObj?.approvalStatus || responseData.approvalStatus || ''
  ).toLowerCase().trim();
  const adminStatus = String(
    attObj?.adminStatus || responseData.adminStatus || ''
  ).toLowerCase().trim();
  const status = String(
    attObj?.status || responseData.status || ''
  ).toLowerCase().trim();

  if (['rejected', 'pending'].includes(approvalStatus)) return false;
  if (['rejected', 'pending'].includes(adminStatus)) return false;
  if (['rejected', 'pending'].includes(status)) return false;

  return (
    ['approved', 'accepted'].includes(approvalStatus) ||
    ['approved', 'accepted'].includes(adminStatus) ||
    ['approved', 'accepted'].includes(status) ||
    status === 'present'
  );
};
