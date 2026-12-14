import React, { useEffect, useState } from 'react';
import {
  AlertCircle, BarChart3, CalendarDays, ClipboardCheck,
  Clock3, FileCheck2, History, Loader2, Plus, RefreshCw, Search, Send,
  ShieldCheck, Users, X
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { appraisalApi, getAppraisalErrorMessage } from '../../services/appraisalService.js';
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
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.records)) return value.records;
  if (Array.isArray(value?.cycles)) return value.cycles;
  if (Array.isArray(value?.appraisals)) return value.appraisals;
  if (Array.isArray(value?.data)) return value.data;
  return [];
};

const getName = (value, fallback = '-') => {
  if (typeof value === 'string') return value;
  return value?.name || value?.fullName || value?.employeeName || value?.designation || fallback;
};

const getId = (value) => value?.id || value?._id || '';
const formatDate = (value) => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(value)) : '-';

export const AppraisalView = ({ initialTab }) => {
  const { userRole } = useApp();
  const [tab, setTab] = useState(initialTab || 'dashboard');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [dashboard, setDashboard] = useState({});
  const [cycles, setCycles] = useState([]);
  const [records, setRecords] = useState([]);
  const [selectedSelfAssessmentId, setSelectedSelfAssessmentId] = useState('');
  const [selfAssessmentRecord, setSelfAssessmentRecord] = useState(null);
  const [history, setHistory] = useState([]);
  const [reports, setReports] = useState({});
  const [search, setSearch] = useState('');
  const [showCycleForm, setShowCycleForm] = useState(false);
  const [cycleFormErrors, setCycleFormErrors] = useState({});
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [cycleForm, setCycleForm] = useState({
    name: '', description: '', frequency: 'Yearly', startDate: '', endDate: '',
    selfAssessmentDeadline: '', teamLeadDeadline: '', hrDeadline: '',
    adminDeadline: '', publicationDeadline: '',
  });
  const [selectedCycle, setSelectedCycle] = useState(null);

  const isAdmin = userRole === 'admin';
  const isHr = userRole === 'hr';
  const isTeamLead = userRole === 'team_leader';
  const isEmployee = userRole === 'employee';

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const load = async (target = tab) => {
    setLoading(true);
    setError('');
    try {
      if (target === 'dashboard') {
        setDashboard(await appraisalApi.dashboard());
        if (isEmployee) setRecords(asArray(await appraisalApi.listRecords({ limit: 50 })));
      }
      if (target === 'cycles') setCycles(asArray(await appraisalApi.listCycles()));
      if (target === 'self') {
        const nextRecords = asArray(await appraisalApi.listRecords({ page: 1, limit: 100 }));
        const selected = nextRecords.find((record) => getId(record) === selectedSelfAssessmentId)
          || nextRecords.find((record) => getId(record) && isEditableSelfAssessment(record))
          || nextRecords.find((record) => getId(record))
          || nextRecords[0];
        const selectedId = getId(selected);
        setRecords(nextRecords);
        setSelectedSelfAssessmentId(selectedId);
        setSelfAssessmentRecord(selectedId ? await appraisalApi.getRecord(selectedId) : selected || null);
      }
      if (target === 'records' || target === 'pending' || target === 'hr-review' || target === 'final' || target === 'increments') {
        setRecords(asArray(await appraisalApi.listRecords({ search, limit: 50 })));
      }
      if (target === 'history') {
        const employeeId = userRole === 'employee' ? (undefined) : undefined;
        if (employeeId) setHistory(asArray(await appraisalApi.history(employeeId)));
        else setHistory(asArray(await appraisalApi.listRecords({ limit: 50 })));
      }
      if (target === 'reports') setReports(await appraisalApi.reports());
    } catch (requestError) {
      setError(getAppraisalErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(tab); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const runAction = async (message, action) => {
    try {
      setLoading(true);
      await action();
      showToast(message, 'success');
      await load(tab);
      return true;
    } catch (requestError) {
      showToast(getAppraisalErrorMessage(requestError), 'error');
      setError(getAppraisalErrorMessage(requestError));
      return false;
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
    const saved = await runAction(
      'Appraisal cycle saved as draft.',
      () => appraisalApi.createCycle({
        ...cycleForm,
        name: cycleForm.name.trim(),
        description: cycleForm.description.trim(),
        status: 'Draft',
      })
    );
    if (saved) {
      setShowCycleForm(false);
      setCycleFormErrors({});
    }
  };

  const activateAppraisalCycle = async (cycle) => {
    const cycleId = getId(cycle);
    if (!cycleId) {
      showToast('Cannot activate this cycle: cycle ID is missing.', 'error');
      return;
    }
    if (!window.confirm(`Activate "${getName(cycle, 'this cycle')}" for eligible employees?`)) {
      return;
    }
    await runAction('Appraisal cycle activated.', () => appraisalApi.activateCycle(cycleId));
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
    setShowCycleForm(true);
  };

  const openRecord = async (record) => {
    const id = getId(record);
    if (!id) {
      setSelectedRecord(record);
      return;
    }
    try {
      setSelectedRecord(await appraisalApi.getRecord(id));
    } catch (requestError) {
      showToast(getAppraisalErrorMessage(requestError), 'error');
    }
  };

  const openCycle = async (cycle) => {
    const id = getId(cycle);
    if (!id) {
      showToast('Cannot view this cycle: cycle ID is missing.', 'error');
      return;
    }
    try {
      setSelectedCycle(await appraisalApi.getCycle(id));
    } catch (requestError) {
      showToast(getAppraisalErrorMessage(requestError), 'error');
    }
  };

  const submitStage = async (stage, record) => {
    const id = getId(record);
    if (!id) return;
    const reason = stage === 'return' ? window.prompt('Return reason (required):') : '';
    if (stage === 'return' && !reason?.trim()) return;
    const payload = reason ? { reason: reason.trim() } : {};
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
              : () => appraisalApi.teamLeadReview(id, { decision: 'return', reason: reason.trim() });
    await runAction('Appraisal workflow updated.', action);
  };

  const selectSelfAssessmentRecord = async (recordId) => {
    setSelectedSelfAssessmentId(recordId);
    setSelfAssessmentRecord(null);
    setError('');
    if (!recordId) return;
    try {
      setLoading(true);
      setSelfAssessmentRecord(await appraisalApi.getRecord(recordId));
    } catch (requestError) {
      setError(getAppraisalErrorMessage(requestError));
      showToast(getAppraisalErrorMessage(requestError), 'error');
    } finally {
      setLoading(false);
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
        requiredCriteria: criteria.map(([label]) => label),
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
    } catch (requestError) {
      const message = getAppraisalErrorMessage(requestError);
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const dashboardCards = [
    ['Total Cycles', dashboard.totalCycles ?? dashboard.cycles?.total, CalendarDays],
    ['Active Cycles', dashboard.activeCycles ?? dashboard.cycles?.active, Clock3],
    ['Eligible Employees', dashboard.eligibleEmployees ?? dashboard.employees?.eligible, Users],
    ['Pending Reviews', dashboard.pendingReviews ?? dashboard.pendingTeamLeadReviews, ClipboardCheck],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">Performance Management</p>
          <h1 className="mt-1 text-xl font-bold text-slate-900">Appraisal Management</h1>
        </div>
        <button type="button" onClick={() => load(tab)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
          <AlertCircle size={18} className="mt-0.5 shrink-0" /> <span>{error}</span>
        </div>
      )}

      {tab === 'dashboard' && (
        <div className="space-y-4">
          {loading ? <Loading /> : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {dashboardCards.map(([label, value, Icon]) => (
                  <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between">
                      <div><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{value ?? '-'}</p></div>
                      <div className="rounded-lg bg-sky-50 p-2 text-sky-700"><Icon size={20} /></div>
                    </div>
                  </div>
                ))}
              </div>
              {isEmployee && <EmployeeDashboard record={records[0]} />}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="font-bold text-slate-900">Recent Appraisal Activity</h2>
                <RecentActivity items={asArray(dashboard.recentActivity || dashboard.activity)} />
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
          {loading ? <Loading /> : (
            <DataTable
              rows={cycles.filter((row) => `${getName(row)} ${row.status || ''}`.toLowerCase().includes(search.toLowerCase()))}
              columns={[
                ['Name', (row) => getName(row, 'Unnamed cycle')],
                ['Status', (row) => row.status || row.cycleStatus || '-'],
                ['Start', (row) => formatDate(row.startDate)],
                ['End', (row) => formatDate(row.endDate)],
                ['Progress', (row) => `${row.completedCount ?? row.progress ?? 0}${typeof (row.progress) === 'number' ? '%' : ''}`],
              ]}
              actions={(row) => {
                const cycleId = getId(row);
                const isDraft = String(row.status || row.cycleStatus || '').trim().toLowerCase() === 'draft';
                return (
                  <div className="flex justify-end gap-3">
                    <button type="button" onClick={() => openCycle(row)} className="text-xs font-semibold text-sky-700">View</button>
                    {(isAdmin || isHr) && isDraft && cycleId && (
                      <button type="button" disabled={loading} onClick={() => activateAppraisalCycle(row)} className="text-xs font-semibold text-emerald-700 disabled:opacity-50">
                        Activate
                      </button>
                    )}
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      {['records', 'pending', 'hr-review', 'final', 'self', 'history'].includes(tab) && (
        <div className="space-y-4">
          {tab !== 'history' && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
              <Search size={16} className="text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && load(tab)}
                placeholder="Search employee or cycle" className="h-11 min-w-0 flex-1 outline-none text-sm" />
            </div>
          )}
          {loading ? <Loading /> : tab === 'self'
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
                rows={(tab === 'history' ? history : records).filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()))}
                columns={[
                  ['Employee', (row) => getName(row.employee || row.employeeName || row)],
                  ['Cycle', (row) => getName(row.cycle || row.appraisalCycle, '-')],
                  ['Stage', (row) => row.currentStage || row.stage || row.workflowStage || '-'],
                  ['Status', (row) => row.status || '-'],
                  ['Final Score', (row) => row.finalScore ?? row.publishedScore ?? '-'],
                ]}
                actions={(row) => {
                  const id = getId(row);
                  return (
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => openRecord(row)} className="text-xs font-semibold text-sky-700">View</button>
                      {isTeamLead && tab === 'pending' && id && <button type="button" onClick={() => submitStage('tl', row)} className="text-xs font-semibold text-emerald-700">Submit Review</button>}
                      {isHr && tab === 'hr-review' && id && <button type="button" onClick={() => submitStage('hr', row)} className="text-xs font-semibold text-emerald-700">Forward to Admin</button>}
                      {isAdmin && tab === 'final' && id && <button type="button" onClick={() => submitStage('admin', row)} className="text-xs font-semibold text-emerald-700">Decide</button>}
                    </div>
                  );
                }}
              />}
        </div>
      )}

      {tab === 'increments' && <IncrementPromotion records={records} onRefresh={() => load(tab)} />}
      {tab === 'reports' && <ReportsView reports={reports} loading={loading} />}
      {tab === 'audit' && <AuditView />}
      {selectedCycle && <CycleDrawer cycle={selectedCycle} onClose={() => setSelectedCycle(null)} />}
      {selectedRecord && <RecordDrawer record={selectedRecord} role={userRole} onClose={() => setSelectedRecord(null)} onAction={submitStage} />}
    </div>
  );
};

const Loading = () => (
  <div className="flex min-h-40 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500">
    <Loader2 size={22} className="animate-spin" />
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

const CycleForm = ({ form, errors, setForm, onSubmit, onCancel, submitting }) => (
  <form onSubmit={onSubmit} noValidate className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-4 flex items-center justify-between"><h2 className="font-bold text-slate-900">New Appraisal Cycle</h2><button type="button" onClick={onCancel} className="text-slate-400"><X size={19} /></button></div>
    <p className="mb-3 text-xs text-slate-500"><span className="font-bold text-rose-600">*</span> Required. Review deadlines must follow this order: Self-assessment, Team Lead, HR, Admin, Publication. Description is optional.</p>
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
        {submitting ? 'Saving…' : 'Save Draft'}
      </button>
    </div>
  </form>
);

const EmployeeDashboard = ({ record }) => (
  <div className="grid gap-3 sm:grid-cols-2">
    {[
      ['Current workflow stage', record?.currentStage || record?.stage || '-'],
      ['Next responsible person', getName(record?.nextResponsiblePerson, '-')],
      ['Deadline', formatDate(record?.deadline)],
      ['Published score', record?.publishedScore ?? '-'],
    ].map(([label, value]) => (
      <div key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 font-semibold text-slate-900">{value}</p></div>
    ))}
  </div>
);

const RecentActivity = ({ items }) => {
  if (!items.length) return <p className="mt-3 text-sm text-slate-500">No recent appraisal activity.</p>;
  return <div className="mt-3 divide-y divide-slate-100">{items.slice(0, 8).map((item, index) => (
    <div key={index} className="flex items-start gap-3 py-3"><History size={16} className="mt-0.5 text-sky-700" /><div><p className="text-sm font-medium text-slate-800">{item.action || item.message || item.title || 'Appraisal activity'}</p><p className="text-xs text-slate-500">{formatDate(item.timestamp || item.createdAt)}</p></div></div>
  ))}</div>;
};

const SelfAssessment = ({ record, submitting, onSave }) => {
  const initialValues = getSelfAssessmentFormValues(record);
  const [payload, setPayload] = useState(initialValues.fields);
  const [ratings, setRatings] = useState(initialValues.criteriaRatings);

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
          ['challenges', 'Challenges faced'], ['futureGoals', 'Future goals'], ['comments', 'Employee comments'],
        ].map(([key, label]) => (
          <label key={key} className="text-xs font-semibold text-slate-600">{label}<textarea value={payload[key]} onChange={(event) => setField(key, event.target.value)} rows={4} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" /></label>
        ))}
      </div>
      <h2 className="mt-5 mb-3 font-bold text-slate-900">Self-Ratings</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {criteria.map(([label, weight]) => (
          <label key={label} className="rounded-lg border border-slate-200 p-3 text-sm text-slate-700">{label} <span className="text-xs text-slate-500">({weight}%)</span>
            <select value={ratings[label] || ''} onChange={(event) => setRatings({ ...ratings, [label]: Number(event.target.value) })} className="mt-2 h-10 w-full rounded-lg border border-slate-300 px-3">
              <option value="">Select rating</option><option value="1">1 - Poor</option><option value="2">2 - Needs Improvement</option><option value="3">3 - Meets Expectations</option><option value="4">4 - Exceeds Expectations</option><option value="5">5 - Outstanding</option>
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
    <p className="mb-4 text-sm text-slate-500">Recommendations are restricted to authorized roles. Interns are excluded from increment and promotion controls by default.</p>
    {asArray(records).length ? <DataTable rows={asArray(records)} columns={[
      ['Employee', (row) => getName(row.employee || row.employeeName)],
      ['Recommendation', (row) => row.incrementRecommendation || row.promotionRecommendation || 'No change'],
      ['Approval', (row) => row.recommendationStatus || row.approvalStatus || '-'],
    ]} actions={() => <span className="text-xs text-slate-400">Backend protected</span>} /> : <p className="text-sm text-slate-500">No recommendation records returned by the backend.</p>}
  </div>
);

const ReportsView = ({ reports, loading }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4">
    <div className="mb-4 flex items-center gap-2"><BarChart3 size={19} className="text-sky-700" /><h2 className="font-bold text-slate-900">Reports & Analytics</h2></div>
    {loading ? <Loading /> : <pre className="max-h-[480px] overflow-auto rounded-lg bg-slate-950 p-4 text-xs text-slate-100">{JSON.stringify(reports && Object.keys(reports).length ? reports : { message: 'No report data returned.' }, null, 2)}</pre>}
  </div>
);

const AuditView = () => (
  <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
    <FileCheck2 size={26} className="mx-auto text-sky-700" />
    <h2 className="mt-2 font-bold text-slate-900">Read-only Audit History</h2>
    <p className="mt-1 text-sm text-slate-500">Audit records are available only through backend-authorized appraisal audit endpoints.</p>
  </div>
);

const RecordDrawer = ({ record, role, onClose, onAction }) => (
  <div className="fixed inset-0 z-[70] flex justify-end bg-slate-950/30" role="dialog" aria-modal="true">
    <div className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div><p className="text-xs text-sky-700">Appraisal Record</p><h2 className="text-lg font-bold text-slate-900">{getName(record.employee || record.employeeName)}</h2></div>
        <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {['cycle', 'currentStage', 'workflowStage', 'status', 'nextResponsiblePerson', 'deadline', 'finalScore', 'publishedScore'].map((key) => (
          <div key={key} className="rounded-lg border border-slate-200 p-3"><dt className="text-xs text-slate-500">{key.replace(/([A-Z])/g, ' $1')}</dt><dd className="mt-1 font-semibold text-slate-800">{key.toLowerCase().includes('deadline') ? formatDate(record[key]) : (record[key]?.name || (record[key] ?? '-'))}</dd></div>
        ))}
      </dl>
      {record.returnReason && <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"><strong>Returned:</strong> {record.returnReason}</div>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {role === 'team_leader' && <button type="button" onClick={() => onAction('tl', record)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Submit Review</button>}
        {role === 'hr' && <button type="button" onClick={() => onAction('hr', record)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Forward to Admin</button>}
        {role === 'admin' && <><button type="button" onClick={() => onAction('admin', record)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Approve / Decide</button><button type="button" onClick={() => onAction('publish', record)} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white">Publish</button></>}
        {role === 'employee' && record.status === 'Published' && <button type="button" onClick={() => onAction('acknowledge', record)} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white">Acknowledge Result</button>}
        <button type="button" onClick={() => onAction('return', record)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Return for Revision</button>
      </div>
    </div>
  </div>
);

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
    </div>
  </div>
);

export default AppraisalView;
