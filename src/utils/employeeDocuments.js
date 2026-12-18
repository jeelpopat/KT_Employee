const DOCUMENT_LIST_FIELDS = [
  'documents',
  'docs',
  'employeeDocuments',
  'employeeDocumentList',
  'identityDocuments',
  'statutoryDocuments',
  'files',
  'uploads',
  'results',
  'records',
  'items',
  'result',
  'data',
  'document',
];

const IDENTITY_FIELDS = [
  '_id',
  'id',
  'userId',
  'userID',
  'employeeId',
  'employeeID',
  'employeeCode',
  'uniqueID',
  'uniqueId',
  'empId',
  'email',
];

const isDocumentRecord = (value) => (
  value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  (
    [
      'fileUrl',
      'fileURL',
      'downloadUrl',
      'secureUrl',
      'documentUrl',
      'fileName',
      'documentName',
      'referenceId',
    ].some((field) => value[field] !== undefined) ||
    Boolean(value.file && typeof value.file === 'object' && (
      value.file.fileUrl || value.file.url || value.file.secure_url || value.file.path
    ))
  )
);

export const extractEmployeeDocuments = (responseData) => {
  const pending = [responseData];
  const visited = new Set();
  let emptyList = null;

  while (pending.length > 0) {
    const current = pending.shift();
    if (Array.isArray(current)) {
      const documents = current.filter((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
      );
      if (documents.length > 0) return documents;
      current.filter(Array.isArray).forEach((nested) => pending.push(nested));
      if (current.length === 0) emptyList = current;
      continue;
    }
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);

    if (isDocumentRecord(current)) {
      return [current];
    }

    DOCUMENT_LIST_FIELDS.forEach((field) => {
      const value = current[field];
      if (Array.isArray(value)) {
        pending.push(value);
      } else if (value && typeof value === 'object') {
        if (isDocumentRecord(value)) {
          pending.push([value]);
        } else if ([
          'documents',
          'docs',
          'employeeDocuments',
          'employeeDocumentList',
          'identityDocuments',
          'statutoryDocuments',
          'files',
          'uploads',
        ].includes(field)) {
          pending.push(Object.values(value));
        } else {
          pending.push(value);
        }
      }
    });
  }

  return emptyList || [];
};

const collectIdentityValues = (value) => {
  const values = new Set();
  const pending = [{ value, depth: 0 }];
  const visited = new Set();

  while (pending.length > 0) {
    const current = pending.shift();
    if (typeof current.value === 'string' || typeof current.value === 'number') {
      const normalized = String(current.value).trim().toLowerCase();
      if (normalized) values.add(normalized);
      continue;
    }
    if (Array.isArray(current.value)) {
      current.value.forEach((value) => pending.push({ value, depth: current.depth + 1 }));
      continue;
    }
    if (!current.value || typeof current.value !== 'object' || visited.has(current.value) || current.depth >= 4) continue;
    visited.add(current.value);

    IDENTITY_FIELDS.forEach((field) => {
      if (current.value[field] !== undefined && current.value[field] !== null) {
        pending.push({ value: current.value[field], depth: current.depth + 1 });
      }
    });
  }

  return values;
};

export const filterEmployeeDocumentsForEmployee = (documents, employee) => {
  const employeeIdentities = collectIdentityValues([
    employee?._id,
    employee?.id,
    employee?.userId,
    employee?.userID,
    employee?.employeeRecordId,
    employee?.employeeId,
    employee?.employeeID,
    employee?.employeeCode,
    employee?.uniqueID,
    employee?.email,
    employee?.employeeRecord,
  ]);
  if (employeeIdentities.size === 0 || !Array.isArray(documents)) return [];

  return documents.filter((document) => {
    const documentIdentities = collectIdentityValues([
      document?.referenceId,
      document?.uploadedBy,
      document?.uploadedById,
      document?.userId,
      document?.userID,
      document?.employeeId,
      document?.employeeID,
      document?.ownerId,
      document?.owner,
      document?.document?.referenceId,
      document?.document?.uploadedBy,
      document?.document?.employeeId,
      document?.document?.userId,
    ]);

    return [...documentIdentities].some((identity) => employeeIdentities.has(identity));
  });
};

export const getEmployeeDocumentUrl = (document) => {
  const file = document?.file && typeof document.file === 'object' ? document.file : {};
  const nestedDocument = document?.document && typeof document.document === 'object' ? document.document : {};
  return String(
    document?.fileUrl ||
    document?.fileURL ||
    document?.documentUrl ||
    document?.downloadUrl ||
    document?.secureUrl ||
    document?.url ||
    document?.path ||
    file.fileUrl ||
    file.url ||
    file.secure_url ||
    file.path ||
    nestedDocument.fileUrl ||
    nestedDocument.url ||
    nestedDocument.path ||
    ''
  ).trim();
};

export const getEmployeeDocumentLabel = (document) => String(
  document?.title ||
  document?.documentName ||
  document?.name ||
  document?.fileName ||
  document?.file?.fileName ||
  document?.document?.title ||
  document?.document?.documentName ||
  document?.document?.fileName ||
  'Uploaded document'
).trim();
