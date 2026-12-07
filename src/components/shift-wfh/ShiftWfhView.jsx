import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, FileText, History, Loader2, Pencil, Plus, RefreshCw, Search, ShieldCheck, X
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import {
  getShiftWfhErrorMessage, shiftApi, shiftWfhCollection, shiftWfhPagination, wfhApi
} from '../../services/shiftWfhService.js';
import { showToast } from '../common/Toast.jsx';

const PAGE_SIZE = 20;
const TIME_ZONE = 'Asia/Kolkata';
const SHIFT_TYPES = ['morning', 'general', 'evening', 'night', 'custom'];
const WFH_DURATIONS = ['full-day', 'first-half', 'second-half'];

const formatDate = (value) => {
  if (!value) return '-';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
    ? new Date(`${value}T12:00:00+05:30`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: TIME_ZONE,
  }).format(date);
};
const formatDateTime = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: TIME_ZONE,
  }).format(date);
};

const dateAsUtc = (value) => value ? new Date(`${value}T00:00:00.000Z`).toISOString() : '';
const recordId = (record) => record?.id || record?._id || '';
const relatedRecordId = (value) => (
  typeof value === 'string' ? value : value?.id || value?._id || ''
);
const recordName = (record) => (
  record?.name || record?.fullName || record?.employeeName ||
  record?.employee?.name || record?.employee?.fullName ||
  record?.shiftName || record?.title || record?.code || 'Request'
);
const recordStatus = (record) => String(record?.status || 'unknown').toLowerCase();
const approverLabel = (record, role) => {
  const approver = record?.currentApprover;
  const stage = record?.currentApprovalStage || record?.approvalStage || '-';
  const value = typeof approver === 'object'
    ? approver?.role || approver?.roleName || approver?.name
    : approver;
  if (!value) return stage;
  if (role === 'employee') {
    const normalized = String(value).toLowerCase().replace(/[\s-]+/g, '_');
    return ['hr', 'team_leader', 'tl'].includes(normalized) ? String(value) : stage;
  }
  return String(value);
};
const statusClass = (status) => {
  if (['approved', 'active', 'resolved'].includes(status)) return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (['pending', 'clarification_requested', 'upcoming'].includes(status)) return 'border-amber-200 bg-amber-50 text-amber-800';
  if (['rejected', 'cancelled', 'inactive', 'expired'].includes(status)) return 'border-rose-200 bg-rose-50 text-rose-700';
  return 'border-slate-200 bg-slate-50 text-slate-600';
};
const extractData = (value) => value?.data ?? value ?? {};
const parseListInput = (value) => value.split(/[\n,;]+/).map((part) => part.trim()).filter(Boolean);
const fieldClass = 'mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal text-slate-800 outline-none focus:border-cyan-600';
const labelClass = 'text-xs font-semibold text-slate-600';

const WFH_INITIAL = {
  startDate: '',
  endDate: '',
  duration: 'full-day',
  reason: '',
  attachments: [],
  workLocation: 'Home',
};

const SHIFT_INITIAL = {
  name: '',
  code: '',
  description: '',
  shiftType: 'general',
  startTime: '09:00',
  endTime: '18:00',
  crossesMidnight: false,
  breakDuration: 60,
  workingHours: 8,
  minimumWorkingHours: 4,
  gracePeriod: 15,
  timezone: TIME_ZONE,
  effectiveFrom: '',
};

const ROTATION_INITIAL = {
  name: '',
  description: '',
  shiftIds: '',
  employeeIds: '',
  rotationDays: 7,
  effectiveFrom: '',
};

const POLICY_INITIAL = {
  name: '',
  description: '',
  eligibleEmployees: [],
  eligibleDepartments: [],
  eligibleDesignations: [],
  maximumWfhDays: 0,
  fullDayRules: {},
  halfDayRules: {},
  attachmentRequired: false,
  approvalHierarchy: ['team_leader', 'hr'],
  weeklyOffRules: {},
  holidayRules: {},
  editingRules: {},
  cancellationRules: {},
  effectiveDate: '',
  status: 'active',
};
const EMPTY_TABS = [];

const ROLE_TABS = {
  admin: [
    ['shift-dashboard', 'Shift Dashboard'], ['shift-master', 'Shift Master'],
    ['shift-assignments', 'Assignments'], ['shift-rotations', 'Rotations'],
    ['shift-change-requests', 'Shift Changes'], ['wfh-dashboard', 'WFH Dashboard'],
    ['wfh-requests', 'WFH Requests'], ['wfh-policies', 'WFH Policy'],
    ['wfh-calendar', 'WFH Calendar'], ['shift-wfh-reports', 'Reports'],
    ['shift-wfh-exceptions', 'Exceptions'], ['shift-wfh-history', 'History & Audit'],
  ],
  hr: [
    ['shift-dashboard', 'Shift Dashboard'], ['shift-master', 'Shift Master'],
    ['shift-assignments', 'Assignments'], ['shift-rotations', 'Rotations'],
    ['shift-change-requests', 'Shift Changes'], ['wfh-dashboard', 'WFH Dashboard'],
    ['wfh-requests', 'WFH Requests'], ['wfh-policies', 'WFH Policy'],
    ['wfh-calendar', 'WFH Calendar'], ['shift-wfh-reports', 'Reports'],
    ['shift-wfh-exceptions', 'Exceptions'], ['shift-wfh-history', 'History & Audit'],
  ],
  team_leader: [
    ['shift-dashboard', 'Team Shift Dashboard'], ['shift-assignments', 'Team Schedule'],
    ['shift-change-requests', 'Shift Changes'], ['wfh-requests', 'Team WFH Requests'],
    ['wfh-dashboard', 'WFH Approvals'], ['wfh-calendar', 'Team WFH Calendar'],
    ['shift-wfh-reports', 'Team Reports'], ['shift-wfh-exceptions', 'Team Exceptions'],
  ],
  employee: [
    ['shift-dashboard', 'My Shift'], ['shift-assignments', 'My Schedule'],
    ['shift-change-requests', 'Shift Change'], ['wfh-dashboard', 'My WFH'],
    ['wfh-requests', 'Apply / My WFH'], ['wfh-calendar', 'My WFH Calendar'],
    ['wfh-policies', 'WFH Policy'], ['shift-wfh-exceptions', 'My Exceptions'],
  ],
};

const isCurrentApprover = (record, role) => {
  const approver = record?.currentApprover;
  const stage = String(
    record?.currentApprovalStage || record?.approvalStage || record?.currentStage || ''
  ).toLowerCase();
  const approverRole = typeof approver === 'string'
    ? approver
    : approver?.role || approver?.roleName || approver?.name || '';
  const normalizedApprover = String(approverRole).toLowerCase().replace(/[\s-]+/g, '_');
  if (normalizedApprover) {
    if (role === 'team_leader') return normalizedApprover.includes('team_leader') || normalizedApprover === 'tl';
    return normalizedApprover === 'hr' || normalizedApprover.includes('human_resource');
  }
  if (role === 'team_leader') {
    return !stage || stage.includes('team_leader') || stage === 'tl' || stage.includes('first');
  }
  const history = record?.approvalHistory || record?.approvals || [];
  const teamLeadApproved = Array.isArray(history) && history.some((item) => {
    const itemRole = String(item?.role || item?.approverRole || '').toLowerCase().replace(/[\s-]+/g, '_');
    return (itemRole.includes('team_leader') || itemRole === 'tl') && item?.status === 'approved';
  });
  return stage.includes('hr') || teamLeadApproved;
};

const canActOnPending = (record) => recordStatus(record) === 'pending';
const labelsForAction = (action) => ({
  approve: 'Request approved.',
  reject: 'Request rejected.',
  clarification: 'Clarification requested.',
  cancel: 'Request cancelled.',
  withdraw: 'Request withdrawn.',
  resolve: 'Exception resolved.',
}[action] || 'Request updated.');

export const ShiftWfhView = ({ initialTab = 'shift-dashboard' }) => {
  const { userRole } = useApp();
  const tabs = ROLE_TABS[userRole] || EMPTY_TABS;
  const allowedTabs = useMemo(
    () => new Set((ROLE_TABS[userRole] || []).map(([key]) => key)),
    [userRole]
  );
  const canManage = userRole === 'admin' || userRole === 'hr';
  const isEmployee = userRole === 'employee';
  const isTeamLead = userRole === 'team_leader';
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [records, setRecords] = useState([]);
  const [dashboard, setDashboard] = useState({});
  const [shiftOptions, setShiftOptions] = useState([]);
  const [formMode, setFormMode] = useState('');
  const [editingRecord, setEditingRecord] = useState(null);
  const [detailRecord, setDetailRecord] = useState(null);
  const [actionDialog, setActionDialog] = useState(null);
  const [actionReason, setActionReason] = useState('');
  const [historyKind, setHistoryKind] = useState('audit');
  const [showAssignmentHistory, setShowAssignmentHistory] = useState(false);
  const [shiftForm, setShiftForm] = useState(SHIFT_INITIAL);
  const [wfhForm, setWfhForm] = useState(WFH_INITIAL);
  const [changeForm, setChangeForm] = useState({ requestedShiftId: '', requestedDate: '', reason: '' });
  const [assignmentForm, setAssignmentForm] = useState({
    employeeIds: '', shiftId: '', assignmentType: 'permanent', effectiveFrom: '', effectiveTo: '', assignmentReason: '',
  });
  const [rotationForm, setRotationForm] = useState(ROTATION_INITIAL);
  const [policyForm, setPolicyForm] = useState(POLICY_INITIAL);

  const load = useCallback(async (target = tab, targetPage = page) => {
    setLoading(true);
    setError('');
    setPagination(null);
    const params = {
      page: targetPage,
      limit: PAGE_SIZE,
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(status ? { status } : {}),
    };
    try {
      let response;
      if (target === 'shift-dashboard') {
        const [dashboardResponse, assignmentResponse] = await Promise.all([
          shiftApi.dashboard(),
          shiftApi.assignments(params),
        ]);
        setDashboard(extractData(dashboardResponse));
        response = assignmentResponse;
      } else if (target === 'shift-master') {
        response = await shiftApi.list(params);
      } else if (target === 'shift-assignments') {
        response = showAssignmentHistory
          ? await shiftApi.assignmentHistory(params)
          : await shiftApi.assignments(params);
      } else if (target === 'shift-rotations') {
        response = await shiftApi.rotations(params);
      } else if (target === 'shift-change-requests') {
        response = await shiftApi.changeRequests(params);
      } else if (target === 'wfh-dashboard') {
        const [dashboardResponse, requestResponse] = await Promise.all([
          wfhApi.dashboard(params),
          wfhApi.list(params),
        ]);
        setDashboard(extractData(dashboardResponse));
        response = requestResponse;
      } else if (target === 'wfh-requests' || target === 'wfh-calendar') {
        response = await wfhApi.list(params);
      } else if (target === 'wfh-policies') {
        response = await wfhApi.policies(params);
      } else if (target === 'shift-wfh-reports') {
        response = await wfhApi.reports(params);
      } else if (target === 'shift-wfh-exceptions') {
        response = await wfhApi.exceptions(params);
      } else if (target === 'shift-wfh-history') {
        response = historyKind === 'audit'
          ? await wfhApi.auditLogs(params)
          : await shiftApi.assignmentHistory(params);
      }
      if (response) {
        setRecords(shiftWfhCollection(response));
        setPagination(shiftWfhPagination(response));
      } else {
        setRecords([]);
      }
    } catch (requestError) {
      setError(getShiftWfhErrorMessage(requestError));
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [historyKind, page, search, showAssignmentHistory, status, tab]);

  // Loading state and results are intentionally synchronized with the active tab request.
  useEffect(() => {
    if (allowedTabs.has(tab)) load(tab, page);
  }, [allowedTabs, load, page, tab]);

  const runAction = async (successMessage, action, refresh = true) => {
    setSubmitting(true);
    setError('');
    try {
      await action();
      showToast(successMessage, 'success');
      setFormMode('');
      setEditingRecord(null);
      setActionDialog(null);
      setActionReason('');
      if (refresh) await load(tab);
    } catch (requestError) {
      const message = getShiftWfhErrorMessage(requestError);
      setError(message);
      showToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openForm = async (mode, record = null) => {
    setError('');
    setEditingRecord(record);
    setFormMode(mode);
    if (mode === 'shift') {
      const date = record?.effectiveFrom ? String(record.effectiveFrom).slice(0, 10) : '';
      setShiftForm({
        ...SHIFT_INITIAL,
        ...record,
        effectiveFrom: date,
        timezone: record?.timezone || TIME_ZONE,
      });
    } else if (mode === 'wfh') {
      setWfhForm(WFH_INITIAL);
    } else if (mode === 'change') {
      setChangeForm({ requestedShiftId: '', requestedDate: '', reason: '' });
      try {
        const response = await shiftApi.list({ status: 'active', limit: 100 });
        setShiftOptions(shiftWfhCollection(response));
      } catch (requestError) {
        setError(getShiftWfhErrorMessage(requestError));
      }
    } else if (mode === 'assignment') {
      setAssignmentForm(record ? {
        employeeIds: relatedRecordId(record.employeeId) || relatedRecordId(record.employee) || relatedRecordId(record.userId),
        shiftId: relatedRecordId(record.shiftId) || relatedRecordId(record.shift),
        assignmentType: record.assignmentType || 'permanent',
        effectiveFrom: record.effectiveFrom ? String(record.effectiveFrom).slice(0, 10) : '',
        effectiveTo: record.effectiveTo ? String(record.effectiveTo).slice(0, 10) : '',
        assignmentReason: record.assignmentReason || record.reason || '',
      } : {
        employeeIds: '',
        shiftId: '',
        assignmentType: 'permanent',
        effectiveFrom: '',
        effectiveTo: '',
        assignmentReason: '',
      });
      try {
        const response = await shiftApi.list({ status: 'active', limit: 100 });
        setShiftOptions(shiftWfhCollection(response));
      } catch (requestError) {
        setError(getShiftWfhErrorMessage(requestError));
      }
    } else if (mode === 'rotation') {
      setRotationForm(record ? {
        ...ROTATION_INITIAL,
        ...record,
        shiftIds: Array.isArray(record.shiftIds) ? record.shiftIds.join(', ') : record.shiftIds || '',
        employeeIds: Array.isArray(record.employeeIds) ? record.employeeIds.join(', ') : record.employeeIds || '',
        effectiveFrom: record.effectiveFrom ? String(record.effectiveFrom).slice(0, 10) : '',
      } : ROTATION_INITIAL);
      try {
        const response = await shiftApi.list({ status: 'active', limit: 100 });
        setShiftOptions(shiftWfhCollection(response));
      } catch (requestError) {
        setError(getShiftWfhErrorMessage(requestError));
      }
    } else if (mode === 'policy') {
      setPolicyForm(record ? {
        ...POLICY_INITIAL,
        ...record,
        effectiveDate: record.effectiveDate ? String(record.effectiveDate).slice(0, 10) : '',
      } : POLICY_INITIAL);
    }
  };

  const submitShift = (event) => {
    event.preventDefault();
    const payload = {
      name: shiftForm.name.trim(),
      code: shiftForm.code.trim(),
      description: shiftForm.description || '',
      shiftType: shiftForm.shiftType,
      startTime: shiftForm.startTime,
      endTime: shiftForm.endTime,
      crossesMidnight: Boolean(shiftForm.crossesMidnight),
      breakDuration: Number(shiftForm.breakDuration),
      workingHours: Number(shiftForm.workingHours),
      minimumWorkingHours: Number(shiftForm.minimumWorkingHours),
      gracePeriod: Number(shiftForm.gracePeriod),
      timezone: TIME_ZONE,
      effectiveFrom: dateAsUtc(shiftForm.effectiveFrom),
    };
    runAction(
      editingRecord ? 'Shift updated.' : 'Shift created.',
      () => editingRecord
        ? shiftApi.update(recordId(editingRecord), payload)
        : shiftApi.create(payload)
    );
  };

  const submitAssignment = (event) => {
    event.preventDefault();
    const employeeIds = parseListInput(assignmentForm.employeeIds);
    if (!employeeIds.length) {
      showToast('Enter at least one employee user ID.', 'error');
      return;
    }
    if (assignmentForm.assignmentType === 'temporary' && !assignmentForm.effectiveTo) {
      showToast('Temporary assignments require an end date.', 'error');
      return;
    }
    if (assignmentForm.effectiveTo && assignmentForm.effectiveTo < assignmentForm.effectiveFrom) {
      showToast('Assignment end date cannot be before its start date.', 'error');
      return;
    }
    const effectiveFrom = dateAsUtc(assignmentForm.effectiveFrom);
    const effectiveTo = assignmentForm.effectiveTo ? dateAsUtc(assignmentForm.effectiveTo) : null;
    const bulk = employeeIds.length > 1;
    const payload = {
      shiftId: assignmentForm.shiftId,
      assignmentType: bulk ? 'bulk' : assignmentForm.assignmentType,
      effectiveFrom,
      effectiveTo,
      assignmentReason: assignmentForm.assignmentReason.trim(),
      confirmed: true,
    };
    if (editingRecord) {
      runAction('Shift assignment updated.', () => shiftApi.updateAssignment(recordId(editingRecord), {
        shiftId: payload.shiftId,
        assignmentType: payload.assignmentType,
        effectiveFrom: payload.effectiveFrom,
        effectiveTo: payload.effectiveTo,
        assignmentReason: payload.assignmentReason,
      }));
      return;
    }
    if (bulk) {
      if (!window.confirm(`Confirm assigning this shift to ${employeeIds.length} employees?`)) return;
      runAction('Bulk assignment created.', () => shiftApi.bulkAssign({ ...payload, employeeIds }));
      return;
    }
    runAction('Shift assignment created.', () => shiftApi.assign({ ...payload, employeeId: employeeIds[0] }));
  };

  const submitRotation = (event) => {
    event.preventDefault();
    const payload = {
      name: rotationForm.name.trim(),
      description: rotationForm.description || '',
      shiftIds: parseListInput(rotationForm.shiftIds),
      employeeIds: parseListInput(rotationForm.employeeIds),
      effectiveFrom: dateAsUtc(rotationForm.effectiveFrom),
      rotationDays: Number(rotationForm.rotationDays),
    };
    runAction(
      editingRecord ? 'Rotation updated.' : 'Rotation created.',
      () => editingRecord
        ? shiftApi.updateRotation(recordId(editingRecord), payload)
        : shiftApi.createRotation(payload)
    );
  };

  const submitWfh = (event) => {
    event.preventDefault();
    if (wfhForm.endDate < wfhForm.startDate) {
      showToast('WFH end date cannot be before start date.', 'error');
      return;
    }
    runAction('WFH request submitted.', () => wfhApi.apply({
      ...wfhForm,
      reason: wfhForm.reason.trim(),
      attachments: [],
    }));
  };

  const submitChange = (event) => {
    event.preventDefault();
    runAction('Shift change request submitted.', () => shiftApi.applyChange({
      requestedShiftId: changeForm.requestedShiftId,
      requestedDate: dateAsUtc(changeForm.requestedDate),
      reason: changeForm.reason.trim(),
    }));
  };

  const submitPolicy = (event) => {
    event.preventDefault();
    const payload = {
      name: policyForm.name.trim(),
      description: policyForm.description.trim(),
      eligibleEmployees: Array.isArray(policyForm.eligibleEmployees)
        ? policyForm.eligibleEmployees
        : parseListInput(policyForm.eligibleEmployees || ''),
      eligibleDepartments: Array.isArray(policyForm.eligibleDepartments)
        ? policyForm.eligibleDepartments
        : parseListInput(policyForm.eligibleDepartments || ''),
      eligibleDesignations: Array.isArray(policyForm.eligibleDesignations)
        ? policyForm.eligibleDesignations
        : parseListInput(policyForm.eligibleDesignations || ''),
      maximumWfhDays: Number(policyForm.maximumWfhDays),
      fullDayRules: policyForm.fullDayRules || {},
      halfDayRules: policyForm.halfDayRules || {},
      attachmentRequired: Boolean(policyForm.attachmentRequired),
      approvalHierarchy: policyForm.approvalHierarchy || ['team_leader', 'hr'],
      weeklyOffRules: policyForm.weeklyOffRules || {},
      holidayRules: policyForm.holidayRules || {},
      editingRules: policyForm.editingRules || {},
      cancellationRules: policyForm.cancellationRules || {},
      effectiveDate: dateAsUtc(policyForm.effectiveDate),
      status: policyForm.status || 'active',
    };
    runAction(
      editingRecord ? 'WFH policy updated.' : 'WFH policy created.',
      () => editingRecord
        ? wfhApi.updatePolicy(recordId(editingRecord), payload)
        : wfhApi.createPolicy(payload)
    );
  };

  const openAction = (record, action, kind) => {
    if (!recordId(record)) return;
    setActionReason('');
    setActionDialog({ record, action, kind });
  };

  const submitAction = () => {
    if (!actionDialog) return;
    const { record, action, kind } = actionDialog;
    const id = recordId(record);
    const reason = actionReason.trim();
    const requiredReason = ['reject', 'clarification', 'cancel', 'resolve'].includes(action);
    if (requiredReason && !reason) {
      setError(`${action === 'clarification' ? 'Clarification' : action === 'resolve' ? 'Resolution' : action} reason is required.`);
      return;
    }
    if (action === 'cancel' && !window.confirm('Cancel this request? This cannot be undone.')) return;
    if (action === 'withdraw' && !window.confirm('Withdraw this request? This cannot be undone.')) return;

    if (kind === 'wfh') {
      const reasonPayload = { reason };
      const actionCall = action === 'approve' ? () => wfhApi.approve(id, reasonPayload)
        : action === 'reject' ? () => wfhApi.reject(id, { rejectionReason: reason })
          : action === 'clarification' ? () => wfhApi.clarification(id, { reason })
            : action === 'withdraw' ? () => wfhApi.withdraw(id, reasonPayload)
              : () => wfhApi.cancel(id, reasonPayload);
      runAction(labelsForAction(action), actionCall);
    } else if (kind === 'shift-change') {
      const actionCall = action === 'approve' ? () => shiftApi.approveChange(id, { reason })
        : action === 'reject' ? () => shiftApi.rejectChange(id, { rejectionReason: reason })
          : () => shiftApi.cancelChange(id, { reason });
      runAction(labelsForAction(action), actionCall);
    } else {
      runAction(labelsForAction(action), () => wfhApi.resolveException(id, { reason }));
    }
  };

  const showDetail = async (record, kind) => {
    const id = recordId(record);
    if (!id) return;
    setSubmitting(true);
    try {
      const result = kind === 'wfh' ? await wfhApi.get(id)
        : kind === 'policy' ? await wfhApi.policy(id)
        : kind === 'assignment' ? await shiftApi.assignment(id)
          : kind === 'shift-change' ? await shiftApi.changeRequest(id)
            : await shiftApi.get(id);
      setDetailRecord({ ...extractData(result), _detailKind: kind });
    } catch (requestError) {
      const message = getShiftWfhErrorMessage(requestError);
      setError(message);
      showToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const showShiftHistory = async (record) => {
    setSubmitting(true);
    setError('');
    try {
      const response = await shiftApi.history(recordId(record));
      setDetailRecord({
        _detailKind: 'history',
        name: recordName(record),
        history: shiftWfhCollection(response),
      });
    } catch (requestError) {
      setError(getShiftWfhErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  const previewRotation = async (record) => {
    const id = recordId(record);
    if (!id) return;
    setSubmitting(true);
    try {
      const result = await shiftApi.previewRotation(id, {});
      setDetailRecord({ ...extractData(result), _detailKind: 'rotation-preview' });
    } catch (requestError) {
      setError(getShiftWfhErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  const assignRotation = (record) => {
    if (!recordId(record) || !window.confirm('Assign this rotation to its configured employees?')) return;
    runAction('Rotation assigned.', () => shiftApi.assignRotation(recordId(record), { confirmed: true }));
  };

  const openPolicyDetail = async (record) => {
    if (!recordId(record)) return;
    setSubmitting(true);
    try {
      const result = await wfhApi.policy(recordId(record));
      setDetailRecord({ ...extractData(result), _detailKind: 'policy' });
    } catch (requestError) {
      setError(getShiftWfhErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  const changePolicyStatus = (record) => {
    const nextStatus = recordStatus(record) === 'active' ? 'inactive' : 'active';
    runAction(
      `Policy ${nextStatus}.`,
      () => wfhApi.setPolicyStatus(recordId(record), nextStatus)
    );
  };

  const dashboardCards = tab === 'wfh-dashboard'
    ? [
      ['Total Requests', dashboard.wfh?.totalRequests ?? dashboard.totalWfhRequests ?? dashboard.totalRequests ?? dashboard.total ?? '-'],
      ['Pending', dashboard.wfh?.pending ?? dashboard.pendingWfh ?? dashboard.pending ?? '-'],
      ['Approved WFH', dashboard.wfh?.approved ?? dashboard.approvedWfh ?? dashboard.wfhApproved ?? dashboard.approved ?? '-'],
      ['Rejected', dashboard.wfh?.rejected ?? dashboard.rejectedWfh ?? dashboard.rejected ?? '-'],
      ['Cancelled', dashboard.wfh?.cancelled ?? dashboard.cancelledWfh ?? dashboard.cancelled ?? '-'],
      ['Present attendance', dashboard.attendance?.present ?? dashboard.presentAttendance ?? dashboard.present ?? '-'],
    ]
    : [
      ['Total Shifts', dashboard.shifts?.total ?? dashboard.totalShifts ?? '-'],
      ['Active Shifts', dashboard.shifts?.active ?? dashboard.activeShifts ?? '-'],
      ['Assignments', dashboard.shifts?.assignments ?? dashboard.assignments ?? dashboard.totalAssignments ?? '-'],
      ['Pending Changes', dashboard.shifts?.pendingChanges ?? dashboard.pendingChanges ?? '-'],
      ['Rotations', dashboard.shifts?.rotations ?? dashboard.rotations ?? '-'],
      ['Exceptions', dashboard.exceptions?.total ?? dashboard.exceptionCount ?? (typeof dashboard.exceptions === 'number' ? dashboard.exceptions : '-')],
    ];

  const showHeaderCreate = (
    (tab === 'shift-master' && canManage) ||
    (tab === 'shift-assignments' && canManage) ||
    (tab === 'shift-rotations' && canManage) ||
    (tab === 'wfh-requests' && (isEmployee || isTeamLead)) ||
    (tab === 'shift-change-requests' && isEmployee) ||
    (tab === 'wfh-policies' && canManage)
  );
  const createLabel = tab === 'shift-master' ? 'Create shift'
    : tab === 'shift-assignments' ? 'Assign shift'
      : tab === 'shift-rotations' ? 'Create rotation'
        : tab === 'wfh-policies' ? 'Create policy'
          : tab === 'shift-change-requests' ? 'Request a shift change'
            : 'Apply for WFH';

  if (!tabs.length || !allowedTabs.has(tab)) {
    return (
      <section className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm" role="alert">
        <ShieldCheck className="mx-auto text-rose-600" size={30} />
        <h1 className="mt-3 text-lg font-bold text-slate-900">Access restricted</h1>
        <p className="mt-1 text-sm text-slate-600">This Shift/WFH page is not available for your role.</p>
      </section>
    );
  }

  const isDashboard = tab === 'shift-dashboard' || tab === 'wfh-dashboard';
  const isWfhRecords = ['wfh-dashboard', 'wfh-requests', 'wfh-calendar'].includes(tab);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-700">Shift &amp; WFH Management</p>
            <h1 className="mt-1 text-xl font-bold text-slate-900">{tabs.find(([key]) => key === tab)?.[1]}</h1>
            {isTeamLead && <p className="mt-1 text-xs text-slate-500">The server scopes this view to your assigned team.</p>}
            {isEmployee && <p className="mt-1 text-xs text-slate-500">Your records are resolved from your signed-in account.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {showHeaderCreate && (
              <button
                type="button"
                onClick={() => openForm(tab === 'shift-master' ? 'shift'
                  : tab === 'shift-assignments' ? 'assignment'
                    : tab === 'shift-rotations' ? 'rotation'
                      : tab === 'wfh-policies' ? 'policy'
                        : tab === 'shift-change-requests' ? 'change' : 'wfh')}
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-700 px-3 py-2 text-sm font-semibold text-white hover:bg-cyan-800"
              >
                <Plus size={16} /> {createLabel}
              </button>
            )}
            {tab === 'shift-assignments' && (
              <div className="flex justify-end">
                <button type="button" onClick={() => { setShowAssignmentHistory((value) => !value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  {showAssignmentHistory ? 'Current assignments' : 'Assignment history'}
                </button>
              </div>
            )}
            <button type="button" onClick={() => load(tab)} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </div>
        <nav className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3" aria-label="Shift and WFH sections">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" onClick={() => { setPage(1); setTab(key); }} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${tab === key ? 'bg-cyan-700 text-white' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              {label}
            </button>
          ))}
        </nav>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" /><span>{error}</span>
        </div>
      )}

      {isDashboard && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {dashboardCards.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
            </div>
          ))}
          {tab === 'wfh-dashboard' && (
            <p className="col-span-full rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-800">
              Approved WFH is shown separately from Present attendance; approval does not mark attendance as Present.
            </p>
          )}
        </div>
      )}

      {tab === 'shift-wfh-history' && canManage && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <label className={labelClass} htmlFor="history-kind">History view</label>
          <select
            id="history-kind"
            className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
            value={historyKind}
            onChange={(event) => { setHistoryKind(event.target.value); setPage(1); }}
          >
            <option value="audit">Audit logs</option>
            <option value="assignments">Assignment history</option>
          </select>
        </div>
      )}

      {tab !== 'shift-wfh-history' && (
        <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
            <label className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && (setPage(1), load(tab, 1))}
                placeholder="Search records"
                aria-label="Search records"
                className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-cyan-600"
              />
            </label>
            <select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-700">
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="clarification_requested">Clarification requested</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <button type="button" onClick={() => { setPage(1); load(tab, 1); }} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Filter</button>
          </div>

          {loading ? (
            <div className="flex min-h-56 items-center justify-center text-cyan-700" aria-label="Loading records"><Loader2 className="animate-spin" /></div>
          ) : records.length === 0 ? (
            <div className="flex min-h-56 flex-col items-center justify-center px-4 text-center">
              <FileText size={32} className="text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-700">No records found</p>
              <p className="mt-1 max-w-md text-xs text-slate-500">No authorized data was returned. This view does not substitute sample records.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Details</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Current approver</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.map((record, index) => {
                    const id = recordId(record);
                    const recordKind = isWfhRecords ? 'wfh'
                      : tab === 'shift-assignments' || tab === 'shift-dashboard' ? 'assignment'
                        : tab === 'shift-change-requests' ? 'shift-change'
                          : tab === 'wfh-policies' ? 'policy' : 'shift';
                    const requestStatus = recordStatus(record);
                    const teamLeadMayApprove = isTeamLead && canActOnPending(record) && isCurrentApprover(record, 'team_leader');
                    const hrMayApprove = canManage && canActOnPending(record) && isCurrentApprover(record, 'hr');
                    const approvalAllowed = ['wfh-dashboard', 'wfh-requests'].includes(tab) && (teamLeadMayApprove || hrMayApprove);
                    const shiftChangeApprovalAllowed = tab === 'shift-change-requests' &&
                      canActOnPending(record) &&
                      (canManage || (isTeamLead && isCurrentApprover(record, 'team_leader')));
                    const date = record.effectiveFrom || record.startDate || record.requestedDate || record.date || record.createdAt;
                    const detail = record.reason || record.assignmentReason || record.description ||
                      record.shiftName || record.workLocation || record.department ||
                      (record.maximumWfhDays != null ? `Maximum ${record.maximumWfhDays} WFH days` : '-');
                    const currentApprover = approverLabel(record, userRole);

                    return (
                      <tr key={id || `${tab}-${index}`} className="align-top hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          {recordName(record)}
                          {record.duration && <span className="mt-1 block text-xs font-normal text-slate-500">{record.duration}</span>}
                        </td>
                        <td className="max-w-sm px-4 py-3 text-slate-600">
                          <span className="line-clamp-2">{detail}</span>
                          {record.shift?.name && <span className="mt-1 block text-xs">Shift: {record.shift.name}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(date)}</td>
                        <td className="px-4 py-3"><span className={`inline-flex rounded-full border px-2 py-1 text-xs font-semibold ${statusClass(requestStatus)}`}>{requestStatus.replaceAll('_', ' ')}</span></td>
                        <td className="px-4 py-3 text-xs text-slate-600">{currentApprover || record.currentApprovalStage || '-'}</td>
                        <td className="min-w-52 px-4 py-3">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {id && (
                              <button type="button" onClick={() => showDetail(record, recordKind)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                                Details
                              </button>
                            )}
                            {tab === 'shift-master' && canManage && (
                              <>
                                <button type="button" onClick={() => openForm('shift', record)} className="rounded-md border border-cyan-200 px-2 py-1 text-xs font-semibold text-cyan-800"><Pencil size={12} className="inline" /> Edit</button>
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => runAction(
                                    `Shift ${requestStatus === 'active' ? 'deactivated' : 'activated'}.`,
                                    () => shiftApi.setStatus(id, requestStatus === 'active' ? 'inactive' : 'active')
                                  )}
                                  className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 disabled:opacity-50"
                                >
                                  {requestStatus === 'active' ? 'Deactivate' : 'Activate'}
                                </button>
                                <button type="button" onClick={() => showShiftHistory(record)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700"><History size={12} className="inline" /> History</button>
                              </>
                            )}
                            {tab === 'shift-rotations' && canManage && (
                              <>
                                <button type="button" onClick={() => openForm('rotation', record)} className="rounded-md border border-cyan-200 px-2 py-1 text-xs font-semibold text-cyan-800">Edit</button>
                                <button type="button" onClick={() => previewRotation(record)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700">Preview</button>
                                <button type="button" onClick={() => assignRotation(record)} className="rounded-md border border-emerald-200 px-2 py-1 text-xs font-semibold text-emerald-700">Assign</button>
                              </>
                            )}
                            {tab === 'shift-assignments' && canManage && !showAssignmentHistory && (
                              <button type="button" onClick={() => openForm('assignment', record)} className="rounded-md border border-cyan-200 px-2 py-1 text-xs font-semibold text-cyan-800">
                                <Pencil size={12} className="inline" /> Edit
                              </button>
                            )}
                            {tab === 'wfh-policies' && canManage && (
                              <>
                                <button type="button" onClick={() => openForm('policy', record)} className="rounded-md border border-cyan-200 px-2 py-1 text-xs font-semibold text-cyan-800">Edit</button>
                                <button type="button" onClick={() => changePolicyStatus(record)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700">{requestStatus === 'active' ? 'Deactivate' : 'Activate'}</button>
                                <button type="button" onClick={() => openPolicyDetail(record)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700">Policy details</button>
                              </>
                            )}
                            {approvalAllowed && (
                              <>
                                <button type="button" onClick={() => openAction(record, 'approve', 'wfh')} className="rounded-md border border-emerald-200 px-2 py-1 text-xs font-semibold text-emerald-700">Approve</button>
                                <button type="button" onClick={() => openAction(record, 'reject', 'wfh')} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">Reject</button>
                                <button type="button" onClick={() => openAction(record, 'clarification', 'wfh')} className="rounded-md border border-amber-200 px-2 py-1 text-xs font-semibold text-amber-800">Clarification</button>
                              </>
                            )}
                            {shiftChangeApprovalAllowed && (
                              <>
                                <button type="button" onClick={() => openAction(record, 'approve', 'shift-change')} className="rounded-md border border-emerald-200 px-2 py-1 text-xs font-semibold text-emerald-700">Approve</button>
                                <button type="button" onClick={() => openAction(record, 'reject', 'shift-change')} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">Reject</button>
                              </>
                            )}
                            {isEmployee && tab === 'wfh-requests' && ['pending', 'clarification_requested'].includes(requestStatus) && (
                              <button type="button" onClick={() => openAction(record, 'withdraw', 'wfh')} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">Withdraw</button>
                            )}
                            {isEmployee && tab === 'wfh-requests' && requestStatus === 'approved' && (
                              <button type="button" onClick={() => openAction(record, 'cancel', 'wfh')} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">Cancel</button>
                            )}
                            {canManage && tab === 'wfh-requests' && requestStatus === 'approved' && (
                              <button type="button" onClick={() => openAction(record, 'cancel', 'wfh')} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">Cancel</button>
                            )}
                            {isEmployee && tab === 'shift-change-requests' && requestStatus === 'pending' && (
                              <button type="button" onClick={() => openAction(record, 'cancel', 'shift-change')} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">Cancel</button>
                            )}
                            {tab === 'shift-wfh-exceptions' && (canManage || isTeamLead) && requestStatus !== 'resolved' && (
                              <button type="button" onClick={() => openAction(record, 'resolve', 'exception')} className="rounded-md border border-emerald-200 px-2 py-1 text-xs font-semibold text-emerald-700">Resolve</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
            <span>{pagination?.total != null ? `${pagination.total} records` : `Page ${page}`}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1 || loading || pagination?.hasPreviousPage === false} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-md border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40">Previous</button>
              <button type="button" disabled={loading || pagination?.hasNextPage === false || (pagination?.totalPages != null && page >= pagination.totalPages) || (pagination == null && records.length < PAGE_SIZE)} onClick={() => setPage((value) => value + 1)} className="rounded-md border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40">Next</button>
            </div>
          </div>
        </section>
      )}

      {tab === 'shift-wfh-history' && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          {loading ? <div className="flex min-h-48 items-center justify-center"><Loader2 className="animate-spin text-cyan-700" /></div>
            : records.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No history records found.</p>
              : <div className="divide-y divide-slate-100">{records.map((record, index) => (
                <article key={recordId(record) || index} className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div><p className="font-semibold text-slate-800">{record.action || record.event || recordName(record)}</p><p className="mt-1 text-sm text-slate-600">{record.description || record.reason || record.entityType || '-'}</p></div>
                  <p className="text-xs text-slate-500">{formatDateTime(record.createdAt || record.timestamp)}</p>
                </article>
              ))}</div>}
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
            <span>{pagination?.total != null ? `${pagination.total} records` : `Page ${page}`}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-md border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40">Previous</button>
              <button type="button" disabled={loading || pagination?.hasNextPage === false || (pagination?.totalPages != null && page >= pagination.totalPages) || (pagination == null && records.length < PAGE_SIZE)} onClick={() => setPage((value) => value + 1)} className="rounded-md border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40">Next</button>
            </div>
          </div>
        </section>
      )}

      {formMode && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4" role="presentation">
          <section className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="shift-wfh-form-title">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 id="shift-wfh-form-title" className="font-bold text-slate-900">
                {formMode === 'shift' ? `${editingRecord ? 'Edit' : 'Create'} shift`
                  : formMode === 'wfh' ? 'Apply for WFH'
                    : formMode === 'change' ? 'Request a shift change'
                      : formMode === 'assignment' ? 'Assign shift'
                        : formMode === 'rotation' ? `${editingRecord ? 'Edit' : 'Create'} rotation`
                          : 'WFH policy'}
              </h2>
              <button type="button" aria-label="Close dialog" onClick={() => setFormMode('')} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </div>

            {formMode === 'shift' && (
              <form onSubmit={submitShift} className="grid gap-4 p-5 sm:grid-cols-2">
                <label className={labelClass}>Shift name<input required value={shiftForm.name} onChange={(event) => setShiftForm({ ...shiftForm, name: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Shift code<input required value={shiftForm.code} onChange={(event) => setShiftForm({ ...shiftForm, code: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Shift type<select value={shiftForm.shiftType} onChange={(event) => setShiftForm({ ...shiftForm, shiftType: event.target.value })} className={fieldClass}>{SHIFT_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                <label className={labelClass}>Timezone<input value={TIME_ZONE} readOnly className={`${fieldClass} bg-slate-50`} /></label>
                <label className={labelClass}>Start time<input required type="time" value={shiftForm.startTime} onChange={(event) => setShiftForm({ ...shiftForm, startTime: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>End time<input required type="time" value={shiftForm.endTime} onChange={(event) => setShiftForm({ ...shiftForm, endTime: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Break duration (minutes)<input required min="0" type="number" value={shiftForm.breakDuration} onChange={(event) => setShiftForm({ ...shiftForm, breakDuration: Number(event.target.value) })} className={fieldClass} /></label>
                <label className={labelClass}>Working hours<input required min="0" step="0.25" type="number" value={shiftForm.workingHours} onChange={(event) => setShiftForm({ ...shiftForm, workingHours: Number(event.target.value) })} className={fieldClass} /></label>
                <label className={labelClass}>Minimum working hours<input required min="0" step="0.25" type="number" value={shiftForm.minimumWorkingHours} onChange={(event) => setShiftForm({ ...shiftForm, minimumWorkingHours: Number(event.target.value) })} className={fieldClass} /></label>
                <label className={labelClass}>Grace period (minutes)<input required min="0" type="number" value={shiftForm.gracePeriod} onChange={(event) => setShiftForm({ ...shiftForm, gracePeriod: Number(event.target.value) })} className={fieldClass} /></label>
                <label className={labelClass}>Effective from<input required type="date" value={shiftForm.effectiveFrom} onChange={(event) => setShiftForm({ ...shiftForm, effectiveFrom: event.target.value })} className={fieldClass} /></label>
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={Boolean(shiftForm.crossesMidnight)} onChange={(event) => setShiftForm({ ...shiftForm, crossesMidnight: event.target.checked })} /> Crosses midnight</label>
                <label className={`${labelClass} sm:col-span-2`}>Description<textarea value={shiftForm.description || ''} onChange={(event) => setShiftForm({ ...shiftForm, description: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" /></label>
                <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setFormMode('')} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={submitting} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Saving…' : 'Save shift'}</button></div>
              </form>
            )}

            {formMode === 'assignment' && canManage && (
              <form onSubmit={submitAssignment} className="grid gap-4 p-5 sm:grid-cols-2">
                {!editingRecord && <label className={`${labelClass} sm:col-span-2`}>Employee user IDs (one or more, comma or line separated)<textarea required value={assignmentForm.employeeIds} onChange={(event) => setAssignmentForm({ ...assignmentForm, employeeIds: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" /></label>}
                <label className={labelClass}>Shift<select required value={assignmentForm.shiftId} onChange={(event) => setAssignmentForm({ ...assignmentForm, shiftId: event.target.value })} className={fieldClass}><option value="">Select shift</option>{shiftOptions.map((shift) => <option key={recordId(shift)} value={recordId(shift)}>{shift.name} ({shift.code})</option>)}</select></label>
                <label className={labelClass}>Assignment type<select value={assignmentForm.assignmentType} onChange={(event) => setAssignmentForm({ ...assignmentForm, assignmentType: event.target.value })} className={fieldClass}><option value="permanent">Permanent</option><option value="temporary">Temporary</option></select></label>
                <label className={labelClass}>Effective from<input required type="date" value={assignmentForm.effectiveFrom} onChange={(event) => setAssignmentForm({ ...assignmentForm, effectiveFrom: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Effective to {assignmentForm.assignmentType === 'temporary' ? '(required)' : '(optional)'}<input required={assignmentForm.assignmentType === 'temporary'} type="date" value={assignmentForm.effectiveTo} onChange={(event) => setAssignmentForm({ ...assignmentForm, effectiveTo: event.target.value })} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Assignment reason<input required value={assignmentForm.assignmentReason} onChange={(event) => setAssignmentForm({ ...assignmentForm, assignmentReason: event.target.value })} className={fieldClass} /></label>
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 sm:col-span-2">Bulk assignment requires confirmation before submission. Employee and team scope is enforced by the backend.</p>
                <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setFormMode('')} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={submitting} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Assign shift</button></div>
              </form>
            )}

            {formMode === 'rotation' && canManage && (
              <form onSubmit={submitRotation} className="grid gap-4 p-5 sm:grid-cols-2">
                <label className={labelClass}>Rotation name<input required value={rotationForm.name} onChange={(event) => setRotationForm({ ...rotationForm, name: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Rotation length (days)<input required type="number" min="1" value={rotationForm.rotationDays} onChange={(event) => setRotationForm({ ...rotationForm, rotationDays: Number(event.target.value) })} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Shift sequence<select multiple value={parseListInput(rotationForm.shiftIds)} onChange={(event) => setRotationForm({ ...rotationForm, shiftIds: Array.from(event.target.selectedOptions).map((option) => option.value).join(', ') })} className="mt-1 min-h-24 w-full rounded-lg border border-slate-200 p-2 text-sm">{shiftOptions.map((shift) => <option key={recordId(shift)} value={recordId(shift)}>{shift.name} ({shift.code})</option>)}</select></label>
                <label className={`${labelClass} sm:col-span-2`}>Employee user IDs (comma or line separated)<textarea value={rotationForm.employeeIds} onChange={(event) => setRotationForm({ ...rotationForm, employeeIds: event.target.value })} className="mt-1 min-h-16 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" /></label>
                <label className={labelClass}>Effective from<input required type="date" value={rotationForm.effectiveFrom} onChange={(event) => setRotationForm({ ...rotationForm, effectiveFrom: event.target.value })} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Description<textarea value={rotationForm.description || ''} onChange={(event) => setRotationForm({ ...rotationForm, description: event.target.value })} className="mt-1 min-h-16 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" /></label>
                <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setFormMode('')} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={submitting} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save rotation</button></div>
              </form>
            )}

            {formMode === 'wfh' && (
              <form onSubmit={submitWfh} className="grid gap-4 p-5 sm:grid-cols-2">
                <label className={labelClass}>Start date<input required type="date" value={wfhForm.startDate} onChange={(event) => setWfhForm({ ...wfhForm, startDate: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>End date<input required type="date" value={wfhForm.endDate} onChange={(event) => setWfhForm({ ...wfhForm, endDate: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Duration<select value={wfhForm.duration} onChange={(event) => setWfhForm({ ...wfhForm, duration: event.target.value })} className={fieldClass}>{WFH_DURATIONS.map((value) => <option key={value} value={value}>{value.replace('-', ' ')}</option>)}</select></label>
                <label className={labelClass}>Work location<input required value={wfhForm.workLocation} onChange={(event) => setWfhForm({ ...wfhForm, workLocation: event.target.value })} className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Reason<textarea required value={wfhForm.reason} onChange={(event) => setWfhForm({ ...wfhForm, reason: event.target.value })} className="mt-1 min-h-24 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" /></label>
                <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setFormMode('')} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={submitting} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Submit request</button></div>
              </form>
            )}

            {formMode === 'change' && isEmployee && (
              <form onSubmit={submitChange} className="grid gap-4 p-5">
                <label className={labelClass}>Requested shift<select required value={changeForm.requestedShiftId} onChange={(event) => setChangeForm({ ...changeForm, requestedShiftId: event.target.value })} className={fieldClass}><option value="">Select shift</option>{shiftOptions.map((shift) => <option key={recordId(shift)} value={recordId(shift)}>{shift.name} ({shift.code})</option>)}</select></label>
                <label className={labelClass}>Requested effective date<input required type="date" value={changeForm.requestedDate} onChange={(event) => setChangeForm({ ...changeForm, requestedDate: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Reason<textarea required value={changeForm.reason} onChange={(event) => setChangeForm({ ...changeForm, reason: event.target.value })} className="mt-1 min-h-24 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" /></label>
                <div className="flex justify-end gap-2"><button type="button" onClick={() => setFormMode('')} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={submitting} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Submit request</button></div>
              </form>
            )}

            {formMode === 'policy' && canManage && (
              <form onSubmit={submitPolicy} className="grid gap-4 p-5">
                <label className={labelClass}>Policy name<input required value={policyForm.name} onChange={(event) => setPolicyForm({ ...policyForm, name: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Description<textarea value={policyForm.description} onChange={(event) => setPolicyForm({ ...policyForm, description: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" /></label>
                <label className={labelClass}>Eligible departments (comma separated)<input value={Array.isArray(policyForm.eligibleDepartments) ? policyForm.eligibleDepartments.join(', ') : policyForm.eligibleDepartments} onChange={(event) => setPolicyForm({ ...policyForm, eligibleDepartments: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Eligible designations (comma separated)<input value={Array.isArray(policyForm.eligibleDesignations) ? policyForm.eligibleDesignations.join(', ') : policyForm.eligibleDesignations} onChange={(event) => setPolicyForm({ ...policyForm, eligibleDesignations: event.target.value })} className={fieldClass} /></label>
                <label className={labelClass}>Maximum WFH days<input required min="0" type="number" value={policyForm.maximumWfhDays} onChange={(event) => setPolicyForm({ ...policyForm, maximumWfhDays: Number(event.target.value) })} className={fieldClass} /></label>
                <label className={labelClass}>Effective from<input required type="date" value={policyForm.effectiveDate} onChange={(event) => setPolicyForm({ ...policyForm, effectiveDate: event.target.value })} className={fieldClass} /></label>
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={Boolean(policyForm.attachmentRequired)} onChange={(event) => setPolicyForm({ ...policyForm, attachmentRequired: event.target.checked })} /> Attachment required</label>
                <div className="flex justify-end gap-2"><button type="button" onClick={() => setFormMode('')} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={submitting} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save policy</button></div>
              </form>
            )}
          </section>
        </div>
      )}

      {actionDialog && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/50 p-4">
          <section className="w-full max-w-lg rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="action-dialog-title">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 id="action-dialog-title" className="font-bold capitalize text-slate-900">{actionDialog.action.replace('-', ' ')} request</h2>
              <button type="button" aria-label="Close dialog" onClick={() => setActionDialog(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-sm text-slate-600">{recordName(actionDialog.record)} · {recordStatus(actionDialog.record).replaceAll('_', ' ')}</p>
              <label className={labelClass}>
                {['reject', 'cancel', 'clarification', 'resolve'].includes(actionDialog.action) ? 'Reason (required)' : 'Reason'}
                <textarea
                  autoFocus
                  required={['reject', 'cancel', 'clarification', 'resolve'].includes(actionDialog.action)}
                  value={actionReason}
                  onChange={(event) => setActionReason(event.target.value)}
                  className="mt-1 min-h-24 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setActionDialog(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Keep request</button>
                <button type="button" onClick={submitAction} disabled={submitting || (['reject', 'cancel', 'clarification', 'resolve'].includes(actionDialog.action) && !actionReason.trim())} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Saving…' : 'Confirm'}</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {detailRecord && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/50 p-4">
          <section className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="record-detail-title">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 id="record-detail-title" className="font-bold text-slate-900">{detailRecord._detailKind === 'history' ? `${detailRecord.name} history` : 'Request details'}</h2>
              <button type="button" aria-label="Close details" onClick={() => setDetailRecord(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <div className="space-y-4 p-5">
              {detailRecord._detailKind === 'history' || detailRecord._detailKind === 'rotation-preview' ? (
                <pre className="max-h-[60vh] overflow-auto rounded-lg bg-slate-50 p-4 text-xs text-slate-700">{JSON.stringify(detailRecord.history || detailRecord.preview || detailRecord, null, 2)}</pre>
              ) : detailRecord._detailKind === 'policy' ? (
                <div className="space-y-2 text-sm text-slate-700">
                  <p><strong>{detailRecord.name || 'WFH policy'}</strong></p>
                  <p>{detailRecord.description || 'No description provided.'}</p>
                  <p>Maximum WFH days: {detailRecord.maximumWfhDays ?? '-'}</p>
                  <p>Eligible departments: {detailRecord.eligibleDepartments?.join(', ') || 'All departments'}</p>
                  <p>Eligible designations: {detailRecord.eligibleDesignations?.join(', ') || 'All designations'}</p>
                  <p>Effective from: {formatDate(detailRecord.effectiveFrom || detailRecord.effectiveDate)}</p>
                </div>
              ) : (
                <>
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div><dt className="text-xs text-slate-500">Status</dt><dd className="mt-1 font-semibold capitalize">{recordStatus(detailRecord).replaceAll('_', ' ')}</dd></div>
                    <div><dt className="text-xs text-slate-500">Current approver</dt><dd className="mt-1 font-semibold">{approverLabel(detailRecord, userRole)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Start date</dt><dd className="mt-1">{formatDate(detailRecord.startDate || detailRecord.effectiveFrom)}</dd></div>
                    <div><dt className="text-xs text-slate-500">End date</dt><dd className="mt-1">{formatDate(detailRecord.endDate || detailRecord.effectiveTo)}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Reason</dt><dd className="mt-1 whitespace-pre-wrap">{detailRecord.reason || detailRecord.description || '-'}</dd></div>
                  </dl>
                  <div>
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-800"><History size={16} /> Approval history</h3>
                    {Array.isArray(detailRecord.approvalHistory || detailRecord.approvals) && (detailRecord.approvalHistory || detailRecord.approvals).length ? (
                      <ol className="space-y-2">
                        {(detailRecord.approvalHistory || detailRecord.approvals).map((entry, index) => (
                          <li key={entry.id || entry._id || index} className="rounded-lg border border-slate-200 p-3 text-sm">
                            <div className="flex flex-wrap justify-between gap-2"><strong>{entry.approverName || entry.approver?.name || entry.role || entry.stage || 'Approver'}</strong><span className="capitalize text-slate-600">{entry.status || entry.action || '-'}</span></div>
                            <p className="mt-1 text-slate-600">{entry.reason || entry.remarks || '-'}</p>
                            <p className="mt-1 text-xs text-slate-500">{formatDateTime(entry.actionAt || entry.createdAt)}</p>
                          </li>
                        ))}
                      </ol>
                    ) : <p className="text-sm text-slate-500">No approval history is available yet.</p>}
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
