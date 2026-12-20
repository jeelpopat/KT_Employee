import api from '../api/axios.js';

const RESPONSE_KEYS = ['data', 'result', 'payload'];
const COLLECTION_KEYS = ['items', 'records', 'cycles', 'appraisals', 'results', 'history', 'auditLogs', 'logs'];
const PAGINATION_KEYS = ['page', 'limit', 'pageSize', 'total', 'totalCount', 'count', 'totalPages', 'pages', 'hasNext', 'hasPrevious'];
const RESOURCE_KEYS = ['dashboard', 'cycle', 'record', 'appraisal', 'report', 'reports'];

export const unwrapAppraisalResponse = (response) => {
  let value = response?.data ?? response;
  for (let depth = 0; depth < 5 && value && !Array.isArray(value); depth += 1) {
    if (COLLECTION_KEYS.some((key) => Array.isArray(value[key]))) break;
    const key = RESPONSE_KEYS.find((candidate) => value[candidate] !== undefined)
      || (Object.keys(value).every((candidate) => ['success', 'message', 'status', 'meta', ...RESOURCE_KEYS].includes(candidate))
        ? RESOURCE_KEYS.find((candidate) => value[candidate] && typeof value[candidate] === 'object')
        : undefined);
    if (!key) break;
    value = value[key];
  }
  return value ?? {};
};

export const normalizeAppraisalCollection = (response) => {
  const visit = (value, inherited = {}, depth = 0) => {
    if (Array.isArray(value)) return { items: value, pagination: inherited };
    if (!value || typeof value !== 'object' || depth > 5) return null;

    const pagination = {
      ...inherited,
      ...(value.pagination && typeof value.pagination === 'object' ? value.pagination : {}),
      ...(value.meta && typeof value.meta === 'object' ? value.meta : {}),
    };
    for (const key of PAGINATION_KEYS) {
      if (value[key] !== undefined) pagination[key] = value[key];
    }
    for (const key of COLLECTION_KEYS) {
      if (Array.isArray(value[key])) return { items: value[key], pagination };
    }

    for (const key of [...RESPONSE_KEYS, ...COLLECTION_KEYS]) {
      if (value[key] !== undefined) {
        const result = visit(value[key], pagination, depth + 1);
        if (result) return result;
      }
    }
    return null;
  };

  return visit(response) || { items: [], pagination: {} };
};

const ok = (response) => unwrapAppraisalResponse(response);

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

export const getAppraisalFieldErrors = (error) => {
  const validationDetails = error?.response?.data?.errors
    || error?.response?.data?.details
    || error?.response?.data?.validationErrors;
  if (Array.isArray(validationDetails)) {
    return Object.fromEntries(validationDetails
      .filter((item) => item && typeof item === 'object')
      .map((item) => [item.field || item.path || item.param, item.message || item.msg || item.error])
      .filter(([field, message]) => field && message));
  }
  if (validationDetails && typeof validationDetails === 'object') {
    return Object.fromEntries(Object.entries(validationDetails).map(([field, messages]) => [
      field,
      Array.isArray(messages) ? messages.join(', ') : String(messages),
    ]));
  }
  return {};
};

export const getAppraisalErrorMessage = (error) => {
  const status = error?.response?.status;
  const responseData = error?.response?.data;
  const validationDetails = responseData?.errors || responseData?.details || responseData?.validationErrors;
  const detailMessage = Object.entries(getAppraisalFieldErrors(error))
    .map(([field, message]) => `${field}: ${message}`)
    .join('; ')
    || (Array.isArray(validationDetails) ? validationDetails.filter((item) => typeof item === 'string').join('; ') : '');
  if (!error?.response) return 'Backend unavailable or network/CORS failure. Check the API URL and server connectivity.';
  if (status === 401) return 'Session expired or authentication is invalid.';
  if (status === 403) return 'You do not have permission to perform this appraisal action.';
  if (status === 404) return 'The requested appraisal resource was not found.';
  if (status === 409) return error?.response?.data?.message || 'This record changed in another session. The latest version was refreshed; review your changes before retrying.';
  if (status === 422 || status === 400) {
    return detailMessage || responseData?.message || 'The submitted appraisal data failed backend validation.';
  }
  if (status >= 500) return 'The appraisal service is currently unavailable. Please try again later.';
  return error?.response?.data?.message || error?.message || 'Could not complete the appraisal request.';
};

export const getAppraisalActivationDetails = (error) => {
  let value = error?.response?.data;
  for (let depth = 0; depth < 5 && value && !Array.isArray(value); depth += 1) {
    const details = [
      value.activationReadiness,
      value.readiness,
      value.validationResult,
      value.validation,
      value.reviewerValidation,
      value.reviewerIssues,
      value.issues,
      value.invalidEmployees,
      value.affectedEmployees,
      value.errors,
      value.details,
      value.validationErrors,
    ].find((candidate) => candidate !== undefined && candidate !== null);
    if (details !== undefined) return details;
    value = value.data ?? value.result ?? value.payload;
  }
  return null;
};

export const appraisalApi = {
  dashboard: async (config = {}) => ok(await api.get('/api/appraisals/dashboard', { ttl: 0, ...config })),
  listCycles: async (params = {}, config = {}) => ok(await api.get('/api/appraisals/cycles', { params, ttl: 0, ...config })),
  getCycle: async (id, config = {}) => ok(await api.get(`/api/appraisals/cycles/${id}`, { ttl: 0, ...config })),
  createCycle: (payload) => api.post('/api/appraisals/cycles', buildAppraisalCyclePayload(payload)),
  updateCycle: (id, payload) => api.patch(`/api/appraisals/cycles/${id}`, buildAppraisalCyclePayload(payload)),
  activateCycle: async (id) => {
    const response = await api.post(`/api/appraisals/cycles/${id}/activate`);
    const result = unwrapAppraisalResponse(response);
    if (response?.data?.success === false || result?.success === false || result?.activated === false) {
      const error = new Error(response?.data?.message || result?.message || 'The server did not confirm appraisal cycle activation.');
      error.response = { ...response, data: response.data };
      throw error;
    }
    return response;
  },
  closeCycle: (id) => api.post(`/api/appraisals/cycles/${id}/close`),
  archiveCycle: (id) => api.post(`/api/appraisals/cycles/${id}/archive`),
  cancelCycle: (id, payload = {}) => api.post(`/api/appraisals/cycles/${id}/cancel`, payload),
  listRecords: async (params = {}, config = {}) => ok(await api.get('/api/appraisals/records', { params, ttl: 0, ...config })),
  getRecord: async (id, config = {}) => ok(await api.get(`/api/appraisals/records/${id}`, { ttl: 0, ...config })),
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
  history: async (employeeId, params = {}, config = {}) => ok(await api.get(`/api/appraisals/history/${encodeURIComponent(employeeId)}`, { params, ttl: 0, ...config })),
  reports: async (params = {}, config = {}) => ok(await api.get('/api/appraisals/reports', { params, ttl: 0, ...config })),
  audit: async (params = {}, config = {}) => {
    try {
      return ok(await api.get('/api/audit-logs', { params, skipCache: true, ...config }));
    } catch (error) {
      if (error?.response?.status !== 404) throw error;
      return ok(await api.get('/api/audit-log', { params, skipCache: true, ...config }));
    }
  },
};
