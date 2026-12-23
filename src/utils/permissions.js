const normalizePermissionPart = (value) => String(value || '').trim().toLowerCase();

const permissionMatches = (entry, module, action) => {
  if (typeof entry === 'string') {
    const permission = normalizePermissionPart(entry);
    if (!permission || permission === 'all' || permission === '*') return false;

    const moduleToken = normalizePermissionPart(module);
    const actionToken = normalizePermissionPart(action);
    const moduleSlug = moduleToken.replace(/[.-]/g, '_');
    const colonParts = permission.split(':');
    return [
      `${moduleToken}.${actionToken}`,
      `${moduleToken}:${actionToken}`,
      `${actionToken}_${moduleSlug}`,
    ].includes(permission) || (
      colonParts.length === 3 &&
      `${colonParts[0]}.${colonParts[1]}` === moduleToken &&
      colonParts[2] === actionToken
    );
  }

  if (!entry || typeof entry !== 'object') return false;
  if (entry.granted === false || entry.allowed === false || entry.enabled === false) return false;

  const entryModule = entry.module || entry.resource || entry.page;
  const entryActions = [
    entry.action,
    entry.operation,
    ...(Array.isArray(entry.actions) ? entry.actions : []),
  ].filter(Boolean);
  if (entryModule && entryActions.length) {
    return (
      normalizePermissionPart(entryModule) === normalizePermissionPart(module) &&
      entryActions.some((entryAction) => (
        normalizePermissionPart(entryAction) === normalizePermissionPart(action)
      ))
    );
  }

  if (typeof entry.permission === 'string') {
    return permissionMatches(entry.permission, module, action);
  }

  if (Array.isArray(entry.permissions)) {
    return entry.permissions.some((permission) => permissionMatches(permission, module, action));
  }

  return false;
};

export const hasPermission = (permissions, module, action = 'view') => {
  if (!Array.isArray(permissions) || !module || !action) return false;
  return permissions.some((permission) => permissionMatches(permission, module, action));
};

export const canViewFinanceModule = (permissions, module, role) => {
  if (!module) return false;
  if (normalizePermissionPart(role) === 'admin') return true;
  return hasPermission(permissions, module, 'view');
};

export const financePermissionModuleForPath = (pathname = '') => {
  const segments = String(pathname)
    .split('/')
    .filter(Boolean)
    .map((segment) => segment.toLowerCase());

  if (segments[0] !== 'finance') return '';
  if (segments.length === 1) return 'finance.overview';
  if (segments[1] === 'reports' && segments[2]) {
    return `finance.reports.${segments[2]}`;
  }

  return `finance.${segments.slice(1).join('.')}`;
};

export const maskBankAccountNumber = (value) => {
  if (value === null || value === undefined || String(value).trim() === '') return '—';
  const accountNumber = String(value).replace(/\s/g, '');
  if (accountNumber.length <= 4) return '****';
  return `****${accountNumber.slice(-4)}`;
};
