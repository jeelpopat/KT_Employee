import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertCircle, BarChart3, CalendarDays, ClipboardCheck, Download,
  Clock3, FileCheck2, History, Loader2, Plus, RefreshCw, Search, Send,
  ShieldCheck, Users, X
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { appraisalApi, buildAppraisalReviewPayload, getAppraisalActivationDetails, getAppraisalErrorMessage, getAppraisalFieldErrors, normalizeAppraisalCollection, normalizeAppraisalReadiness, unwrapAppraisalResponse } from '../../services/appraisalService.js';
import {
  APPRAISAL_CYCLE_FIELDS,
  isAppraisalDeadlineExpired,
  validateAppraisalCycle,
} from '../../utils/appraisalCycleValidation.js';
import {
  findAppraisalAssignment,
  findAppraisalReviewer,
  getAppraisalEmployeeId,
  getAppraisalReviewerId,
  getReviewerAssignmentEmployeeId,
  getReviewerAssignmentReviewerId,
} from '../../utils/appraisalReviewerAssignments.js';
import {
  buildSelfAssessmentPayload,
  getSelfAssessmentRecordId,
  getSelfAssessmentFormValues,
  isEditableSelfAssessment,
  normalizeCriteriaRatings,
} from '../../utils/appraisalSelfAssessment.js';
import { showToast } from '../common/Toast.jsx';

const criteria = [
  ['Work Quality', 20], ['Productivity', 20], ['Technical / Role Skills', 15],
  ['Communication', 10], ['Teamwork', 10], ['Problem Solving', 10],
  ['Punctuality & Discipline', 10], ['Learning & Growth', 5],
];
const cycleDeadlines = [
  ['Self-assessment', ['selfAssessmentDeadline']],
  ['Team Lead review', ['teamLeadReviewDeadline', 'teamLeadDeadline']],
  ['HR review', ['hrReviewDeadline', 'hrDeadline']],
  ['Admin approval', ['adminApprovalDeadline', 'adminDeadline']],
  ['Publication', ['publicationDeadline']],
];

const asArray = (value) => {
  return normalizeAppraisalCollection(value).items;
};

const getName = (value, fallback = '-') => {
  if (typeof value === 'string') return value;
  return value?.name || value?.fullName || value?.employeeName || value?.designation || fallback;
};

const getId = (value) => value?.id || value?._id || '';
const getReferenceId = (value) => typeof value === 'object' && value !== null
  ? getId(value)
  : String(value || '');
const getUserIds = (user) => new Set([
  user?._id, user?.id, user?.userId, user?.employeeId, user?.employeeID,
  user?.employee?._id, user?.employee?.id, user?.employee?.userId,
  user?.employee?.employeeId, user?.employee?.employeeID,
].map((value) => value && typeof value === 'object' ? value._id || value.id || value.employeeId : value).filter(Boolean).map(String));
const recordBelongsToUser = (record, userIds) => {
  if (record?.isSelf === true) return true;
  const employee = record?.employee || record?.employeeId;
  const ownerIds = [
    typeof employee === 'string' || typeof employee === 'number' ? employee : undefined,
    employee?._id, employee?.id, employee?.userId,
    record?.employeeId, record?.userId, record?.user?._id, record?.user?.id,
  ].filter((value) => typeof value === 'string' || typeof value === 'number').map(String);
  return ownerIds.some((id) => userIds.has(id));
};
const countValue = (...values) => {
  const value = values.find((candidate) => candidate !== undefined && candidate !== null && candidate !== '');
  const count = Number(value);
  return Number.isFinite(count) ? count : 0;
};
const getCycleReadiness = (cycle) => normalizeAppraisalReadiness(cycle);
const readinessCanActivate = (readiness) => {
  if (readiness?.ready !== true || readiness.errors?.length) return false;
  const counts = [
    readiness.eligibleEmployees,
    readiness.validReviewerAssignments,
    readiness.missingReviewerAssignments,
    readiness.invalidReviewerAssignments,
  ];
  return counts.every((value) => Number.isFinite(value))
    && readiness.eligibleEmployees > 0
    && readiness.missingReviewerAssignments === 0
    && readiness.invalidReviewerAssignments === 0
    && readiness.validReviewerAssignments === readiness.eligibleEmployees;
};
const progressValue = (row) => {
  const progress = Number(row?.progress ?? row?.completionPercentage);
  if (Number.isFinite(progress) && (row?.progress !== undefined || row?.completionPercentage !== undefined)) return Math.max(0, Math.min(100, progress));
  const total = countValue(row?.total, row?.totalRecords, row?.eligibleEmployees, row?.eligible);
  if (!total) return null;
  const completed = countValue(row?.completed, row?.completedCount, row?.published);
  return Math.round((completed / total) * 100);
};
const isPublished = (record) => String(record?.status || '').toLowerCase() === 'published';
const hasExplicitPermission = (record, permission) => {
  const allowed = record?.allowedActions ?? record?.permissions?.allowedActions;
  const values = Array.isArray(allowed)
    ? allowed.map((item) => typeof item === 'string' ? item : item?.action || item?.name || item?.key)
    : allowed && typeof allowed === 'object'
      ? Object.entries(allowed).filter(([, enabled]) => enabled === true).map(([name]) => name)
      : [];
  return values.some((value) => normalizedAction(value) === permission);
};
const canSeeUnpublishedScore = (record, role) =>
  ['admin', 'hr'].includes(role) && (hasExplicitPermission(record, 'view_unpublished_score') || record.canViewUnpublishedScore === true);
const formatDate = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
};
const formatTimestamp = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

export const AppraisalView = ({ initialTab }) => {
  const { userRole, user } = useApp();
  const { search: locationSearch } = useLocation();
  const [tab] = useState(initialTab || 'dashboard');
  const [loading, setLoading] = useState(false);
  const [loadedTabs, setLoadedTabs] = useState(() => new Set());
  const [error, setError] = useState('');
  const [dashboard, setDashboard] = useState({});
  const [cycles, setCycles] = useState([]);
  const [records, setRecords] = useState([]);
  const [selectedSelfAssessmentId, setSelectedSelfAssessmentId] = useState('');
  const [selfAssessmentRecord, setSelfAssessmentRecord] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyFilters, setHistoryFilters] = useState({ cycleId: '', status: '', from: '', to: '' });
  const [historyDraftFilters, setHistoryDraftFilters] = useState(historyFilters);
  const [historyFilterError, setHistoryFilterError] = useState('');
  const [reports, setReports] = useState({});
  const [auditRecords, setAuditRecords] = useState([]);
  const [auditFilters, setAuditFilters] = useState({ actor: '', action: '', from: '', to: '' });
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [cycleStatusFilter, setCycleStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({});
  const [showCycleForm, setShowCycleForm] = useState(false);
  const [cycleFormErrors, setCycleFormErrors] = useState({});
  const [activationFailure, setActivationFailure] = useState(null);
  const [cycleReadinessById, setCycleReadinessById] = useState({});
  const [readinessLoadingCycleId, setReadinessLoadingCycleId] = useState('');
  const [activatingCycleId, setActivatingCycleId] = useState('');
  const [activationConfirmation, setActivationConfirmation] = useState(null);
  const [reviewerIssuesFocus, setReviewerIssuesFocus] = useState(false);
  const [cycleConfigurationError, setCycleConfigurationError] = useState('');
  const [cycleLoadError, setCycleLoadError] = useState('');
  const [editingCycle, setEditingCycle] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [cycleForm, setCycleForm] = useState({
    name: '', description: '', frequency: 'Yearly', startDate: '', endDate: '',
    selfAssessmentDeadline: '', teamLeadDeadline: '', hrDeadline: '',
    adminDeadline: '', publicationDeadline: '',
  });
  const [selectedCycle, setSelectedCycle] = useState(null);
  const requestRef = useRef({ controller: null, id: 0 });
  const activationInFlightRef = useRef(false);
  const userIdentity = user?._id || user?.id || user?.userId || user?.employeeId || '';
  const notificationRecordId = new URLSearchParams(locationSearch).get('recordId') || '';

  const isAdmin = userRole === 'admin';
  const isHr = userRole === 'hr';
  const isTeamLead = userRole === 'team_leader';
  const isEmployee = userRole === 'employee';

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setDebouncedSearch(search.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = async (target = tab, options = {}) => {
    if (options.signal === undefined) requestRef.current.controller?.abort();
    const controller = options.signal ? null : new AbortController();
    const signal = options.signal || controller.signal;
    const requestId = requestRef.current.id + 1;
    requestRef.current = { controller, id: requestId };
    setLoading(true);
    setError('');
    if (target === 'cycles') setCycleLoadError('');
    const roleTabs = {
      admin: ['dashboard', 'cycles', 'records', 'final', 'increments', 'history', 'reports', 'audit'],
      hr: ['dashboard', 'cycles', 'records', 'hr-review', 'increments', 'history', 'reports', 'audit'],
      team_leader: ['dashboard', 'records', 'pending', 'history', 'self'],
      employee: ['dashboard', 'self', 'history'],
    };
    if (!roleTabs[userRole]?.includes(target)) {
      setLoading(false);
      const message = 'You do not have access to this appraisal section.';
      if (target === 'cycles') setCycleLoadError('Your authenticated role is not permitted to view appraisal cycles.');
      else setError(message);
      setLoadedTabs((previous) => new Set(previous).add(target));
      return;
    }
    try {
      if (target === 'dashboard') {
        const [nextDashboard, ownRecords] = await Promise.all([
          appraisalApi.dashboard({ signal }),
          isEmployee ? appraisalApi.listRecords({ page: 1, limit: 50 }, { signal }) : Promise.resolve(null),
        ]);
        if (requestRef.current.id !== requestId) return;
        setDashboard(nextDashboard);
        if (isEmployee) {
          const userIds = getUserIds(user);
          setRecords(asArray(ownRecords).filter((record) => recordBelongsToUser(record, userIds)));
        }
      }
      if (target === 'cycles') {
        const result = await appraisalApi.listCycles({
          page, limit: 20, search: debouncedSearch || undefined,
          status: cycleStatusFilter || undefined,
        }, { signal });
        if (requestRef.current.id !== requestId) return;
        setCycles(asArray(result));
        setPagination(normalizeAppraisalCollection(result).pagination);
      }
      if (target === 'self') {
        const result = await appraisalApi.listRecords({
          page, limit: 50, search: debouncedSearch || undefined,
          mine: isTeamLead ? true : undefined,
        }, { signal });
        if (requestRef.current.id !== requestId) return;
        const receivedRecords = asArray(result);
        const currentIds = getUserIds(user);
        const nextRecords = isTeamLead || isEmployee
          ? receivedRecords.filter((record) => recordBelongsToUser(record, currentIds))
          : receivedRecords;
        const selected = nextRecords.find((record) => getId(record) === selectedSelfAssessmentId)
          || nextRecords.find((record) => getId(record) && isEditableSelfAssessment(record))
          || nextRecords.find((record) => getId(record) && isEmployee && String(record.status || '').toLowerCase() === 'published')
          || nextRecords.find((record) => getId(record));
        const selectedId = getId(selected);
        setRecords(nextRecords);
        setPagination(normalizeAppraisalCollection(result).pagination);
        setSelectedSelfAssessmentId(selectedId);
        const detail = selectedId ? await appraisalApi.getRecord(selectedId, { signal }) : selected || null;
        if (requestRef.current.id !== requestId) return;
        setSelfAssessmentRecord(detail);
      }
      if (target === 'records' || target === 'pending' || target === 'hr-review' || target === 'final' || target === 'increments') {
        const result = await appraisalApi.listRecords({ page, limit: 20, search: debouncedSearch || undefined }, { signal });
        if (requestRef.current.id !== requestId) return;
        setRecords(asArray(result));
        setPagination(normalizeAppraisalCollection(result).pagination);
      }
      if (target === 'history') {
        const employeeValue = user?.employeeId || user?.employee?._id || user?.employee?.id;
        const employeeId = employeeValue && typeof employeeValue === 'object'
          ? employeeValue._id || employeeValue.id
          : employeeValue;
        const result = isEmployee && employeeId
          ? await appraisalApi.history(employeeId, {
            page, limit: 20, search: debouncedSearch || undefined,
            cycleId: historyFilters.cycleId || undefined, status: 'Published',
            startDate: historyFilters.from ? `${historyFilters.from}T00:00:00.000Z` : undefined,
            endDate: historyFilters.to ? `${historyFilters.to}T23:59:59.999Z` : undefined,
          }, { signal })
          : await appraisalApi.listRecords({
            page, limit: 20, status: isEmployee ? 'Published' : (historyFilters.status || undefined),
            cycleId: historyFilters.cycleId || undefined,
            startDate: historyFilters.from ? `${historyFilters.from}T00:00:00.000Z` : undefined,
            endDate: historyFilters.to ? `${historyFilters.to}T23:59:59.999Z` : undefined,
            search: debouncedSearch || undefined,
          }, { signal });
        if (requestRef.current.id !== requestId) return;
        const rows = asArray(result).filter((record) => {
          if (isEmployee && (!recordBelongsToUser(record, getUserIds(user)) || !isPublished(record))) return false;
          if (historyFilters.status && String(record.status || '').toLowerCase() !== historyFilters.status.toLowerCase()) return false;
          const cycleId = getId(record.cycle || record.appraisalCycle) || String(record.cycleId || '');
          if (historyFilters.cycleId && !cycleId.toLowerCase().includes(historyFilters.cycleId.toLowerCase())) return false;
          const recordDate = new Date(record.publishedAt || record.completedAt || record.updatedAt || record.createdAt || 0);
          if (historyFilters.from && recordDate < new Date(`${historyFilters.from}T00:00:00.000Z`)) return false;
          if (historyFilters.to && recordDate > new Date(`${historyFilters.to}T23:59:59.999Z`)) return false;
          return true;
        });
        setHistory(rows);
        setPagination(normalizeAppraisalCollection(result).pagination);
      }
      if (target === 'reports') {
        const result = await appraisalApi.reports({ page, limit: 20 }, { signal });
        if (requestRef.current.id !== requestId) return;
        setReports(result);
      }
      if (target === 'audit') {
        const result = await appraisalApi.audit({
          page, limit: 20,
          actorId: auditFilters.actor || undefined,
          action: auditFilters.action || undefined,
          from: auditFilters.from ? `${auditFilters.from}T00:00:00.000Z` : undefined,
          to: auditFilters.to ? `${auditFilters.to}T23:59:59.999Z` : undefined,
        }, { signal });
        if (requestRef.current.id !== requestId) return;
        setAuditRecords(asArray(result));
        setPagination(normalizeAppraisalCollection(result).pagination);
      }
    } catch (requestError) {
      if (requestError?.name === 'AbortError' || requestError?.code === 'ERR_CANCELED') return;
      if (requestRef.current.id !== requestId) return;
      const message = getAppraisalErrorMessage(requestError);
      if (target === 'cycles') {
        setCycleLoadError(requestError?.response?.status === 403
          ? 'Your account is not authorized to view appraisal cycles in this scope. Ask an administrator to verify your cycle access.'
          : message);
      } else {
        setError(message);
      }
    } finally {
      if (requestRef.current.id === requestId) {
        setLoading(false);
        setLoadedTabs((previous) => new Set(previous).add(target));
      }
    }
  };

  useEffect(() => {
    load(tab);
    return () => requestRef.current.controller?.abort();
  }, [tab, page, debouncedSearch, userRole, userIdentity, auditFilters, historyFilters, cycleStatusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshDashboard = async () => {
    try {
      setDashboard(await appraisalApi.dashboard());
    } catch (requestError) {
      setError(`Action saved, but dashboard refresh failed: ${getAppraisalErrorMessage(requestError)}`);
    }
  };

  useEffect(() => {
    const refreshVisibleData = () => {
      if (document.visibilityState === 'visible' && !loading) {
        load(tab, { silent: true });
        if (tab !== 'dashboard') refreshDashboard();
      }
    };
    const timer = window.setInterval(refreshVisibleData, 60000);
    window.addEventListener('focus', refreshVisibleData);
    window.addEventListener('online', refreshVisibleData);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshVisibleData);
      window.removeEventListener('online', refreshVisibleData);
    };
  }, [tab, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const runAction = async (message, action, options = {}) => {
    try {
      setLoading(true);
      setCycleConfigurationError('');
      try {
        await action();
      } catch (requestError) {
        options.onError?.(requestError);
        if (tab === 'cycles') {
          setCycleFormErrors((previous) => ({ ...previous, ...getAppraisalFieldErrors(requestError) }));
          if (!Object.keys(getAppraisalFieldErrors(requestError)).length) {
            setCycleConfigurationError(getAppraisalErrorMessage(requestError));
          }
        }
        if (requestError?.response?.status === 409 && selectedRecord && getId(selectedRecord)) {
          try {
            setSelectedRecord(await appraisalApi.getRecord(getId(selectedRecord)));
          } catch (refreshError) {
            console.error('Could not refresh conflicted appraisal record:', refreshError);
          }
        }
        const errorMessage = getAppraisalErrorMessage(requestError);
        showToast(errorMessage, 'error');
        if (tab !== 'cycles') setError(errorMessage);
        return false;
      }

      if (!options.suppressSuccessToast) showToast(message, 'success');
      await load(tab);
      if (tab !== 'dashboard') await refreshDashboard();
      if (selectedRecord && getId(selectedRecord)) {
        try {
          setSelectedRecord(await appraisalApi.getRecord(getId(selectedRecord)));
        } catch (refreshError) {
          setError(`Action saved, but the record could not be refreshed: ${getAppraisalErrorMessage(refreshError)}`);
        }
      }
      return true;
    } finally {
      setLoading(false);
    }
  };

  const submitCycle = async (event) => {
    event.preventDefault();
    setError('');
    const validationErrors = validateAppraisalCycle(cycleForm);
    setCycleFormErrors(validationErrors);
    if (Object.keys(validationErrors).length) {
      return;
    }
    const payload = {
      ...cycleForm,
      name: cycleForm.name.trim(),
      description: cycleForm.description.trim(),
      status: editingCycle ? undefined : 'Draft',
    };
    const saved = await runAction(
      editingCycle ? 'Appraisal cycle updated.' : 'Appraisal cycle saved as draft.',
      () => editingCycle
        ? appraisalApi.updateCycle(getId(editingCycle), payload)
        : appraisalApi.createCycle(payload)
    );
    const savedCycleId = getId(editingCycle);
    if (saved && savedCycleId) {
      setCycleReadinessById((previous) => {
        const next = { ...previous };
        delete next[savedCycleId];
        return next;
      });
      setCycles((previous) => previous.map((cycle) => getId(cycle) === savedCycleId
        ? { ...cycle, activationReadiness: undefined }
        : cycle));
      try {
        await refreshCycleReadiness(savedCycleId);
      } catch (requestError) {
        const message = `Cycle saved, but activation readiness could not be refreshed: ${getAppraisalErrorMessage(requestError)}`;
        setCycleConfigurationError(message);
        showToast(message, 'warning');
      }
    }
    if (saved) {
      setShowCycleForm(false);
      setEditingCycle(null);
      setCycleFormErrors({});
    }
  };

  const refreshCycleReadiness = async (cycleId) => {
    const response = await appraisalApi.getCycleReadiness(cycleId);
    const readiness = normalizeAppraisalReadiness(response);
    if (!readiness || typeof readiness.ready !== 'boolean') {
      throw new Error('The backend returned an incomplete appraisal readiness response.');
    }
    setCycleReadinessById((previous) => ({ ...previous, [cycleId]: readiness }));
    setCycles((previous) => previous.map((item) => getId(item) === cycleId
      ? { ...item, status: response.status || item.status, activationReadiness: readiness }
      : item));
    return { response, readiness };
  };

  const checkCycleReadiness = async (cycle) => {
    const cycleId = getId(cycle);
    if (!cycleId) {
      showToast('Cannot check readiness: cycle ID is missing.', 'error');
      return;
    }
    setReadinessLoadingCycleId(cycleId);
    setActivationFailure(null);
    try {
      const { response, readiness } = await refreshCycleReadiness(cycleId);
      if (!readinessCanActivate(readiness)) {
        const status = response.status || cycle.status || cycle.cycleStatus || '';
        const issueCount = Number(readiness.missingReviewerAssignments || 0)
          + Number(readiness.invalidReviewerAssignments || 0);
        const message = readiness.ready === false
          ? `${issueCount} employees require reviewer assignment corrections before activation.`
          : 'The backend readiness response is incomplete. Activation remains blocked until all required readiness values are confirmed.';
        setActivationFailure({ cycleId, details: readiness, status, message });
        showToast(readiness.ready === false ? 'Cycle is not ready for activation.' : 'Readiness could not be confirmed.', 'warning');
        return;
      }
      setActivationConfirmation({
        cycle: { ...cycle, ...response, activationReadiness: readiness },
        readiness,
      });
    } catch (requestError) {
      const message = getAppraisalErrorMessage(requestError);
      setActivationFailure({
        cycleId,
        details: normalizeAppraisalReadiness(getAppraisalActivationDetails(requestError)),
        status: cycle.status || cycle.cycleStatus || '',
        message,
      });
      showToast(message, 'error');
    } finally {
      setReadinessLoadingCycleId('');
    }
  };

  const activateAppraisalCycle = async () => {
    if (!activationConfirmation || activationInFlightRef.current) return;
    const { cycle } = activationConfirmation;
    const cycleId = getId(cycle);
    if (!cycleId) return;
    activationInFlightRef.current = true;
    setActivatingCycleId(cycleId);
    setReadinessLoadingCycleId(cycleId);
    setActivationFailure(null);
    let reconciliationMessage = '';
    try {
      const { readiness } = await refreshCycleReadiness(cycleId);
      if (!readinessCanActivate(readiness)) {
        setActivationConfirmation(null);
        const issueCount = Number(readiness.missingReviewerAssignments || 0)
          + Number(readiness.invalidReviewerAssignments || 0);
        const message = readiness.ready === false
          ? `${issueCount} employees require reviewer assignment corrections before activation.`
          : 'Current activation readiness is incomplete. Review the cycle configuration before retrying.';
        setActivationFailure({
          cycleId,
          details: readiness,
          status: cycle.status || cycle.cycleStatus || '',
          message,
        });
        showToast('Cycle is not ready for activation.', 'warning');
        return;
      }

      setActivationConfirmation(null);
      let activationResponse;
      try {
        activationResponse = await appraisalApi.activateCycle(cycleId);
      } catch (activationError) {
        if (!activationError?.response) {
          try {
            const refreshedCycle = await appraisalApi.getCycle(cycleId);
            const refreshedStatus = String(refreshedCycle.status || refreshedCycle.cycleStatus || '')
              .toLowerCase().replace(/[\s-]+/g, '_');
            if (['active', 'in_progress', 'ongoing'].includes(refreshedStatus)) {
              const recordResult = await appraisalApi.listRecords({ cycleId, page: 1, limit: 100 });
              const collection = normalizeAppraisalCollection(recordResult);
              const recordCount = Number(
                collection.pagination.total ?? collection.pagination.totalCount ?? collection.items.length
              );
              if (Number.isFinite(recordCount) && recordCount === readiness.eligibleEmployees) {
                setCycles((previous) => previous.map((item) => getId(item) === cycleId ? refreshedCycle : item));
                setSelectedCycle(refreshedCycle);
                setRecords(collection.items);
                setActivationFailure(null);
                showToast('Appraisal cycle activation was confirmed after reconnecting.', 'success');
                try {
                  setDashboard(await appraisalApi.dashboard());
                } catch (refreshError) {
                  setCycleConfigurationError(`Activation was confirmed, but the appraisal dashboard could not be refreshed: ${getAppraisalErrorMessage(refreshError)}`);
                }
                return;
              }
              reconciliationMessage = `The cycle currently reports Active, but only ${Number.isFinite(recordCount) ? recordCount : 0} of ${readiness.eligibleEmployees} required appraisal records were confirmed. Activation was not reported as successful.`;
            }
          } catch (reconciliationError) {
            reconciliationMessage = `Activation status could not be reconciled after the request timed out: ${getAppraisalErrorMessage(reconciliationError)}`;
          }
        }
        if (reconciliationMessage) {
          throw new Error(`${getAppraisalErrorMessage(activationError)} ${reconciliationMessage}`);
        }
        throw activationError;
      }

      const activationResult = unwrapAppraisalResponse(activationResponse);
      const failedRecords = Number(activationResult.failedRecords);
      const totalRecords = Number(activationResult.totalRecords);
      if (failedRecords !== 0 || !Number.isFinite(totalRecords) || totalRecords !== readiness.eligibleEmployees) {
        throw new Error('The backend did not confirm successful generation of appraisal records. The cycle status was not reported as successfully activated.');
      }

      const refreshedCycle = await appraisalApi.getCycle(cycleId);
      const refreshedStatus = String(refreshedCycle.status || refreshedCycle.cycleStatus || '')
        .toLowerCase().replace(/[\s-]+/g, '_');
      if (!['active', 'in_progress', 'ongoing'].includes(refreshedStatus)) {
        const status = refreshedCycle.status || refreshedCycle.cycleStatus || '';
        throw new Error(status
          ? `Activation was not confirmed: cycle status is "${status}".`
          : 'Activation was not confirmed because refreshed cycle details did not report an Active status.');
      }

      setCycles((previous) => previous.map((item) => getId(item) === cycleId ? refreshedCycle : item));
      setSelectedCycle(refreshedCycle);
      setActivationFailure(null);
      showToast('Appraisal cycle activated.', 'success');
      const [dashboardRefresh, recordsRefresh] = await Promise.allSettled([
        appraisalApi.dashboard(),
        appraisalApi.listRecords({ cycleId, page: 1, limit: 100 }),
      ]);
      const refreshErrors = [];
      if (dashboardRefresh.status === 'fulfilled') {
        setDashboard(dashboardRefresh.value);
      } else {
        refreshErrors.push(`dashboard: ${getAppraisalErrorMessage(dashboardRefresh.reason)}`);
      }
      if (recordsRefresh.status === 'fulfilled') {
        setRecords(normalizeAppraisalCollection(recordsRefresh.value).items);
      } else {
        refreshErrors.push(`appraisal records: ${getAppraisalErrorMessage(recordsRefresh.reason)}`);
      }
      if (tab === 'cycles') {
        try {
          const cycleResult = await appraisalApi.listCycles({
            page, limit: 20, search: debouncedSearch || undefined,
            status: cycleStatusFilter || undefined,
          });
          setCycles(asArray(cycleResult));
          setPagination(normalizeAppraisalCollection(cycleResult).pagination);
        } catch (refreshError) {
          refreshErrors.push(`cycle list: ${getAppraisalErrorMessage(refreshError)}`);
        }
      }
      if (refreshErrors.length > 0) {
        const message = `Activation was confirmed, but these views could not be refreshed: ${refreshErrors.join('; ')}`;
        if (tab === 'cycles') setCycleConfigurationError(message);
        else setError(message);
        showToast('Activation succeeded, but some appraisal data could not be refreshed.', 'warning');
      }
    } catch (requestError) {
      let message = reconciliationMessage || getAppraisalErrorMessage(requestError);
      let status = cycle.status || cycle.cycleStatus || '';
      try {
        const refreshedCycle = await appraisalApi.getCycle(cycleId);
        status = refreshedCycle.status || refreshedCycle.cycleStatus || '';
        setCycles((previous) => previous.map((item) => getId(item) === cycleId ? refreshedCycle : item));
        setSelectedCycle((previous) => getId(previous) === cycleId ? refreshedCycle : previous);
      } catch (refreshError) {
        message = `${message} Cycle status could not be refreshed: ${getAppraisalErrorMessage(refreshError)}`;
      }
      setActivationFailure({
        cycleId,
        details: normalizeAppraisalReadiness(getAppraisalActivationDetails(requestError)),
        status,
        message,
      });
      showToast(message, 'error');
    } finally {
      activationInFlightRef.current = false;
      setActivatingCycleId('');
      setReadinessLoadingCycleId('');
    }
  };

  const updateCycleStatus = async (cycle, action) => {
    const cycleId = getId(cycle);
    if (!cycleId) {
      showToast('Cannot update this cycle: cycle ID is missing.', 'error');
      return;
    }
    const actionLabel = action === 'close' ? 'close' : 'archive';
    if (!window.confirm(`Are you sure you want to ${actionLabel} "${getName(cycle, 'this cycle')}"?`)) return;
    const reason = window.prompt(`Enter a reason to ${actionLabel} this cycle.`);
    if (reason === null) return;
    if (reason.trim().length < 3) {
      showToast('Enter a reason with at least 3 characters.', 'error');
      return;
    }
    await runAction(
      `Appraisal cycle ${actionLabel}d.`,
      () => action === 'close'
        ? appraisalApi.closeCycle(cycleId, { reason: reason.trim() })
        : appraisalApi.archiveCycle(cycleId, { reason: reason.trim() })
    );
  };

  const removeDraftCycle = async (cycle) => {
    const cycleId = getId(cycle);
    if (!cycleId) {
      showToast('Cannot remove this cycle: cycle ID is missing.', 'error');
      return;
    }
    if (!window.confirm(`Remove the unused Draft cycle "${getName(cycle, 'this cycle')}"? Its audit history will be preserved.`)) return;
    const reason = window.prompt('Enter a reason to remove this unused Draft cycle.');
    if (reason === null) return;
    if (reason.trim().length < 3) {
      showToast('Enter a reason with at least 3 characters.', 'error');
      return;
    }
    await runAction(
      'Unused Draft appraisal cycle removed.',
      () => appraisalApi.deleteCycle(cycleId, { reason: reason.trim() })
    );
  };

  const handleCycleFormChange = (nextForm) => {
    setCycleForm(nextForm);
    if (Object.keys(cycleFormErrors).length) {
      setCycleFormErrors(validateAppraisalCycle(nextForm));
    }
  };

  const openCycleForm = () => {
    setError('');
    setCycleFormErrors({});
    setEditingCycle(null);
    setCycleForm({
      name: '', description: '', frequency: 'Yearly', startDate: '', endDate: '',
      selfAssessmentDeadline: '', teamLeadDeadline: '', hrDeadline: '',
      adminDeadline: '', publicationDeadline: '',
    });
    setShowCycleForm(true);
  };

  const editCycle = async (cycle) => {
    let detail = cycle;
    const id = getId(cycle);
    if (id) {
      try {
        detail = await appraisalApi.getCycle(id);
      } catch (requestError) {
        showToast(getAppraisalErrorMessage(requestError), 'error');
        return;
      }
    }
    const dateValue = (value) => value ? String(value).slice(0, 10) : '';
    setEditingCycle(detail);
    setCycleForm({
      name: detail.name || '',
      description: detail.description || '',
      frequency: detail.frequency || 'Yearly',
      startDate: dateValue(detail.startDate),
      endDate: dateValue(detail.endDate),
      selfAssessmentDeadline: dateValue(detail.selfAssessmentDeadline),
      teamLeadDeadline: dateValue(detail.teamLeadReviewDeadline || detail.teamLeadDeadline),
      hrDeadline: dateValue(detail.hrReviewDeadline || detail.hrDeadline),
      adminDeadline: dateValue(detail.adminApprovalDeadline || detail.adminDeadline),
      publicationDeadline: dateValue(detail.publicationDeadline),
    });
    setCycleFormErrors({});
    setShowCycleForm(true);
  };

  const openRecord = async (record) => {
    const id = getId(record);
    if (!id) {
      setSelectedRecord(record);
      return;
    }
    requestRef.current.controller?.abort();
    const controller = new AbortController();
    const requestId = requestRef.current.id + 1;
    requestRef.current = { controller, id: requestId };
    try {
      const detail = await appraisalApi.getRecord(id, { signal: controller.signal });
      if (requestRef.current.id === requestId) setSelectedRecord(detail);
    } catch (requestError) {
      if (requestError?.code === 'ERR_CANCELED') return;
      showToast(getAppraisalErrorMessage(requestError), 'error');
    }
  };

  useEffect(() => {
    if (!notificationRecordId) return undefined;
    let active = true;
    appraisalApi.getRecord(notificationRecordId)
      .then((detail) => {
        if (active) setSelectedRecord(detail);
      })
      .catch((requestError) => {
        if (active) showToast(getAppraisalErrorMessage(requestError), 'error');
      });
    return () => {
      active = false;
    };
  }, [notificationRecordId, userRole, userIdentity]);

  const openCycle = async (cycle) => {
    const id = getId(cycle);
    if (!id) {
      showToast('Cannot view this cycle: cycle ID is missing.', 'error');
      return;
    }
    requestRef.current.controller?.abort();
    const controller = new AbortController();
    const requestId = requestRef.current.id + 1;
    requestRef.current = { controller, id: requestId };
    try {
      const detail = await appraisalApi.getCycle(id, { signal: controller.signal });
      if (requestRef.current.id === requestId) setSelectedCycle(detail);
    } catch (requestError) {
      if (requestError?.code === 'ERR_CANCELED') return;
      showToast(getAppraisalErrorMessage(requestError), 'error');
    }
  };

  const submitStage = async (stage, record, payload = {}) => {
    const id = getId(record);
    if (!id) return;
    const permission = stage === 'reject' ? 'admin' : stage;
    if (!recordAllowsAction(record, userRole, permission)) {
      showToast('This action is not permitted for your role or the current workflow stage.', 'error');
      return;
    }
    const version = Number(record.version);
    if (!Number.isInteger(version) || version < 1) {
      showToast('Cannot update this appraisal: the latest record version is unavailable. Refresh the record and try again.', 'error');
      return;
    }
    if (['return', 'reject', 'admin'].includes(stage) && String(payload.reason || '').trim().length < 3) {
      showToast('Enter a reason with at least 3 characters for this action.', 'error');
      return;
    }
    const versionedPayload = { ...payload, version };
    const action = stage === 'tl'
      ? () => appraisalApi.teamLeadReview(id, versionedPayload)
      : stage === 'hr'
        ? () => appraisalApi.hrReview(id, versionedPayload)
        : stage === 'admin'
          ? () => appraisalApi.adminDecision(id, {
            ...versionedPayload,
            decision: payload.decision === 'Rejected' ? 'Rejected' : 'Approved',
          })
          : stage === 'publish'
            ? () => appraisalApi.publish(id, { version })
            : stage === 'acknowledge'
              ? () => appraisalApi.acknowledge(id, {
                ...versionedPayload,
                acknowledged: true,
              })
                : stage === 'return'
                  ? () => appraisalApi.returnForCorrection(id, versionedPayload)
                  : userRole === 'admin'
                    ? () => appraisalApi.adminDecision(id, versionedPayload)
                    : null;
    if (!action) {
      showToast('This action is not available for your role.', 'error');
      return;
    }
    await runAction('Appraisal workflow updated.', action);
  };

  const selectSelfAssessmentRecord = async (recordId) => {
    setSelectedSelfAssessmentId(recordId);
    setSelfAssessmentRecord(null);
    setError('');
    if (!recordId) return;
    requestRef.current.controller?.abort();
    const controller = new AbortController();
    const requestId = requestRef.current.id + 1;
    requestRef.current = { controller, id: requestId };
    try {
      setLoading(true);
      const record = await appraisalApi.getRecord(recordId, { signal: controller.signal });
      if (requestRef.current.id === requestId) setSelfAssessmentRecord(record);
    } catch (requestError) {
      if (requestError?.code === 'ERR_CANCELED') return;
      setError(getAppraisalErrorMessage(requestError));
      showToast(getAppraisalErrorMessage(requestError), 'error');
    } finally {
      if (requestRef.current.id === requestId) setLoading(false);
    }
  };

  const saveSelfAssessment = async (draft, values) => {
    const recordId = getSelfAssessmentRecordId(selfAssessmentRecord, selectedSelfAssessmentId);
    let payload;
    try {
      payload = buildSelfAssessmentPayload({
        recordId,
        record: selfAssessmentRecord,
        draft,
        fields: values.fields,
        criteriaRatings: values.criteriaRatings,
        criteria: getRecordCriteria(selfAssessmentRecord),
        requiredCriteria: getRecordCriteria(selfAssessmentRecord).map((criterion) => criterion.name),
        ratingRange: getRatingRange(selfAssessmentRecord),
      });
    } catch (validationError) {
      setError(validationError.message);
      showToast(validationError.message, 'error');
      return;
    }

    try {
      setLoading(true);
      setError('');
      await appraisalApi.saveSelfAssessment(recordId, payload);
      showToast(draft ? 'Self-assessment draft saved.' : 'Self-assessment submitted.', 'success');
      await load('self');
      await refreshDashboard();
    } catch (requestError) {
      const message = getAppraisalErrorMessage(requestError);
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const metrics = dashboard.metrics || dashboard.summary || dashboard.stats || {};
  const dashboardCards = isTeamLead
    ? [
      ['Assigned Team Members', countValue(dashboard.assignedTeamMembers, dashboard.team?.assignedMembers, dashboard.teamMembers, metrics.assignedTeamMembers), Users],
      ['Active Cycles', countValue(dashboard.activeCycles, dashboard.cycles?.active, metrics.activeCycles), Clock3],
      ['Pending Reviews', countValue(dashboard.pendingReviews, dashboard.pendingTeamLeadReviews, dashboard.reviews?.pending, metrics.pendingReviews), ClipboardCheck],
      ['Completed Reviews', countValue(dashboard.completedReviews, dashboard.reviews?.completed, metrics.completedReviews), FileCheck2],
      ['Overdue Reviews', countValue(dashboard.overdueReviews, dashboard.reviews?.overdue, metrics.overdueReviews), AlertCircle],
    ]
    : isEmployee
      ? [
        ['Assigned Appraisals', countValue(dashboard.assignedAppraisals, dashboard.appraisals?.assigned, metrics.assignedAppraisals), ClipboardCheck],
        ['Active Cycles', countValue(dashboard.activeCycles, dashboard.cycles?.active, metrics.activeCycles), Clock3],
        ['Upcoming Deadlines', countValue(dashboard.upcomingDeadlines, dashboard.deadlines?.upcoming, metrics.upcomingDeadlines), CalendarDays],
        ['Published Results', countValue(dashboard.publishedAppraisals, dashboard.appraisals?.published, metrics.publishedAppraisals), FileCheck2],
      ]
      : [
        ['Total Cycles', countValue(dashboard.totalCycles, dashboard.cycles?.total, dashboard.cycles?.count, metrics.totalCycles), CalendarDays],
        ['Active Cycles', countValue(dashboard.activeCycles, dashboard.cycles?.active, dashboard.cycles?.activeCount, metrics.activeCycles), Clock3],
        ['Eligible Employees', countValue(dashboard.eligibleEmployees, dashboard.employees?.eligible, dashboard.employees?.eligibleCount, metrics.eligibleEmployees), Users],
        ['Pending Reviews', countValue(dashboard.pendingReviews, dashboard.pendingTeamLeadReviews, dashboard.reviews?.pending, metrics.pendingReviews), ClipboardCheck],
        ['Pending Self-Assessments', countValue(dashboard.pendingSelfAssessments, dashboard.pendingReviewsByStage?.selfAssessment, metrics.pendingSelfAssessments), ClipboardCheck],
        ['Pending Team Lead Reviews', countValue(dashboard.pendingTeamLeadReviews, dashboard.pendingReviewsByStage?.teamLead, metrics.pendingTeamLeadReviews), ClipboardCheck],
        ['Pending HR Reviews', countValue(dashboard.pendingHrReviews, dashboard.pendingHRReviews, dashboard.pendingReviewsByStage?.hr, metrics.pendingHrReviews), ClipboardCheck],
        ['Pending Admin Decisions', countValue(dashboard.pendingAdminApprovals, dashboard.pendingReviewsByStage?.admin, metrics.pendingAdminApprovals), ClipboardCheck],
        ['Completed & Published', countValue(dashboard.completedAppraisals, dashboard.publishedAppraisals, dashboard.appraisals?.completed, metrics.completedAppraisals), FileCheck2],
        ['Overdue Reviews', countValue(dashboard.overdueReviews, dashboard.reviews?.overdue, metrics.overdueReviews), AlertCircle],
      ];
  const dashboardCycleRows = asArray(dashboard.cycleProgress || dashboard.activeCycleProgress || dashboard.cycles?.items || metrics.cycleProgress);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">Performance Management</p>
          <h1 className="mt-1 text-xl font-bold text-slate-900">Appraisal Management</h1>
        </div>
        <button type="button" onClick={() => load(tab)} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {error && tab !== 'cycles' && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => load(tab)} className="font-semibold underline">Retry</button>
        </div>
      )}
      {tab === 'cycles' && (cycleConfigurationError || cycleLoadError) && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {cycleConfigurationError || cycleLoadError}
        </div>
      )}

      {tab === 'cycles' && activationFailure && (
        <section className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900" role="alert">
          <h2 className="font-bold">Appraisal cycle activation was not confirmed</h2>
          <p className="mt-1">{activationFailure.message}</p>
          <p className="mt-2">
            {activationFailure.status === 'Draft'
              ? 'The backend confirms this cycle remains in Draft. No employee appraisal records were generated by this activation attempt.'
              : activationFailure.status
                ? `The backend currently reports status "${activationFailure.status}". Review the cycle details before attempting activation again.`
                : 'The cycle status could not be confirmed as Draft. Refresh the cycle details before attempting activation again.'}
          </p>
          {activationFailure.details && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-white p-3">
              <p className="mb-2 font-semibold">Backend validation details</p>
              <ActivationValidationDetails details={activationFailure.details} />
            </div>
          )}
          {Number(activationFailure.details?.missingReviewerAssignments || 0) + Number(activationFailure.details?.invalidReviewerAssignments || 0) > 0 && (
            <button
              type="button"
              onClick={() => {
                setReviewerIssuesFocus(true);
                const cycle = cycles.find((item) => getId(item) === activationFailure.cycleId);
                if (cycle) editCycle(cycle);
              }}
              className="mt-3 inline-flex rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm font-semibold text-rose-700"
            >
              Resolve Reviewer Issues
            </button>
          )}
          <p className="mt-2 text-xs">
            Resolve each listed reviewer issue, save the cycle configuration, and refresh readiness before trying again.
          </p>
        </section>
      )}

      {tab === 'dashboard' && (
        <div className="space-y-4">
          {loading && !loadedTabs.has(tab) ? <Loading /> : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {dashboardCards.map(([label, value, Icon]) => (
                  <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-live="polite">
                    <div className="flex items-center justify-between">
                      <div><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{value}</p></div>
                      <div className="rounded-lg bg-sky-50 p-2 text-sky-700"><Icon size={20} /></div>
                    </div>
                  </div>
                ))}
              </div>
              {(isEmployee || (isTeamLead && tab === 'self')) && <EmployeeDashboard record={records[0]} />}
              {loading && <p className="text-xs text-slate-500" role="status">Refreshing appraisal data…</p>}
              {dashboardCycleRows.length > 0 && (
                <section className="rounded-xl border border-slate-200 bg-white p-4">
                  <h2 className="mb-3 font-bold text-slate-900">Cycle progress</h2>
                  <DataTable rows={dashboardCycleRows} columns={[
                    ['Cycle', (row) => getName(row.cycle || row)],
                    ['Eligible', (row) => countValue(row.eligibleEmployees, row.eligible, row.total)],
                    ['Completed', (row) => countValue(row.completed, row.completedCount)],
                    ['Progress', (row) => progressValue(row) == null ? '-' : `${progressValue(row)}%`],
                  ]} actions={() => <span className="text-slate-400">—</span>} />
                </section>
              )}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="font-bold text-slate-900">Recent Appraisal Activity</h2>
                <RecentActivity items={asArray(dashboard.recentActivity || dashboard.activity || dashboard.recentEvents || metrics.recentActivity)} />
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'cycles' && (
        <div className="space-y-4">
          {(isAdmin || isHr) && (
            <div className="flex justify-end">
              <button type="button" onClick={openCycleForm} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800">
                <Plus size={17} /> Create Cycle
              </button>
            </div>
          )}
          {showCycleForm && (
            <CycleForm
              form={cycleForm}
              editing={Boolean(editingCycle)}
              cycleId={getId(editingCycle)}
              roleCanConfigure={isAdmin || isHr}
              initialReviewerFilter={reviewerIssuesFocus ? 'missing' : 'all'}
              onReadinessRefresh={async (cycleId) => {
                try {
                  await refreshCycleReadiness(cycleId);
                  setActivationFailure(null);
                  setReviewerIssuesFocus(false);
                } catch (requestError) {
                  showToast(getAppraisalErrorMessage(requestError), 'error');
                }
              }}
              errors={cycleFormErrors}
              setForm={handleCycleFormChange}
              onSubmit={submitCycle}
              onCancel={() => {
                setShowCycleForm(false);
                setCycleFormErrors({});
              }}
              submitting={loading}
            />
          )}
          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Search size={16} className="text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search cycles" aria-label="Search appraisal cycles" className="h-11 min-w-0 flex-1 outline-none text-sm" />
            </div>
            <select value={cycleStatusFilter} onChange={(event) => { setCycleStatusFilter(event.target.value); setPage(1); }} aria-label="Filter cycles by status" className="h-10 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="">All statuses</option><option>Draft</option><option>Scheduled</option><option>Active</option><option>Completed</option><option>Closed</option><option>Archived</option>
            </select>
          </div>
          {loading && !loadedTabs.has(tab) ? <Loading /> : (
            <DataTable
              emptyMessage={isHr
                ? (cycleLoadError
                  ? 'Cycle data is unavailable until the access or load issue above is resolved.'
                  : cycles.length === 0
                    ? 'No appraisal cycles are available in your authorized company scope. If you expected cycles here, ask an administrator to verify your company access.'
                    : 'No cycles match the current search or status filter.')
                : (cycleLoadError
                  ? 'Cycle data is unavailable until the access or load issue above is resolved.'
                  : cycles.length === 0 ? 'No appraisal cycles found.' : 'No cycles match the current search or status filter.')}
              rows={cycles.filter((row) => {
                const status = String(row.status || row.cycleStatus || '').toLowerCase();
                return `${getName(row)} ${status}`.toLowerCase().includes(search.toLowerCase())
                  && (!cycleStatusFilter || status === cycleStatusFilter.toLowerCase());
              })}
              columns={[
                ['Name', (row) => getName(row, 'Unnamed cycle')],
                ['Status', (row) => <StatusBadge status={row.status || row.cycleStatus} />],
                ['Start', (row) => formatDate(row.startDate)],
                ['End', (row) => formatDate(row.endDate)],
                ['Review deadlines', (row) => <CycleDeadlines cycle={row} />],
                ['Progress', (row) => progressValue(row) == null ? '-' : `${progressValue(row)}%`],
              ]}
              actions={(row) => {
                const cycleId = getId(row);
                const isDraft = String(row.status || row.cycleStatus || '').trim().toLowerCase() === 'draft';
                const isEditableStatus = ['draft', 'scheduled'].includes(String(row.status || row.cycleStatus || '').trim().toLowerCase());
                const isActivatableStatus = isDraft || String(row.status || row.cycleStatus || '').trim().toLowerCase() === 'scheduled';
                const canManage = isAdmin || isHr;
                const readiness = cycleReadinessById[cycleId] || getCycleReadiness(row);
                const readinessBlocksActivation = readiness?.ready === false;
                const hasReviewerIssues = Number(readiness?.missingReviewerAssignments || 0) > 0
                  || Number(readiness?.invalidReviewerAssignments || 0) > 0
                  || (Array.isArray(readiness?.issues) && readiness.issues.length > 0);
                const activationInProgress = activatingCycleId === cycleId;
                return (
                  <div className="flex justify-end gap-3">
                    <button type="button" onClick={() => openCycle(row)} className="text-xs font-semibold text-sky-700">View</button>
                    {canManage && isEditableStatus && cycleId && !readinessBlocksActivation && cycleAllowsAction(row, userRole, 'edit') && (
                      <button type="button" disabled={loading} onClick={() => editCycle(row)} className="text-xs font-semibold text-slate-700 disabled:opacity-50">
                        Edit
                      </button>
                    )}
                    {canManage && isEditableStatus && cycleId && readinessBlocksActivation && cycleAllowsAction(row, userRole, 'edit') && (
                      <button
                        type="button"
                        disabled={loading || activationInProgress}
                        onClick={() => {
                          setReviewerIssuesFocus(hasReviewerIssues);
                          editCycle(row);
                        }}
                        className="text-xs font-semibold text-amber-700 disabled:opacity-50"
                      >
                        {hasReviewerIssues ? 'Resolve reviewers' : 'Edit draft'}
                      </button>
                    )}
                    {canManage && isDraft && cycleId && cycleAllowsAction(row, userRole, 'delete') && (
                      <button type="button" disabled={loading} onClick={() => removeDraftCycle(row)} className="text-xs font-semibold text-rose-700 disabled:opacity-50">
                        Remove draft
                      </button>
                    )}
                    {canManage && isActivatableStatus && cycleId && cycleAllowsAction(row, userRole, 'activate') && (
                      <button
                        type="button"
                        disabled={loading || readinessBlocksActivation || readinessLoadingCycleId === cycleId || activationInProgress}
                        title={readinessBlocksActivation ? 'Backend readiness is not ready; resolve reviewer issues first.' : readinessCanActivate(readiness) ? 'Recheck backend readiness before activation.' : 'Check backend readiness before activation.'}
                        onClick={() => checkCycleReadiness(row)}
                        className="text-xs font-semibold text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {activationInProgress
                          ? 'Activating…'
                          : readinessLoadingCycleId === cycleId
                            ? 'Checking…'
                            : readinessCanActivate(readiness)
                              ? 'Activate'
                              : 'Check readiness'}
                      </button>
                    )}
                    {canManage && ['active', 'in_progress', 'ongoing'].includes(String(row.status || row.cycleStatus || '').trim().toLowerCase()) && cycleId && cycleAllowsAction(row, userRole, 'close') && (
                      <button type="button" disabled={loading} onClick={() => updateCycleStatus(row, 'close')} className="text-xs font-semibold text-amber-700 disabled:opacity-50">Close</button>
                    )}
                    {canManage && String(row.status || row.cycleStatus || '').trim().toLowerCase() === 'completed' && cycleId && cycleAllowsAction(row, userRole, 'archive') && (
                      <button type="button" disabled={loading} onClick={() => updateCycleStatus(row, 'archive')} className="text-xs font-semibold text-rose-700 disabled:opacity-50">Archive</button>
                    )}
                  </div>
                );
              }}
            />
          )}
          {loading && loadedTabs.has(tab) && <p className="text-xs text-slate-500" role="status">Refreshing cycles…</p>}
          <Pagination page={page} pagination={pagination} itemsCount={cycles.length} onPageChange={setPage} />
        </div>
      )}

      {['records', 'pending', 'hr-review', 'final', 'self', 'history'].includes(tab) && (
        <div className="space-y-4">
          {tab !== 'self' && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
              <Search size={16} className="text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)}
                placeholder="Search employee or cycle" className="h-11 min-w-0 flex-1 outline-none text-sm" />
            </div>
          )}
          {tab === 'history' && (
            <form onSubmit={(event) => {
              event.preventDefault();
              if (historyDraftFilters.from && historyDraftFilters.to && historyDraftFilters.from > historyDraftFilters.to) {
                setHistoryFilterError('Start date must be on or before end date.');
                return;
              }
              setHistoryFilterError('');
              setHistoryFilters({ ...historyDraftFilters });
              setPage(1);
            }} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
              <input aria-label="Filter by cycle" value={historyDraftFilters.cycleId} onChange={(event) => setHistoryDraftFilters({ ...historyDraftFilters, cycleId: event.target.value })} placeholder="Cycle name or ID" className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
              {!isEmployee && <select aria-label="Filter by status" value={historyDraftFilters.status} onChange={(event) => setHistoryDraftFilters({ ...historyDraftFilters, status: event.target.value })} className="h-10 rounded-lg border border-slate-300 px-3 text-sm"><option value="">All statuses</option><option>Completed</option><option>Published</option><option>Acknowledged</option><option>Returned</option></select>}
              <label className="text-xs text-slate-500">From<input type="date" value={historyDraftFilters.from} onChange={(event) => setHistoryDraftFilters({ ...historyDraftFilters, from: event.target.value })} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-800" /></label>
              <label className="text-xs text-slate-500">To<input type="date" value={historyDraftFilters.to} onChange={(event) => setHistoryDraftFilters({ ...historyDraftFilters, to: event.target.value })} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-800" /></label>
              <button type="submit" className="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white lg:col-span-4">Apply history filters</button>
              {historyFilterError && <p role="alert" className="text-sm text-rose-700 lg:col-span-4">{historyFilterError}</p>}
            </form>
          )}
          {loading && !loadedTabs.has(tab) ? <Loading /> : tab === 'self'
            ? records.length === 0
              ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                  No employee appraisal record is available yet. Draft cycles are not visible here; HR/Admin must activate the cycle, and the appraisal service must create your employee record.
                </div>
              : <div className="space-y-3">
              {records.length > 1 && (
                <label className="block rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-700">
                  Select appraisal
                  <select value={selectedSelfAssessmentId} onChange={(event) => selectSelfAssessmentRecord(event.target.value)} className="mt-2 h-10 w-full rounded-lg border border-slate-300 px-3 font-normal">
                    {records.map((record, index) => {
                      const id = getId(record);
                      const cycle = getName(record.cycle || record.appraisalCycle, 'Appraisal cycle');
                      return <option key={id || `missing-id-${index}`} value={id} disabled={!id}>{cycle} · {record.status || 'Unknown status'}</option>;
                    })}
                  </select>
                </label>
              )}
              {!selectedSelfAssessmentId || !selfAssessmentRecord || !isEditableSelfAssessment(selfAssessmentRecord)
                ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
                    No editable appraisal is available for self-assessment.
                    {selfAssessmentRecord && <span className="mt-1 block">Status: {selfAssessmentRecord.status || '-'} · Stage: {selfAssessmentRecord.currentStage || selfAssessmentRecord.stage || selfAssessmentRecord.workflowStage || '-'}</span>}
                  </div>
                : <SelfAssessment key={selectedSelfAssessmentId} record={selfAssessmentRecord} submitting={loading} onSave={saveSelfAssessment} />}
            </div>
            : <DataTable
                rows={(tab === 'history' ? history : records).filter((row) => `${getName(row.employee || row.employeeName || row)} ${getName(row.cycle || row.appraisalCycle, '')} ${row.status || ''} ${row.currentStage || row.stage || ''}`.toLowerCase().includes(search.toLowerCase()))}
                columns={[
                  ['Employee', (row) => getName(row.employee || row.employeeName || row)],
                  ['Cycle', (row) => getName(row.cycle || row.appraisalCycle, '-')],
                  ['Stage', (row) => row.currentStage || row.stage || row.workflowStage || '-'],
                  ['Reviewer', (row) => getName(row.nextResponsiblePerson || row.assignedReviewer || row.reviewer, '-')],
                  ['Deadline', (row) => <Deadline value={row.deadline || row.dueDate} />],
                  ['Status', (row) => <StatusBadge status={row.status} />],
                  ['Final Score', (row) => (isPublished(row) || canSeeUnpublishedScore(row, userRole)) ? (row.publishedScore ?? row.finalScore ?? '-') : '-'],
                  ['Published date', (row) => formatDate(row.publishedAt || row.completedAt || row.updatedAt)],
                ]}
                actions={(row) => {
                  const id = getId(row);
                  return (
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => openRecord(row)} className="text-xs font-semibold text-sky-700">View</button>
                      {(isTeamLead && tab === 'pending' || isHr && tab === 'hr-review' || isAdmin && tab === 'final') && id && (
                        <button type="button" onClick={() => openRecord(row)} className="text-xs font-semibold text-emerald-700">{isAdmin ? 'Review decision' : 'Review'}</button>
                      )}
                    </div>
                  );
                }}
              />}
          {tab !== 'self' && <Pagination page={page} pagination={pagination} itemsCount={(tab === 'history' ? history : records).length} onPageChange={setPage} />}
        </div>
      )}

      {tab === 'increments' && <IncrementPromotion records={records} onRefresh={() => load(tab)} />}
      {tab === 'increments' && <Pagination page={page} pagination={pagination} itemsCount={records.length} onPageChange={setPage} />}
      {tab === 'reports' && <ReportsView reports={reports} loading={loading && !loadedTabs.has(tab)} />}
      {tab === 'audit' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
            <Search size={16} className="text-slate-400" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search appraisal audit events" aria-label="Search audit history" className="h-11 min-w-0 flex-1 outline-none text-sm" />
          </div>
          <AuditView
            key={String(userIdentity)}
            records={auditRecords}
            loading={loading && !loadedTabs.has(tab)}
            search={search}
            filters={auditFilters}
            onApplyFilters={(filters) => { setAuditFilters(filters); setPage(1); }}
          />
          <Pagination page={page} pagination={pagination} itemsCount={auditRecords.length} onPageChange={setPage} />
        </div>
      )}
      {activationConfirmation && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/45 p-4" role="presentation">
          <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="activation-confirmation-title">
            <h2 id="activation-confirmation-title" className="text-lg font-bold text-slate-900">Confirm appraisal activation</h2>
            <p className="mt-2 text-sm text-slate-600">
              Activate <span className="font-semibold text-slate-900">{getName(activationConfirmation.cycle, 'this cycle')}</span>?
            </p>
            <ActivationValidationDetails details={activationConfirmation.readiness} cycle={activationConfirmation.cycle} />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={loading || activatingCycleId === getId(activationConfirmation.cycle)} onClick={() => setActivationConfirmation(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                Cancel
              </button>
              <button
                type="button"
                disabled={loading || activatingCycleId === getId(activationConfirmation.cycle) || readinessLoadingCycleId === getId(activationConfirmation.cycle) || !readinessCanActivate(activationConfirmation.readiness)}
                onClick={activateAppraisalCycle}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {activatingCycleId === getId(activationConfirmation.cycle)
                  ? 'Activating…'
                  : readinessLoadingCycleId === getId(activationConfirmation.cycle)
                    ? 'Validating…'
                    : 'Activate Cycle'}
              </button>
            </div>
          </section>
        </div>
      )}
      {selectedCycle && <CycleDrawer cycle={selectedCycle} onClose={() => setSelectedCycle(null)} />}
      {selectedRecord && <RecordDrawer key={getId(selectedRecord)} record={selectedRecord} role={userRole} onClose={() => setSelectedRecord(null)} onAction={submitStage} submitting={loading} />}
    </div>
  );
};

const Loading = () => (
  <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5" role="status" aria-label="Loading appraisal data">
    <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" /> Loading appraisal data…</div>
    <div className="grid gap-3 sm:grid-cols-3">
      {[0, 1, 2].map((item) => <div key={item} className="h-14 animate-pulse rounded-lg bg-slate-100" />)}
    </div>
  </div>
);

const DataTable = ({ rows, columns, actions, emptyMessage = 'No appraisal records found.' }) => (
  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table className="w-full min-w-[700px] text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
        <tr>{columns.map(([name]) => <th key={name} className="px-4 py-3">{name}</th>)}<th className="px-4 py-3 text-right">Actions</th></tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.length ? rows.map((row, index) => (
          <tr key={getId(row) || index} className="hover:bg-slate-50">
            {columns.map(([name, getter]) => <td key={name} className="px-4 py-3 text-slate-700">{getter(row)}</td>)}
            <td className="px-4 py-3 text-right">{actions(row)}</td>
          </tr>
        )) : <tr><td colSpan={columns.length + 1} className="px-4 py-12 text-center text-slate-500">{emptyMessage}</td></tr>}
      </tbody>
    </table>
  </div>
);

const StatusBadge = ({ status }) => {
  const value = String(status || 'Unknown');
  const normalized = value.toLowerCase();
  const style = normalized.includes('publish') || normalized.includes('complete') || normalized.includes('approved')
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : normalized.includes('return') || normalized.includes('reject') || normalized.includes('overdue')
      ? 'border-rose-200 bg-rose-50 text-rose-700'
      : normalized.includes('draft') || normalized.includes('pending') || normalized.includes('review')
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : 'border-slate-200 bg-slate-50 text-slate-700';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${style}`}>{value}</span>;
};

const Deadline = ({ value }) => {
  if (!value) return <span className="text-slate-500">-</span>;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span className="text-slate-500">-</span>;
  const today = new Date();
  const overdue = date.getTime() < today.getTime() && date.toDateString() !== today.toDateString();
  return <span className={overdue ? 'font-semibold text-rose-700' : 'text-slate-700'}>{formatDate(value)}{overdue && <span className="ml-1 text-xs">(overdue)</span>}</span>;
};

const CycleDeadlines = ({ cycle }) => {
  const deadlines = cycleDeadlines.map(([label, fields]) => [
    label,
    fields.map((field) => cycle?.[field]).find(Boolean),
  ]).filter(([, value]) => value);

  if (!deadlines.length) return <span className="text-slate-500">No deadlines set</span>;
  return (
    <ul className="space-y-1 text-xs">
      {deadlines.map(([label, value]) => {
        const expired = isAppraisalDeadlineExpired(value);
        return (
          <li key={label} className={expired ? 'font-semibold text-rose-700' : 'text-slate-600'}>
            {label}: {formatDate(value)}{expired && <span className="ml-1">(expired)</span>}
          </li>
        );
      })}
    </ul>
  );
};

const ReviewerAndEligibilityConfiguration = ({ cycleId, initialReviewerFilter = 'all', onReadinessRefresh }) => {
  const [eligibleEmployees, setEligibleEmployees] = useState([]);
  const [reviewers, setReviewers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [resolvedAssignments, setResolvedAssignments] = useState([]);
  const [readiness, setReadiness] = useState(null);
  const [selectedEmployees, setSelectedEmployees] = useState([]);
  const [selectedAssignmentEmployees, setSelectedAssignmentEmployees] = useState([]);
  const [bulkReviewerId, setBulkReviewerId] = useState('');
  const [reviewerFilter, setReviewerFilter] = useState(initialReviewerFilter);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const loadConfiguration = async () => {
    setLoading(true);
    setMessage('');
    try {
      const [eligibleResult, reviewerResult, assignmentResult, readinessResult] = await Promise.all([
        appraisalApi.listEligibleEmployees(cycleId),
        appraisalApi.listReviewers(cycleId),
        appraisalApi.getReviewerAssignments(cycleId),
        appraisalApi.getCycleReadiness(cycleId),
      ]);
      const eligible = asArray(eligibleResult);
      const reviewerItems = asArray(reviewerResult);
      const assignmentData = unwrapAppraisalResponse(assignmentResult);
      const savedAssignments = Array.isArray(assignmentData.reviewerAssignments)
        ? assignmentData.reviewerAssignments
        : [];
      const resolved = Array.isArray(assignmentData.assignments)
        ? assignmentData.assignments
        : [];
      setEligibleEmployees(eligible);
      setReviewers(reviewerItems);
      setAssignments(savedAssignments);
      setResolvedAssignments(resolved);
      setReadiness(normalizeAppraisalReadiness(readinessResult));
      setSelectedEmployees((assignmentData.eligibleEmployeeIds || eligible.map(getAppraisalEmployeeId))
        .filter(Boolean).map(String));
    } catch (requestError) {
      setMessage(getAppraisalErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (cycleId) loadConfiguration();
  }, [cycleId]);

  const employeeId = getAppraisalEmployeeId;
  const assignmentFor = (employee) => findAppraisalAssignment(employee, resolvedAssignments, assignments);
  const getEmployeeLinkedUserIds = (employee) => [
    employee?.userId,
    employee?.userID,
    employee?.user,
    employee?.employee?.userId,
    employee?.employee?.userID,
    employee?.employee?.user,
  ].map((value) => getReferenceId(value).toLowerCase()).filter(Boolean);
  const isSelfReviewer = (employee, reviewerId) =>
    getEmployeeLinkedUserIds(employee).includes(String(reviewerId || '').toLowerCase());
  const getPrimaryReviewers = (employee) => reviewers.filter((reviewer) =>
    reviewer.canBePrimaryReviewer === true
    && getAppraisalReviewerId(reviewer)
    && (!employee || !isSelfReviewer(employee, getAppraisalReviewerId(reviewer)))
  );
  const assignmentStatus = (employee) => {
    const employeeIdValue = employeeId(employee);
    const readinessIssue = readiness?.issues?.find((issue) =>
      String(
        issue.employeeId?._id || issue.employeeId?.id || issue.employeeId
        || issue.employee?._id || issue.employee?.id || issue.employee || ''
      ).toLowerCase() === employeeIdValue.toLowerCase()
    );
    if (readinessIssue) {
      return getActivationIssueCategory(readinessIssue) === 'Missing reviewer assignment' ? 'missing' : 'invalid';
    }
    const assignment = assignmentFor(employee);
    const status = String(assignment?.status || assignment?.assignmentStatus || '').toLowerCase();
    if (status) {
      if (['valid', 'ready', 'active'].includes(status)) {
        return getReviewerAssignmentReviewerId(assignment) ? 'valid' : 'missing';
      }
      if (['invalid', 'inactive', 'unauthorized', 'cross-company'].includes(status)) return 'invalid';
      if (['missing', 'unassigned'].includes(status)) return 'missing';
    }
    if (!getReviewerAssignmentReviewerId(assignment)) return 'missing';
    if (assignment.reviewerStatus === 'invalid' || assignment.isValid === false) return 'invalid';
    return 'valid';
  };

  const departments = [...new Set(eligibleEmployees.map((employee) => employee.department).filter(Boolean))];
  const teams = [...new Set(eligibleEmployees.flatMap((employee) =>
    [employee.team, employee.teamName].filter(Boolean)))];
  const filteredEmployees = eligibleEmployees.filter((employee) => {
    const matchesSearch = `${employee.name || ''} ${employee.employeeCode || ''}`.toLowerCase()
      .includes(search.trim().toLowerCase());
    const matchesDepartment = !departmentFilter || String(employee.department || '') === departmentFilter;
    const matchesTeam = !teamFilter || [employee.team, employee.teamName].some((team) => String(team || '') === teamFilter);
    return matchesSearch && matchesDepartment && matchesTeam;
  });
  const filteredAssignments = filteredEmployees.filter((employee) => {
    if (reviewerFilter === 'all') return true;
    return assignmentStatus(employee) === reviewerFilter;
  });
  const selectedAssignmentTargets = eligibleEmployees.filter((employee) =>
    selectedAssignmentEmployees.includes(employeeId(employee))
  );
  const readinessIssues = getActivationIssueRows(readiness);

  const saveEligibility = async () => {
    if (!selectedEmployees.length) {
      setFieldErrors({ eligibility: 'Select at least one eligible employee.' });
      return;
    }
    setSaving(true);
    setFieldErrors({});
    setMessage('');
    try {
      await appraisalApi.updateCycle(cycleId, { eligibleEmployees: selectedEmployees });
      await loadConfiguration();
      await onReadinessRefresh?.(cycleId);
      showToast('Eligible employees saved.', 'success');
    } catch (requestError) {
      setFieldErrors(getAppraisalFieldErrors(requestError));
      setMessage(getAppraisalErrorMessage(requestError));
      showToast(getAppraisalErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveBulkAssignments = async () => {
    const bulkReviewer = findAppraisalReviewer(bulkReviewerId, reviewers);
    if (!bulkReviewer || bulkReviewer.canBePrimaryReviewer !== true || selectedAssignmentEmployees.length === 0) {
      setFieldErrors({ reviewerAssignment: 'Select employees and a valid reviewer.' });
      return;
    }
    const selectedTargets = eligibleEmployees.filter((employee) =>
      selectedAssignmentEmployees.includes(employeeId(employee))
    );
    if (selectedTargets.some((employee) => isSelfReviewer(employee, bulkReviewerId))) {
      setFieldErrors({ reviewerAssignment: 'An employee cannot be assigned to review their own appraisal.' });
      return;
    }
    if (!reason.trim()) {
      setFieldErrors({ reason: 'Reason is required for reviewer assignments.' });
      return;
    }
    setSaving(true);
    setFieldErrors({});
    setMessage('');
    try {
      const selectedSet = new Set(selectedAssignmentEmployees);
      const retainedAssignments = assignments
        .filter((assignment) => !selectedSet.has(getReviewerAssignmentEmployeeId(assignment)))
        .map((assignment) => ({
          employeeId: getReviewerAssignmentEmployeeId(assignment),
          teamLeadId: getReviewerAssignmentReviewerId(assignment),
          supportingReviewerIds: Array.isArray(assignment.supportingReviewerIds)
            ? assignment.supportingReviewerIds.map(getReferenceId)
            : [],
        }))
        .filter((assignment) => assignment.employeeId && assignment.teamLeadId);
      const nextAssignments = [
        ...retainedAssignments,
        ...selectedAssignmentEmployees.map((employeeIdValue) => ({
        employeeId: employeeIdValue,
        teamLeadId: bulkReviewerId,
        supportingReviewerIds: [],
        })),
      ];
      await appraisalApi.saveReviewerAssignments(cycleId, {
        reviewerAssignments: nextAssignments,
        reason: reason.trim(),
      });
      await loadConfiguration();
      await onReadinessRefresh?.(cycleId);
      showToast('Reviewer assignments saved.', 'success');
    } catch (requestError) {
      setFieldErrors(getAppraisalFieldErrors(requestError));
      setMessage(getAppraisalErrorMessage(requestError));
      showToast(getAppraisalErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveIndividualAssignment = async (employeeIdValue, teamLeadId) => {
    if (!teamLeadId) return;
    const reviewer = findAppraisalReviewer(teamLeadId, reviewers);
    const employee = eligibleEmployees.find((item) => employeeId(item) === employeeIdValue);
    if (!reviewer || reviewer.canBePrimaryReviewer !== true) {
      setFieldErrors({ reviewerAssignment: 'Select an active, authorized Team Lead.' });
      return;
    }
    if (employee && isSelfReviewer(employee, teamLeadId)) {
      setFieldErrors({ reviewerAssignment: 'An employee cannot be assigned to review their own appraisal.' });
      return;
    }
    if (!reason.trim()) {
      setFieldErrors({ reason: 'Reason is required for reviewer assignments.' });
      return;
    }
    setSaving(true);
    setFieldErrors({});
    setMessage('');
    try {
      await appraisalApi.saveReviewerAssignment(cycleId, employeeIdValue, {
        teamLeadId,
        supportingReviewerIds: [],
        reason: reason.trim(),
      });
      await loadConfiguration();
      await onReadinessRefresh?.(cycleId);
      showToast('Reviewer assignment saved.', 'success');
    } catch (requestError) {
      setFieldErrors(getAppraisalFieldErrors(requestError));
      setMessage(getAppraisalErrorMessage(requestError));
      showToast(getAppraisalErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mb-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-label="Cycle reviewer and eligible employee configuration">
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 size={16} className="animate-spin" /> Loading eligible employees and reviewers…</p>
      ) : (
        <>
          {message && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{message}</div>}
          {Object.keys(fieldErrors).length > 0 && (
            <div role="alert" className="overflow-x-auto rounded-lg border border-rose-200 bg-white p-3">
              <p className="mb-2 text-sm font-semibold text-rose-700">Please correct the following</p>
              <table className="w-full text-left text-xs">
                <thead><tr><th className="pb-2">Field</th><th className="pb-2">Validation message</th></tr></thead>
                <tbody>{Object.entries(fieldErrors).map(([field, detail]) => (
                  <tr key={field} className="border-t border-rose-100"><td className="py-2 pr-3 font-semibold text-slate-700">{field}</td><td className="py-2 text-rose-700">{formatIssueValue(detail)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {readiness && (
            <div className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-5">
              <div><p className="text-xs text-slate-500">Eligible</p><p className="font-bold">{readiness.eligibleEmployees ?? '-'}</p></div>
              <div><p className="text-xs text-slate-500">Valid</p><p className="font-bold">{readiness.validReviewerAssignments ?? '-'}</p></div>
              <div><p className="text-xs text-slate-500">Missing</p><p className="font-bold text-amber-700">{readiness.missingReviewerAssignments ?? '-'}</p></div>
              <div><p className="text-xs text-slate-500">Invalid</p><p className="font-bold text-rose-700">{readiness.invalidReviewerAssignments ?? '-'}</p></div>
              <div><p className="text-xs text-slate-500">Status</p><p className={`font-bold ${readiness.ready ? 'text-emerald-700' : 'text-rose-700'}`}>{readiness.ready ? 'Ready' : 'Not Ready'}</p></div>
            </div>
          )}
          {readinessIssues.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-white p-3">
              <h3 className="text-sm font-semibold text-amber-800">Reviewer validation warnings</h3>
              <ActivationIssueTable rows={readinessIssues} />
            </div>
          )}
          {toIssueList(readiness?.errors).length > 0 && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-white p-3 text-sm text-rose-800">
              <h3 className="font-semibold">Activation validation errors</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {toIssueList(readiness.errors).map((issue, index) => (
                  <li key={`readiness-error-${index}`}>{formatIssueValue(issue)}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-4">
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search employee name or code" className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
            <select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)} className="h-10 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="">All departments</option>{departments.map((department) => <option key={department} value={department}>{department}</option>)}
            </select>
            <select value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)} className="h-10 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="">All teams</option>{teams.map((team) => <option key={team} value={team}>{team}</option>)}
            </select>
            <button type="button" disabled={saving} onClick={saveEligibility} className="h-10 rounded-lg bg-sky-700 px-3 text-sm font-semibold text-white disabled:opacity-50">
              Save Eligible ({selectedEmployees.length})
            </button>
          </div>
          {fieldErrors.eligibility && <p className="text-xs text-rose-700">{fieldErrors.eligibility}</p>}

          <div className="flex flex-wrap items-center gap-2">
            {['all', 'valid', 'missing', 'invalid'].map((filter) => (
              <button key={filter} type="button" onClick={() => setReviewerFilter(filter)} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${reviewerFilter === filter ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
                {filter === 'all' ? 'All' : filter[0].toUpperCase() + filter.slice(1)}
              </button>
            ))}
          </div>

          <div className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 lg:grid-cols-[1fr_1fr_1fr]">
            <select value={bulkReviewerId} onChange={(event) => setBulkReviewerId(event.target.value)} className="h-10 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="">Select reviewer</option>
              {getPrimaryReviewers().map((reviewer) => {
                const reviewerId = getAppraisalReviewerId(reviewer);
                const selfReview = selectedAssignmentTargets.some((employee) => isSelfReviewer(employee, reviewerId));
                return (
                  <option key={reviewerId} value={reviewerId} disabled={selfReview}>
                    {reviewer.name || reviewer.fullName || reviewer.email} · {reviewer.role || 'Reviewer'}{selfReview ? ' (cannot review selected employee)' : ''}
                  </option>
                );
              })}
            </select>
            <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Assignment reason (required)" className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
            <button type="button" disabled={saving || !bulkReviewerId || selectedAssignmentEmployees.length === 0} onClick={saveBulkAssignments} className="h-10 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
              Save Bulk Assignments ({selectedAssignmentEmployees.length})
            </button>
          </div>
          {fieldErrors.reason && <p className="text-xs text-rose-700">{fieldErrors.reason}</p>}

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-3"><input type="checkbox" aria-label="Select all eligible employees" checked={filteredEmployees.length > 0 && filteredEmployees.every((employee) => selectedEmployees.includes(employeeId(employee)))} onChange={(event) => setSelectedEmployees((previous) => {
                    const ids = filteredEmployees.map(employeeId);
                    return event.target.checked ? [...new Set([...previous, ...ids])] : previous.filter((id) => !ids.includes(id));
                  })} /></th>
                  <th className="px-3 py-3">Employee</th><th className="px-3 py-3">Code</th><th className="px-3 py-3">Department</th>
                  <th className="px-3 py-3">Current reviewer</th><th className="px-3 py-3">Reviewer role</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAssignments.map((employee) => {
                  const id = employeeId(employee);
                  const assignment = assignmentFor(employee);
                  const reviewerId = getReviewerAssignmentReviewerId(assignment);
                  const assignedReviewer = findAppraisalReviewer(reviewerId, reviewers);
                  const reviewerName = assignment?.reviewerName
                    || assignment?.teamLeadName
                    || assignment?.currentReviewerName
                    || assignment?.name
                    || (typeof assignment?.reviewer === 'object' ? getName(assignment.reviewer, '') : '')
                    || assignedReviewer?.name
                    || assignedReviewer?.fullName
                    || assignedReviewer?.email
                    || '-';
                  const reviewerRole = assignment?.reviewerRole
                    || assignment?.teamLeadRole
                    || assignment?.role
                    || (typeof assignment?.reviewer === 'object' ? getName(assignment.reviewer.role, '') : '')
                    || assignedReviewer?.role
                    || '-';
                  const status = assignmentStatus(employee);
                  return (
                    <tr key={id} className="hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <input type="checkbox" aria-label={`Select ${employee.name || id}`} checked={selectedEmployees.includes(id)} onChange={(event) => setSelectedEmployees((previous) => event.target.checked ? [...new Set([...previous, id])] : previous.filter((item) => item !== id))} />
                        <input type="checkbox" aria-label={`Include ${employee.name || id} in bulk reviewer assignment`} className="ml-2" checked={selectedAssignmentEmployees.includes(id)} onChange={(event) => setSelectedAssignmentEmployees((previous) => event.target.checked ? [...new Set([...previous, id])] : previous.filter((item) => item !== id))} />
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-800">{employee.name || '-'}</td>
                      <td className="px-3 py-3">{employee.employeeCode || '-'}</td>
                      <td className="px-3 py-3">{employee.department || '-'}</td>
                      <td className="px-3 py-3">{reviewerName}</td>
                      <td className="px-3 py-3">{reviewerRole}</td>
                      <td className="px-3 py-3"><span className={`rounded-full border px-2 py-1 text-xs font-semibold ${status === 'valid' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : status === 'invalid' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>{status === 'valid' ? 'Valid' : status === 'invalid' ? 'Invalid' : 'Missing'}</span></td>
                      <td className="px-3 py-3">
                        <select value={reviewerId} onChange={(event) => saveIndividualAssignment(id, event.target.value)} disabled={saving} className="h-9 max-w-[220px] rounded-lg border border-slate-300 px-2 text-xs">
                          <option value="">Assign/Change reviewer</option>
                          {getPrimaryReviewers(employee).map((reviewer) => (
                            <option key={getAppraisalReviewerId(reviewer)} value={getAppraisalReviewerId(reviewer)}>{reviewer.name || reviewer.fullName || reviewer.email}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
                {filteredAssignments.length === 0 && (
                  <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">No employees match this filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};

const CycleForm = ({ form, errors, setForm, onSubmit, onCancel, submitting, editing, cycleId, roleCanConfigure, initialReviewerFilter, onReadinessRefresh }) => (
  <form onSubmit={onSubmit} noValidate className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-4 flex items-center justify-between"><h2 className="font-bold text-slate-900">{editing ? 'Edit Appraisal Cycle' : 'New Appraisal Cycle'}</h2><button type="button" onClick={onCancel} aria-label="Close cycle form" className="text-slate-400"><X size={19} /></button></div>
    <p className="mb-3 text-xs text-slate-500"><span className="font-bold text-rose-600">*</span> Required. Review deadlines must follow this order: Self-assessment, Team Lead, HR, Admin, Publication. Description is optional.</p>
    {cycleId && roleCanConfigure ? (
      <ReviewerAndEligibilityConfiguration
        cycleId={cycleId}
        initialReviewerFilter={initialReviewerFilter}
        onReadinessRefresh={onReadinessRefresh}
      />
    ) : (
      <p className="mb-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
        Save this cycle as a Draft, then use Edit to configure eligible employees and reviewer assignments through the backend APIs.
      </p>
    )}
    {Object.keys(errors).length > 0 && (
      <div role="alert" className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
        Please correct the highlighted fields before saving.
      </div>
    )}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {APPRAISAL_CYCLE_FIELDS.map(({ key, label, type, required }) => (
        <label key={key} className="text-xs font-semibold text-slate-600">
          {label}{required && <span className="ml-1 text-rose-600" aria-hidden="true">*</span>}
          {type === 'select' ? (
            <select
              id={`appraisal-cycle-${key}`}
              required={required}
              aria-invalid={Boolean(errors[key])}
              aria-describedby={errors[key] ? `appraisal-cycle-${key}-error` : undefined}
              value={form[key]}
              onChange={(event) => setForm({ ...form, [key]: event.target.value })}
              className={`mt-1 h-10 w-full rounded-lg border px-3 text-sm ${errors[key] ? 'border-rose-500' : 'border-slate-300'}`}
            >
              <option>Quarterly</option><option>Half-Yearly</option><option>Yearly</option><option>Custom</option>
            </select>
          ) : (
            <input
              id={`appraisal-cycle-${key}`}
              type={type}
              required={required}
              aria-invalid={Boolean(errors[key])}
              aria-describedby={[
                errors[key] && `appraisal-cycle-${key}-error`,
                cycleDeadlines.some(([, fields]) => fields.includes(key)) &&
                  isAppraisalDeadlineExpired(form[key]) &&
                  `appraisal-cycle-${key}-expired`,
              ].filter(Boolean).join(' ') || undefined}
              value={form[key]}
              onChange={(event) => setForm({ ...form, [key]: event.target.value })}
              className={`mt-1 h-10 w-full rounded-lg border px-3 text-sm ${errors[key] ? 'border-rose-500' : 'border-slate-300'}`}
            />
          )}
          {errors[key] && <span id={`appraisal-cycle-${key}-error`} className="mt-1 block font-normal text-rose-600">{errors[key]}</span>}
          {type === 'date' && cycleDeadlines.some(([, fields]) => fields.includes(key)) &&
            isAppraisalDeadlineExpired(form[key]) && (
              <span id={`appraisal-cycle-${key}-expired`} className="mt-1 block font-normal text-rose-700">
                Expired — correct this deadline before activation.
              </span>
            )}
        </label>
      ))}
    </div>
    <div className="mt-4 flex justify-end gap-2">
      <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
      <button type="submit" disabled={submitting} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60">
        {submitting ? 'Saving…' : editing ? 'Save Changes' : 'Save Draft'}
      </button>
    </div>
  </form>
);

const EmployeeDashboard = ({ record }) => (
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {[
      ['Assigned appraisal cycle', getName(record?.cycle || record?.appraisalCycle, record ? '-' : 'No active appraisal cycle')],
      ['Evaluation period', record ? `${formatDate(record.cycle?.startDate || record.startDate)} – ${formatDate(record.cycle?.endDate || record.endDate)}` : '-'],
      ['Current workflow stage', record?.currentStage || record?.stage || record?.workflowStage || '-'],
      ['Next responsible role', getName(record?.nextResponsiblePerson, '-')],
      ['Upcoming deadline', formatDate(record?.deadline || record?.dueDate)],
      ['Submission status', record?.status || '-'],
      ['Published score', String(record?.status || '').toLowerCase() === 'published' ? (record?.publishedScore ?? '-') : 'Not published'],
    ].map(([label, value]) => (
      <div key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 font-semibold text-slate-900">{value}</p></div>
    ))}
  </div>
);

const RecentActivity = ({ items }) => {
  if (!items.length) return <p className="mt-3 text-sm text-slate-500">No recent appraisal activity.</p>;
  return <div className="mt-3 divide-y divide-slate-100">{items.slice(0, 8).map((item, index) => (
    <div key={index} className="flex items-start gap-3 py-3"><History size={16} className="mt-0.5 text-sky-700" /><div><p className="text-sm font-medium text-slate-800">{item.action || item.message || item.title || 'Appraisal activity'}</p><p className="text-xs text-slate-500">{getName(item.actor || item.performedBy, '')} {formatTimestamp(item.timestamp || item.createdAt)}</p>{item.reason && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{item.reason}</p>}</div></div>
  ))}</div>;
};

const SelfAssessment = ({ record, submitting, onSave }) => {
  const criteriaList = getRecordCriteria(record);
  const initialValues = getSelfAssessmentFormValues(record, criteriaList);
  const [payload, setPayload] = useState(initialValues.fields);
  const [ratings, setRatings] = useState(initialValues.criteriaRatings);
  const ratingOptions = getRatingOptions(record);

  const setField = (key, value) => setPayload((current) => ({ ...current, [key]: value }));

  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave(false, { fields: payload, criteriaRatings: ratings }); }} className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="mb-4 text-xs text-slate-500">
        {getName(record.cycle || record.appraisalCycle, 'Appraisal')} · Status: {record.status} · Version: {record.version}
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {[
          ['achievements', 'Key achievements'], ['completedTasks', 'Completed tasks and projects'],
          ['contributions', 'Major contributions'], ['goalsAchieved', 'Goals achieved'],
          ['skillsLearned', 'Skills learned'], ['trainingCompleted', 'Training completed'],
          ['strengths', 'Strengths'], ['improvements', 'Improvement areas'],
          ['challenges', 'Challenges faced'], ['futureGoals', 'Future goals'],
          ['supportingEvidence', 'Supporting evidence links / references'], ['comments', 'Employee comments'],
        ].map(([key, label]) => (
          <label key={key} className="text-xs font-semibold text-slate-600">{label}<textarea value={payload[key]} onChange={(event) => setField(key, event.target.value)} rows={4} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" /></label>
        ))}
      </div>
      <h2 className="mt-5 mb-3 font-bold text-slate-900">Self-Ratings</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {criteriaList.map((criterion, index) => (
          <label key={criterion.name || index} className="rounded-lg border border-slate-200 p-3 text-sm text-slate-700">{criterion.name || `Criterion ${index + 1}`} {criterion.weight != null && <span className="text-xs text-slate-500">({criterion.weight}%)</span>}
            <select value={ratings[criterion.name] || ''} onChange={(event) => setRatings({ ...ratings, [criterion.name]: Number(event.target.value) })} className="mt-2 h-10 w-full rounded-lg border border-slate-300 px-3">
              <option value="">Select rating</option>{ratingOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" disabled={submitting} onClick={() => onSave(true, { fields: payload, criteriaRatings: ratings })} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60">Save Draft</button>
        <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"><Send size={16} /> Submit Assessment</button>
      </div>
    </form>
  );
};

const IncrementPromotion = ({ records }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4">
    <div className="mb-4 flex items-center gap-2"><ShieldCheck size={19} className="text-sky-700" /><h2 className="font-bold text-slate-900">Increment & Promotion Recommendations</h2></div>
    <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">This view shows backend-provided recommendations only. No increment-specific approval or rejection endpoint is defined in the available appraisal API; approving an appraisal does not approve a salary revision.</p>
    {asArray(records).length ? <DataTable rows={asArray(records)} columns={[
      ['Employee', (row) => getName(row.employee || row.employeeName)],
      ['Recommendation', (row) => row.incrementRecommendation || row.promotionRecommendation || 'No change'],
      ['Proposed salary', (row) => row.proposedSalary ?? row.proposedSalaryAmount ?? '-'],
      ['Proposed designation', (row) => row.proposedDesignation || row.newDesignation || '-'],
      ['Revision approval', (row) => <StatusBadge status={row.recommendationStatus || row.salaryRevisionStatus || row.approvalStatus || 'Not submitted'} />],
    ]} actions={() => <span className="text-xs text-slate-400">Read only</span>} /> : <p className="text-sm text-slate-500">No recommendation records returned by the backend.</p>}
  </div>
);

const ReportsView = ({ reports, loading }) => {
  const departmentRows = asArray(reports?.departments || reports?.departmentSummaries || reports?.byDepartment);
  const ratingRows = asArray(reports?.ratingDistribution || reports?.ratings || reports?.distribution);
  const cycleRows = asArray(reports?.cycles || reports?.cycleProgress);
  const total = countValue(reports?.totalAppraisals, reports?.summary?.totalAppraisals);
  const completed = countValue(reports?.completedAppraisals, reports?.summary?.completed, reports?.publishedCount);
  const pending = countValue(reports?.pendingReviews, reports?.summary?.pendingReviews);
  const progress = total ? Math.round((completed / total) * 100) : 0;
  const exportCycleReport = () => {
    const rows = cycleRows.map((row) => ({
      cycle: getName(row.cycle || row),
      total: countValue(row.total, row.totalRecords, row.eligibleEmployees),
      completed: countValue(row.completed, row.completedCount, row.published),
      pending: countValue(row.pending, row.pendingCount),
      progress: progressValue(row) ?? 0,
    }));
    if (!rows.length) return;
    const fields = Object.keys(rows[0]);
    const csv = [fields.join(','), ...rows.map((row) => fields.map((field) => `"${String(row[field] ?? '').replace(/"/g, '""')}"`).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'appraisal-cycle-progress.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={exportCycleReport} disabled={!cycleRows.length} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
          <Download size={16} /> Export cycle report
        </button>
      </div>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Appraisals', total],
          ['Completed / published', completed],
          ['Pending reviews', pending],
          ['Completion', `${progress}%`],
        ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{value}</p></div>)}
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900"><BarChart3 size={19} className="text-sky-700" /> Cycle progress</h2>
        {cycleRows.length ? <DataTable rows={cycleRows} columns={[
          ['Cycle', (row) => getName(row.cycle || row)],
          ['Total', (row) => countValue(row.total, row.totalRecords, row.eligibleEmployees)],
          ['Completed', (row) => countValue(row.completed, row.completedCount, row.published)],
          ['Pending', (row) => countValue(row.pending, row.pendingCount)],
          ['Progress', (row) => progressValue(row) == null ? '-' : `${progressValue(row)}%`],
        ]} actions={() => <span className="text-slate-400">—</span>} /> : <p className="text-sm text-slate-500">No cycle report data was returned.</p>}
      </section>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 font-bold text-slate-900">Rating distribution</h2>
          {ratingRows.length ? <div className="space-y-3">{ratingRows.map((row, index) => {
            const value = countValue(row.count, row.total, row.value);
            const max = Math.max(...ratingRows.map((item) => countValue(item.count, item.total, item.value)), 1);
            return <div key={row.rating || row.label || index}>
              <div className="mb-1 flex justify-between text-sm"><span>{row.rating || row.label || row.name || `Rating ${index + 1}`}</span><span>{value}</span></div>
              <div className="h-2 overflow-hidden rounded bg-slate-100"><div className="h-full rounded bg-sky-600" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></div>
            </div>;
          })}</div> : <p className="text-sm text-slate-500">No rating distribution data was returned.</p>}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 font-bold text-slate-900">Department summary</h2>
          {departmentRows.length ? <DataTable rows={departmentRows} columns={[
            ['Department', (row) => getName(row.department || row)],
            ['Employees', (row) => countValue(row.employeeCount, row.eligibleEmployees, row.total)],
            ['Completed', (row) => countValue(row.completed, row.completedCount)],
            ['Average rating', (row) => row.averageRating ?? row.averageScore ?? '-'],
          ]} actions={() => <span className="text-slate-400">—</span>} /> : <p className="text-sm text-slate-500">No department summary data was returned.</p>}
        </section>
      </div>
    </div>
  );
};

const AuditView = ({ records, loading, search, filters, onApplyFilters }) => {
  const [draftFilters, setDraftFilters] = useState(filters);
  const [filterError, setFilterError] = useState('');
  if (loading) return <Loading />;
  const searchValue = String(search || '').toLowerCase();
  const rows = records.filter((row) => `${getName(row.actor || row.performedBy || row.user, row.actorName || '')} ${row.action || row.actionType || row.event || ''} ${row.reason || row.description || ''} ${row.recordId || row.entityId || ''}`.toLowerCase().includes(searchValue));
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900"><FileCheck2 size={19} className="text-sky-700" /> Read-only Appraisal Audit History</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (draftFilters.from && draftFilters.to && draftFilters.from > draftFilters.to) {
          setFilterError('Start date must be on or before end date.');
          return;
        }
        setFilterError('');
        onApplyFilters(draftFilters);
      }} className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <input aria-label="Filter audit actor" value={draftFilters.actor} onChange={(event) => setDraftFilters({ ...draftFilters, actor: event.target.value })} placeholder="Actor ID" className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
        <input aria-label="Filter audit action" value={draftFilters.action} onChange={(event) => setDraftFilters({ ...draftFilters, action: event.target.value })} placeholder="Action" className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
        <label className="text-xs text-slate-500">From<input type="date" value={draftFilters.from} onChange={(event) => setDraftFilters({ ...draftFilters, from: event.target.value })} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-800" /></label>
        <label className="text-xs text-slate-500">To<input type="date" value={draftFilters.to} onChange={(event) => setDraftFilters({ ...draftFilters, to: event.target.value })} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-800" /></label>
        <button type="submit" className="self-end rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white">Apply filters</button>
      </form>
      {filterError && <p role="alert" className="mb-3 text-sm text-rose-700">{filterError}</p>}
      <DataTable rows={rows} columns={[
        ['Actor', (row) => getName(row.actor || row.performedBy || row.user, row.actorName || 'Unknown actor')],
        ['Role', (row) => getName(row.actorRole || row.role, '-')],
        ['Action', (row) => row.action || row.actionType || row.event || '-'],
        ['Workflow changes', (row) => `${row.fromStage || row.previousStage || '-'} → ${row.toStage || row.currentStage || '-'}`],
        ['Timestamp', (row) => formatTimestamp(row.timestamp || row.createdAt)],
        ['Reason', (row) => row.reason || row.description || '-'],
        ['Record reference', (row) => getName(row.record || row.entity || row.reference, row.recordId || row.entityId || '-')],
      ]} actions={() => <span className="text-xs text-slate-400">Read only</span>} />
    </section>
  );
};

const Pagination = ({ page, pagination, itemsCount, onPageChange }) => {
  const total = Number(pagination.total ?? pagination.totalCount ?? pagination.count);
  const limit = Number(pagination.limit ?? pagination.pageSize ?? 20);
  const pages = Number(pagination.totalPages ?? pagination.pages) || (Number.isFinite(total) ? Math.max(1, Math.ceil(total / Math.max(limit, 1))) : undefined);
  const canGoBack = page > 1;
  const canGoForward = pages ? page < pages : itemsCount >= 20;
  if (!canGoBack && !canGoForward && !Number.isFinite(total)) return null;
  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
      <span className="text-slate-500">{Number.isFinite(total) ? `${total} records` : `Page ${page}`}</span>
      <div className="flex gap-2">
        <button type="button" disabled={!canGoBack} onClick={() => onPageChange((value) => Math.max(1, value - 1))} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40">Previous</button>
        <button type="button" disabled={!canGoForward} onClick={() => onPageChange((value) => value + 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40">Next</button>
      </div>
    </div>
  );
};

const normalizedAction = (value) => String(value || '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[\s-]+/g, '_').replace(/^can_/, '');

const cycleAllowsAction = (cycle, role, action) => {
  const allowed = cycle.allowedActions ?? cycle.permissions?.allowedActions;
  const aliases = {
    edit: ['edit', 'update', 'update_cycle'],
    activate: ['activate', 'activate_cycle'],
    close: ['close', 'close_cycle'],
    archive: ['archive', 'archive_cycle'],
    delete: ['delete', 'delete_cycle', 'cancel', 'cancel_cycle'],
  };
  const accepted = aliases[action] || [action];
  if (Array.isArray(allowed)) {
    return allowed.some((entry) => {
      const name = normalizedAction(typeof entry === 'string' ? entry : entry?.action || entry?.name || entry?.key);
      return entry?.enabled !== false && accepted.includes(name);
    });
  }
  if (allowed && typeof allowed === 'object') return accepted.some((name) => allowed[name] === true);
  return ['admin', 'hr'].includes(role);
};

const recordAllowsAction = (record, role, action) => {
  const allowed = record.allowedActions ?? record.permissions?.allowedActions;
  const actionAliases = {
    tl: ['team_lead_review', 'submit_team_lead_review', 'review', 'submit_review'],
    hr: ['hr_review', 'submit_hr_review', 'review', 'submit_review'],
    admin: ['admin_decision', 'final_approval', 'approve', 'reject', 'review', 'submit_review'],
    publish: ['publish', 'publish_result'],
    acknowledge: ['acknowledge', 'acknowledge_result'],
    return: ['return', 'request_revision', 'return_for_revision'],
  };
  if (Array.isArray(allowed)) {
    return allowed.some((entry) => {
      const name = normalizedAction(typeof entry === 'string' ? entry : entry?.action || entry?.name || entry?.key);
      return entry?.enabled !== false && (actionAliases[action] || [action]).includes(name);
    });
  }
  if (allowed && typeof allowed === 'object') {
    return Object.entries(allowed).some(([name, enabled]) =>
      enabled === true && (actionAliases[action] || [action]).includes(normalizedAction(name))
    );
  }

  const stage = normalizedAction(record.currentStage || record.stage || record.workflowStage);
  if (action === 'tl') return role === 'team_leader' && stage.includes('team_lead');
  if (action === 'return') {
    return (role === 'team_leader' && stage.includes('team_lead'))
      || (role === 'hr' && stage.includes('hr'))
      || (role === 'admin' && (stage.includes('admin') || stage.includes('final')));
  }
  if (action === 'hr') return role === 'hr' && stage.includes('hr');
  if (action === 'admin') return role === 'admin' && (stage.includes('admin') || stage.includes('final'));
  if (action === 'publish') {
    return ['admin', 'hr'].includes(role)
      && String(record.status || '').toLowerCase() === 'approved'
      && (stage.includes('publication') || stage.includes('publish'));
  }
  return action === 'acknowledge' && role === 'employee' && String(record.status || '').toLowerCase() === 'published';
};

const getRecordCriteria = (record) => {
  const candidates = [
    record.criteria,
    record.evaluationTemplate?.criteria,
    record.scoringTemplate?.criteria,
    record.cycle?.criteria,
    record.cycle?.evaluationTemplate?.criteria,
    record.appraisalCycle?.criteria,
    record.appraisalCycle?.evaluationTemplate?.criteria,
  ];
  const configured = candidates.find(Array.isArray);
  if (!configured?.length) return criteria.map(([name, weight]) => ({ key: name, name, weight }));
  return configured.map((item) => typeof item === 'string'
    ? { key: item, name: item, weight: undefined }
    : { ...item, key: item.key || item.name || item.label || item.title, name: item.name || item.label || item.title });
};

const getRatingRange = (record) => {
  const scale = record.ratingScale || record.scoringTemplate?.ratingScale || record.cycle?.ratingScale || {};
  const min = Number(scale.min ?? scale.minimum ?? 1);
  const max = Number(scale.max ?? scale.maximum ?? 5);
  return { min: Number.isFinite(min) ? min : 1, max: Number.isFinite(max) ? max : 5 };
};

const getRatingOptions = (record) => {
  const range = getRatingRange(record);
  const scale = record.ratingScale || record.scoringTemplate?.ratingScale || record.cycle?.ratingScale;
  if (Array.isArray(scale)) {
    return scale.map((item, index) => typeof item === 'object'
      ? { value: item.value ?? item.score ?? index + 1, label: item.label || item.name || `${item.value ?? item.score ?? index + 1} - ${item.description || ''}` }
      : { value: index + 1, label: `${index + 1} - ${item}` });
  }
  return Array.from({ length: Math.max(0, Math.min(20, range.max - range.min + 1)) }, (_, index) => {
    const value = range.min + index;
    return { value, label: String(value) };
  });
};

const RecordDrawer = ({ record, role, onClose, onAction, submitting }) => {
  const criteriaList = getRecordCriteria(record);
  const existingRatings = record.teamLeadReview?.criteriaRatings || record.hrReview?.criteriaRatings || {};
  const [ratings, setRatings] = useState(() => normalizeCriteriaRatings(existingRatings, criteriaList));
  const [reviewFields, setReviewFields] = useState({
    strengths: record.teamLeadReview?.strengths || record.hrReview?.strengths || '',
    improvementAreas: record.teamLeadReview?.improvementAreas || record.hrReview?.improvementAreas || '',
    comments: record.teamLeadReview?.comments || record.hrReview?.comments || '',
    recommendation: record.hrReview?.recommendations || record.hrReview?.recommendation || '',
  });
  const [reason, setReason] = useState('');
  const employeeView = role === 'employee';
  const published = String(record.status || '').toLowerCase() === 'published';
  const ratingOptions = getRatingOptions(record);
  const selfAssessment = record.selfAssessment || record.selfAssessmentData;

  const reviewPayload = () => buildAppraisalReviewPayload({
    fields: reviewFields,
    ratings,
    criteria: criteriaList,
    version: record.version,
  });

  const submitReview = (stage) => onAction(stage, record, reviewPayload());
  const canReview = (stage) => recordAllowsAction(record, role, stage);

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-slate-950/30" role="dialog" aria-modal="true" aria-label="Appraisal record details">
      <div className="h-full w-full max-w-2xl overflow-y-auto bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div><p className="text-xs text-sky-700">Appraisal Record</p><h2 className="text-lg font-bold text-slate-900">{getName(record.employee || record.employeeName)}</h2></div>
          <button type="button" onClick={onClose} aria-label="Close appraisal details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            ['Cycle', getName(record.cycle || record.appraisalCycle)],
            ['Current stage', record.currentStage || record.workflowStage || record.stage || '-'],
            ['Status', <StatusBadge key="record-status" status={record.status} />],
            ['Next reviewer', getName(record.nextResponsiblePerson, '-')],
            ['Deadline', formatDate(record.deadline || record.dueDate)],
            ['Score', (published || canSeeUnpublishedScore(record, role)) ? (record.publishedScore ?? record.finalScore ?? '-') : '-'],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-200 p-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 font-semibold text-slate-800">{value}</dd></div>
          ))}
        </dl>
        {record.returnReason && <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"><strong>Returned:</strong> {record.returnReason}</div>}
        {selfAssessment && (
          <RecordSection title="Employee self-assessment">
            <ReadableRecordData value={selfAssessment} />
          </RecordSection>
        )}
        {!employeeView && (
          <>
            {record.teamLeadReview && <RecordSection title="Team Lead review"><ReadableRecordData value={record.teamLeadReview} /></RecordSection>}
            {record.hrReview && <RecordSection title="HR review"><ReadableRecordData value={record.hrReview} /></RecordSection>}
            {Array.isArray(record.revisionHistory) && <RecordSection title="Revision history"><RecentActivity items={record.revisionHistory} /></RecordSection>}
          </>
        )}
        {employeeView && published && (record.publishedFeedback || record.employeeVisibleFeedback) && (
          <RecordSection title="Published feedback">
            <p className="whitespace-pre-wrap text-sm text-slate-700">{record.publishedFeedback || record.employeeVisibleFeedback}</p>
          </RecordSection>
        )}

        {(canReview('tl') || canReview('hr')) && (
          <form onSubmit={(event) => { event.preventDefault(); submitReview(canReview('tl') ? 'tl' : 'hr'); }} className="mt-5 space-y-3 rounded-xl border border-slate-200 p-4">
            <h3 className="font-bold text-slate-900">{canReview('tl') ? 'Team Leader review' : 'HR review'}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {criteriaList.map((criterion, index) => (
                <label key={criterion.name || index} className="text-xs font-semibold text-slate-600">
                  {criterion.name || `Criterion ${index + 1}`}{criterion.weight != null && ` (${criterion.weight}%)`}
                  <select value={ratings[criterion.name] || ''} onChange={(event) => setRatings((previous) => ({ ...previous, [criterion.name]: Number(event.target.value) }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm">
                    <option value="">Select rating</option>{ratingOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {[
              ['strengths', 'Strengths'],
              ['improvementAreas', 'Improvement areas'],
              ['comments', 'Comments'],
              ...(canReview('hr') ? [['recommendation', 'Recommendation']] : []),
            ].map(([key, label]) => (
              <label key={key} className="block text-xs font-semibold text-slate-600">{label}
                <textarea value={reviewFields[key]} onChange={(event) => setReviewFields((previous) => ({ ...previous, [key]: event.target.value }))} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" />
              </label>
            ))}
            {recordAllowsAction(record, role, 'return') && (
              <label className="block text-xs font-semibold text-slate-600">Reason for return
                <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" />
              </label>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {recordAllowsAction(record, role, 'return') && <button type="button" disabled={submitting || reason.trim().length < 3} onClick={() => onAction('return', record, { reason: reason.trim(), version: record.version })} className="rounded-lg border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50">Return for correction</button>}
              <button type="submit" disabled={submitting || criteriaList.some((criterion) => !ratings[criterion.name])} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{canReview('tl') ? 'Submit to HR' : 'Submit to Admin'}</button>
            </div>
          </form>
        )}

        {role === 'admin' && canReview('admin') && (
          <div className="mt-5 space-y-3 rounded-xl border border-slate-200 p-4">
            <h3 className="font-bold text-slate-900">Final decision</h3>
            <label className="block text-xs font-semibold text-slate-600">Decision reason
              <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" />
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" disabled={submitting || reason.trim().length < 3} onClick={() => onAction('reject', record, { decision: 'Rejected', reason: reason.trim(), version: record.version })} className="rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50">Reject</button>
              <button type="button" disabled={submitting || reason.trim().length < 3} onClick={() => onAction('return', record, { reason: reason.trim(), version: record.version })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Return</button>
              <button type="button" disabled={submitting || reason.trim().length < 3} onClick={() => onAction('admin', record, { decision: 'Approved', reason: reason.trim(), version: record.version })} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve appraisal</button>
            </div>
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {recordAllowsAction(record, role, 'publish') && <button type="button" disabled={submitting} onClick={() => onAction('publish', record, { version: record.version })} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Publish result</button>}
          {recordAllowsAction(record, role, 'acknowledge') && <button type="button" disabled={submitting} onClick={() => onAction('acknowledge', record, { version: record.version, acknowledged: true })} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Acknowledge result</button>}
        </div>
      </div>
    </div>
  );
};

const RecordSection = ({ title, children }) => (
  <section className="mt-4 rounded-xl border border-slate-200 p-4">
    <h3 className="mb-2 font-bold text-slate-900">{title}</h3>{children}
  </section>
);

const ReadableRecordData = ({ value }) => {
  const source = value?.fields && typeof value.fields === 'object' ? { ...value, ...value.fields } : value;
  if (!source || typeof source !== 'object') return <p className="text-sm text-slate-600">{String(source || '-')}</p>;
  const entries = Object.entries(source).filter(([key, item]) =>
    !['version', 'updatedAt', 'createdAt', 'draft'].includes(key) && item != null && item !== ''
  );
  if (!entries.length) return <p className="text-sm text-slate-500">No review details were recorded.</p>;
  const formatValue = (item) => {
    if (Array.isArray(item)) return item.map(formatValue).join(', ');
    if (item && typeof item === 'object') {
      return Object.entries(item).map(([field, detail]) => `${field}: ${formatValue(detail)}`).join(' · ');
    }
    return String(item);
  };
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {entries.map(([key, item]) => (
        <div key={key} className="rounded-lg bg-slate-50 p-3">
          <dt className="text-xs font-medium capitalize text-slate-500">{key.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ')}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800">
            {formatValue(item)}
          </dd>
        </div>
      ))}
    </dl>
  );
};

const formatIssueValue = (value) => {
  if (value === undefined || value === null || value === '') return '';
  if (Array.isArray(value)) return value.map(formatIssueValue).filter(Boolean).join('; ');
  if (typeof value !== 'object') return String(value);
  const message = value.message || value.msg || value.reason || value.error || value.detail;
  if (message !== undefined) return formatIssueValue(message);
  return Object.entries(value)
    .filter(([key]) => !/id$/i.test(key))
    .map(([key, item]) => `${key}: ${formatIssueValue(item)}`)
    .filter((entry) => !entry.endsWith(': '))
    .join('; ');
};

const firstProvided = (...values) => values.find((value) => value !== undefined && value !== null && value !== '');
const reviewerAssignmentCount = (value) => {
  if (Array.isArray(value)) return value.length;
  if (value && typeof value === 'object') {
    return firstProvided(value.count, value.total, value.items?.length, value.employees?.length) ?? 'Not provided';
  }
  return value ?? 'Not provided';
};

const toIssueList = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.trim() ? [value] : [];
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value.items)) return value.items;
  if (Array.isArray(value.employees)) return value.employees;
  if ('count' in value || 'total' in value) return [];
  return [value];
};

const getActivationIssueCategory = (issue, fallback = '') => {
  const code = String(issue?.code || issue?.type || issue?.category || issue?.status || issue?.reason || '').toUpperCase();
  if (code.includes('REVIEWER_ASSIGNMENT_MISSING') || code.includes('MISSING') || code === 'UNASSIGNED') {
    return 'Missing reviewer assignment';
  }
  if (code.includes('REVIEWER_ROLE_INVALID') || code.includes('ROLE_INVALID')) {
    return 'Reviewer role invalid';
  }
  if (code.includes('REVIEWER_INACTIVE') || code.includes('INACTIVE')) {
    return 'Reviewer inactive';
  }
  if (code.includes('SELF_REVIEW') || code.includes('SELF_ASSIGNMENT')) {
    return 'Self-review prohibited';
  }
  if (code.includes('INVALID') || code.includes('UNAUTHORIZED') || code.includes('CROSS_COMPANY')) {
    return 'Invalid reviewer assignment';
  }
  if (fallback) return fallback;
  return 'Reviewer assignment issue';
};

const getActivationIssueRows = (details) => {
  const readiness = details && typeof details === 'object' && !Array.isArray(details) ? details : {};
  const issueCandidates = [
    ...toIssueList(readiness.issues),
    ...toIssueList(readiness.missingReviewerEmployees).map((issue) => ({ ...(typeof issue === 'object' ? issue : { message: issue }), _categoryFallback: 'Missing reviewer assignment' })),
    ...toIssueList(readiness.missingReviewerAssignmentDetails).map((issue) => ({ ...(typeof issue === 'object' ? issue : { message: issue }), _categoryFallback: 'Missing reviewer assignment' })),
    ...toIssueList(readiness.employeesMissingReviewers).map((issue) => ({ ...(typeof issue === 'object' ? issue : { message: issue }), _categoryFallback: 'Missing reviewer assignment' })),
    ...toIssueList(readiness.invalidReviewerEmployees).map((issue) => ({ ...(typeof issue === 'object' ? issue : { message: issue }), _categoryFallback: 'Invalid reviewer assignment' })),
    ...toIssueList(readiness.invalidReviewerAssignmentDetails).map((issue) => ({ ...(typeof issue === 'object' ? issue : { message: issue }), _categoryFallback: 'Invalid reviewer assignment' })),
    ...toIssueList(readiness.employeesWithInvalidReviewers).map((issue) => ({ ...(typeof issue === 'object' ? issue : { message: issue }), _categoryFallback: 'Invalid reviewer assignment' })),
  ];
  const rows = new Map();
  issueCandidates.forEach((issue, index) => {
    const item = typeof issue === 'string' ? { message: issue } : issue || {};
    const employee = item.employee || item.employeeDetails || {};
    const rawEmployeeName = item.employeeName || item.name || getName(employee, '');
    const employeeName = typeof rawEmployeeName === 'string' ? rawEmployeeName : getName(rawEmployeeName, '');
    const rawEmployeeCode = item.employeeCode || item.employeeIDCode || employee.employeeCode || employee.code || '';
    const employeeCode = typeof rawEmployeeCode === 'string' || typeof rawEmployeeCode === 'number' ? String(rawEmployeeCode) : '';
    const code = String(item.code || item.type || item.category || item.status || '').toUpperCase();
    const category = getActivationIssueCategory(item, item._categoryFallback);
    const defaultAction = category === 'Missing reviewer assignment'
      ? 'Assign an active, authorized Team Lead to this employee, then refresh readiness.'
      : category === 'Reviewer role invalid'
        ? 'Select an active Team Lead authorized for this employee and cycle, then refresh readiness.'
        : category === 'Reviewer inactive'
          ? 'Replace the inactive reviewer with an active, authorized Team Lead, then refresh readiness.'
          : category === 'Self-review prohibited'
            ? 'Select a different authorized reviewer; employees cannot review their own appraisal.'
          : 'Correct the reviewer assignment using an active, authorized Team Lead, then refresh readiness.';
    const recommendedAction = item.recommendedAction || item.action || item.message || item.reason
      || item.validationMessage || defaultAction;
    const employeeIdentity = getReferenceId(item.employeeId)
      || getReferenceId(employee)
      || `issue-${index}`;
    const key = `${employeeIdentity}:${code || category}`;
    if (!rows.has(key)) {
      rows.set(key, {
        key,
        employeeName: employeeName || 'Employee name unavailable',
        employeeCode: employeeCode || '-',
        category,
        recommendedAction: formatIssueValue(recommendedAction) || defaultAction,
      });
    }
  });
  return [...rows.values()];
};

const ActivationIssueTable = ({ rows }) => rows.length > 0 && (
  <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
    <table className="w-full min-w-[640px] text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
        <tr>
          <th className="px-3 py-2">Employee</th>
          <th className="px-3 py-2">Employee code</th>
          <th className="px-3 py-2">Issue category</th>
          <th className="px-3 py-2">Recommended action</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((row) => (
          <tr key={row.key}>
            <td className="px-3 py-2 font-medium text-slate-800">{row.employeeName}</td>
            <td className="px-3 py-2 text-slate-600">{row.employeeCode}</td>
            <td className="px-3 py-2 text-rose-700">{row.category}</td>
            <td className="px-3 py-2 text-slate-700">{row.recommendedAction}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const ActivationValidationDetails = ({ details, cycle = {} }) => {
  const readiness = details && typeof details === 'object' && !Array.isArray(details) ? details : {};
  const counts = readiness.counts || readiness.summary || {};
  const reviewerSummary = readiness.reviewerAssignments || readiness.reviewers || {};
  const issueRows = getActivationIssueRows(readiness);
  const employeeCount = firstProvided(
    readiness.eligibleEmployees, readiness.eligibleEmployeeCount, readiness.eligibleEmployeesCount,
    counts.eligibleEmployees, counts.eligibleEmployeeCount,
    cycle.eligibleEmployees, cycle.eligibleEmployeeCount, cycle.eligibleEmployeesCount, cycle.eligibility?.count,
  );
  const validCount = firstProvided(
    readiness.validReviewerAssignments, readiness.validReviewerAssignmentCount, readiness.validReviewers,
    counts.validReviewerAssignments, counts.validReviewerAssignmentCount,
    reviewerSummary.valid, reviewerSummary.validCount,
  );
  const missingCount = firstProvided(
    readiness.missingReviewerAssignmentCount, readiness.missingReviewerAssignmentsCount,
    counts.missingReviewerAssignments, reviewerSummary.missingCount,
    reviewerAssignmentCount(readiness.missingReviewerAssignments) === 'Not provided'
      ? undefined : reviewerAssignmentCount(readiness.missingReviewerAssignments),
  );
  const invalidCount = firstProvided(
    readiness.invalidReviewerAssignmentCount, readiness.invalidReviewerAssignmentsCount,
    counts.invalidReviewerAssignments, reviewerSummary.invalidCount,
    reviewerAssignmentCount(readiness.invalidReviewerAssignments) === 'Not provided'
      ? undefined : reviewerAssignmentCount(readiness.invalidReviewerAssignments),
  );
  const otherErrors = toIssueList(readiness.errors);
  const known = details !== undefined && details !== null;
  const readinessValue = readiness.ready === true ? 'Ready' : readiness.ready === false ? 'Not ready' : 'Unknown';

  if (!known && employeeCount === undefined) {
    return <p className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">Eligibility and reviewer readiness could not be determined.</p>;
  }

  return (
    <section className="mt-5 rounded-lg border border-slate-200 p-3" aria-label="Appraisal activation readiness">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ['Eligible employees', employeeCount ?? 'Unknown', 'text-slate-800'],
          ['Valid reviewer assignments', reviewerAssignmentCount(validCount), 'text-slate-800'],
          ['Missing reviewer assignments', reviewerAssignmentCount(missingCount), 'text-amber-700'],
          ['Invalid reviewer assignments', reviewerAssignmentCount(invalidCount), 'text-rose-700'],
          ['Activation readiness', readinessValue, readiness.ready === false ? 'text-rose-700' : 'text-slate-800'],
        ].map(([label, value, color]) => (
          <div key={label}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className={`mt-1 font-semibold ${color}`}>{value}</p>
          </div>
        ))}
      </div>
      {issueRows.length > 0 ? (
        <>
          <h4 className="mt-4 font-semibold">Employee validation issues ({issueRows.length})</h4>
          <ActivationIssueTable rows={issueRows} />
        </>
      ) : (
        (Number(missingCount) > 0 || Number(invalidCount) > 0) && (
          <p className="mt-3 text-sm text-amber-800">The backend reported reviewer issues but did not provide employee-level details. Open reviewer configuration to inspect and correct assignments.</p>
        )
      )}
      {otherErrors.length > 0 && (
        <div className="mt-3">
          <h4 className="font-semibold">Additional activation errors</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {otherErrors.map((issue, index) => <li key={`readiness-error-${index}`}>{formatIssueValue(issue)}</li>)}
          </ul>
        </div>
      )}
      {readiness.ready === false && (
        <p className="mt-3 text-xs font-medium text-rose-700">Activation is blocked until every reviewer validation issue is resolved and readiness is refreshed.</p>
      )}
    </section>
  );
};

const CycleDrawer = ({ cycle, onClose }) => (
  <div className="fixed inset-0 z-[70] flex justify-end bg-slate-950/30" role="dialog" aria-modal="true">
    <div className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div><p className="text-xs text-sky-700">Appraisal Cycle</p><h2 className="text-lg font-bold text-slate-900">{getName(cycle, 'Unnamed cycle')}</h2></div>
        <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {[
          ['Status', cycle.status || cycle.cycleStatus || '-'],
          ['Frequency', cycle.frequency || '-'],
          ['Start date', cycle.startDate],
          ['End date', cycle.endDate],
          ['Self-assessment deadline', cycle.selfAssessmentDeadline],
          ['Team Lead deadline', cycle.teamLeadReviewDeadline || cycle.teamLeadDeadline],
          ['HR review deadline', cycle.hrReviewDeadline || cycle.hrDeadline],
          ['Admin approval deadline', cycle.adminApprovalDeadline || cycle.adminDeadline],
          ['Publication deadline', cycle.publicationDeadline],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-slate-200 p-3">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-1 font-semibold text-slate-800">{label.toLowerCase().includes('date') || label.toLowerCase().includes('deadline') ? formatDate(value) : value}</dd>
          </div>
        ))}
      </dl>
      {cycle.description && <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600">{cycle.description}</p>}
      <ActivationValidationDetails details={getCycleReadiness(cycle) || cycle} cycle={cycle} />
      {cycle.eligibility && <RecordSection title="Eligibility configuration"><ReadableRecordData value={cycle.eligibility} /></RecordSection>}
      {(cycle.reviewerAssignments || cycle.reviewers) && <RecordSection title="Reviewer assignments"><ReadableRecordData value={cycle.reviewerAssignments || cycle.reviewers} /></RecordSection>}
      {(cycle.scoringTemplate || cycle.criteria) && <RecordSection title="Scoring template"><ReadableRecordData value={cycle.scoringTemplate || { criteria: cycle.criteria }} /></RecordSection>}
    </div>
  </div>
);

export default AppraisalView;
