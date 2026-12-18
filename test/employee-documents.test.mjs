import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractEmployeeDocuments,
  filterEmployeeDocumentsForEmployee,
  getEmployeeDocumentLabel,
  getEmployeeDocumentUrl,
} from '../src/utils/employeeDocuments.js';

test('employee documents are extracted from nested API envelopes and keyed document maps', () => {
  const first = { _id: 'doc-1', title: 'Aadhaar', fileUrl: 'https://files.example/aadhaar.pdf' };
  const second = { _id: 'doc-2', title: 'PAN', fileUrl: 'https://files.example/pan.pdf' };

  assert.deepEqual(extractEmployeeDocuments({ success: true, data: { documents: [first] } }), [first]);
  assert.deepEqual(extractEmployeeDocuments({ data: { employeeDocuments: { pan: second } } }), [second]);
  assert.deepEqual(extractEmployeeDocuments({ data: { employeeDocuments: { results: [first] } } }), [first]);
  assert.deepEqual(extractEmployeeDocuments({ data: { documents: [] } }), []);
});

test('employee document filtering matches linked employee and user IDs, excluding other employees', () => {
  const employee = {
    employeeRecordId: 'employee-1',
    userId: { _id: 'user-1' },
    email: 'person@example.com',
  };
  const documents = [
    { _id: 'doc-1', referenceId: 'employee-1', title: 'Aadhaar' },
    { _id: 'doc-2', uploadedBy: { userId: 'user-1' }, title: 'PAN' },
    { _id: 'doc-3', referenceId: 'other-employee', title: 'Other person' },
    { _id: 'doc-4', uploadedBy: 'other@example.com', title: 'Other email' },
  ];

  assert.deepEqual(
    filterEmployeeDocumentsForEmployee(documents, employee).map((document) => document._id),
    ['doc-1', 'doc-2'],
  );
});

test('document file fields and labels support nested file metadata', () => {
  const document = { documentName: 'Passport', file: { url: 'https://files.example/passport.pdf' } };
  assert.equal(getEmployeeDocumentUrl(document), 'https://files.example/passport.pdf');
  assert.equal(getEmployeeDocumentLabel(document), 'Passport');
});

