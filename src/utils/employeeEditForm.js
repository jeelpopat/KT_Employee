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
    'employeeProfile',
    'employeeData',
    'profile',
    'profileData',
    'personal',
    'personalInfo',
    'personalDetails',
    'contact',
    'contactDetails',
    'user',
    'userObj',
    'userDetails',
    'userId',
    'userID',
    'member',
    'assignedEmployee',
    'emp',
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
        value.line1 || value.addressLine1 || value.address_line1 || value.street,
        value.line2 || value.addressLine2 || value.address_line2,
        value.city,
        value.state,
        value.pincode || value.postalCode || value.postal_code || value.zipCode || value.zip_code,
      ].filter(Boolean).join(', ');
      if (address) return address;
    }
  }
  return '';
};

export const getEmployeeEditFormData = (employee = {}) => {
  const sources = getDataSources(employee);
  const fullName = getText(getSourceValue(sources, 'name', 'fullName', 'employeeName', 'employee_name')) ||
    `${getText(getSourceValue(sources, 'firstName', 'first_name'))} ${getText(getSourceValue(sources, 'lastName', 'last_name'))}`.trim();
  const designation = getDisplayValue(getSourceValue(sources, 'designation', 'position', 'jobTitle', 'job_title'));
  const department = getDisplayValue(getSourceValue(sources, 'department', 'departmentName', 'department_name', 'dept'));
  const dob = getSourceValue(sources, 'dob', 'dateOfBirth', 'date_of_birth', 'birthDate', 'birth_date', 'birthday');

  return {
    fullName,
    email: getText(getSourceValue(sources, 'email', 'employeeEmail', 'employee_email')),
    mobile: getText(getSourceValue(
      sources,
      'mobile',
      'mobileNumber',
      'mobile_no',
      'mobileNo',
      'phone',
      'phoneNumber',
      'contactNumber',
      'contactNo',
      'contact_number',
      'phone_number',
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
      source.addressLine,
      source.address_line,
      source.currentAddress,
      source.current_address,
      source.permanentAddress,
      source.permanent_address,
    ])),
    gender: getText(getSourceValue(sources, 'gender', 'sex')).trim().toLowerCase(),
    bloodGroup: getText(getSourceValue(sources, 'bloodGroup', 'blood_group')),
  };
};
