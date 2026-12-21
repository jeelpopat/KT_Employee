import api from '../api/axios.js';

const OUTSIDE_PERMISSION_URL = '/api/attendance/outside-permissions';
const LIST_FIELDS = ['items', 'permissions', 'outsidePermissions', 'requests', 'records'];
const ENVELOPE_FIELDS = ['data', 'result', 'payload', 'response'];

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
