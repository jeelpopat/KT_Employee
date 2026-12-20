export const isEmployeeRequestApproved = (user) =>
  user?.isApproved === true ||
  user?.approved === true ||
  String(user?.status || '').trim().toLowerCase() === 'approved';

export const isEmployeeRequestInactive = (user) =>
  user?.isActive === false ||
  ['inactive', 'rejected'].includes(String(user?.status || '').trim().toLowerCase()) ||
  String(user?.employeeStatus || '').trim().toLowerCase() === 'inactive';

export const getEmployeeRequestStatus = (user) => {
  if (isEmployeeRequestApproved(user)) return 'approved';
  if (String(user?.status || '').trim().toLowerCase() === 'rejected') return 'rejected';
  if (isEmployeeRequestInactive(user)) return 'inactive';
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
