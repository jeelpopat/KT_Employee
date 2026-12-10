import api from '../api/axios.js';

const ok = (response) => response?.data?.data ?? response?.data ?? {};

const toIsoDateTime = (value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid appraisal date: ${value}`);
  }
  return date.toISOString();
};

export const buildAppraisalCyclePayload = (form) => {
  const {
    teamLeadDeadline,
    hrDeadline,
    adminDeadline,
    ...cycle
  } = form;

  const payload = { ...cycle };
  for (const field of ['startDate', 'endDate', 'selfAssessmentDeadline', 'publicationDeadline']) {
    if (payload[field]) payload[field] = toIsoDateTime(payload[field]);
  }
  if (teamLeadDeadline) payload.teamLeadReviewDeadline = toIsoDateTime(teamLeadDeadline);
  if (hrDeadline) payload.hrReviewDeadline = toIsoDateTime(hrDeadline);
  if (adminDeadline) payload.adminApprovalDeadline = toIsoDateTime(adminDeadline);
  return payload;
};

export const getAppraisalErrorMessage = (error) => {
  const status = error?.response?.status;
  const responseData = error?.response?.data;
  const validationDetails = responseData?.errors || responseData?.details || responseData?.validationErrors;
  const detailMessage = Array.isArray(validationDetails)
    ? validationDetails.map((item) => {
      if (typeof item === 'string') return item;
      const field = item?.field || item?.path;
      const message = item?.message || item?.msg;
      return field && message ? `${field}: ${message}` : message || '';
    }).filter(Boolean).join('; ')
    : validationDetails && typeof validationDetails === 'object'
      ? Object.entries(validationDetails)
        .map(([field, messages]) => `${field}: ${Array.isArray(messages) ? messages.join(', ') : messages}`)
        .join('; ')
      : '';
  if (!error?.response) return 'Backend unavailable or network/CORS failure. Check the API URL and server connectivity.';
  if (status === 401) return 'Session expired or authentication is invalid.';
  if (status === 403) return 'You do not have permission to perform this appraisal action.';
  if (status === 404) return 'The requested appraisal resource was not found.';
  if (status === 409) return error?.response?.data?.message || 'This record changed in another session. Refresh and try again.';
  if (status === 422 || status === 400) {
    return detailMessage || responseData?.message || 'The submitted appraisal data failed backend validation.';
  }
  if (status >= 500) return 'The appraisal service is currently unavailable. Please try again later.';
  return error?.response?.data?.message || error?.message || 'Could not complete the appraisal request.';
};

export const appraisalApi = {
  dashboard: async () => ok(await api.get('/api/appraisals/dashboard', { ttl: 0 })),
  listCycles: async (params = {}) => ok(await api.get('/api/appraisals/cycles', { params, ttl: 0 })),
  getCycle: async (id) => ok(await api.get(`/api/appraisals/cycles/${id}`, { ttl: 0 })),
  createCycle: (payload) => api.post('/api/appraisals/cycles', buildAppraisalCyclePayload(payload)),
  updateCycle: (id, payload) => api.patch(`/api/appraisals/cycles/${id}`, buildAppraisalCyclePayload(payload)),
  activateCycle: (id) => api.post(`/api/appraisals/cycles/${id}/activate`),
  closeCycle: (id) => api.post(`/api/appraisals/cycles/${id}/close`),
  archiveCycle: (id) => api.post(`/api/appraisals/cycles/${id}/archive`),
  cancelCycle: (id, payload = {}) => api.post(`/api/appraisals/cycles/${id}/cancel`, payload),
  listRecords: async (params = {}) => ok(await api.get('/api/appraisals/records', { params, ttl: 0 })),
  getRecord: async (id) => ok(await api.get(`/api/appraisals/records/${id}`, { ttl: 0 })),
  saveSelfAssessment: (id, payload) => {
    if (!String(id || '').trim()) {
      throw new Error('Cannot save self-assessment: appraisal record ID is missing.');
    }
    return api.post(`/api/appraisals/records/${encodeURIComponent(id)}/self-assessment`, payload);
  },
  teamLeadReview: (id, payload) => api.post(`/api/appraisals/records/${id}/team-lead-review`, payload),
  hrReview: (id, payload) => api.post(`/api/appraisals/records/${id}/hr-review`, payload),
  adminDecision: (id, payload) => api.post(`/api/appraisals/records/${id}/admin-decision`, payload),
  publish: (id) => api.post(`/api/appraisals/records/${id}/publish`),
  acknowledge: (id, payload = {}) => api.post(`/api/appraisals/records/${id}/acknowledge`, payload),
  history: async (employeeId, params = {}) => ok(await api.get(`/api/appraisals/history/${employeeId}`, { params, ttl: 0 })),
  reports: async (params = {}) => ok(await api.get('/api/appraisals/reports', { params, ttl: 0 })),
};
