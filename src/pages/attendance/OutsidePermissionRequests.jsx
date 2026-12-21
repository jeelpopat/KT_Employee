import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Mail,
  RefreshCw,
  UserRound,
  XCircle,
} from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import { showToast } from '../../components/common/Toast.jsx';
import {
  approveOutsidePermission,
  extractOutsidePermissionRequests,
  getPendingOutsidePermissions,
  rejectOutsidePermission,
} from '../../services/outsidePermissionService.js';

const PAGE_SIZE = 20;

const getErrorMessage = (error, fallback) => {
  const responseMessage = error?.response?.data?.message || error?.response?.data?.error;
  return (typeof responseMessage === 'string' && responseMessage.trim()) ||
    error?.message ||
    fallback;
};

const getEmployeeDetails = (request) => {
  const employee = (
    (request?.userId && typeof request.userId === 'object' && request.userId) ||
    request?.employee ||
    request?.user ||
    {}
  );
  const name = employee.name ||
    [employee.firstName, employee.lastName].filter(Boolean).join(' ') ||
    request?.employeeName ||
    'Employee details unavailable';
  const employeeId = employee.uniqueID ||
    employee.uniqueId ||
    employee.employeeID ||
    employee.employeeId ||
    employee.employeeCode ||
    (typeof request?.userId === 'string' ? request.userId : '') ||
    '';
  const department = typeof employee.department === 'object'
    ? employee.department?.departmentName || employee.department?.name
    : employee.department;

  return { name, employeeId, department, email: employee.email || request?.email || '' };
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
};

export default function OutsidePermissionRequests() {
  const [requests, setRequests] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actioningId, setActioningId] = useState('');
  const [rejectingRequest, setRejectingRequest] = useState(null);
  const [remarks, setRemarks] = useState('');

  const loadRequests = useCallback(async (targetPage = page) => {
    try {
      const response = await getPendingOutsidePermissions({
        page: targetPage,
        limit: PAGE_SIZE,
      });
      if (response?.success === false) {
        throw new Error(response.message || 'Could not load outside permission requests.');
      }

      const items = extractOutsidePermissionRequests(response);
      setRequests(items);
      if (targetPage > 1 && items.length === 0) setPage(targetPage - 1);
    } catch (requestError) {
      const message = getErrorMessage(requestError, 'Could not load outside permission requests.');
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    const timerId = window.setTimeout(() => loadRequests(page), 0);
    return () => window.clearTimeout(timerId);
  }, [loadRequests, page]);

  const handleAction = async (request, action, actionRemarks = '') => {
    const id = request?._id || request?.id;
    if (!id) {
      showToast('This request has no ID and cannot be updated.', 'error');
      return;
    }

    setActioningId(String(id));
    try {
      const response = action === 'approve'
        ? await approveOutsidePermission(id, actionRemarks)
        : await rejectOutsidePermission(id, actionRemarks);
      if (response?.success === false) {
        throw new Error(response.message || `Could not ${action} this request.`);
      }

      showToast(
        response?.message || `Outside permission request ${action === 'approve' ? 'approved' : 'rejected'}.`,
        'success'
      );
      setRejectingRequest(null);
      setRemarks('');
      setLoading(true);
      setError('');
      await loadRequests(page);
    } catch (actionError) {
      showToast(getErrorMessage(actionError, `Could not ${action} this request.`), 'error');
    } finally {
      setActioningId('');
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 font-poppins text-slate-800">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-800">
            <CalendarClock size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Outside Permission Requests
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Review pending requests submitted from the mobile app.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setError('');
            loadRequests(page);
          }}
          disabled={loading}
          className="inline-flex h-9 items-center justify-center gap-2 self-start rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 sm:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </header>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Clock3 size={16} className="text-amber-600" />
            Pending requests
          </div>
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
            {requests.length} shown
          </span>
        </div>

        {error && (
          <div role="alert" className="m-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading && requests.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading outside permission requests...</div>
        ) : requests.length === 0 ? (
          <div className="p-10 text-center">
            <CalendarClock size={28} className="mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">No pending outside permission requests</p>
            <p className="mt-1 text-xs text-slate-500">New mobile app requests will appear here.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {requests.map((request, index) => {
              const id = String(request?._id || request?.id || `request-${index}`);
              const employee = getEmployeeDetails(request);
              const isPending = String(request?.status || 'PENDING').toUpperCase() === 'PENDING';
              const isActioning = actioningId === id;

              return (
                <article key={id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <UserRound size={16} className="text-sky-800" />
                        <h2 className="text-sm font-semibold text-slate-900">{employee.name}</h2>
                        {employee.employeeId && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {employee.employeeId}
                          </span>
                        )}
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                          {request?.status || 'PENDING'}
                        </span>
                      </div>

                      <div className="mt-3 grid gap-x-6 gap-y-2 text-xs text-slate-600 sm:grid-cols-2">
                        {employee.department && (
                          <div className="flex items-center gap-2">
                            <Building2 size={14} className="shrink-0 text-slate-400" />
                            <span>{employee.department}</span>
                          </div>
                        )}
                        {employee.email && (
                          <div className="flex items-center gap-2 break-all">
                            <Mail size={14} className="shrink-0 text-slate-400" />
                            <span>{employee.email}</span>
                          </div>
                        )}
                        <div className="sm:col-span-2">
                          <span className="font-semibold text-slate-700">Permission:</span>{' '}
                          {formatDateTime(request?.startAt)} – {formatDateTime(request?.endAt)}
                        </div>
                        <div className="sm:col-span-2">
                          <span className="font-semibold text-slate-700">Reason:</span>{' '}
                          {request?.reason || '—'}
                        </div>
                        <div className="sm:col-span-2 text-[11px] text-slate-400">
                          Submitted: {formatDateTime(request?.createdAt)}
                        </div>
                      </div>
                    </div>

                    {isPending && (
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() => handleAction(request, 'approve')}
                          disabled={Boolean(actioningId)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 size={14} />
                          {isActioning ? 'Saving...' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingRequest(request);
                            setRemarks('');
                          }}
                          disabled={Boolean(actioningId)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <XCircle size={14} />
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
          <span className="text-xs text-slate-500">Page {page}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setError('');
                setPage((current) => Math.max(1, current - 1));
              }}
              disabled={page === 1 || loading}
              className="h-8 rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setError('');
                setPage((current) => current + 1);
              }}
              disabled={requests.length < PAGE_SIZE || loading}
              className="h-8 rounded-md border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      <Modal
        isOpen={Boolean(rejectingRequest)}
        size="sm"
        onClose={() => {
          if (!actioningId) {
            setRejectingRequest(null);
            setRemarks('');
          }
        }}
        title="Reject outside permission"
        subtitle={getEmployeeDetails(rejectingRequest).name}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setRejectingRequest(null);
                setRemarks('');
              }}
              disabled={Boolean(actioningId)}
              className="h-9 rounded-md border border-slate-300 px-3.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleAction(rejectingRequest, 'reject', remarks)}
              disabled={Boolean(actioningId)}
              className="h-9 rounded-md bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {actioningId ? 'Rejecting...' : 'Reject request'}
            </button>
          </div>
        }
      >
        <label htmlFor="outside-permission-remarks" className="block text-xs font-medium text-slate-700">
          Remarks <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <textarea
          id="outside-permission-remarks"
          value={remarks}
          onChange={(event) => setRemarks(event.target.value)}
          rows={4}
          maxLength={500}
          placeholder="Add a reason for rejecting this request"
          className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600"
        />
      </Modal>
    </div>
  );
}
