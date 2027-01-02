const getValue = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== '');

const getText = (...values) => {
  const value = getValue(...values);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
};

const getDataSources = (employee) => {
  const sources = [];
  const pending = [employee];
  const visited = new Set();
  const linkedFields = [
    'employeeRecord',
    'employee',
    'employeeId',
    'employeeID',
    'employeeDetails',
    'profile',
    'user',
    'userId',
    'userID',
    'currentUserProfile',
    'data',
  ];

  while (pending.length) {
    const source = pending.shift();
    if (!source || typeof source !== 'object' || visited.has(source)) continue;
    visited.add(source);
    sources.push(source);
    linkedFields.forEach((field) => {
      if (source[field] && typeof source[field] === 'object') pending.push(source[field]);
    });
  }

  return sources;
};

const getSourceValue = (sources, ...fields) =>
  getValue(...sources.flatMap((source) => fields.map((field) => source[field])));

const getDisplayValue = (value) => {
  if (value && typeof value === 'object') {
    return value.name || value.designationName || value.departmentName || value.title || '';
  }
  return value || '';
};

const getAddress = (...values) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value;
    if (value && typeof value === 'object') {
      const address = [
        value.line1 || value.addressLine1,
        value.line2 || value.addressLine2,
        value.city,
        value.state,
        value.pincode || value.postalCode,
      ].filter(Boolean).join(', ');
      if (address) return address;
    }
  }
  return '';
};

export const getEmployeeEditFormData = (employee = {}) => {
  const sources = getDataSources(employee);
  const fullName = getText(getSourceValue(sources, 'name', 'fullName', 'employeeName')) ||
    `${getText(getSourceValue(sources, 'firstName'))} ${getText(getSourceValue(sources, 'lastName'))}`.trim();
  const designation = getDisplayValue(getSourceValue(sources, 'designation', 'position'));
  const department = getDisplayValue(getSourceValue(sources, 'department', 'departmentName', 'dept'));
  const dob = getSourceValue(sources, 'dob', 'dateOfBirth', 'birthDate');

  return {
    fullName,
    email: getText(getSourceValue(sources, 'email')),
    mobile: getText(getSourceValue(
      sources,
      'mobile',
      'mobileNumber',
      'phone',
      'phoneNumber',
      'contactNumber',
    )).replace(/\D/g, '').slice(-10),
    designation,
    department,
    role: (() => {
      const role = String(getSourceValue(sources, 'role') || '').trim().toLowerCase();
      if (role === 'hr') return 'hr';
      if (
        role === 'team lead' ||
        role === 'teamlead' ||
        getSourceValue(sources, 'isTeamLead', 'isTeamLeader')
      ) {
        return 'team lead';
      }
      return role || 'employee';
    })(),
    dob: dob ? String(dob).split('T')[0] : '',
    address: getAddress(...sources.flatMap((source) => [
      source.address,
      source.currentAddress,
      source.permanentAddress,
    ])),
    gender: getText(getSourceValue(sources, 'gender')).trim().toLowerCase(),
    bloodGroup: getText(getSourceValue(sources, 'bloodGroup')),
  };
};
