import api from '../api/axios.js';

const OUTSIDE_PERMISSION_URL = '/api/attendance/outside-permissions';
const LIST_FIELDS = ['items', 'permissions', 'outsidePermissions', 'requests', 'records'];
const ENVELOPE_FIELDS = ['data', 'result', 'payload', 'response'];
const USER_LIST_FIELDS = ['users', 'employees'];

const normalizeIdentity = (value) => String(value || '').trim().toLowerCase();

const getEmployeeIdentities = (employee) => [
  employee?._id,
  employee?.id,
  employee?.userId,
  employee?.userID,
  employee?.employeeId,
  employee?.employeeID,
  employee?.employeeCode,
  employee?.uniqueID,
  employee?.uniqueId,
  employee?.email,
].map(normalizeIdentity).filter(Boolean);

const getRequestEmployeeReferences = (request) => [
  request?.userId,
  request?.employeeId,
  request?.employeeID,
  request?.userID,
  request?.employee,
  request?.user,
].filter(Boolean);

export const extractOutsidePermissionRequests = (payload) => {
  const pending = [payload];
  const visited = new Set();
  let emptyList = null;

  while (pending.length) {
    const current = pending.shift();
    if (Array.isArray(current)) {
      if (current.length) return current;
      emptyList = current;
      continue;
    }
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);

    LIST_FIELDS.forEach((field) => {
      if (current[field] !== undefined) pending.push(current[field]);
    });
    ENVELOPE_FIELDS.forEach((field) => {
      if (current[field] !== undefined) pending.push(current[field]);
    });
  }

  return emptyList || [];
};

export const extractOutsidePermissionEmployees = (payload) => {
  const pending = [payload];
  const visited = new Set();
  let emptyList = null;

  while (pending.length) {
    const current = pending.shift();
    if (Array.isArray(current)) {
      if (current.length) return current;
      emptyList = current;
      continue;
    }
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);

    USER_LIST_FIELDS.forEach((field) => {
      if (current[field] !== undefined) pending.push(current[field]);
    });
    ENVELOPE_FIELDS.forEach((field) => {
      if (current[field] !== undefined) pending.push(current[field]);
    });
  }

  return emptyList || [];
};

export const resolveOutsidePermissionEmployee = (request, employees = []) => {
  const references = getRequestEmployeeReferences(request);
  const targetIdentities = new Set();

  references.forEach((reference) => {
    if (typeof reference === 'string' || typeof reference === 'number') {
      targetIdentities.add(normalizeIdentity(reference));
      return;
    }
    getEmployeeIdentities(reference).forEach((identity) => targetIdentities.add(identity));
  });

  const matchedEmployee = employees.find((employee) =>
    getEmployeeIdentities(employee).some((identity) => targetIdentities.has(identity))
  );
  const employeeCandidates = [
    ...references.filter((reference) => reference && typeof reference === 'object'),
    matchedEmployee,
    request,
  ].filter(Boolean);
  const getFirstValue = (fields) => {
    for (const employee of employeeCandidates) {
      for (const field of fields) {
        const value = employee?.[field];
        if (typeof value === 'string' && value.trim()) return value.trim();
      }
    }
    return '';
  };
  const name = getFirstValue(['name', 'fullName', 'employeeName']) ||
    employeeCandidates
      .map((employee) => [employee?.firstName, employee?.lastName].filter(Boolean).join(' ').trim())
      .find(Boolean) ||
    '';
  const department = getFirstValue(['departmentName', 'dept']) ||
    employeeCandidates.map((employee) => employee?.department).find(Boolean) ||
    '';
  const departmentName = typeof department === 'object'
    ? department.departmentName || department.name || ''
    : department;
  const employeeId = getFirstValue([
    'uniqueID',
    'uniqueId',
    'employeeID',
    'employeeId',
    'employeeCode',
    'empId',
  ]);
  const email = getFirstValue(['email']);
  const id = getFirstValue(['_id', 'id', 'userId', 'userID']) ||
    [...targetIdentities][0] ||
    '';

  return { id, name, employeeId, department: departmentName, email };
};

const remarksPayload = (remarks) => {
  const normalizedRemarks = typeof remarks === 'string' ? remarks.trim() : '';
  return normalizedRemarks ? { remarks: normalizedRemarks } : {};
};

export const getPendingOutsidePermissions = async ({ page = 1, limit = 20 } = {}) => {
  const response = await api.get(`${OUTSIDE_PERMISSION_URL}/pending`, {
    params: { page, limit },
    ttl: 0,
  });
  return response.data;
};

export const getOutsidePermissionRequests = async ({ page = 1, limit = 20, status } = {}) => {
  const params = { page, limit };
  if (status) params.status = status;

  const response = await api.get(OUTSIDE_PERMISSION_URL, {
    params,
    ttl: 0,
  });
  return response.data;
};

export const getOutsidePermissionEmployees = async () => {
  const response = await api.get('/api/users/all', { ttl: 0 });
  return extractOutsidePermissionEmployees(response.data);
};

export const approveOutsidePermission = async (id, remarks = '') => {
  const response = await api.post(
    `${OUTSIDE_PERMISSION_URL}/${encodeURIComponent(id)}/approve`,
    remarksPayload(remarks)
  );
  return response.data;
};

export const rejectOutsidePermission = async (id, remarks = '') => {
  const response = await api.post(
    `${OUTSIDE_PERMISSION_URL}/${encodeURIComponent(id)}/reject`,
    remarksPayload(remarks)
  );
  return response.data;
};

export const revokeOutsidePermission = async (id, reason) => {
  const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
  if (!normalizedReason) throw new Error('A reason is required to revoke an outside permission.');

  const response = await api.post(
    `${OUTSIDE_PERMISSION_URL}/${encodeURIComponent(id)}/revoke`,
    { reason: normalizedReason }
  );
  return response.data;
};
