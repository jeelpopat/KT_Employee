export const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

const getObjectId = (value) => {
  const id = value && typeof value === 'object' ? value._id || value.id : value;
  const normalizedId = String(id || '').trim();
  return OBJECT_ID_PATTERN.test(normalizedId) ? normalizedId : '';
};

export const getEmployeeDocumentId = (user) => {
  const candidates = [
    user?.employee?._id,
    user?.employee?.id,
    user?.employeeId?._id,
    user?.employeeId?.id,
    user?.employeeID?._id,
    user?.employeeID?.id,
    user?.employeeRecord?._id,
    user?.employeeRecord?.id,
    user?.employeeRecordId,
    user?.employeeDocumentId,
    user?.employeeDocId,
  ];
  return candidates.map(getObjectId).find(Boolean) || '';
};

export const resolveEmployeeIdByName = async (api, user) => {
  const name = String(user?.name || user?.fullName || '').trim();
  if (!name) return '';

  try {
    const response = await api.get('/api/employees/resolve-for-deletion', {
      params: { name },
    });
    const employeeId = getObjectId(response?.data?.employeeId);
    if (!employeeId) {
      throw new Error('The employee resolver did not return a valid employee ID.');
    }
    return employeeId;
  } catch (error) {
    const status = error?.response?.status;
    if (status === 404) {
      throw new Error('Employee record not found.');
    }
    if (status === 409) {
      throw new Error('Multiple employees have this name. Provide the correct employee ID; deletion is unavailable.');
    }
    throw error;
  }
};

export const getEmployeeList = (responseData) => {
  const pending = [responseData];
  const visited = new Set();
  const listFields = ['employees', 'employeesList', 'employeeList', 'data', 'results', 'items'];

  while (pending.length > 0) {
    const current = pending.shift();
    if (Array.isArray(current)) return current;
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);
    listFields.forEach((field) => {
      if (current[field] !== undefined) pending.push(current[field]);
    });
  }

  return [];
};

export const findEmployeeDocumentId = (user, employeeList) => {
  const userIds = [
    user?._id,
    user?.id,
    user?.userId,
    user?.userID,
  ].map(getReferenceId).filter(Boolean);
  const email = String(user?.email || '').trim().toLowerCase();
  const employeeCode = String(
    user?.employeeID ||
    user?.employeeCode ||
    user?.employeeId ||
    user?.uniqueID ||
    ''
  ).trim().toLowerCase();
  const employeeName = getEmployeeName(user);
  const employees = (Array.isArray(employeeList) ? employeeList : [])
    .filter((employee) => employee && getEmployeeRecordId(employee));

  const matches = (predicate) => {
    const matchingEmployees = employees.filter(predicate);
    return matchingEmployees.length === 1 ? matchingEmployees[0] : null;
  };
  const employeeDocumentIds = [
    getEmployeeDocumentId(user),
    user?.employeeId,
    user?.employeeID,
  ].map(getObjectId).filter(Boolean);
  const matchingEmployee =
    (employeeDocumentIds.length > 0 && matches((employee) =>
      employeeDocumentIds.includes(getEmployeeRecordId(employee).toLowerCase())
    )) ||
    (userIds.length > 0 && matches((employee) => {
      const linkedUserIds = getEmployeeSources(employee)
        .flatMap((source) => [source.user, source.userId, source.userID])
        .map(getReferenceId)
        .filter(Boolean);
      return linkedUserIds.some((id) => userIds.includes(id));
    })) ||
    (email && matches((employee) => getEmployeeEmail(employee) === email)) ||
    (employeeCode && matches((employee) => getEmployeeCode(employee) === employeeCode)) ||
    (employeeName && matches((employee) => getEmployeeName(employee) === employeeName));

  return getEmployeeRecordId(matchingEmployee);
};

const getEmployeeRecordId = (employee) => {
  const candidates = [
    employee?._id,
    employee?.id,
    employee?.employee?._id,
    employee?.employee?.id,
    employee?.employeeRecord?._id,
    employee?.employeeRecord?.id,
    employee?.employeeId?._id,
    employee?.employeeId?.id,
    employee?.employeeID?._id,
    employee?.employeeID?.id,
  ];
  return candidates.map(getObjectId).find(Boolean) || '';
};

const getEmployeeSources = (record) => [
  record,
  record?.employee,
  record?.employeeRecord,
  record?.employeeId,
  record?.employeeID,
  record?.user,
  record?.userId,
  record?.userID,
  record?.profile,
].filter((value) => value && typeof value === 'object');

const getReferenceId = (value) => {
  const id = value && typeof value === 'object' ? value._id || value.id : value;
  return String(id || '').trim().toLowerCase();
};

const normalizeName = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const getEmployeeName = (record) => {
  if (!record || typeof record !== 'object') return '';
  for (const value of getEmployeeSources(record)) {
    const name = value.name ||
      value.fullName ||
      [value.firstName, value.lastName].filter(Boolean).join(' ') ||
      value.user?.name ||
      value.user?.fullName;
    const normalizedName = normalizeName(name);
    if (normalizedName) return normalizedName;
  }
  return '';
};

const getEmployeeEmail = (employee) => {
  for (const source of getEmployeeSources(employee)) {
    const email = source.email || source.user?.email || source.userId?.email || source.userID?.email;
    if (email) return String(email).trim().toLowerCase();
  }
  return '';
};

const getEmployeeCode = (employee) => {
  for (const source of getEmployeeSources(employee)) {
    const code = [source.employeeID, source.employeeCode, source.employeeId]
      .find((value) => typeof value === 'string' || typeof value === 'number');
    if (code !== undefined) return String(code).trim().toLowerCase();
  }
  return '';
};
