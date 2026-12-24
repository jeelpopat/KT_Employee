import { pathToTab } from './navigation.js';

const normalize = (value) => String(value || '')
  .trim()
  .toUpperCase()
  .replace(/[\s-]+/g, '_');

const getAppraisalRecordId = (notification) => {
  const candidates = [
    notification.appraisalRecordId,
    notification.recordId,
    notification.data?.appraisalRecordId,
    notification.data?.recordId,
    notification.metadata?.appraisalRecordId,
    notification.metadata?.recordId,
  ];
  const recordReference = candidates.find(Boolean);
  if (recordReference) {
    return typeof recordReference === 'object'
      ? recordReference._id || recordReference.id || ''
      : String(recordReference);
  }
  const entityType = normalize(notification.relatedEntityType || notification.entityType);
  const relatedEntityId = notification.relatedEntityId || notification.entityId;
  if (entityType.includes('APPRAISAL') && entityType.includes('RECORD') && relatedEntityId) {
    return typeof relatedEntityId === 'object'
      ? relatedEntityId._id || relatedEntityId.id || ''
      : String(relatedEntityId);
  }
  return '';
};

const appraisalDestinationForRole = (role, type) => {
  if (type.includes('CYCLE') && ['ADMIN', 'HR'].includes(role)) {
    return '/appraisals/cycles';
  }
  if (role === 'ADMIN') return '/appraisals/final';
  if (role === 'HR') return '/appraisals/hr-review';
  if (['TEAM_LEAD', 'TEAM_LEADER', 'TL'].includes(role)) return '/appraisals/pending';
  if (['EMPLOYEE', 'INTERN'].includes(role)) return '/appraisals/self';
  return null;
};

export const resolveNotificationDestination = (notification, role) => {
  if (!notification || typeof notification !== 'object') return null;

  const normalizedRole = normalize(role);
  const type = normalize(notification.type || notification.category || notification.module);

  if (!type) return null;

  if (type.includes('ANNOUNCEMENT') || type.includes('NOTICE')) {
    return '/dashboard';
  }
  if (type.includes('PROJECT')) {
    return '/projects';
  }
  if (type.includes('TASK')) {
    return '/tasks';
  }
  if (type.includes('LEAVE')) {
    if (['ADMIN', 'HR', 'SUPER_ADMIN', 'SUPERADMIN'].includes(normalizedRole)) {
      return '/attendance/leave-request';
    }
    if (['TEAM_LEAD', 'TEAM_LEADER', 'TL'].includes(normalizedRole)) {
      return '/team-leaves';
    }
    return '/leave';
  }
  if (type.includes('WFH') || type.includes('WORK_FROM_HOME')) {
    if (['ADMIN', 'HR', 'SUPER_ADMIN', 'SUPERADMIN', 'TEAM_LEAD', 'TEAM_LEADER', 'TL'].includes(normalizedRole)) {
      return '/wfh/requests';
    }
    return '/wfh/requests';
  }
  if (type.includes('SHIFT')) {
    if (['ADMIN', 'HR', 'SUPER_ADMIN', 'SUPERADMIN', 'TEAM_LEAD', 'TEAM_LEADER', 'TL'].includes(normalizedRole)) {
      return '/shift/assignments';
    }
    return '/shift/dashboard';
  }
  if (type.includes('CHECKIN') || type.includes('CHECK_IN') || type.includes('ADJUSTMENT')) {
    if (['ADMIN', 'HR', 'SUPER_ADMIN', 'SUPERADMIN'].includes(normalizedRole)) {
      return '/attendance/check-in-request';
    }
    if (['TEAM_LEAD', 'TEAM_LEADER', 'TL'].includes(normalizedRole)) {
      return '/team-checkin-requests';
    }
    return '/attendance';
  }
  if (type.includes('ATTENDANCE')) return '/attendance';
  if (type.includes('COMP_OFF') || type.includes('COMPOFF')) return '/attendance';
  if (type.includes('DEDUCTION')) return '/employee-deductions';
  if (type.includes('APPRAISAL') || type.includes('PERFORMANCE')) {
    const destination = appraisalDestinationForRole(normalizedRole, type);
    if (!destination) return null;
    const recordId = getAppraisalRecordId(notification);
    return recordId ? `${destination}?recordId=${encodeURIComponent(recordId)}` : destination;
  }
  if (type.includes('FOLLOW_UP') || type.includes('DAILY_REPORT')) return '/daily-follow-up';
  if (type.includes('PAYROLL') || type.includes('PAYSLIP') || type.includes('SALARY')) return '/salary';
  if (type.includes('HOLIDAY')) return '/holiday';
  if (type.includes('EMPLOYEE')) return '/profile';

  // Existing, explicitly validated internal links are the final safe fallback.
  const candidate = typeof notification.link === 'string' ? notification.link : '';
  if (candidate.startsWith('/') && Object.prototype.hasOwnProperty.call(pathToTab, candidate)) {
    return candidate;
  }
  return null;
};

export const openNotificationDestination = ({
  notification,
  role,
  navigate,
  setCurrentTab,
  closeDropdown,
}) => {
  const destination = resolveNotificationDestination(notification, role);
  if (!destination) return false;
  closeDropdown?.();
  if (setCurrentTab) {
    const tab = pathToTab[destination.split('?')[0]];
    if (tab) setCurrentTab(tab);
  }
  navigate(destination);
  return true;
};
