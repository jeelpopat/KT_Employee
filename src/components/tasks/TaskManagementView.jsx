import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  List, Kanban, Search, Clock, Paperclip, MessageSquare,
  CheckSquare, TrendingUp, FileCheck, AlertCircle, Loader2,
  RefreshCw, Filter, FolderKanban, User, CheckCircle2
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { TaskDetailDrawer } from './TaskDetailDrawer.jsx';
import api from '../../api/axios.js';
import {
  normalizeTaskStatus,
  getProgressForStatus,
  getTaskProgress,
  getEmployeeTaskIdentity,
  extractTaskList,
} from '../../utils/taskUtils.js';

export const TaskManagementView = () => {
  const { user, setSelectedTask } = useApp();

  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [loadError, setLoadError] = useState('');
  const fetchInProgressRef = useRef(false);
  const retryRequestedRef = useRef(false);

  const [viewMode, setViewMode] = useState('kanban');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPriorityFilter, setSelectedPriorityFilter] = useState('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('all');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState('all');
  const [dragOverCol, setDragOverCol] = useState(null);

  // Status Normalizer: maps live schema and legacy status values to standard keys
  const normalizeStatus = (status = '') => normalizeTaskStatus(status);

  // Helper to verify if a task is assigned to the current logged-in user
  const isMyTask = (t, currentUser) => {
    if (!currentUser) return false;
    const myIds = [
      currentUser?._id,
      currentUser?.id,
      currentUser?.employee?._id,
      currentUser?.employee?.id,
      currentUser?.profile?._id,
      currentUser?.employeeId,
      currentUser?.employeeID
    ].filter(Boolean).map(String);

    const myEmail = (currentUser?.email || currentUser?.user?.email || '').toLowerCase().trim();

    // 1. Assigned Employee
    const aEmp = t.assignedEmployee;
    const aEmpId = typeof aEmp === 'object' ? aEmp?._id : aEmp;
    const aEmpEmail = typeof aEmp === 'object' ? aEmp?.email : null;
    if (aEmpId && myIds.includes(String(aEmpId))) return true;
    if (myEmail && aEmpEmail && String(aEmpEmail).toLowerCase() === myEmail) return true;

    // 3. Assigned Team Lead (if user is team leader viewing their personal assigned tasks)
    const aTlE = t.assignedTeamLeadEmployee;
    const aTlEId = typeof aTlE === 'object' ? aTlE?._id : aTlE;
    const aTlEEmail = typeof aTlE === 'object' ? aTlE?.email : null;
    if (aTlEId && myIds.includes(String(aTlEId))) return true;
    if (myEmail && aTlEEmail && String(aTlEEmail).toLowerCase() === myEmail) return true;

    const aTlU = t.assignedTeamLeadUser;
    const aTlUId = typeof aTlU === 'object' ? aTlU?._id : aTlU;
    const aTlUEmail = typeof aTlU === 'object' ? aTlU?.email : null;
    if (aTlUId && myIds.includes(String(aTlUId))) return true;
    if (myEmail && aTlUEmail && String(aTlUEmail).toLowerCase() === myEmail) return true;

    return false;
  };

  // Fetch Live Tasks for current employee: GET /api/task/employee/:employeeId
  const fetchTasks = useCallback(async (isSilent = false) => {
    if (fetchInProgressRef.current) {
      if (!isSilent) retryRequestedRef.current = true;
      return;
    }
    fetchInProgressRef.current = true;
    if (!isSilent) setIsLoading(true);
    setLoadError('');
    try {
      const employeeId = getEmployeeTaskIdentity(user);
      if (!employeeId) throw new Error('Your employee record ID could not be resolved. Refresh your session and try again.');

      const response = await api.get(`/api/task/employee/${encodeURIComponent(employeeId)}`, {
        timeout: 15000,
        ttl: 0,
      });
      if (response.data?.success === false) {
        throw new Error(response.data.message || 'The task service could not load your tasks.');
      }

      const list = extractTaskList(response.data);
      if (!list) {
        throw new Error('The task service returned an unsupported response format.');
      }

      setTasks(list.filter(task => task && typeof task === 'object' && isMyTask(task, user)));
    } catch (error) {
      console.error("Failed to fetch my tasks:", error);
      setLoadError(error.response?.data?.message || error.message || 'Could not load your tasks. Please try again.');
    } finally {
      fetchInProgressRef.current = false;
      if (!isSilent) setIsLoading(false);
      if (retryRequestedRef.current) {
        retryRequestedRef.current = false;
        Promise.resolve().then(() => fetchTasks(false));
      }
    }
  }, [user]);

  useEffect(() => {
    fetchTasks(false);

    const handleFocus = () => {
      fetchTasks(true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchTasks(true);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchTasks]);

  // Handle Drag-and-Drop or Dropdown Status Updates
  const handleUpdateTaskStatus = async (taskId, newStatus) => {
    setIsUpdating(true);
    const newProgress = getProgressForStatus(newStatus);
    try {
      // Optimistically update UI instantly for a smooth experience
      setTasks(prevTasks => prevTasks.map(t =>
        t._id === taskId ? { 
          ...t, 
          status: newStatus,
          progress: newProgress !== null ? newProgress : t.progress
        } : t
      ));

      // Execute actual API PUT request to live backend: primary /api/projectManage/task/update/:id
      const payload = { 
        status: newStatus,
        ...(newProgress !== null ? { progress: newProgress } : {})
      };
      try {
        await api.put(`/api/projectManage/task/update/${taskId}`, payload);
      } catch (pmErr) {
        const msg = pmErr.response?.data?.message || pmErr.message || '';
        if (!msg.includes('milestoneId')) {
          await api.put(`/api/task/status/${taskId}`, { status: newStatus });
          if (newProgress !== null) {
            await api.put(`/api/task/update/${taskId}`, { progress: newProgress });
          }
        }
      }
    } catch (error) {
      console.error("Failed to update task status:", error);
      fetchTasks(); // Revert on failure
    } finally {
      setIsUpdating(false);
    }
  };

  // Distinct projects available in loaded tasks for filtering
  const projectOptions = useMemo(() => {
    const names = new Set();
    tasks.forEach(t => {
      const pName = t.projectId?.projectName || t.projectId?.name || (typeof t.projectId === 'string' ? t.projectId : null);
      if (pName) names.add(pName);
    });
    return Array.from(names);
  }, [tasks]);

  // Local Filters
  const filteredTasks = tasks.filter(task => {
    const title = String(task.taskTitle || task.title || '');
    const desc = String(task.taskDescription || task.description || '');
    const pName = String(task.projectId?.projectName || task.projectId?.name || '');
    const q = searchQuery.toLowerCase();

    const matchesSearch = title.toLowerCase().includes(q) || desc.toLowerCase().includes(q) || pName.toLowerCase().includes(q);
    const matchesPriority = selectedPriorityFilter === 'all' || String(task.priority || '').toLowerCase() === selectedPriorityFilter.toLowerCase();
    
    const taskNormStatus = normalizeStatus(task.status);
    const matchesStatus = selectedStatusFilter === 'all' || 
      taskNormStatus === selectedStatusFilter.toLowerCase() ||
      String(task.status || '').toLowerCase() === selectedStatusFilter.toLowerCase();

    const matchesProject = selectedProjectFilter === 'all' || pName === selectedProjectFilter;

    return matchesSearch && matchesPriority && matchesStatus && matchesProject;
  });

  // Analytics Metrics using normalized statuses
  const totalCount = tasks.length;
  const pendingCount = tasks.filter(t => ['pending', 'assigned'].includes(normalizeStatus(t.status))).length;
  const inProgressCount = tasks.filter(t => normalizeStatus(t.status) === 'in_progress').length;
  const delayedCount = tasks.filter(t => normalizeStatus(t.status) === 'delayed').length;
  const testingCount = tasks.filter(t => normalizeStatus(t.status) === 'testing').length;
  const reviewCount = tasks.filter(t => normalizeStatus(t.status) === 'review').length;
  const completedCount = tasks.filter(t => normalizeStatus(t.status) === 'completed').length;
  const cancelledCount = tasks.filter(t => normalizeStatus(t.status) === 'cancelled').length;

  const getPriorityBadge = (priority = 'medium') => {
    const p = String(priority || '').toLowerCase();
    if (p === 'critical' || p === 'urgent') {
      return <span className="px-2 py-0.5 rounded-md bg-red-50 text-red-700 font-semibold text-[10px] border border-red-200">Critical</span>;
    }
    if (p === 'high') {
      return <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-semibold text-[10px] border border-amber-200">High</span>;
    }
    if (p === 'medium') {
      return <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold text-[10px] border border-indigo-200">Medium</span>;
    }
    return <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium text-[10px] border border-slate-200">Low</span>;
  };

  const kanbanColumns = [
    { id: 'pending', title: 'To Do', count: pendingCount, borderAccent: 'border-t-slate-400' },
    { id: 'in_progress', title: 'In Progress', count: inProgressCount, borderAccent: 'border-t-blue-500' },
    { id: 'delayed', title: 'Delayed', count: delayedCount, borderAccent: 'border-t-amber-500' },
    { id: 'testing', title: 'Testing', count: testingCount, borderAccent: 'border-t-purple-500' },
    { id: 'review', title: 'Review', count: reviewCount, borderAccent: 'border-t-indigo-500' },
    { id: 'completed', title: 'Completed', count: completedCount, borderAccent: 'border-t-emerald-500' },
    { id: 'cancelled', title: 'Cancelled', count: cancelledCount, borderAccent: 'border-t-rose-500' }
  ];

  // Mobile-Optimized and Desktop List View Table
  const ListViewTable = () => (
    <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden transition-colors w-full shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500 uppercase text-xs font-semibold tracking-wider border-b border-slate-200">
            <tr>
              <th className="px-4 md:px-5 py-4">Task Title</th>
              <th className="px-4 md:px-5 py-4">Project</th>
              <th className="hidden lg:table-cell px-5 py-4">Assignee</th>
              <th className="hidden md:table-cell px-5 py-4">Priority</th>
              <th className="hidden md:table-cell px-5 py-4">Due Date</th>
              <th className="hidden md:table-cell px-5 py-4">Progress</th>
              <th className="px-4 md:px-5 py-4 w-40">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredTasks.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-slate-500">No tasks found matching your filters.</td>
              </tr>
            ) : (
              filteredTasks.map(task => {
                const normStatus = normalizeStatus(task.status);
                const projectName = task.projectId?.projectName || task.projectId?.name || (typeof task.projectId === 'string' ? task.projectId : 'Project Task');
                const assigneeName = task.assignedEmployee?.name || 'Unassigned';

                return (
                  <tr 
                    key={task._id} 
                    className="hover:bg-slate-50 transition-colors cursor-pointer group" 
                    onClick={() => setSelectedTask(task)}
                  >
                    <td className="px-4 md:px-5 py-4 font-semibold text-slate-900">
                      <div className="flex flex-col">
                        <span>{task.taskTitle || task.title}</span>
                        {task.taskDescription && (
                          <span className="text-xs text-slate-400 truncate max-w-xs font-normal">
                            {task.taskDescription}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 md:px-5 py-4">
                      <span className="px-2 py-1 bg-slate-100 text-slate-700 rounded-sm font-medium text-[10px] md:text-xs border border-slate-200 truncate max-w-[140px] md:max-w-none inline-block">
                        {projectName}
                      </span>
                    </td>
                    <td className="hidden lg:table-cell px-5 py-4 text-xs font-medium text-slate-700">
                      {assigneeName}
                    </td>
                    <td className="hidden md:table-cell px-5 py-4 whitespace-nowrap">
                      {getPriorityBadge(task.priority)}
                    </td>
                    <td className="hidden md:table-cell px-5 py-4 font-mono text-slate-600 whitespace-nowrap">
                      {task.dueDate ? task.dueDate.split('T')[0] : 'N/A'}
                    </td>
                    <td className="hidden md:table-cell px-5 py-4">
                      <div className="w-24 flex items-center gap-3">
                        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                          <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${getTaskProgress(task)}%` }} />
                        </div>
                        <span className="font-mono text-[10px] font-semibold text-slate-700">{getTaskProgress(task)}%</span>
                      </div>
                    </td>
                    <td className="px-4 md:px-5 py-4" onClick={e => e.stopPropagation()}>
                      <select
                        className="w-full text-xs font-semibold uppercase tracking-wider bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-slate-800 focus:outline-none focus:border-indigo-500 cursor-pointer"
                        value={normStatus}
                        onChange={(e) => handleUpdateTaskStatus(task._id, e.target.value)}
                      >
                        <option value="pending">To Do</option>
                        <option value="in_progress">In Progress</option>
                        <option value="delayed">Delayed</option>
                        <option value="testing">Testing</option>
                        <option value="review">Review</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl">
        <div className="flex items-center gap-3">
          {/* <div className="p-2 bg-indigo-50 border border-indigo-200/60 text-indigo-600 rounded-lg shadow-xs">
            <CheckSquare size={16} />
          </div> */}
          <div>
            <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight font-poppins">My Tasks</h1>
            {/* <p className="text-xs text-slate-400">
              Personal deliverables and tasks assigned directly to you
            </p> */}
          </div>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4 font-poppins">
        {[
          { label: 'Total Assigned', value: totalCount },
          { label: 'To Do', value: pendingCount },
          { label: 'In Progress', value: inProgressCount },
          { label: 'Testing', value: testingCount },
          { label: 'Review', value: reviewCount },
          { label: 'Completed', value: completedCount }
        ].map((item, idx) => (
          <div
            key={idx}
            className="relative flex items-center h-[60px] w-full"
          >
            {/* Left card for the border */}
            <div
              className="absolute left-0 top-0 bottom-0 w-[16px] h-[60px] rounded-tl-[10px] rounded-bl-[10px] z-0"
              style={{ background: "#034665", opacity: 1 }}
            />
            {/* Inner card */}
            <div
              className="relative z-10 ml-[6px] flex-1 h-[60px] bg-white rounded-[10px] px-3 sm:px-4 flex items-center justify-between shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
              style={{ borderWidth: "0.2px", borderStyle: "solid", borderColor: "rgba(192, 209, 216, 0.8)", opacity: 1 }}
            >
              <p className="text-[11px] sm:text-[12px] font-medium text-[#718096] tracking-wider uppercase font-poppins select-none truncate mr-1">
                {item.label}
              </p>
              <p className="text-xl sm:text-2xl font-bold text-[#111827] font-poppins ml-2 shrink-0">
                {isLoading ? <Loader2 size={18} className="animate-spin text-slate-400" /> : item.value}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3 sm:p-4 flex flex-col md:flex-row items-center justify-between gap-4 transition-all shadow-xs">
        
        {/* Board / List switcher & Refresh */}
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="hidden md:flex items-center bg-slate-100 p-1 rounded-md border border-slate-200">
            <button
              onClick={() => setViewMode('kanban')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                viewMode === 'kanban' 
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200' 
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Kanban size={15} /> Board
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                viewMode === 'list' 
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200' 
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <List size={15} /> List
            </button>
          </div>

          <button
            onClick={fetchTasks}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold border border-slate-200 transition-colors cursor-pointer disabled:opacity-60"
            title="Refresh Live Tasks"
          >
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
            <span>Sync</span>
          </button>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
          {/* Search Input */}
          <div className="relative w-full sm:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search tasks or projects..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>

          {/* Project Filter */}
          {projectOptions.length > 0 && (
            <select
              value={selectedProjectFilter}
              onChange={e => setSelectedProjectFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none transition-colors cursor-pointer max-w-[160px] truncate"
            >
              <option value="all">All Projects</option>
              {projectOptions.map((name, i) => (
                <option key={i} value={name}>{name}</option>
              ))}
            </select>
          )}

          {/* Priority Filter */}
          <select
            value={selectedPriorityFilter}
            onChange={e => setSelectedPriorityFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none transition-colors cursor-pointer"
          >
            <option value="all">All Priorities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatusFilter}
            onChange={e => setSelectedStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none transition-colors cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="pending">To Do (Pending)</option>
            <option value="in_progress">In Progress</option>
            <option value="delayed">Delayed</option>
            <option value="testing">Testing</option>
            <option value="review">Review</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {loadError && tasks.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="status">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <span>Refresh failed: {loadError}. Showing the last loaded task data.</span>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="bg-slate-100/60 rounded-xl p-3 border border-slate-200/60 space-y-3">
              <div className="h-5 w-20 bg-slate-200 skeleton-shimmer rounded" />
              <div className="space-y-2">
                {[1, 2].map((j) => (
                  <div key={j} className="h-24 bg-white rounded-lg border border-slate-200/80 p-3 space-y-2">
                    <div className="h-4 w-3/4 bg-slate-100 skeleton-shimmer rounded" />
                    <div className="h-3 w-1/2 bg-slate-100 skeleton-shimmer rounded" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : loadError ? (
        <section className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center" role="alert">
          <AlertCircle size={22} className="mx-auto text-rose-600" />
          <p className="mt-2 text-sm font-semibold text-rose-800">Your tasks could not be loaded.</p>
          <p className="mt-1 text-sm text-rose-700">{loadError}</p>
          <button
            type="button"
            onClick={() => fetchTasks(false)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
            disabled={isLoading}
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </section>
      ) : tasks.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center" role="status">
          <CheckSquare size={24} className="mx-auto text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-800">No tasks assigned</p>
          <p className="mt-1 text-sm text-slate-500">Tasks assigned to you will appear here.</p>
        </section>
      ) : (
        <>
          {viewMode === 'kanban' ? (
            <>
              {/* Desktop Kanban Board */}
              <div className="hidden md:grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                {kanbanColumns.map(col => {
                  const columnTasks = filteredTasks.filter(t => normalizeStatus(t.status) === col.id);
                  const isDragOver = dragOverCol === col.id;

                  return (
                    <div
                      key={col.id}
                      className={`bg-slate-50/50 border rounded-xl p-4 flex flex-col space-y-4 min-h-[520px] border-t-4 ${col.borderAccent} transition-colors shadow-xs ${
                        isDragOver ? 'border-indigo-400 bg-indigo-50/30' : 'border-slate-200/80'
                      }`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverCol(col.id);
                      }}
                      onDragLeave={() => setDragOverCol(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverCol(null);
                        const taskId = e.dataTransfer.getData('taskId');
                        if (taskId) {
                          handleUpdateTaskStatus(taskId, col.id);
                        }
                      }}
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800">{col.title}</h3>
                          <span className="px-2 py-0.5 bg-slate-200 rounded-sm text-xs font-semibold text-slate-700">
                            {columnTasks.length}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-4 flex-1 overflow-y-auto pr-1">
                        {columnTasks.length === 0 ? (
                          <div className="p-6 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-md">
                            Drop tasks here
                          </div>
                        ) : (
                          columnTasks.map(task => {
                            const projectName = task.projectId?.projectName || task.projectId?.name || (typeof task.projectId === 'string' ? task.projectId : 'Project Task');
                            const assigneeName = task.assignedEmployee?.name || 'Unassigned';

                            return (
                              <div
                                key={task._id}
                                draggable
                                onDragStart={(e) => {
                                  e.dataTransfer.setData('taskId', task._id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onClick={() => setSelectedTask(task)}
                                className="bg-white p-4 rounded-xl border border-slate-200/80 hover:border-indigo-400 transition-all cursor-grab active:cursor-grabbing flex flex-col gap-3 shadow-xs hover:shadow-card"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span 
                                    className="text-[10px] font-semibold font-mono text-slate-600 uppercase bg-slate-100 border border-slate-200 px-2 py-1 rounded-sm truncate max-w-[130px]" 
                                    title={projectName}
                                  >
                                    {projectName}
                                  </span>
                                  {getPriorityBadge(task.priority)}
                                </div>

                                <h4 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                                  {task.taskTitle || task.title}
                                </h4>

                                {task.taskDescription && (
                                  <p className="text-xs text-slate-500 line-clamp-2">
                                    {task.taskDescription}
                                  </p>
                                )}

                                <div className="space-y-1.5 mt-1">
                                  <div className="flex justify-between text-xs font-medium text-slate-500">
                                    <span>Progress</span>
                                    <span className="font-mono text-slate-700">{getTaskProgress(task)}%</span>
                                  </div>
                                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                                    <div
                                      className="h-full bg-indigo-600 rounded-full transition-all"
                                      style={{ width: `${getTaskProgress(task)}%` }}
                                    />
                                  </div>
                                </div>

                                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 text-xs text-slate-500">
                                  <span className="flex items-center font-mono text-[11px]">
                                    <Clock size={13} className="mr-1 text-slate-400" /> 
                                    {task.dueDate ? task.dueDate.split('T')[0] : 'No Date'}
                                  </span>

                                  <div className="flex items-center gap-2.5">
                                    {task.attachments?.length > 0 && (
                                      <span className="flex items-center gap-1 text-[11px]" title="Attachments">
                                        <Paperclip size={13} />
                                        <span>{task.attachments.length}</span>
                                      </span>
                                    )}
                                    {task.comments?.length > 0 && (
                                      <span className="flex items-center gap-1 text-[11px]" title="Comments">
                                        <MessageSquare size={13} />
                                        <span>{task.comments.length}</span>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Mobile Fallback to List View */}
              <div className="block md:hidden">
                <ListViewTable />
              </div>
            </>
          ) : (
            <div className="block">
              <ListViewTable />
            </div>
          )}
        </>
      )}

      {/* Detail Drawer */}
      <TaskDetailDrawer onTaskUpdate={fetchTasks} />
    </div>
  );
};