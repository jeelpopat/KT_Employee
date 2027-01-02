import assert from 'node:assert/strict';
import test from 'node:test';
import { getEmployeeEditFormData } from '../src/utils/employeeEditForm.js';

test('edit form values fall back to the linked employee profile record', () => {
  assert.deepEqual(
    getEmployeeEditFormData({
      name: 'Bhumik Jotaniya',
      email: 'bhumik@example.com',
      role: 'employee',
      employeeRecord: {
        mobile: '+91 98765 43210',
        designation: 'AI/ML',
        department: 'Developer',
        dateOfBirth: '1998-04-12T00:00:00.000Z',
        gender: 'Male',
        bloodGroup: 'B+',
        address: {
          line1: '12 Main Road',
          city: 'Ahmedabad',
          state: 'Gujarat',
          pincode: '380001',
        },
      },
    }),
    {
      fullName: 'Bhumik Jotaniya',
      email: 'bhumik@example.com',
      mobile: '9876543210',
      designation: 'AI/ML',
      department: 'Developer',
      role: 'employee',
      dob: '1998-04-12',
      address: '12 Main Road, Ahmedabad, Gujarat, 380001',
      gender: 'male',
      bloodGroup: 'B+',
    },
  );
});

test('edit form prefers values already present on the employee entry', () => {
  const values = getEmployeeEditFormData({
    mobile: '9876543210',
    address: 'Current address',
    employeeRecord: {
      mobile: '9123456780',
      address: 'Older address',
    },
  });

  assert.equal(values.mobile, '9876543210');
  assert.equal(values.address, 'Current address');
});

test('edit form reads personal details from a nested profile object', () => {
  const values = getEmployeeEditFormData({
    profile: {
      phoneNumber: '+91 98765 43210',
      dob: '1998-04-12T00:00:00.000Z',
      gender: 'Female',
      bloodGroup: 'AB+',
      currentAddress: 'Ahmedabad, Gujarat',
    },
  });

  assert.equal(values.mobile, '9876543210');
  assert.equal(values.dob, '1998-04-12');
  assert.equal(values.gender, 'female');
  assert.equal(values.bloodGroup, 'AB+');
  assert.equal(values.address, 'Ahmedabad, Gujarat');
});

test('edit form reads mobile app personal details from nested snake-case fields', () => {
  const values = getEmployeeEditFormData({
    name: 'Vansh Patel',
    email: 'vansh@example.com',
    personalDetails: {
      phone_number: '+91 98765 43210',
      date_of_birth: '2000-06-15T00:00:00.000Z',
      blood_group: 'O+',
      gender: 'Male',
      current_address: {
        address_line1: '21 Main Road',
        city: 'Ahmedabad',
        state: 'Gujarat',
        postal_code: '380001',
      },
    },
  });

  assert.equal(values.mobile, '9876543210');
  assert.equal(values.dob, '2000-06-15');
  assert.equal(values.bloodGroup, 'O+');
  assert.equal(values.gender, 'male');
  assert.equal(values.address, '21 Main Road, Ahmedabad, Gujarat, 380001');
});

test('edit form reads personal details from the employeeData response shape', () => {
  const values = getEmployeeEditFormData({
    name: 'Vansh Patel',
    email: 'vansh@example.com',
    employeeData: {
      phoneNumber: '9876543210',
      dateOfBirth: '2000-06-15',
      bloodGroup: 'O+',
      gender: 'Male',
      currentAddress: 'Ahmedabad, Gujarat',
    },
  });

  assert.equal(values.mobile, '9876543210');
  assert.equal(values.dob, '2000-06-15');
  assert.equal(values.bloodGroup, 'O+');
  assert.equal(values.gender, 'male');
  assert.equal(values.address, 'Ahmedabad, Gujarat');
});
