import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, CalendarDays, CheckCircle2, Clock3, FileText,
  Loader2, Plus, RefreshCw, Search, ShieldCheck, Users, X
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { shiftApi, wfhApi, shiftWfhCollection, getShiftWfhErrorMessage } from '../../services/shiftWfhService.js';
import { showToast } from '../common/Toast.jsx';

const formatDate = (value) => value
  ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(value))
  : '-';

const getName = (value, fallback = '-') => {
  if (typeof value === 'string') return value;
  return value?.name || value?.fullName || value?.employeeName || value?.shiftName || fallback;
};

const getId = (value) => value?.id || value?._id || '';

const statusClass = (status) => {
  const value = String(status || '').toLowerCase();
  if (['approved', 'active', 'resolved'].includes(value)) return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (['pending', 'in_review', 'upcoming'].includes(value)) return 'border-amber-200 bg-amber-50 text-amber-700';
  if (['rejected', 'cancelled', 'inactive', 'expired'].includes(value)) return 'border-rose-200 bg-rose-50 text-rose-700';
  return 'border-slate-200 bg-slate-50 text-slate-600';
};

export const ShiftWfhView = ({ initialTab = 'shift-dashboard' }) => {
  const { userRole, user } = useApp();
  const canManage = userRole === 'admin' || userRole === 'hr';
  const isEmployee = userRole === 'employee';
  const isTeamLead = userRole === 'team_leader';
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [records, setRecords] = useState([]);
  const [dashboard, setDashboard] = useState({});
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [shiftForm, setShiftForm] = useState({
    name: '', code: '', description: '', shiftType: 'General', startTime: '09:00',
    endTime: '18:00', breakDuration: 60, workingHours: 8, minimumWorkingHours: 7,
    gracePeriod: 15, weeklyOffs: [], timezone: 'Asia/Kolkata',
    effectiveFrom: '', status: 'active'
  });
  const [wfhForm, setWfhForm] = useState({
    startDate: '', endDate: '', durationType: 'full_day', half: 'first',
    reason: '', attachment: null
  });

  const tabs = useMemo(() => {
    if (canManage) return [
      ['shift-dashboard', 'Shift Dashboard'], ['shift-master', 'Shift Master'],
      ['shift-assignments', 'Assignments'], ['shift-rotations', 'Rotations'],
      ['shift-change-requests', 'Change Requests'], ['wfh-dashboard', 'WFH Dashboard'],
      ['wfh-requests', 'WFH Requests'], ['wfh-policies', 'WFH Policy'],
      ['wfh-calendar', 'Calendar'], ['shift-wfh-reports', 'Reports'],
      ['shift-wfh-exceptions', 'Exceptions'], ['shift-wfh-history', 'History']
    ];
    if (isTeamLead) return [
      ['shift-dashboard', 'Team Shift Dashboard'], ['shift-assignments', 'Team Schedule'],
      ['shift-change-requests', 'Change Requests'], ['wfh-requests', 'Team WFH'],
      ['wfh-dashboard', 'WFH Approvals'], ['wfh-calendar', 'Team Calendar'],
      ['shift-wfh-reports', 'Team Reports'], ['shift-wfh-exceptions', 'Team Exceptions']
    ];
    return [
      ['shift-dashboard', 'My Shift'], ['shift-assignments', 'My Schedule'],
      ['shift-change-requests', 'Shift Change'], ['wfh-dashboard', 'My WFH Dashboard'],
      ['wfh-requests', 'Apply / My WFH'], ['wfh-calendar', 'My WFH Calendar'],
      ['wfh-policies', 'WFH Policy'], ['shift-wfh-exceptions', 'My Exceptions']
    ];
  }, [canManage, isTeamLead]);

  useEffect(() => setTab(initialTab), [initialTab]);

  const load = async (target = tab) => {
    setLoading(true);
    setError('');
    try {
      const params = { search, status, limit: 50 };
      if (target === 'shift-dashboard') {
        setDashboard(await shiftApi.dashboard());
        setRecords(shiftWfhCollection(await shiftApi.assignments({ limit: 50 })));
      } else if (target === 'shift-master') {
        setRecords(shiftWfhCollection(await shiftApi.list(params)));
      } else if (target === 'shift-assignments') {
        setRecords(shiftWfhCollection(await shiftApi.assignments(params)));
      } else if (target === 'shift-rotations') {
        setRecords(shiftWfhCollection(await shiftApi.rotations(params)));
      } else if (target === 'shift-change-requests') {
        setRecords(shiftWfhCollection(await shiftApi.changeRequests(params)));
      } else if (target === 'wfh-dashboard') {
        setDashboard(await wfhApi.dashboard(params));
        setRecords(shiftWfhCollection(await wfhApi.list(params)));
      } else if (target === 'wfh-requests') {
        setRecords(shiftWfhCollection(await wfhApi.list(params)));
      } else if (target === 'wfh-policies') {
        setRecords(shiftWfhCollection(await wfhApi.policies(params)));
      } else if (target === 'wfh-calendar') {
        setRecords(shiftWfhCollection(await wfhApi.calendar(params)));
      } else if (target === 'shift-wfh-reports') {
        setRecords(shiftWfhCollection(await shiftApi.reports(params)));
        const wfh = await wfhApi.reports(params).catch(() => []);
        setDashboard({ ...(await Promise.resolve({})), wfh: shiftWfhCollection(wfh) });
      } else if (target === 'shift-wfh-exceptions') {
        setRecords(shiftWfhCollection(await wfhApi.exceptions(params)));
      } else if (target === 'shift-wfh-history') {
        setRecords(shiftWfhCollection(await wfhApi.history(params)));
      }
    } catch (requestError) {
      setError(getShiftWfhErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(tab); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const runAction = async (message, action) => {
    setSubmitting(true);
    try {
      await action();
      showToast(message, 'success');
      setFormOpen(false);
      await load(tab);
    } catch (requestError) {
      const messageText = getShiftWfhErrorMessage(requestError);
      setError(messageText);
      showToast(messageText, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const submitShift = async (event) => {
    event.preventDefault();
    const start = shiftForm.startTime;
    const end = shiftForm.endTime;
    if (!shiftForm.name.trim() || !shiftForm.code.trim() || !start || !end || !shiftForm.effectiveFrom) {
      showToast('Shift name, code, times and effective date are required.', 'error');
      return;
    }
    await runAction('Shift saved.', () => shiftApi.create({
      ...shiftForm,
      name: shiftForm.name.trim(),
      code: shiftForm.code.trim()
    }));
  };

  const submitWfh = async (event) => {
    event.preventDefault();
    if (!wfhForm.startDate || !wfhForm.endDate || !wfhForm.reason.trim()) {
      showToast('Start date, end date and reason are required.', 'error');
      return;
    }
    if (wfhForm.endDate < wfhForm.startDate) {
      showToast('WFH end date cannot be before the start date.', 'error');
      return;
    }
    const formData = new FormData();
    Object.entries(wfhForm).forEach(([key, value]) => {
      if (key !== 'attachment' && value !== null) formData.append(key, value);
    });
    if (wfhForm.attachment) formData.append('attachment', wfhForm.attachment);
    await runAction('WFH request submitted.', () => wfhApi.apply(formData));
  };

  const actionRequest = (record, action) => {
    if (!record || !getId(record)) return;
    if (action === 'approve' || action === 'reject') {
      const remarks = window.prompt(action === 'reject'
        ? 'Rejection reason is required'
        : 'Approval remarks (optional)');
      if (action === 'reject' && !remarks?.trim()) return;
      const target = tab.startsWith('wfh') ? wfhApi : shiftApi;
      runAction(`Request ${action}d.`, () => target.action(getId(record), {
        action,
        remarks: remarks?.trim() || ''
      }));
    }
  };

  const openCreateForm = () => {
    setError('');
    setFormOpen(true);
  };

  const dashboardCards = tab.includes('wfh')
    ? [
      ['Total Requests', dashboard.totalRequests ?? dashboard.total ?? 0],
      ['Pending', dashboard.pending ?? 0], ['Approved', dashboard.approved ?? 0],
      ['Rejected', dashboard.rejected ?? 0], ['Cancelled', dashboard.cancelled ?? 0],
      ['Upcoming', dashboard.upcoming ?? 0], ['Currently on WFH', dashboard.currentlyOnWfh ?? 0],
      ['Exceptions', dashboard.exceptions ?? 0]
    ]
    : [
      ['Total Shifts', dashboard.totalShifts ?? 0], ['Active Shifts', dashboard.activeShifts ?? 0],
      ['Assignments', dashboard.assignments ?? 0], ['Pending Changes', dashboard.pendingChanges ?? 0],
      ['Overlaps', dashboard.overlaps ?? 0], ['Rotations', dashboard.rotations ?? 0],
      ['Expired Assignments', dashboard.expiredAssignments ?? 0], ['Exceptions', dashboard.exceptions ?? 0]
    ];

  const showShiftForm = tab === 'shift-master' && canManage;
  const showWfhForm = tab === 'wfh-requests' && (isEmployee || isTeamLead);
  const showPolicyForm = tab === 'wfh-policies' && canManage;
  const showAdminActions = canManage || isTeamLead;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-700">Shift &amp; WFH Management</p>
            <h1 className="mt-1 text-xl font-bold text-slate-900">{tabs.find(([key]) => key === tab)?.[1] || 'Shift & WFH'}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {(showShiftForm || showWfhForm || showPolicyForm) && (
              <button type="button" onClick={openCreateForm} className="inline-flex items-center gap-2 rounded-lg bg-cyan-700 px-3 py-2 text-sm font-semibold text-white hover:bg-cyan-800">
                <Plus size={16} /> {showWfhForm ? 'Apply for WFH' : showShiftForm ? 'Create Shift' : 'Create Policy'}
              </button>
            )}
            <button type="button" onClick={() => load(tab)} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" onClick={() => setTab(key)} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${tab === key ? 'bg-cyan-700 text-white' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" /><span>{error}</span>
        </div>
      )}

      {(tab === 'shift-dashboard' || tab === 'wfh-dashboard') && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {dashboardCards.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <label className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && load(tab)} placeholder="Search employee, code or reason" className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-cyan-600" />
          </label>
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-700">
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <button type="button" onClick={() => load(tab)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Filter</button>
        </div>

        {loading ? (
          <div className="flex min-h-56 items-center justify-center text-cyan-700"><Loader2 className="animate-spin" /></div>
        ) : records.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center px-4 text-center">
            <FileText size={32} className="text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">No records found</p>
            <p className="mt-1 max-w-md text-xs text-slate-500">No authorized data was returned. This module never substitutes sample production data.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th><th className="px-4 py-3">Details</th>
                  <th className="px-4 py-3">Date</th><th className="px-4 py-3">Status</th>
                  {showAdminActions && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((record, index) => (
                  <tr key={getId(record) || index} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-semibold text-slate-800">{getName(record, record.code || record.title || 'Record')}</td>
                    <td className="max-w-md px-4 py-3 text-slate-600">{record.description || record.reason || record.shiftName || record.department || '-'}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(record.effectiveFrom || record.startDate || record.date || record.createdAt)}</td>
                    <td className="px-4 py-3"><span className={`rounded-full border px-2 py-1 text-xs font-semibold ${statusClass(record.status)}`}>{record.status || 'Not set'}</span></td>
                    {showAdminActions && (
                      <td className="px-4 py-3 text-right">
                        {['pending', 'in_review'].includes(String(record.status || '').toLowerCase()) && (
                          <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => actionRequest(record, 'approve')} className="rounded-md border border-emerald-200 px-2 py-1 text-xs font-semibold text-emerald-700">Approve</button>
                            <button type="button" onClick={() => actionRequest(record, 'reject')} className="rounded-md border border-rose-200 px-2 py-1 text-xs font-semibold text-rose-700">Reject</button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="font-bold text-slate-900">{showWfhForm ? 'Apply for WFH' : showShiftForm ? 'Create Shift' : 'Create WFH Policy'}</h2>
              <button type="button" aria-label="Close" onClick={() => setFormOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </div>
            {showShiftForm ? (
              <form onSubmit={submitShift} className="grid gap-4 p-5 sm:grid-cols-2">
                {[
                  ['name', 'Shift Name', 'text'], ['code', 'Shift Code', 'text'],
                  ['startTime', 'Start Time', 'time'], ['endTime', 'End Time', 'time'],
                  ['breakDuration', 'Break Duration (minutes)', 'number'], ['workingHours', 'Working Hours', 'number'],
                  ['minimumWorkingHours', 'Minimum Working Hours', 'number'], ['gracePeriod', 'Grace Period (minutes)', 'number'],
                  ['effectiveFrom', 'Effective From', 'date']
                ].map(([key, label, type]) => (
                  <label key={key} className="text-xs font-semibold text-slate-600">{label}
                    <input required={['name', 'code', 'startTime', 'endTime', 'effectiveFrom'].includes(key)} type={type} value={shiftForm[key]} onChange={(event) => setShiftForm({ ...shiftForm, [key]: type === 'number' ? Number(event.target.value) : event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-cyan-600" />
                  </label>
                ))}
                <label className="text-xs font-semibold text-slate-600">Shift Type
                  <select value={shiftForm.shiftType} onChange={(event) => setShiftForm({ ...shiftForm, shiftType: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal">
                    {['Morning', 'General', 'Evening', 'Night', 'Custom'].map((type) => <option key={type}>{type}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Description
                  <textarea value={shiftForm.description} onChange={(event) => setShiftForm({ ...shiftForm, description: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" />
                </label>
                <div className="flex justify-end gap-2 sm:col-span-2">
                  <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button>
                  <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{submitting && <Loader2 size={16} className="animate-spin" />} Save Shift</button>
                </div>
              </form>
            ) : showWfhForm ? (
              <form onSubmit={submitWfh} className="grid gap-4 p-5 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">Start Date<input required type="date" value={wfhForm.startDate} onChange={(event) => setWfhForm({ ...wfhForm, startDate: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal" /></label>
                <label className="text-xs font-semibold text-slate-600">End Date<input required type="date" value={wfhForm.endDate} onChange={(event) => setWfhForm({ ...wfhForm, endDate: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal" /></label>
                <label className="text-xs font-semibold text-slate-600">Duration
                  <select value={wfhForm.durationType} onChange={(event) => setWfhForm({ ...wfhForm, durationType: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal"><option value="full_day">Full Day</option><option value="half_day">Half Day</option></select>
                </label>
                {wfhForm.durationType === 'half_day' && <label className="text-xs font-semibold text-slate-600">Half<select value={wfhForm.half} onChange={(event) => setWfhForm({ ...wfhForm, half: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal"><option value="first">First Half</option><option value="second">Second Half</option></select></label>}
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Reason<textarea required value={wfhForm.reason} onChange={(event) => setWfhForm({ ...wfhForm, reason: event.target.value })} className="mt-1 min-h-24 w-full rounded-lg border border-slate-200 p-3 text-sm font-normal" /></label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Supporting Attachment<input type="file" onChange={(event) => setWfhForm({ ...wfhForm, attachment: event.target.files?.[0] || null })} className="mt-1 block w-full text-sm" /></label>
                <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={submitting} className="inline-flex items-center gap-2 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{submitting && <Loader2 size={16} className="animate-spin" />} Submit Request</button></div>
              </form>
            ) : (
              <div className="p-5">
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Policy configuration must be saved through the documented <strong>/api/wfh/policies</strong> contract. This screen loads authorized policies and prevents silent eligibility assumptions.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
