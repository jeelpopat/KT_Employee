import api from '../api/axios.js';

/**
 * @typedef {Object} Pagination
 * @property {number} [page]
 * @property {number} [limit]
 * @property {number} [total]
 * @property {number} [totalPages]
 * @property {boolean} [hasNextPage]
 * @property {boolean} [hasPreviousPage]
 *
 * @typedef {'pending' | 'clarification_requested' | 'approved' | 'rejected' | 'cancelled'} WfhStatus
 * @typedef {'full-day' | 'first-half' | 'second-half'} WfhDuration
 *
 * @typedef {Object} ApiError
 * @property {string} [field]
 * @property {string} [message]
 *
 * @template T
 * @typedef {Object} ApiResponse
 * @property {boolean} [success]
 * @property {string} [message]
 * @property {T} [data]
 * @property {Pagination | null} [pagination]
 * @property {ApiError[]} [errors]
 *
 * @typedef {Object} ShiftModel
 * @property {string} [id]
 * @property {string} [_id]
 * @property {string} name
 * @property {string} code
 * @property {string} shiftType
 * @property {string} startTime
 * @property {string} endTime
 * @property {boolean} crossesMidnight
 * @property {number} breakDuration
 * @property {number} workingHours
 * @property {number} minimumWorkingHours
 * @property {number} gracePeriod
 * @property {string} timezone
 * @property {string} effectiveFrom
 * @property {string} [status]
 *
 * @typedef {Object} WfhRequestModel
 * @property {string} [id]
 * @property {string} [_id]
 * @property {string} startDate
 * @property {string} endDate
 * @property {WfhDuration} duration
 * @property {string} reason
 * @property {unknown[]} attachments
 * @property {string} workLocation
 * @property {WfhStatus} status
 * @property {unknown} [currentApprover]
 * @property {unknown[]} [approvalHistory]
 *
 * @typedef {{ id?: string, _id?: string, status?: string, [key: string]: unknown }} ShiftWfhRecord
 */

const request = async (method, url, bodyOrConfig, maybeConfig) => {
  const response = method === 'get'
    ? await api.get(url, { ...(bodyOrConfig || {}), ttl: 0 })
    : await api[method](url, bodyOrConfig, maybeConfig);
  return response.data;
};

const get = (url, params = {}) => request('get', url, { params });
const post = (url, payload = {}) => request('post', url, payload);
const put = (url, payload = {}) => request('put', url, payload);
const patch = (url, payload = {}) => request('patch', url, payload);
const idPath = (id) => encodeURIComponent(id);

export const shiftApi = {
  dashboard: (params = {}) => get('/api/shift-wfh/dashboard', params),
  list: (params = {}) => get('/api/shifts', params),
  get: (id) => get(`/api/shifts/${idPath(id)}`),
  history: (id) => get(id ? `/api/shifts/${idPath(id)}/history` : '/api/shift-assignments/history'),
  create: (payload) => post('/api/shifts', payload),
  update: (id, payload) => put(`/api/shifts/${idPath(id)}`, payload),
  setStatus: (id, status) => patch(`/api/shifts/${idPath(id)}/status`, { status }),
  assignments: (params = {}) => get('/api/shift-assignments', params),
  assignment: (id) => get(`/api/shift-assignments/${idPath(id)}`),
  assign: (payload) => post('/api/shift-assignments', payload),
  bulkAssign: (payload) => post('/api/shift-assignments/bulk', payload),
  updateAssignment: (id, payload) => put(`/api/shift-assignments/${idPath(id)}`, payload),
  assignmentHistory: (params = {}) => get('/api/shift-assignments/history', params),
  rotations: (params = {}) => get('/api/shift-rotations', params),
  createRotation: (payload) => post('/api/shift-rotations', payload),
  updateRotation: (id, payload) => put(`/api/shift-rotations/${idPath(id)}`, payload),
  previewRotation: (id, payload = {}) => post(`/api/shift-rotations/${idPath(id)}/preview`, payload),
  assignRotation: (id, payload = {}) => post(`/api/shift-rotations/${idPath(id)}/assign`, payload),
  changeRequests: (params = {}) => get('/api/shift-change-requests', params),
  changeRequest: (id) => get(`/api/shift-change-requests/${idPath(id)}`),
  applyChange: (payload) => post('/api/shift-change-requests', payload),
  approveChange: (id, payload) => patch(`/api/shift-change-requests/${idPath(id)}/approve`, payload),
  rejectChange: (id, payload) => patch(`/api/shift-change-requests/${idPath(id)}/reject`, payload),
  cancelChange: (id, payload) => patch(`/api/shift-change-requests/${idPath(id)}/cancel`, payload),
  reports: (params = {}) => get('/api/shift-wfh/reports', params),
};

export const wfhApi = {
  dashboard: (params = {}) => get('/api/shift-wfh/dashboard', params),
  list: (params = {}) => get('/api/wfh/requests', params),
  get: (id) => get(`/api/wfh/requests/${idPath(id)}`),
  apply: (payload) => post('/api/wfh/requests', payload),
  approve: (id, payload) => patch(`/api/wfh/requests/${idPath(id)}/approve`, payload),
  reject: (id, payload) => patch(`/api/wfh/requests/${idPath(id)}/reject`, payload),
  clarification: (id, payload) => patch(`/api/wfh/requests/${idPath(id)}/clarification`, payload),
  withdraw: (id, payload) => patch(`/api/wfh/requests/${idPath(id)}/withdraw`, payload),
  cancel: (id, payload) => patch(`/api/wfh/requests/${idPath(id)}/cancel`, payload),
  policies: (params = {}) => get('/api/wfh/policies', params),
  policy: (id) => get(`/api/wfh/policies/${idPath(id)}`),
  createPolicy: (payload) => post('/api/wfh/policies', payload),
  updatePolicy: (id, payload) => put(`/api/wfh/policies/${idPath(id)}`, payload),
  setPolicyStatus: (id, status) => patch(`/api/wfh/policies/${idPath(id)}/status`, { status }),
  exceptions: (params = {}) => get('/api/shift-wfh/exceptions', params),
  resolveException: (id, payload) => patch(`/api/shift-wfh/exceptions/${idPath(id)}/resolve`, payload),
  reports: (params = {}) => get('/api/shift-wfh/reports', params),
  auditLogs: (params = {}) => get('/api/shift-wfh/audit-logs', params),
};

export const shiftWfhCollection = (value) => {
  const candidates = [
    value?.data,
    value?.items,
    value?.records,
    value?.results,
    value?.history,
    value?.assignments,
    value?.requests,
    value?.shifts,
    value?.data?.items,
    value?.data?.records,
    value?.data?.results,
    value?.data?.history,
    value?.data?.assignments,
    value?.data?.requests,
    value?.data?.shifts,
    value,
  ];
  return candidates.find(Array.isArray) || [];
};

export const shiftWfhPagination = (value) => (
  value?.pagination || value?.data?.pagination || null
);

export const getShiftWfhErrorMessage = (error) => {
  const status = error?.response?.status;
  const responseData = error?.response?.data;
  const validationErrors = Array.isArray(responseData?.errors)
    ? responseData.errors.map((item) => item?.message || item?.field).filter(Boolean).join(', ')
    : '';
  const message = validationErrors || responseData?.message || responseData?.error || error?.message;

  if (status === 401) return 'Your session expired or authentication is invalid. Sign in again.';
  if (status === 403) return 'You do not have permission to access this Shift/WFH record or action.';
  if (status === 409) return message || 'This request conflicts with current assignments or status. Refresh and try again.';
  if (status === 400) return message || 'The request contains invalid or missing information.';
  if (status === 404) return message || 'The requested Shift/WFH record was not found.';
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'You appear to be offline. Check your connection and try again.';
  return message || 'Could not complete the request.';
};
