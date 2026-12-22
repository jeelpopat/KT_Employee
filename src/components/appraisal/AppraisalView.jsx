import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, BarChart3, CalendarDays, ClipboardCheck, Download,
  Clock3, FileCheck2, History, Loader2, Plus, RefreshCw, Search, Send,
  ShieldCheck, Users, X
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { appraisalApi, getAppraisalActivationDetails, getAppraisalErrorMessage, getAppraisalFieldErrors, normalizeAppraisalCollection, unwrapAppraisalResponse } from '../../services/appraisalService.js';
import { getUserCompanyId } from '../../utils/auth.js';
import { APPRAISAL_CYCLE_FIELDS, validateAppraisalCycle } from '../../utils/appraisalCycleValidation.js';
import {
  buildSelfAssessmentPayload,
  getSelfAssessmentRecordId,
  getSelfAssessmentFormValues,
  isEditableSelfAssessment,
} from '../../utils/appraisalSelfAssessment.js';
import { showToast } from '../common/Toast.jsx';

const criteria = [
  ['Work Quality', 20], ['Productivity', 20], ['Technical / Role Skills', 15],
  ['Communication', 10], ['Teamwork', 10], ['Problem Solving', 10],
  ['Punctuality & Discipline', 10], ['Learning & Growth', 5],
];

const asArray = (value) => {
  return normalizeAppraisalCollection(value).items;
};

const getName = (value, fallback = '-') => {
  if (typeof value === 'string') return value;
  return value?.name || value?.fullName || value?.employeeName || value?.designation || fallback;
};

const getId = (value) => value?.id || value?._id || '';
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
const getCycleReadiness = (cycle) => cycle?.activationReadiness
  || cycle?.readiness
  || cycle?.reviewerValidation
  || (cycle?.ready !== undefined || cycle?.validReviewerAssignments !== undefined ? cycle : undefined);
const cycleReadinessFailed = (cycle, activationFailure) =>
  getCycleReadiness(cycle)?.ready === false
  || (activationFailure?.cycleId === getId(cycle) && activationFailure.details?.ready === false);
const getEligibleEmployeeCount = (cycle) => {
  const readiness = getCycleReadiness(cycle);
  return [
    readiness?.eligibleEmployees, readiness?.eligibleEmployeeCount, readiness?.eligibleEmployeesCount,
    cycle?.eligibleEmployees, cycle?.eligibleEmployeeCount, cycle?.eligibleEmployeesCount,
    cycle?.eligibility?.count,
  ].find((value) => value !== undefined && value !== null && value !== '');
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
  const [editingCycle, setEditingCycle] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [cycleForm, setCycleForm] = useState({
    name: '', description: '', frequency: 'Yearly', startDate: '', endDate: '',
    selfAssessmentDeadline: '', teamLeadDeadline: '', hrDeadline: '',
    adminDeadline: '', publicationDeadline: '',
  });
  const [selectedCycle, setSelectedCycle] = useState(null);
  const requestRef = useRef({ controller: null, id: 0 });
  const companyId = getUserCompanyId(user);
  const userIdentity = user?._id || user?.id || user?.userId || user?.employeeId || '';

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
    const roleTabs = {
      admin: ['dashboard', 'cycles', 'records', 'final', 'increments', 'history', 'reports', 'audit'],
      hr: ['dashboard', 'cycles', 'records', 'hr-review', 'increments', 'history', 'reports', 'audit'],
      team_leader: ['dashboard', 'records', 'pending', 'history', 'self'],
      employee: ['dashboard', 'self', 'history'],
    };
    if (!roleTabs[userRole]?.includes(target)) {
      setLoading(false);
      setError('You do not have access to this appraisal section.');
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
        if (!companyId) throw new Error('Your account is missing a company ID required to load authorized audit history.');
        const result = await appraisalApi.audit({
          page, limit: 20, companyId: companyId || undefined, module: 'appraisal',
          entityType: 'appraisal', search: debouncedSearch || undefined,
          actorId: auditFilters.actor || undefined,
          actionType: auditFilters.action || undefined,
          startDate: auditFilters.from ? `${auditFilters.from}T00:00:00.000Z` : undefined,
          endDate: auditFilters.to ? `${auditFilters.to}T23:59:59.999Z` : undefined,
        }, { signal });
        if (requestRef.current.id !== requestId) return;
        setAuditRecords(asArray(result));
        setPagination(normalizeAppraisalCollection(result).pagination);
      }
    } catch (requestError) {
      if (requestError?.name === 'AbortError' || requestError?.code === 'ERR_CANCELED') return;
      if (requestRef.current.id !== requestId) return;
      setError(getAppraisalErrorMessage(requestError));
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
      try {
        await action();
      } catch (requestError) {
        options.onError?.(requestError);
        if (tab === 'cycles') {
          setCycleFormErrors((previous) => ({ ...previous, ...getAppraisalFieldErrors(requestError) }));
        }
        if (requestError?.response?.status === 409 && selectedRecord && getId(selectedRecord)) {
          try {
            setSelectedRecord(await appraisalApi.getRecord(getId(selectedRecord)));
          } catch (refreshError) {
            console.error('Could not refresh conflicted appraisal record:', refreshError);
          }
        }
        showToast(getAppraisalErrorMessage(requestError), 'error');
        setError(getAppraisalErrorMessage(requestError));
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
    if (saved) {
      setShowCycleForm(false);
      setEditingCycle(null);
      setCycleFormErrors({});
    }
  };

  const activateAppraisalCycle = async (cycle) => {
    const cycleId = getId(cycle);
    if (!cycleId) {
      showToast('Cannot activate this cycle: cycle ID is missing.', 'error');
      return;
    }
    let currentCycle;
    try {
      currentCycle = await appraisalApi.getCycle(cycleId);
      setCycles((previous) => previous.map((item) => getId(item) === cycleId ? currentCycle : item));
      setSelectedCycle((previous) => getId(previous) === cycleId ? currentCycle : previous);
    } catch (requestError) {
      showToast(`Could not check current cycle readiness: ${getAppraisalErrorMessage(requestError)}`, 'error');
      return;
    }

    const readiness = getCycleReadiness(currentCycle);
    if (readiness?.ready === false) {
      setActivationFailure({
        cycleId,
        details: readiness,
        status: currentCycle.status || currentCycle.cycleStatus || '',
        message: 'Backend readiness validation failed. Resolve the reviewer assignment issues before activation.',
      });
      return;
    }
    const eligibleCount = getEligibleEmployeeCount(currentCycle);
    const reviewerStatus = readiness?.ready === true ? 'Ready' : 'Not provided by API';
    const reviewerSummary = readiness?.reviewerAssignments || readiness?.reviewers || {};
    const reviewerCounts = readiness
      ? `Valid reviewers: ${reviewerAssignmentCount(readiness.validReviewerAssignments ?? readiness.validReviewers ?? reviewerSummary.validCount ?? reviewerSummary.valid)}, missing: ${reviewerAssignmentCount(readiness.missingReviewerAssignments ?? readiness.missingReviewerEmployees ?? reviewerSummary.missing, readiness.missingReviewerAssignmentCount ?? readiness.missingReviewerAssignmentsCount ?? reviewerSummary.missingCount)}, invalid: ${reviewerAssignmentCount(readiness.invalidReviewerAssignments ?? readiness.invalidReviewerEmployees ?? reviewerSummary.invalid, readiness.invalidReviewerAssignmentCount ?? readiness.invalidReviewerAssignmentsCount ?? reviewerSummary.invalidCount)}`
      : 'Reviewer assignment counts: Not provided by API';
    if (!window.confirm(
      `Activate "${getName(currentCycle, 'this cycle')}"?\nEligible employees: ${eligibleCount ?? 'Not provided by API'}\nReviewer readiness: ${reviewerStatus}\n${reviewerCounts}`
    )) {
      return;
    }
    setActivationFailure(null);
    let activationResponse;
    const activated = await runAction('Appraisal cycle activated.', async () => {
      activationResponse = await appraisalApi.activateCycle(cycleId);
    }, {
      suppressSuccessToast: true,
      onError: (requestError) => {
        const details = getAppraisalActivationDetails(requestError);
        setActivationFailure({
          cycleId,
          details,
          message: getAppraisalErrorMessage(requestError),
        });
      },
    });
    if (!activated) {
      try {
        const refreshedCycle = await appraisalApi.getCycle(cycleId);
        setCycles((previous) => previous.map((item) => getId(item) === cycleId ? refreshedCycle : item));
        setSelectedCycle((previous) => getId(previous) === cycleId ? refreshedCycle : previous);
        const status = refreshedCycle.status || refreshedCycle.cycleStatus || '';
        setActivationFailure((previous) => previous?.cycleId === cycleId
          ? { ...previous, status: String(status) }
          : previous);
      } catch (refreshError) {
        setError(`Activation was not confirmed. Could not refresh the cycle status: ${getAppraisalErrorMessage(refreshError)}`);
      }
      return;
    }

    try {
      const [refreshedCycle, recordResult] = await Promise.all([
        appraisalApi.getCycle(cycleId),
        appraisalApi.listRecords({ page: 1, limit: 20 }),
      ]);
      setCycles((previous) => previous.map((item) => getId(item) === cycleId ? refreshedCycle : item));
      setSelectedCycle(refreshedCycle);
      setRecords(asArray(recordResult));

      const refreshedStatus = String(refreshedCycle.status || refreshedCycle.cycleStatus || '')
        .toLowerCase().replace(/[\s-]+/g, '_');
      if (!['active', 'in_progress', 'ongoing'].includes(refreshedStatus)) {
        const message = refreshedStatus
          ? `The activation response succeeded, but refreshed cycle details report status "${refreshedCycle.status || refreshedCycle.cycleStatus}".`
          : 'The activation response succeeded, but refreshed cycle details did not confirm an Active status.';
        setActivationFailure({ cycleId, status: refreshedCycle.status || refreshedCycle.cycleStatus, message });
        setError(message);
        return;
      }

      const activationResult = unwrapAppraisalResponse(activationResponse);
      const generatedCountCandidates = [
        activationResult?.generatedRecordCount,
        activationResult?.generatedRecordsCount,
        activationResult?.createdRecordCount,
        activationResult?.recordsCreated,
        activationResult?.records?.length,
        activationResponse?.data?.generatedRecordCount,
        activationResponse?.data?.generatedRecordsCount,
        activationResponse?.data?.createdRecordCount,
        activationResponse?.data?.recordsCreated,
        activationResponse?.data?.records?.length,
        refreshedCycle.generatedRecordCount,
      ];
      const generatedCount = generatedCountCandidates.find((value) =>
        value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value))
      );
      if (generatedCount !== undefined) {
        showToast(`Appraisal cycle activated. ${Number(generatedCount)} employee appraisal record(s) generated.`, 'success');
      } else {
        showToast('Appraisal cycle activated. The backend did not include a generated record count.', 'success');
      }
    } catch (refreshError) {
      setError(`The activation request succeeded, but cycle details or employee appraisal records could not be refreshed: ${getAppraisalErrorMessage(refreshError)}`);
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
    await runAction(
      `Appraisal cycle ${actionLabel}d.`,
      () => action === 'close' ? appraisalApi.closeCycle(cycleId) : appraisalApi.archiveCycle(cycleId)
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
    if (['return', 'reject'].includes(stage) && !String(payload.reason || '').trim()) {
      showToast('A reason is required for this action.', 'error');
      return;
    }
    const action = stage === 'tl'
      ? () => appraisalApi.teamLeadReview(id, payload)
      : stage === 'hr'
        ? () => appraisalApi.hrReview(id, payload)
        : stage === 'admin'
          ? () => appraisalApi.adminDecision(id, payload)
          : stage === 'publish'
            ? () => appraisalApi.publish(id)
            : stage === 'acknowledge'
              ? () => appraisalApi.acknowledge(id, payload)
                : stage === 'return'
                  ? () => userRole === 'hr'
                    ? appraisalApi.hrReview(id, { ...payload, decision: 'return' })
                    : userRole === 'admin'
                      ? appraisalApi.adminDecision(id, { ...payload, decision: 'return' })
                      : appraisalApi.teamLeadReview(id, { ...payload, decision: 'return' })
                  : userRole === 'admin'
                    ? () => appraisalApi.adminDecision(id, payload)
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

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => load(tab)} className="font-semibold underline">Retry</button>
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
              <option value="">All statuses</option><option>Draft</option><option>Active</option><option>Closed</option><option>Archived</option>
            </select>
          </div>
          {loading && !loadedTabs.has(tab) ? <Loading /> : (
            <DataTable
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
                ['Progress', (row) => progressValue(row) == null ? '-' : `${progressValue(row)}%`],
              ]}
              actions={(row) => {
                const cycleId = getId(row);
                const isDraft = String(row.status || row.cycleStatus || '').trim().toLowerCase() === 'draft';
                const canManage = isAdmin || isHr;
                return (
                  <div className="flex justify-end gap-3">
                    <button type="button" onClick={() => openCycle(row)} className="text-xs font-semibold text-sky-700">View</button>
                    {canManage && isDraft && cycleId && cycleAllowsAction(row, userRole, 'edit') && (
                      <button type="button" disabled={loading} onClick={() => editCycle(row)} className="text-xs font-semibold text-slate-700 disabled:opacity-50">
                        Edit
                      </button>
                    )}
                    {canManage && isDraft && cycleId && cycleAllowsAction(row, userRole, 'activate') && (
                      <button type="button" disabled={loading || cycleReadinessFailed(row, activationFailure)} title={cycleReadinessFailed(row, activationFailure) ? 'Resolve reviewer readiness issues before activation.' : undefined} onClick={() => activateAppraisalCycle(row)} className="text-xs font-semibold text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
                        Activate
                      </button>
                    )}
                    {canManage && cycleId && cycleAllowsAction(row, userRole, 'close') && (
                      <button type="button" disabled={loading} onClick={() => updateCycleStatus(row, 'close')} className="text-xs font-semibold text-amber-700 disabled:opacity-50">Close</button>
                    )}
                    {canManage && cycleId && cycleAllowsAction(row, userRole, 'archive') && (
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

const DataTable = ({ rows, columns, actions }) => (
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
        )) : <tr><td colSpan={columns.length + 1} className="px-4 py-12 text-center text-slate-500">No appraisal records found.</td></tr>}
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

const CycleForm = ({ form, errors, setForm, onSubmit, onCancel, submitting, editing }) => (
  <form onSubmit={onSubmit} noValidate className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-4 flex items-center justify-between"><h2 className="font-bold text-slate-900">{editing ? 'Edit Appraisal Cycle' : 'New Appraisal Cycle'}</h2><button type="button" onClick={onCancel} aria-label="Close cycle form" className="text-slate-400"><X size={19} /></button></div>
    <p className="mb-3 text-xs text-slate-500"><span className="font-bold text-rose-600">*</span> Required. Review deadlines must follow this order: Self-assessment, Team Lead, HR, Admin, Publication. Description is optional.</p>
    <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      Eligibility selection, reviewer assignment, and scoring-template editing are not exposed by the appraisal API contract available to this frontend. Readiness is checked and displayed when the backend returns it.
    </p>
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
              aria-describedby={errors[key] ? `appraisal-cycle-${key}-error` : undefined}
              value={form[key]}
              onChange={(event) => setForm({ ...form, [key]: event.target.value })}
              className={`mt-1 h-10 w-full rounded-lg border px-3 text-sm ${errors[key] ? 'border-rose-500' : 'border-slate-300'}`}
            />
          )}
          {errors[key] && <span id={`appraisal-cycle-${key}-error`} className="mt-1 block font-normal text-rose-600">{errors[key]}</span>}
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
  const initialValues = getSelfAssessmentFormValues(record);
  const [payload, setPayload] = useState(initialValues.fields);
  const [ratings, setRatings] = useState(initialValues.criteriaRatings);
  const criteriaList = getRecordCriteria(record);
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
  if (action === 'publish') return role === 'admin' && String(record.status || '').toLowerCase().includes('approved');
  return action === 'acknowledge' && role === 'employee' && String(record.status || '').toLowerCase() === 'published';
};

const getRecordCriteria = (record) => {
  const candidates = [
    record.criteria,
    record.scoringTemplate?.criteria,
    record.cycle?.criteria,
    record.appraisalCycle?.criteria,
  ];
  const configured = candidates.find(Array.isArray);
  if (!configured?.length) return criteria.map(([name, weight]) => ({ name, weight }));
  return configured.map((item) => typeof item === 'string'
    ? { name: item, weight: undefined }
    : { ...item, name: item.name || item.label || item.title });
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
  const [ratings, setRatings] = useState(record.teamLeadReview?.criteriaRatings || record.hrReview?.criteriaRatings || {});
  const [reviewFields, setReviewFields] = useState({
    strengths: record.teamLeadReview?.strengths || record.hrReview?.strengths || '',
    improvementAreas: record.teamLeadReview?.improvementAreas || record.hrReview?.improvementAreas || '',
    comments: record.teamLeadReview?.comments || record.hrReview?.comments || '',
    recommendation: record.hrReview?.recommendation || '',
  });
  const [reason, setReason] = useState('');
  const employeeView = role === 'employee';
  const published = String(record.status || '').toLowerCase() === 'published';
  const criteriaList = getRecordCriteria(record);
  const ratingOptions = getRatingOptions(record);
  const selfAssessment = record.selfAssessment || record.selfAssessmentData;

  const reviewPayload = (draft) => ({
    ...reviewFields,
    criteriaRatings: ratings,
    version: record.version,
    draft,
  });

  const submitReview = (stage) => onAction(stage, record, reviewPayload(false));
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
              <button type="button" disabled={submitting} onClick={() => onAction(canReview('tl') ? 'tl' : 'hr', record, { ...reviewPayload(true) })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Save draft</button>
              {recordAllowsAction(record, role, 'return') && <button type="button" disabled={submitting || !reason.trim()} onClick={() => onAction('return', record, { reason: reason.trim(), version: record.version })} className="rounded-lg border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50">Return for correction</button>}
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
              <button type="button" disabled={submitting || !reason.trim()} onClick={() => onAction('reject', record, { decision: 'reject', reason: reason.trim(), version: record.version })} className="rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50">Reject</button>
              <button type="button" disabled={submitting || !reason.trim()} onClick={() => onAction('return', record, { reason: reason.trim(), version: record.version })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Return</button>
              <button type="button" disabled={submitting} onClick={() => onAction('admin', record, { decision: 'approve', version: record.version })} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve appraisal</button>
            </div>
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {recordAllowsAction(record, role, 'publish') && <button type="button" disabled={submitting} onClick={() => onAction('publish', record)} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Publish result</button>}
          {recordAllowsAction(record, role, 'acknowledge') && <button type="button" disabled={submitting} onClick={() => onAction('acknowledge', record)} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Acknowledge result</button>}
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

const firstProvided = (...values) => values.find((value) => value !== undefined && value !== null && value !== '');
const reviewerAssignmentCount = (value, explicitCount) => {
  const count = firstProvided(explicitCount, value);
  if (Array.isArray(count)) return count.length;
  if (count && typeof count === 'object') {
    return firstProvided(count.count, count.total, count.items?.length, count.employees?.length) ?? 'Not provided';
  }
  return count ?? 'Not provided';
};

const formatIssueValue = (value) => {
  if (value === undefined || value === null || value === '') return '';
  if (Array.isArray(value)) return value.map(formatIssueValue).filter(Boolean).join('; ');
  if (typeof value !== 'object') return String(value);
  const message = value.message || value.msg || value.reason || value.error || value.detail;
  if (message !== undefined) return formatIssueValue(message);
  return Object.entries(value).map(([key, item]) => `${key}: ${formatIssueValue(item)}`).join('; ');
};

const formatActivationIssue = (issue) => {
  if (typeof issue === 'string') return issue;
  if (!issue || typeof issue !== 'object') return String(issue ?? 'Reviewer assignment issue');
  const employee = issue.employee || issue.employeeDetails || issue.employeeName || issue.name;
  const employeeName = employee ? getName(employee, '') : '';
  const rawEmployeeId = issue.employeeCode || issue.employeeId || issue.employeeID || getId(employee);
  const employeeId = rawEmployeeId && typeof rawEmployeeId === 'object'
    ? getId(rawEmployeeId) || getName(rawEmployeeId, '')
    : rawEmployeeId;
  const person = [employeeName, employeeId && employeeId !== employeeName ? `ID ${employeeId}` : '']
    .filter(Boolean).join(' · ');
  const reason = issue.reason || issue.message || issue.error || issue.description || issue.validationMessage;
  const reasonText = formatIssueValue(reason);
  return [person, reasonText || 'Reviewer assignment needs attention.'].filter(Boolean).join(': ');
};

const ActivationValidationDetails = ({ details, cycle = {} }) => {
  const readiness = details && typeof details === 'object' && !Array.isArray(details) ? details : {};
  const counts = readiness.counts || readiness.summary || {};
  const reviewerSummary = readiness.reviewerAssignments || readiness.reviewers || {};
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
  const missingAssignments = firstProvided(
    readiness.missingReviewerEmployees, readiness.missingReviewerAssignmentDetails,
    readiness.employeesMissingReviewers, readiness.missingReviewerAssignments,
    readiness.missingAssignments, readiness.missingReviewers,
    counts.missingReviewerAssignments, reviewerSummary.missing, reviewerSummary.missingAssignments,
  );
  const invalidAssignments = firstProvided(
    readiness.invalidReviewerEmployees, readiness.invalidReviewerAssignmentDetails,
    readiness.employeesWithInvalidReviewers, readiness.invalidReviewerAssignments,
    readiness.invalidAssignments, readiness.invalidReviewers,
    counts.invalidReviewerAssignments, reviewerSummary.invalid, reviewerSummary.invalidAssignments,
  );
  const missingCount = firstProvided(
    readiness.missingReviewerAssignmentCount, readiness.missingReviewerAssignmentsCount,
    counts.missingReviewerAssignments, reviewerSummary.missingCount,
    reviewerAssignmentCount(missingAssignments, undefined) === 'Not provided'
      ? undefined
      : reviewerAssignmentCount(missingAssignments, undefined),
  );
  const invalidCount = firstProvided(
    readiness.invalidReviewerAssignmentCount, readiness.invalidReviewerAssignmentsCount,
    counts.invalidReviewerAssignments, reviewerSummary.invalidCount,
    reviewerAssignmentCount(invalidAssignments, undefined) === 'Not provided'
      ? undefined
      : reviewerAssignmentCount(invalidAssignments, undefined),
  );
  const toIssueList = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) return [];
    if (value && typeof value === 'object') {
      if (Array.isArray(value.items)) return value.items;
      if (Array.isArray(value.employees)) return value.employees;
      if ('count' in value || 'total' in value) return [];
    }
    return value ? [value] : [];
  };
  const allIssues = Array.isArray(readiness.issues) ? readiness.issues : [];
  const issueCategory = (issue) => {
    const category = formatIssueValue(issue?.type || issue?.category || issue?.code || issue?.status || issue?.reason || issue).toLowerCase();
    if (/missing|unassigned|no reviewer|not assigned|no .*assigned/.test(category)) return 'missing';
    if (/invalid|inactive|unauthori[sz]ed|not active/.test(category)) return 'invalid';
    return '';
  };
  const missingFromIssues = allIssues.filter((issue) => issueCategory(issue) === 'missing');
  const invalidFromIssues = allIssues.filter((issue) => issueCategory(issue) === 'invalid');
  const categorizedIssues = new Set([...missingFromIssues, ...invalidFromIssues]);
  const genericIssues = allIssues.filter((issue) => !categorizedIssues.has(issue));
  const missingIssues = [...toIssueList(missingAssignments), ...missingFromIssues];
  const invalidIssues = [...toIssueList(invalidAssignments), ...invalidFromIssues];
  const known = details !== undefined && details !== null;
  const readinessValue = readiness.ready === true ? 'Ready' : readiness.ready === false ? 'Not ready' : 'Not provided by API';
  const renderIssues = (title, items, action) => items.length > 0 && (
    <div className="mt-3">
      <h4 className="font-semibold">{title} ({items.length})</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {items.map((issue, index) => (
          <li key={`${title}-${index}`}>
            <span>{formatActivationIssue(issue)}</span>
            <span className="block text-xs text-slate-600">{action}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  if (!known && employeeCount === undefined) {
    return <p className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">Eligibility and reviewer readiness are not provided by the API.</p>;
  }

  return (
    <section className="mt-5 rounded-lg border border-slate-200 p-3" aria-label="Appraisal activation readiness">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs text-slate-500">Eligible employees</p>
          <p className="mt-1 font-semibold text-slate-800">{employeeCount ?? 'Not provided by API'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Reviewer readiness</p>
          <p className={`mt-1 font-semibold ${readiness.ready === false ? 'text-rose-700' : 'text-slate-800'}`}>{readinessValue}</p>
          <p className="mt-1 text-xs text-slate-600">
            Valid: {reviewerAssignmentCount(validCount, validCount)} · Missing: {reviewerAssignmentCount(missingCount, missingCount)} · Invalid: {reviewerAssignmentCount(invalidCount, invalidCount)}
          </p>
        </div>
      </div>
      {renderIssues('Missing reviewer assignments', missingIssues, 'Assign an active, authorized Team Lead to this employee, save the assignment, then refresh readiness.')}
      {renderIssues('Invalid reviewer assignments', invalidIssues, 'Select an active Team Lead account authorized for this employee and cycle, then save and refresh readiness.')}
      {genericIssues.length > 0 && (
        <div className="mt-3">
          <h4 className="font-semibold">Other validation issues</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {genericIssues.map((issue, index) => <li key={`readiness-issue-${index}`}>{formatActivationIssue(issue)}</li>)}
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
