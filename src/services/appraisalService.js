import api from '../api/axios.js';

const RESPONSE_KEYS = ['data', 'result', 'payload'];
const COLLECTION_KEYS = ['items', 'records', 'cycles', 'appraisals', 'results', 'history', 'auditLogs', 'logs'];
const PAGINATION_KEYS = ['page', 'limit', 'pageSize', 'total', 'totalCount', 'count', 'totalPages', 'pages', 'hasNext', 'hasPrevious'];
const RESOURCE_KEYS = ['dashboard', 'cycle', 'record', 'appraisal', 'report', 'reports'];
const READINESS_COUNT_KEYS = [
  'eligibleEmployees',
  'eligibleEmployeeCount',
  'eligibleEmployeesCount',
  'validReviewerAssignments',
  'missingReviewerAssignments',
  'invalidReviewerAssignments',
];

const formatErrorValue = (value) => {
  if (value === undefined || value === null || value === '') return '';
  if (Array.isArray(value)) return [...new Set(value.map(formatErrorValue).filter(Boolean))].join('; ');
  if (typeof value !== 'object') return String(value);

  const message = value.message ?? value.msg ?? value.reason ?? value.error ?? value.detail ?? value.description;
  if (message !== undefined) return formatErrorValue(message);
  return [...new Set(Object.entries(value)
    .filter(([field]) => !/id$/i.test(field))
    .map(([field, detail]) => `${field.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ')}: ${formatErrorValue(detail)}`)
    .filter((entry) => !entry.endsWith(': '))
  )].join('; ');
};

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

const toIsoDateTime = (value, endOfDay = false) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) {
    throw new Error(`Invalid appraisal date: ${value}`);
  }
  const date = new Date(`${value}${endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z'}`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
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
  if (payload.startDate) payload.startDate = toIsoDateTime(payload.startDate);
  for (const field of ['endDate', 'selfAssessmentDeadline', 'publicationDeadline']) {
    if (payload[field]) payload[field] = toIsoDateTime(payload[field], true);
  }
  if (teamLeadDeadline) payload.teamLeadReviewDeadline = toIsoDateTime(teamLeadDeadline, true);
  if (hrDeadline) payload.hrReviewDeadline = toIsoDateTime(hrDeadline, true);
  if (adminDeadline) payload.adminApprovalDeadline = toIsoDateTime(adminDeadline, true);
  return payload;
};

export const buildAppraisalReviewPayload = ({ fields, ratings, criteria, version }) => ({
  strengths: fields.strengths,
  improvementAreas: fields.improvementAreas,
  comments: fields.comments,
  recommendations: fields.recommendations ?? fields.recommendation ?? '',
  criteriaRatings: criteria.map((criterion) => ({
    key: criterion.key || criterion.name,
    rating: Number(ratings[criterion.name]),
  })),
  version,
});

export const getAppraisalFieldErrors = (error) => {
  const validationDetails = error?.response?.data?.errors
    || error?.response?.data?.validationErrors
    || error?.response?.data?.details?.validationErrors
    || error?.response?.data?.details?.fieldErrors;
  const readinessDetails = error?.response?.data?.details?.readiness
    || error?.response?.data?.details?.activationReadiness;
  if (!validationDetails && readinessDetails) return {};
  if (Array.isArray(validationDetails)) {
    return Object.fromEntries(validationDetails
      .filter((item) => item && typeof item === 'object')
      .map((item) => [item.field || item.path || item.param, formatErrorValue(item.message || item.msg || item.error || item)])
      .filter(([field, message]) => field && message));
  }
  if (validationDetails && typeof validationDetails === 'object') {
    return Object.fromEntries(Object.entries(validationDetails).map(([field, messages]) => [
      field,
      formatErrorValue(messages),
    ]));
  }
  const details = error?.response?.data?.details;
  if (details && typeof details === 'object' && !Array.isArray(details)
    && !('readiness' in details) && !('activationReadiness' in details)) {
    return Object.fromEntries(Object.entries(details).map(([field, messages]) => [
      field,
      formatErrorValue(messages),
    ]).filter(([, message]) => message));
  }
  return {};
};

export const getAppraisalErrorMessage = (error) => {
  const status = error?.response?.status;
  const responseData = error?.response?.data;
  const activationDetails = getAppraisalActivationDetails({ response: { data: responseData } });
  const validationDetails = responseData?.errors || responseData?.details || responseData?.validationErrors;
  const detailMessage = Object.entries(getAppraisalFieldErrors(error))
    .map(([field, message]) => `${field}: ${message}`)
    .join('; ')
    || (Array.isArray(validationDetails) ? validationDetails.filter((item) => typeof item === 'string').join('; ') : '');
  if (!error?.response) {
    if (error?.isAxiosError) return 'Backend unavailable or network/CORS failure. Check the API URL and server connectivity.';
    return formatErrorValue(error?.message) || 'Could not complete the appraisal request.';
  }
  if (status === 401) return 'Session expired or authentication is invalid.';
  if (status === 403) return 'You do not have permission to perform this appraisal action.';
  if (status === 404) return 'The requested appraisal resource was not found.';
  if (status === 409) return formatErrorValue(error?.response?.data?.message) || 'This record changed in another session. The latest version was refreshed; review your changes before retrying.';
  if (status === 422 || status === 400) {
    if (activationDetails?.ready === false) {
      return 'Reviewer assignments are missing or invalid. Review the activation readiness issues and correct them before retrying.';
    }
    return detailMessage || formatErrorValue(responseData?.message) || 'The submitted appraisal data failed backend validation.';
  }
  if (status >= 500) return 'The appraisal service is currently unavailable. Please try again later.';
  return formatErrorValue(error?.response?.data?.message) || error?.message || 'Could not complete the appraisal request.';
};

export const getAppraisalActivationDetails = (error) => {
  const visit = (value, depth = 0, seen = new Set()) => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 6) return null;
    if (seen.has(value)) return null;
    seen.add(value);

    if (value.ready !== undefined || READINESS_COUNT_KEYS.some((key) => value[key] !== undefined)) {
      return value;
    }

    for (const key of [
      'activationReadiness', 'readiness', 'reviewerValidation', 'validationResult',
      'data', 'result', 'payload', 'details', 'validation', 'errors',
    ]) {
      const nested = visit(value[key], depth + 1, seen);
      if (nested) return nested;
    }

    if ([
      'reviewerIssues', 'issues', 'invalidEmployees', 'affectedEmployees',
      'missingReviewerAssignments', 'invalidReviewerAssignments', 'validationErrors',
    ].some((key) => value[key] !== undefined && value[key] !== null)) return value;
    return null;
  };
  return visit(error?.response?.data);
};

export const normalizeAppraisalReadiness = (value) => {
  const source = unwrapAppraisalResponse(value);
  const nestedReadiness = source.activationReadiness
    || source.readiness
    || source.reviewerValidation
    || source.validationResult;
  const readinessDetails = getAppraisalActivationDetails({ response: { data: source } });
  const readiness = nestedReadiness && typeof nestedReadiness === 'object'
    ? { ...readinessDetails, ...nestedReadiness }
    : readinessDetails;
  if (!readiness) return null;

  const summary = readiness.counts || readiness.summary || {};
  const reviewers = readiness.reviewerAssignments || readiness.reviewers || {};
  const count = (...candidates) => {
    const candidate = candidates.find((item) => item !== undefined && item !== null && item !== '');
    if (Array.isArray(candidate)) return candidate.length;
    if (candidate && typeof candidate === 'object') {
      const nestedCount = candidate.count ?? candidate.total;
      if (nestedCount !== undefined && nestedCount !== null) return Number(nestedCount);
      if (Array.isArray(candidate.items)) return candidate.items.length;
      if (Array.isArray(candidate.employees)) return candidate.employees.length;
      return undefined;
    }
    if (candidate === undefined) return undefined;
    const parsed = Number(candidate);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  const issues = Array.isArray(readiness.issues) ? readiness.issues : [];
  const errors = Array.isArray(readiness.errors) ? readiness.errors : [];

  return {
    ...readiness,
    eligibleEmployees: count(
      readiness.eligibleEmployees, readiness.eligibleEmployeeCount, readiness.eligibleEmployeesCount,
      summary.eligibleEmployees, summary.eligibleEmployeeCount,
    ),
    validReviewerAssignments: count(
      readiness.validReviewerAssignments, readiness.validReviewerAssignmentCount, readiness.validReviewers,
      summary.validReviewerAssignments, reviewers.valid, reviewers.validCount,
    ),
    missingReviewerAssignments: count(
      readiness.missingReviewerAssignments, readiness.missingReviewerAssignmentCount,
      readiness.missingReviewerAssignmentsCount, readiness.missingReviewerEmployees,
      summary.missingReviewerAssignments, reviewers.missingCount,
    ),
    invalidReviewerAssignments: count(
      readiness.invalidReviewerAssignments, readiness.invalidReviewerAssignmentCount,
      readiness.invalidReviewerAssignmentsCount, readiness.invalidReviewerEmployees,
      summary.invalidReviewerAssignments, reviewers.invalidCount,
    ),
    issues,
    errors,
  };
};

const encodeSegment = (value) => encodeURIComponent(String(value || ''));

export const appraisalApi = {
  dashboard: async (config = {}) => ok(await api.get('/api/appraisals/dashboard', { ttl: 0, ...config })),
  listCycles: async (params = {}, config = {}) => ok(await api.get('/api/appraisals/cycles', { params, ttl: 0, ...config })),
  getCycle: async (id, config = {}) => ok(await api.get(`/api/appraisals/cycles/${encodeSegment(id)}`, { ttl: 0, ...config })),
  createCycle: (payload) => api.post('/api/appraisals/cycles', buildAppraisalCyclePayload(payload)),
  updateCycle: (id, payload) => api.patch(`/api/appraisals/cycles/${encodeSegment(id)}`, buildAppraisalCyclePayload(payload)),
  getCycleReadiness: async (id, config = {}) => ok(await api.get(
    `/api/appraisals/cycles/${encodeSegment(id)}/activation-readiness`,
    { ttl: 0, ...config },
  )),
  listEligibleEmployees: async (id, params = {}, config = {}) => ok(await api.get(
    `/api/appraisals/cycles/${encodeSegment(id)}/eligible-employees`,
    { params, ttl: 0, ...config },
  )),
  listReviewers: async (id, params = {}, config = {}) => ok(await api.get(
    `/api/appraisals/cycles/${encodeSegment(id)}/reviewers`,
    { params, ttl: 0, ...config },
  )),
  getReviewerAssignments: async (id, config = {}) => ok(await api.get(
    `/api/appraisals/cycles/${encodeSegment(id)}/reviewer-assignments`,
    { ttl: 0, ...config },
  )),
  saveReviewerAssignments: (id, payload) => api.put(
    `/api/appraisals/cycles/${encodeSegment(id)}/reviewer-assignments`,
    payload,
  ),
  saveReviewerAssignment: (id, employeeId, payload) => api.put(
    `/api/appraisals/cycles/${encodeSegment(id)}/reviewer-assignments/${encodeSegment(employeeId)}`,
    payload,
  ),
  activateCycle: async (id) => {
    const response = await api.post(`/api/appraisals/cycles/${encodeSegment(id)}/activate`);
    const result = unwrapAppraisalResponse(response);
    const readiness = getAppraisalActivationDetails({ response: { data: response?.data } });
    const failedRecords = Number(result?.failedRecords);
    if (
      response?.data?.success === false
      || result?.success === false
      || result?.activated === false
      || readiness?.ready === false
      || (Number.isFinite(failedRecords) && failedRecords > 0)
    ) {
      const error = new Error(
        formatErrorValue(response?.data?.message)
        || formatErrorValue(result?.message)
        || (Number.isFinite(failedRecords) && failedRecords > 0
          ? `Activation failed to generate ${failedRecords} appraisal record${failedRecords === 1 ? '' : 's'}.`
          : '')
        || 'The server did not confirm appraisal cycle activation.'
      );
      error.response = { ...response, data: response.data };
      throw error;
    }
    if (response?.data?.success !== true && result?.success !== true && result?.activated !== true) {
      const error = new Error('The server did not confirm appraisal cycle activation.');
      error.response = { ...response, data: response.data };
      throw error;
    }
    return response;
  },
  closeCycle: (id, payload) => api.post(`/api/appraisals/cycles/${encodeSegment(id)}/close`, payload),
  archiveCycle: (id, payload) => api.post(`/api/appraisals/cycles/${encodeSegment(id)}/archive`, payload),
  deleteCycle: async (id, payload) => {
    const response = await api.delete(`/api/appraisals/cycles/${encodeSegment(id)}`, { data: payload });
    const result = unwrapAppraisalResponse(response);
    if (
      response?.data?.success === false
      || result?.success === false
      || String(result?.status || result?.cycleStatus || '').toLowerCase() !== 'cancelled'
    ) {
      const error = new Error(
        formatErrorValue(response?.data?.message)
        || formatErrorValue(result?.message)
        || 'The backend did not confirm cancellation of the unused Draft cycle.'
      );
      error.response = { ...response, data: response.data };
      throw error;
    }
    return response;
  },
  listRecords: async (params = {}, config = {}) => ok(await api.get('/api/appraisals/records', { params, ttl: 0, ...config })),
  getRecord: async (id, config = {}) => ok(await api.get(
    `/api/appraisals/records/${encodeSegment(id)}`,
    { ttl: 0, ...config },
  )),
  saveSelfAssessment: (id, payload) => {
    if (!String(id || '').trim()) {
      throw new Error('Cannot save self-assessment: appraisal record ID is missing.');
    }
    return api.post(`/api/appraisals/records/${encodeURIComponent(id)}/self-assessment`, payload);
  },
  teamLeadReview: (id, payload) => api.post(`/api/appraisals/records/${encodeSegment(id)}/team-lead-review`, payload),
  hrReview: (id, payload) => api.post(`/api/appraisals/records/${encodeSegment(id)}/hr-review`, payload),
  adminDecision: (id, payload) => api.post(`/api/appraisals/records/${encodeSegment(id)}/admin-decision`, payload),
  returnForCorrection: (id, payload) => api.post(`/api/appraisals/records/${encodeSegment(id)}/return-for-correction`, payload),
  publish: (id, payload) => api.post(`/api/appraisals/records/${encodeSegment(id)}/publish`, payload),
  acknowledge: (id, payload) => api.post(`/api/appraisals/records/${encodeSegment(id)}/acknowledge`, payload),
  history: async (employeeId, params = {}, config = {}) => ok(await api.get(`/api/appraisals/history/${encodeURIComponent(employeeId)}`, { params, ttl: 0, ...config })),
  reports: async (params = {}, config = {}) => ok(await api.get('/api/appraisals/reports', { params, ttl: 0, ...config })),
  audit: async (params = {}, config = {}) => ok(await api.get(
    '/api/appraisals/audit',
    { params, skipCache: true, ...config },
  )),
};
