export const isEmployeeRequestApproved = (user) =>
  user?.isApproved === true ||
  user?.approved === true ||
  String(user?.status || '').trim().toLowerCase() === 'approved';

export const isEmployeeRequestInactive = (user) =>
  !['pending', 'rejected'].includes(
    String(user?.status || '').trim().toLowerCase()
  ) && (
    String(user?.status || '').trim().toLowerCase() === 'inactive' ||
    String(user?.employeeStatus || '').trim().toLowerCase() === 'inactive' ||
    user?.isActive === false
  );

export const getEmployeeRequestStatus = (user) => {
  if (String(user?.status || '').trim().toLowerCase() === 'rejected') return 'rejected';
  if (isEmployeeRequestInactive(user)) return 'inactive';
  if (isEmployeeRequestApproved(user)) return 'approved';
  return 'pending';
};

export const getEmployeeRequestCounts = (users) => {
  const eligibleUsers = Array.isArray(users) ? users : [];
  const statuses = eligibleUsers.map(getEmployeeRequestStatus);
  const approved = statuses.filter((status) => status === 'approved').length;
  const inactive = statuses.filter((status) => status === 'inactive').length;
  const rejected = statuses.filter((status) => status === 'rejected').length;

  return {
    total: eligibleUsers.length,
    pending: eligibleUsers.length - approved - inactive - rejected,
    approved,
    inactive,
    rejected,
  };
};
