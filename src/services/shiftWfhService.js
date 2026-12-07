import api from '../api/axios.js';

const unwrap = (value) => {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.records)) return value.records;
  if (Array.isArray(value?.results)) return value.results;
  return [];
};

export const getShiftWfhErrorMessage = (error) => {
  const status = error?.response?.status;
  const message = error?.response?.data?.message || error?.response?.data?.error || error?.message;
  if (status === 401) return 'Your session expired or authentication is invalid.';
  if (status === 403) return 'You do not have permission to perform this action.';
  if (status === 404) return 'The requested Shift or WFH endpoint is not available.';
  if (!navigator?.onLine) return 'You appear to be offline. Check your connection and try again.';
  return message || 'Could not complete the request.';
};

const get = async (url, params = {}) => {
  const response = await api.get(url, { params, ttl: 0 });
  return response.data?.data ?? response.data;
};

const mutation = async (method, url, body, config = {}) => {
  const response = await api[method](url, body, config);
  return response.data?.data ?? response.data;
};

export const shiftApi = {
  dashboard: () => get('/api/shifts/dashboard'),
  list: (params = {}) => get('/api/shifts', params),
  get: (id) => get(`/api/shifts/${encodeURIComponent(id)}`),
  history: (id) => get(id ? `/api/shifts/${encodeURIComponent(id)}/history` : '/api/shift-history'),
  create: (payload) => mutation('post', '/api/shifts', payload),
  update: (id, payload) => mutation('put', `/api/shifts/${encodeURIComponent(id)}`, payload),
  setStatus: (id, status) => mutation('patch', `/api/shifts/${encodeURIComponent(id)}/status`, { status }),
  assignments: (params = {}) => get('/api/shift-assignments', params),
  assign: (payload) => mutation('post', '/api/shift-assignments', payload),
  bulkAssign: (payload) => mutation('post', '/api/shift-assignments/bulk', payload),
  assignmentHistory: (employeeId) => get(employeeId
    ? `/api/shift-assignments/history/${encodeURIComponent(employeeId)}`
    : '/api/shift-assignments/history'),
  rotations: (params = {}) => get('/api/shift-rotations', params),
  createRotation: (payload) => mutation('post', '/api/shift-rotations', payload),
  updateRotation: (id, payload) => mutation('put', `/api/shift-rotations/${encodeURIComponent(id)}`, payload),
  previewRotation: (payload) => mutation('post', '/api/shift-rotations/preview', payload),
  changeRequests: (params = {}) => get('/api/shift-change-requests', params),
  applyChange: (payload) => mutation('post', '/api/shift-change-requests', payload),
  actionChange: (id, payload) => mutation('patch', `/api/shift-change-requests/${encodeURIComponent(id)}/action`, payload),
  withdrawChange: (id) => mutation('post', `/api/shift-change-requests/${encodeURIComponent(id)}/withdraw`, {}),
  reports: (params = {}) => get('/api/shift-reports', params),
};

export const wfhApi = {
  dashboard: (params = {}) => get('/api/wfh/dashboard', params),
  list: (params = {}) => get('/api/wfh/requests', params),
  get: (id) => get(`/api/wfh/requests/${encodeURIComponent(id)}`),
  apply: (payload) => mutation('post', '/api/wfh/requests', payload),
  action: (id, payload) => mutation('patch', `/api/wfh/requests/${encodeURIComponent(id)}/action`, payload),
  withdraw: (id) => mutation('post', `/api/wfh/requests/${encodeURIComponent(id)}/withdraw`, {}),
  cancel: (id, payload) => mutation('post', `/api/wfh/requests/${encodeURIComponent(id)}/cancel`, payload),
  history: (params = {}) => get('/api/wfh/history', params),
  calendar: (params = {}) => get('/api/wfh/calendar', params),
  policies: (params = {}) => get('/api/wfh/policies', params),
  policy: (id) => get(`/api/wfh/policies/${encodeURIComponent(id)}`),
  createPolicy: (payload) => mutation('post', '/api/wfh/policies', payload),
  updatePolicy: (id, payload) => mutation('put', `/api/wfh/policies/${encodeURIComponent(id)}`, payload),
  exceptions: (params = {}) => get('/api/wfh-exceptions', params),
  resolveException: (id, payload) => mutation('patch', `/api/wfh-exceptions/${encodeURIComponent(id)}/resolve`, payload),
  reports: (params = {}) => get('/api/wfh-reports', params),
};

export const shiftWfhCollection = (value) => unwrap(value);
