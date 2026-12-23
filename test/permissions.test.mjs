import assert from 'node:assert/strict';
import {
  canViewFinanceModule,
  financePermissionModuleForPath,
  hasPermission,
  maskBankAccountNumber,
} from '../src/utils/permissions.js';
import {
  deriveUserRoleFromData,
  isRoleAllowed,
  normalizeRole,
} from '../src/utils/auth.js';

assert.equal(hasPermission(['finance.customers.view'], 'finance.customers'), true);
assert.equal(hasPermission(['finance:customers:view'], 'finance.customers'), true);
assert.equal(hasPermission(['view_finance_customers'], 'finance.customers'), true);
assert.equal(
  hasPermission([{ module: 'finance.customers', action: 'view', granted: true }], 'finance.customers'),
  true
);
assert.equal(
  hasPermission([{ module: 'finance.customers', actions: ['view', 'export'] }], 'finance.customers'),
  true
);
assert.equal(
  hasPermission([{ module: 'finance.customers', action: 'view', granted: false }], 'finance.customers'),
  false
);
assert.equal(hasPermission(['all', '*', 'finance.view'], 'finance.customers'), false);
assert.equal(hasPermission([], 'finance.customers'), false);
assert.equal(canViewFinanceModule([], 'finance.overview', 'admin'), true);
assert.equal(canViewFinanceModule([], 'finance.customers', 'employee'), false);
assert.equal(canViewFinanceModule(['finance.customers.view'], 'finance.customers', 'hr'), true);
assert.equal(canViewFinanceModule([], '', 'admin'), false);

assert.equal(financePermissionModuleForPath('/finance'), 'finance.overview');
assert.equal(financePermissionModuleForPath('/finance/customers'), 'finance.customers');
assert.equal(
  financePermissionModuleForPath('/finance/reports/profit-loss'),
  'finance.reports.profit-loss'
);
assert.equal(financePermissionModuleForPath('/salary'), '');

assert.equal(maskBankAccountNumber('1234 5678 9012 3456'), '****3456');
assert.equal(maskBankAccountNumber('1234'), '****');
assert.equal(maskBankAccountNumber(null), '—');

assert.equal(normalizeRole('Finance'), 'finance');
assert.equal(normalizeRole('IT Administrator'), 'it');
assert.equal(normalizeRole('System Admin'), 'it');
assert.equal(normalizeRole('CEO'), 'management');
assert.equal(isRoleAllowed('finance'), true);
assert.equal(isRoleAllowed('management'), true);
assert.equal(isRoleAllowed('accountant'), false);
assert.equal(deriveUserRoleFromData({ role: 'Finance' }), 'finance');
assert.equal(deriveUserRoleFromData({ role: 'System Administrator' }), 'it');

console.log('Frontend permission and sensitive-field checks passed.');
