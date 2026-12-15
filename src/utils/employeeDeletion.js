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

export const getEmployeeList = (responseData) => {
  const pending = [responseData];
  const visited = new Set();
  const listFields = ['employees', 'employeesList', 'data', 'results', 'items'];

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
  const employeeCode = String(user?.employeeID || user?.employeeCode || user?.uniqueID || '').trim().toLowerCase();
  const employeeName = getEmployeeName(user);
  const employees = (Array.isArray(employeeList) ? employeeList : [])
    .filter((employee) => employee && getObjectId(employee._id || employee.id));

  const matches = (predicate) => {
    const matchingEmployees = employees.filter(predicate);
    return matchingEmployees.length === 1 ? matchingEmployees[0] : null;
  };
  const matchingEmployee =
    (userIds.length > 0 && matches((employee) => {
      const linkedUserIds = [employee.user, employee.userId, employee.userID]
        .map(getReferenceId)
        .filter(Boolean);
      return linkedUserIds.some((id) => userIds.includes(id));
    })) ||
    (email && matches((employee) => getEmployeeEmail(employee) === email)) ||
    (employeeCode && matches((employee) => getEmployeeCode(employee) === employeeCode)) ||
    (employeeName && matches((employee) => getEmployeeName(employee) === employeeName));

  return getObjectId(matchingEmployee?._id || matchingEmployee?.id);
};

const getReferenceId = (value) => {
  const id = value && typeof value === 'object' ? value._id || value.id : value;
  return String(id || '').trim().toLowerCase();
};

const normalizeName = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const getEmployeeName = (record) => {
  if (!record || typeof record !== 'object') return '';
  const nestedUser = record.user || record.userId || record.userID;
  const names = [record, nestedUser].filter((value) => value && typeof value === 'object');
  for (const value of names) {
    const name = value.name || value.fullName || [value.firstName, value.lastName].filter(Boolean).join(' ');
    const normalizedName = normalizeName(name);
    if (normalizedName) return normalizedName;
  }
  return '';
};

const getEmployeeEmail = (employee) => String(
  employee.email ||
  employee.user?.email ||
  employee.userId?.email ||
  employee.userID?.email ||
  ''
).trim().toLowerCase();

const getEmployeeCode = (employee) => String(
  employee.employeeID ||
  employee.employeeCode ||
  employee.employeeId ||
  ''
).trim().toLowerCase();
