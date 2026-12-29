const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

export const getEmployeeArchiveEndpoint = (user, action) => {
  if (!['archive', 'restore'].includes(action)) return '';
  const userId = typeof user?._id === 'string' ? user._id.trim() : '';
  if (!userId) return '';
  return `/api/employee/${action}/${encodeURIComponent(userId)}`;
};

export const isEmployeeArchived = (user) =>
  user?.isArchived === true ||
  user?.archived === true ||
  Boolean(user?.archivedAt) ||
  String(user?.status || '').trim().toLowerCase() === 'archived';

export const getDisplayEmployeeRequestId = (user) => {
  const requestId = String(user?.requestId || '').trim();
  const userId = String(user?._id || '').trim().toLowerCase();
  if (!requestId || requestId.toLowerCase() === userId || OBJECT_ID_PATTERN.test(requestId)) return '';
  return requestId;
};
