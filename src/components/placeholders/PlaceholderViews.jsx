import React, { useState, useEffect, useMemo, useRef } from 'react';
import { LoadingScreen } from '../common/Loader.jsx';
import {
  Wallet, TrendingUp, Briefcase, Users, BookOpen, GraduationCap,
  FileBadge, PhoneCall, ListTodo, CalendarX, ClipboardCheck,
  BarChart, Download, Search, CheckCircle2, Clock, Eye, AlertCircle,
  ExternalLink, FileText, ChevronRight, Filter, Plus, Check, X,
  Award, BookCheck, Sparkles, Building2, UserCheck, Loader2,
  Trash2, Edit3, MessageSquare, Calendar, User, CheckSquare,
  AlertTriangle, RefreshCw, Layers, CheckCircle, XCircle, CheckCheck
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import api from '../../api/axios.js';
import { getUserCompanyId } from '../../utils/auth.js';
import { ProjectView } from '../projects/ProjectView.jsx';
import { calculateLeaveDays, expandHolidayDates } from '../../utils/holidayUtils.js';
import { getHalfDayType, getTeamLeadLeaveStatus, isHalfDayLeave } from '../../utils/leaveUtils.js';
import {
  getLoggedInUserIdentifiers,
  fetchTeamsList,
  extractTeamLeadRecords,
  extractLeaveList,
  extendUserIdentifiersFromRecords,
  isTeamOwnedByLead,
  extractAssignedTeamEmployees,
  getEmployeeTeamLeadReferenceIds,
  isLeaveOfAssignedTeam,
  isProjectAssignedToLead,
} from '../../utils/teamLeadUtils.js';
import { normalizeTaskStatus, getProgressForStatus, getTaskProgress } from '../../utils/taskUtils.js';
import { showToast } from '../common/Toast.jsx';
import { EmployeeAvatar } from '../common/EmployeeAvatar.jsx';

export { ProjectView };

// 1. SALARY VIEW (Live API with GET /api/payroll/salary/user/:userId and GET /api/payroll/payslips)
export { SalaryView } from '../salary/SalaryView.jsx';


// Deep equality comparison helper for a performance record
const isRecordEqual = (a, b) => {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    String(a._id || a.id || '') === String(b._id || b.id || '') &&
    Number(a.performancePercentage ?? a.percentage ?? 0) === Number(b.performancePercentage ?? b.percentage ?? 0) &&
    String(a.rating ?? '') === String(b.rating ?? '') &&
    String(a.feedback ?? '') === String(b.feedback ?? '') &&
    String(a.remarks ?? a.remark ?? '') === String(b.remarks ?? b.remark ?? '') &&
    String(a.updatedAt || a.createdAt || '') === String(b.updatedAt || b.createdAt || '')
  );
};


// 2. PERFORMANCE VIEW - Live API integration using GET /api/performance/:id (My Performance Only)
export const PerformanceView = () => {
  const { user } = useApp();
  const [performanceData, setPerformanceData] = useState(null);

  // Separate initial loading from silent background refreshing
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isFetchingRef = useRef(false);
  const hasLoadedRef = useRef(false);

  // Fetch logged-in user's performance using new API flow:
  // /api/teamLead/team (for Team Lead structure) + /api/performance/all (overall dataset matching)
  const fetchMyPerformance = async (isSilent = false) => {
    // Avoid concurrent duplicate network calls
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    if (!isSilent && !hasLoadedRef.current) {
      setInitialLoading(true);
    } else {
      setIsRefreshing(true);
    }

    try {
      const uEmail = (user?.email || '').toLowerCase().trim();
      const uName = (user?.name || '').toLowerCase().trim();
      const uId = String(user?._id || user?.id || user?.employeeId || '').toLowerCase().trim();
      const isTL = Boolean(
        user?.role === 'team_leader' ||
        user?.role === 'teamlead' ||
        user?.role === 'team_lead' ||
        user?.role === 'tl' ||
        user?.isTeamLeader ||
        user?.isTeamLead
      );

      // 1. If Team Lead, fetch /api/teamLead/team first to resolve team structure
      let teamMemberIds = new Set();
      let teamMemberEmails = new Set();
      if (isTL) {
        try {
          const teamRes = await api.get('/api/teamLead/team');
          const teams = Array.isArray(teamRes.data)
            ? teamRes.data
            : Array.isArray(teamRes.data?.data)
              ? teamRes.data.data
              : Array.isArray(teamRes.data?.teams)
                ? teamRes.data.teams
                : [];
          teams.forEach((t) => {
            const pool = [
              ...(Array.isArray(t.employees) ? t.employees : []),
              ...(Array.isArray(t.assignedEmployees) ? t.assignedEmployees : []),
              ...(Array.isArray(t.assignedMembers) ? t.assignedMembers : []),
              ...(Array.isArray(t.teamMembers) ? t.teamMembers : []),
              ...(Array.isArray(t.members) ? t.members : []),
              ...(Array.isArray(t.teamEmployees) ? t.teamEmployees : []),
              ...(Array.isArray(t.employeeIds) ? t.employeeIds : []),
              ...(Array.isArray(t.team?.employees) ? t.team.employees : []),
            ];
            pool.forEach((m) => {
              if (typeof m === 'string') teamMemberIds.add(m.toLowerCase().trim());
              else if (typeof m === 'object' && m) {
                if (m._id) teamMemberIds.add(String(m._id).toLowerCase().trim());
                if (m.id) teamMemberIds.add(String(m.id).toLowerCase().trim());
                if (m.employeeId) teamMemberIds.add(String(m.employeeId).toLowerCase().trim());
                if (m.userId) teamMemberIds.add(String(m.userId).toLowerCase().trim());
                if (m.email) teamMemberEmails.add(String(m.email).toLowerCase().trim());
              }
            });
          });
        } catch (teamErr) {
          console.warn('Error fetching team structure:', teamErr);
        }
      }

      let matchedData = null;

      // 2. Fetch overall dataset from /api/performance/all and filter/match records
      try {
        const allRes = await api.get('/api/performance/all');
        const list = allRes.data?.data || allRes.data?.performances || allRes.data || [];
        if (Array.isArray(list)) {
          const matched = list.find((p) => {
            if (!p || String(p.remarks || '').toLowerCase().trim() === 'nice work') return false;
            const pEmail = String(p.employeeEmail || p.email || '').toLowerCase().trim();
            const pName = String(p.employeeName || p.name || p.fullName || '').toLowerCase().trim();
            const pEmpId = String(
              (typeof p.employeeID === 'object' ? p.employeeID?._id || p.employeeID?.id : p.employeeID) ||
              (typeof p.employeeId === 'object' ? p.employeeId?._id || p.employeeId?.id : p.employeeId) ||
              p.userId ||
              ''
            ).toLowerCase().trim();

            return (
              (uEmail && pEmail === uEmail) ||
              (uName && pName === uName) ||
              (uId && pEmpId === uId)
            );
          });

          if (matched) {
            matchedData = matched;
          } else if (isTL) {
            // If TL doesn't have a personal evaluation record, find team member evaluation
            const teamMemberRecord = list.find((p) => {
              if (!p || String(p.remarks || '').toLowerCase().trim() === 'nice work') return false;
              const pEmail = String(p.employeeEmail || p.email || '').toLowerCase().trim();
              const pEmpId = String(
                (typeof p.employeeID === 'object' ? p.employeeID?._id || p.employeeID?.id : p.employeeID) ||
                (typeof p.employeeId === 'object' ? p.employeeId?._id || p.employeeId?.id : p.employeeId) ||
                p.userId ||
                ''
              ).toLowerCase().trim();
              const pSubmittedBy = String(
                (typeof p.submittedBy === 'object' ? p.submittedBy?._id || p.submittedBy?.id : p.submittedBy) || ''
              ).toLowerCase().trim();
              const pEvaluatorName = String(p.evaluatorName || '').toLowerCase().trim();

              return (
                teamMemberIds.has(pEmpId) ||
                teamMemberEmails.has(pEmail) ||
                (uId && pSubmittedBy === uId) ||
                (uName && pEvaluatorName === uName) ||
                (teamMemberIds.size === 0 && teamMemberEmails.size === 0)
              );
            });
            if (teamMemberRecord) {
              matchedData = teamMemberRecord;
            }
          }
        }
      } catch (allErr) {
        console.warn('Could not fetch from /api/performance/all:', allErr);
      }

      // Fallback candidate endpoints if /api/performance/all is restricted or didn't find the record
      // Note: Deprecated /api/performance/employee/:id and /api/performance/team endpoints are completely removed
      if (!matchedData && uId) {
        const candidateEndpoints = [
          `/api/performance/user/${uId}`,
          `/api/performance/${uId}`,
          '/api/performance/my'
        ];

        for (const ep of candidateEndpoints) {
          try {
            const res = await api.get(ep);
            const list = Array.isArray(res.data?.data)
              ? res.data.data
              : Array.isArray(res.data?.performances)
                ? res.data.performances
                : res.data?.data || res.data?.performance || res.data;
            if (Array.isArray(list) && list.length > 0) {
              const clean = list.find((p) => p && String(p.remarks || '').toLowerCase().trim() !== 'nice work');
              if (clean) {
                matchedData = clean;
                break;
              }
            } else if (list && typeof list === 'object' && list._id && String(list.remarks || '').toLowerCase().trim() !== 'nice work') {
              matchedData = list;
              break;
            }
          } catch (e) { }
        }
      }

      // Only update state if data actually changed to prevent re-renders
      setPerformanceData((prev) => {
        if (isRecordEqual(prev, matchedData)) {
          return prev;
        }
        return matchedData || null;
      });
    } catch (err) {
      console.error('My Performance fetch error:', err);
    } finally {
      hasLoadedRef.current = true;
      setInitialLoading(false);
      setIsRefreshing(false);
      isFetchingRef.current = false;
    }
  };

  useEffect(() => {
    fetchMyPerformance(false);

    // Silent background auto-refresh every 12 seconds
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchMyPerformance(true);
    }, 12000);

    const handleFocus = () => fetchMyPerformance(true);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') fetchMyPerformance(true);
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user]);

  const score = Number(performanceData?.performancePercentage ?? 0);

  const getScoreRating = (val) => {
    if (val >= 90) return { label: 'Outstanding (Exceeding Expectations)', color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200' };
    if (val >= 75) return { label: 'Very Good (Above Standard)', color: 'text-indigo-600', bg: 'bg-indigo-50 border-indigo-200' };
    if (val >= 50) return { label: 'Good (Meets Expectations)', color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' };
    if (val > 0) return { label: 'Needs Improvement', color: 'text-rose-600', bg: 'bg-rose-50 border-rose-200' };
    return { label: 'Evaluation In Progress', color: 'text-slate-600', bg: 'bg-slate-100 border-slate-200' };
  };

  const getRatingInfo = (rVal) => {
    const num = parseFloat(rVal);
    if (!isNaN(num)) {
      if (num >= 8.5) return { label: `${num % 1 === 0 ? num : num.toFixed(1)} / 10`, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200' };
      if (num >= 7.0) return { label: `${num % 1 === 0 ? num : num.toFixed(1)} / 10`, color: 'text-indigo-600', bg: 'bg-indigo-50 border-indigo-200' };
      if (num >= 5.0) return { label: `${num % 1 === 0 ? num : num.toFixed(1)} / 10`, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' };
      return { label: `${num % 1 === 0 ? num : num.toFixed(1)} / 10`, color: 'text-rose-600', bg: 'bg-rose-50 border-rose-200' };
    }
    if (rVal) return { label: String(rVal), color: 'text-indigo-600', bg: 'bg-indigo-50 border-indigo-200' };
    return { label: 'Pending Evaluation', color: 'text-slate-600', bg: 'bg-slate-100 border-slate-200' };
  };

  const ratingBadge = getRatingInfo(performanceData?.rating);

  const formatDate = (dateStr) => {
    if (!dateStr) return 'Recent';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (e) {
      return dateStr;
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
            <TrendingUp size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">My Performance</h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Personal performance percentage (out of 100), rating (out of 10), and feedback
            </p>
          </div>
        </div>

        <button
          onClick={() => fetchMyPerformance(false)}
          disabled={isRefreshing}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {initialLoading && !hasLoadedRef.current && !performanceData ? (
        <LoadingScreen message="Loading your performance metrics..." />
      ) : !performanceData ? (
        <div className="flex flex-col items-center justify-center p-16 bg-white border border-slate-200/80 rounded-xl text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400">
            <Award size={24} />
          </div>
          <h3 className="text-base font-semibold text-slate-800">No Performance Records Found</h3>
          <p className="text-xs text-slate-500 max-w-md">
            You do not have any performance evaluations recorded yet. When your administrator completes your evaluation, your score, rating, evaluator remarks, and feedback will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Main Scorecard Banner */}
          <div className="bg-white border border-slate-200/80 rounded-xl p-6 shadow-xs transition-colors">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">

              {/* Left Details */}
              <div className="space-y-3 flex-1">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs uppercase font-bold text-slate-400 tracking-wider">Evaluation Scorecard</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${ratingBadge.bg} ${ratingBadge.color}`}>
                    Rating: {ratingBadge.label}
                  </span>
                </div>

                <h3 className="text-2xl font-bold text-slate-900">
                  {user?.name || user?.fullName || performanceData?.employeeName || 'Employee'}
                </h3>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                  <span>Email: <strong className="text-slate-700">{user?.email || performanceData?.employeeEmail || 'N/A'}</strong></span>
                  <span>Evaluator: <strong className="text-slate-700">{performanceData?.evaluatorName || (typeof performanceData?.submittedBy === 'object' ? (performanceData?.submittedBy?.name || performanceData?.submittedBy?.fullName) : performanceData?.submittedBy) || 'Admin'} ({performanceData?.evaluatorRole || 'Evaluator'})</strong></span>
                  <span>Evaluated Date: <strong className="text-slate-700">{formatDate(performanceData?.updatedAt || performanceData?.createdAt)}</strong></span>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5 pt-2 max-w-xl">
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>Performance (out of 100)</span>
                    <span>{score}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${score >= 75 ? 'bg-emerald-500' : score >= 50 ? 'bg-indigo-600' : score > 0 ? 'bg-amber-500' : 'bg-slate-300'
                        }`}
                      style={{ width: `${Math.max(score, 4)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Big Percentage Badge */}
              <div className="flex flex-col items-center justify-center p-6 bg-slate-50 border border-slate-200/80 rounded-xl min-w-[180px] text-center shrink-0">
                <span className="text-4xl font-extrabold text-slate-900">
                  {score}%
                </span>
                <span className="text-xs font-semibold text-slate-500 mt-1">
                  Performance Score
                </span>
                <span className="text-xs font-bold text-indigo-600 mt-1">
                  Rating: {ratingBadge.label}
                </span>
              </div>
            </div>

            {/* Evaluator Remarks & Feedback */}
            <div className="mt-6 pt-5 border-t border-slate-100 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Feedback</h4>
                  <p className="text-xs text-slate-700 italic leading-relaxed">
                    {performanceData?.feedback ? `"${performanceData.feedback}"` : "No feedback recorded."}
                  </p>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Remarks</h4>
                  <p className="text-xs text-slate-700 italic leading-relaxed">
                    {performanceData?.remarks || performanceData?.remark ? `"${performanceData.remarks || performanceData.remark}"` : "No remarks recorded."}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

// 3. PROJECT VIEW - Exported directly from ../projects/ProjectView.jsx (Live API integration)

const matchesAssignedUser = (assignment, identifiers) => {
  if (!assignment || !identifiers) return false;
  if (Array.isArray(assignment)) {
    return assignment.some((value) => matchesAssignedUser(value, identifiers));
  }
  if (typeof assignment !== 'object') {
    const value = String(assignment).trim().toLowerCase();
    return identifiers.ids.has(value) || identifiers.emails.has(value);
  }

  const identityValues = [
    assignment._id,
    assignment.id,
    assignment.userId,
    assignment.userID,
    assignment.employeeId,
    assignment.employeeID,
    assignment.empId,
    assignment.email,
  ];

  return identityValues.some((value) => value && matchesAssignedUser(value, identifiers)) ||
    ['user', 'employee', 'profile', 'teamLead'].some((key) =>
      assignment[key] && matchesAssignedUser(assignment[key], identifiers)
    );
};

// 4. TEAM MEMBERS VIEW (Employee) - Shows ONLY teammates in the user's assigned project(s)
export const TeamMembersView = () => {
  const { user } = useApp();
  const [members, setMembers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [userProjects, setUserProjects] = useState([]);
  const [teamLoadError, setTeamLoadError] = useState('');

  const fetchMyProjectTeam = async (isSilent = false) => {
    if (!isSilent) setIsLoading(true);
    try {
      const userEmail = (user?.email || user?.user?.email || '').toLowerCase().trim();
      const userId = String(user?._id || user?.id || user?.employee?._id || user?.employeeId || '');
      const userIdentifiers = getLoggedInUserIdentifiers(user);
      [
        user?.employeeID,
        user?.employee?.employeeID,
        user?.profile?.employeeID,
      ].filter(Boolean).forEach((id) => userIdentifiers.ids.add(String(id).trim().toLowerCase()));

      // Fetch project data and the Team Lead assignment directory.
      const [projRes, taskRes, teamsRes, usersRes, employeesRes] = await Promise.allSettled([
        api.get('/api/projectManage/project/all'),
        api.get('/api/task/all'),
        api.get('/api/teamLead/team'),
        api.get('/api/users/all'),
        api.get('/api/employee/list')
      ]);

      const unwrapList = (payload, keys, depth = 0) => {
        if (Array.isArray(payload)) return payload;
        if (!payload || typeof payload !== 'object' || depth > 3) return [];
        for (const key of keys) {
          if (Array.isArray(payload[key])) return payload[key];
          if (payload[key] && typeof payload[key] === 'object') {
            const nested = unwrapList(payload[key], keys, depth + 1);
            if (nested.length > 0) return nested;
          }
        }
        return [];
      };

      const projects = projRes.status === 'fulfilled'
        ? unwrapList(projRes.value.data, ['data', 'projects', 'items'])
        : [];
      const tasks = taskRes.status === 'fulfilled'
        ? unwrapList(taskRes.value.data, ['data', 'tasks', 'items'])
        : [];
      const teams = teamsRes.status === 'fulfilled'
        ? extractTeamLeadRecords(teamsRes.value.data)
        : [];
      if (teamsRes.status === 'rejected' || teamsRes.value?.data?.success === false) {
        const error = teamsRes.status === 'rejected'
          ? teamsRes.reason
          : teamsRes.value.data.message || teamsRes.value.data.error || 'Team assignment request was unsuccessful.';
        console.error('Failed to fetch Team Lead assignments:', error);
        setTeamLoadError('Unable to load your Team Lead assignments. Please refresh and try again.');
      } else {
        setTeamLoadError('');
      }
      const users = usersRes.status === 'fulfilled'
        ? unwrapList(usersRes.value.data, ['users', 'data', 'items'])
        : [];
      const employees = employeesRes.status === 'fulfilled'
        ? unwrapList(employeesRes.value.data, ['employees', 'employeesList', 'data', 'items'])
        : [];

      // Keep project-based membership while also including direct Team Lead assignments.
      const memberMap = new Map();
      const myProjectsList = [];
      const directoryById = new Map();
      const indexDirectoryRecord = (record) => {
        if (!record || typeof record !== 'object') return;
        [
          record._id,
          record.id,
          record.userId,
          record.userID,
          record.employeeId,
          record.employeeID,
          record.empId,
          record.uniqueID,
          record.uniqueId,
          record.employeeCode,
          record.user?._id,
          record.user?.id,
          record.userID?._id,
          record.userID?.id,
          record.userId?._id,
          record.userId?.id,
          record.employee?._id,
          record.employee?.id,
          record.employeeID?._id,
          record.employeeID?.id,
          record.employeeId?._id,
          record.employeeId?.id,
          record.employee?.employeeId,
          record.employee?.employeeID,
        ].filter(Boolean).forEach((id) => directoryById.set(String(id).toLowerCase().trim(), record));
        [record.email, record.user?.email, record.employee?.email]
          .filter(Boolean)
          .forEach((email) => directoryById.set(String(email).toLowerCase().trim(), record));
      };
      [...users, ...employees].forEach(indexDirectoryRecord);
      extendUserIdentifiersFromRecords(userIdentifiers, [...users, ...employees]);

      await Promise.all(
        projects.map(async (p) => {
          let pMembers = null;
          let hasLiveAssignments = false;
          if (p._id) {
            try {
              const memRes = await api.get(`/api/projectManage/project/members/${p._id}`);
              if (memRes.data?.success && memRes.data?.data && typeof memRes.data.data === 'object') {
                pMembers = memRes.data.data;
                hasLiveAssignments = true;
              }
            } catch (e) {
              console.warn(`Could not load live assignments for project ${p._id}:`, e);
            }
          }

          // Prefer the live assignment endpoint so removed leads are not revived from stale project data.
          const assignmentSource = hasLiveAssignments ? pMembers : p;
          const leadObj = assignmentSource.teamLeadEmployee ||
            assignmentSource.teamLeadUser ||
            assignmentSource.teamLead ||
            assignmentSource.lead ||
            assignmentSource.teamLeader ||
            assignmentSource.assignedTL ||
            assignmentSource.teamLeadId;
          const emps = hasLiveAssignments
            ? (Array.isArray(pMembers.employees) ? pMembers.employees : [])
            : [
                ...(Array.isArray(p.employees) ? p.employees : []),
                ...(Array.isArray(pMembers?.employees) ? pMembers.employees : [])
              ];

          const isUserLead = matchesAssignedUser(leadObj, userIdentifiers);
          const isUserEmp = emps.some((employee) => matchesAssignedUser(employee, userIdentifiers));

          // Also check if any task in this project is assigned to user
          const hasTaskInProject = tasks.some(t => {
            const tPId = typeof t.projectId === 'object' ? (t.projectId?._id || t.projectId?.id) : t.projectId;
            if (String(tPId) !== String(p._id)) return false;
            return matchesAssignedUser(
              [t.assignedEmployee, t.assignedTeamLeadUser, t.assignedTeamLeadEmployee],
              userIdentifiers
            );
          });

          const isUserInThisProject = isUserLead || isUserEmp || hasTaskInProject;

          // ONLY IF the current user is part of this project, collect team members from it!
          if (isUserInThisProject) {
            const pTitle = p.projectName || 'Project';
            if (!myProjectsList.includes(pTitle)) {
              myProjectsList.push(pTitle);
            }

            const addMem = (rawMember, role, isLead) => {
              if (!rawMember) return;
              const m = typeof rawMember === 'object'
                ? rawMember
                : directoryById.get(String(rawMember).toLowerCase().trim()) || { _id: rawMember };
              const email = String(m.email || m.user?.email || m.employee?.email || '').toLowerCase().trim();
              const id = String(m._id || m.id || m.userId || m.employeeId || m.employeeID || rawMember || '').trim();
              const key = (email || id).toLowerCase();
              if (!key) return;

              const isMe = matchesAssignedUser(m, userIdentifiers) ||
                (email && email === userEmail) ||
                (id && id === userId);

              const existing = memberMap.get(key);
              if (existing) {
                if (!existing.projects.includes(pTitle)) {
                  existing.projects.push(pTitle);
                }
                existing.projectRoles[pTitle] = isLead ? 'Team Leader' : (role || 'Employee');
                const photo = m.profilePhoto || m.profileImage || m.profileImg || m.photoUrl || m.avatar || m.imageUrl || m.image || m.photo ||
                  m.user?.profilePhoto || m.user?.profileImage || m.user?.photoUrl ||
                  m.employee?.profilePhoto || m.employee?.profileImage || m.employee?.photoUrl;
                if (photo && !existing.profilePhoto) {
                  existing.profilePhoto = photo;
                  existing.profileImage = photo;
                }
                if (isLead) {
                  existing.isLead = true;
                  existing.role = 'Team Leader';
                }
              } else {
                const name = m.fullName || m.name || m.user?.name || m.employee?.name ||
                  (m.firstName ? `${m.firstName} ${m.lastName || ''}`.trim() : (email ? email.split('@')[0] : 'Team Member'));
                memberMap.set(key, {
                  id: id || key,
                  name,
                  email,
                  employeeID: m.employeeID || m.employee?.employeeID || '',
                  profilePhoto: m.profilePhoto || m.profileImage || m.profileImg || m.photoUrl || m.avatar || m.imageUrl || m.image || m.photo ||
                    m.user?.profilePhoto || m.user?.profileImage || m.user?.photoUrl ||
                    m.employee?.profilePhoto || m.employee?.profileImage || m.employee?.photoUrl,
                  profileImage: m.profileImage || m.profilePhoto || m.profileImg || m.photoUrl || m.avatar || m.imageUrl || m.image || m.photo ||
                    m.user?.profileImage || m.user?.profilePhoto || m.user?.photoUrl ||
                    m.employee?.profileImage || m.employee?.profilePhoto || m.employee?.photoUrl,
                  role: isLead ? 'Team Leader' : (role || 'Employee'),
                  status: 'Online',
                  isLead,
                  isMe,
                  projects: [pTitle],
                  projectRoles: { [pTitle]: isLead ? 'Team Leader' : (role || 'Employee') }
                });
              }
            };

            // Add Team Leader
            if (leadObj) addMem(leadObj, 'Team Leader', true);

            // Add Employees
            emps.forEach(e => addMem(e, 'Employee', false));
          }
        })
      );

      const myTeams = teams.filter((team) => isTeamOwnedByLead(team, userIdentifiers));

      const teamScope = extractAssignedTeamEmployees(myTeams, Object.fromEntries(directoryById));
      const addTeamMember = (rawMember, isLead, teamName) => {
        if (!rawMember) return;
        const memberId = typeof rawMember === 'object'
          ? rawMember._id || rawMember.id || rawMember.userId || rawMember.employeeId || rawMember.employeeID
          : rawMember;
        const resolvedMember = typeof rawMember === 'object'
          ? rawMember
          : directoryById.get(String(rawMember).toLowerCase().trim());
        const record = resolvedMember || (memberId ? { _id: memberId } : null);
        if (!record) return;

        const email = String(record.email || record.user?.email || record.employee?.email || '').trim();
        const id = String(record._id || record.id || record.userId || record.employeeId || record.employeeID || memberId || '').trim();
        const key = (email || id).toLowerCase();
        if (!key) return;
        const name = record.fullName || record.name || record.user?.name || record.employee?.name ||
          [record.firstName, record.lastName].filter(Boolean).join(' ') ||
          record.employee?.employeeName ||
          email.split('@')[0] ||
          'Team Member';
        const isMe = (email && email.toLowerCase() === userEmail) || (id && userIdentifiers.ids.has(id.toLowerCase()));
        const existing = memberMap.get(key);
        if (existing) {
          if (teamName && !existing.projects.includes(teamName)) existing.projects.push(teamName);
          if (teamName) existing.projectRoles[teamName] = isLead ? 'Team Leader' : 'Employee';
          const photo = record.profilePhoto || record.profileImage || record.profileImg || record.photoUrl || record.avatar || record.imageUrl || record.image || record.photo ||
            record.user?.profilePhoto || record.user?.profileImage || record.user?.photoUrl ||
            record.employee?.profilePhoto || record.employee?.profileImage || record.employee?.photoUrl;
          if (photo && !existing.profilePhoto) {
            existing.profilePhoto = photo;
            existing.profileImage = photo;
          }
          if (isLead) {
            existing.isLead = true;
            existing.role = 'Team Leader';
          }
          return;
        }

        memberMap.set(key, {
          id: id || key,
          name,
          email,
          employeeID: record.employeeID || record.employeeId || record.uniqueID || record.employeeCode || '',
          profilePhoto: record.profilePhoto || record.profileImage || record.profileImg || record.photoUrl || record.avatar || record.imageUrl || record.image || record.photo ||
            record.user?.profilePhoto || record.user?.profileImage || record.user?.photoUrl ||
            record.employee?.profilePhoto || record.employee?.profileImage || record.employee?.photoUrl,
          profileImage: record.profileImage || record.profilePhoto || record.profileImg || record.photoUrl || record.avatar || record.imageUrl || record.image || record.photo ||
            record.user?.profileImage || record.user?.profilePhoto || record.user?.photoUrl ||
            record.employee?.profileImage || record.employee?.profilePhoto || record.employee?.photoUrl,
          role: isLead ? 'Team Leader' : 'Employee',
          status: 'Online',
          isLead,
          isMe,
          projects: teamName ? [teamName] : [],
          projectRoles: teamName ? { [teamName]: isLead ? 'Team Leader' : 'Employee' } : {},
        });
      };

      myTeams.forEach((team) => {
        const teamName = team.teamName || team.name || team.projectName || team.project?.projectName || 'Team';
        const lead = team.teamLeadUser || team.teamLeadEmployee || team.teamLead || team.lead || team.teamLeader;
        addTeamMember(lead, true, teamName);
        teamScope.memberRecords.forEach((record) => addTeamMember(record, false, teamName));
        const rawMembers = [
          ...(Array.isArray(team.employees) ? team.employees : []),
          ...(Array.isArray(team.assignedEmployees) ? team.assignedEmployees : []),
          ...(Array.isArray(team.assignedMembers) ? team.assignedMembers : []),
          ...(Array.isArray(team.teamMembers) ? team.teamMembers : []),
          ...(Array.isArray(team.members) ? team.members : []),
          ...(Array.isArray(team.teamEmployees) ? team.teamEmployees : []),
          ...(Array.isArray(team.employeeIds) ? team.employeeIds : []),
        ];
        rawMembers.forEach((record) => addTeamMember(record, false, teamName));
        if (!myProjectsList.includes(teamName)) myProjectsList.push(teamName);
      });

      setUserProjects(myProjectsList);
      setMembers(Array.from(memberMap.values()));
    } catch (err) {
      console.error("Failed to load project team members:", err);
    } finally {
      if (!isSilent) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchMyProjectTeam(false);

    // Silent background auto-refresh every 12 seconds
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchMyProjectTeam(true);
    }, 12000);

    const handleFocus = () => fetchMyProjectTeam(true);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') fetchMyProjectTeam(true);
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user]);

  const filteredMembers = members.filter(m => {
    const q = search.toLowerCase();
    return (
      (m.name || '').toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      (m.role || '').toLowerCase().includes(q) ||
      (m.projects || []).some(pr => pr.toLowerCase().includes(q))
    );
  });

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
            <Users size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">My Team Members</h2>
            {/* <p className="text-xs sm:text-sm text-slate-500">
              Colleagues and team leaders in your assigned project teams
            </p> */}
          </div>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search teammates by name, email..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Active Team Projects Tag */}
      {userProjects.length > 0 && (
        <div className="flex items-center gap-2 p-3 bg-indigo-50/60 border border-indigo-100 rounded-xl text-xs">
          <span className="font-semibold text-indigo-700">My Assigned Projects:</span>
          <div className="flex flex-wrap gap-1.5">
            {userProjects.map((p, i) => (
              <span key={i} className="px-2.5 py-0.5 rounded-full bg-white text-indigo-800 font-semibold border border-indigo-200 shadow-xs">
                {p}
              </span>
            ))}
          </div>
        </div>
      )}

      {isLoading ? (
        <LoadingScreen message="Loading your project teammates..." />
      ) : filteredMembers.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center shadow-xs">
          <Users size={36} className="mx-auto text-slate-400 mb-2 opacity-60" />
          <h4 className="text-sm font-bold text-slate-800">No Team Members Found</h4>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {search
              ? 'No teammates match your search criteria.'
              : teamLoadError || 'You are not currently assigned to any active project team. Once assigned to a project, your project teammates and team leader will appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMembers.map((m, idx) => {
            const projectRoles = m.projectRoles || {};
            const roles = [...new Set(Object.values(projectRoles))];
            const displayRole = roles.length === 1
              ? roles[0]
              : roles.length > 1
                ? 'Multiple Roles'
                : m.role;
            const isLead = displayRole === 'Team Leader';
            return (
              <div
                key={m.id || idx}
                className="bg-white border border-slate-200/80 hover:border-indigo-300 rounded-xl p-4 shadow-xs flex flex-col justify-between space-y-3 transition-all"
              >
                <div className="flex items-start gap-3">
                  <EmployeeAvatar
                    employee={m}
                    alt={`${m.name} profile`}
                    className={`h-11 w-11 shadow-xs ${isLead ? 'ring-1 ring-amber-300' : ''}`}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 truncate">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{m.name}</h4>
                        {m.isMe && (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-500">
                            You
                          </span>
                        )}
                      </div>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Online" />
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${isLead
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        }`}>
                        {displayRole}
                      </span>
                      {m.employeeID && (
                        <span className="text-[10px] font-mono text-slate-400">ID: {m.employeeID}</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-1.5">{m.email}</p>
                  </div>
                </div>

                {/* Assigned Projects Tags */}
                {m.projects && m.projects.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] uppercase font-semibold text-slate-400">Team Project:</span>
                    {m.projects.map((pr, pIdx) => (
                      <span
                        key={pIdx}
                        className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 font-medium truncate max-w-[140px]"
                        title={pr}
                      >
                        {projectRoles[pr] ? `${pr} · ${projectRoles[pr]}` : pr}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// 5. EMPLOYEES DIRECTORY (Company-wide directory for Employees & Team Leads)
export const EmployeesView = () => {
  const { user } = useApp();
  const [filterRole, setFilterRole] = useState('ALL');
  const [search, setSearch] = useState('');
  const [employees, setEmployees] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchCompanyEmployees = async () => {
      setIsLoading(true);
      try {
        // Use the complete users roster as the directory source.
        const companyId = getUserCompanyId(user);
        const [usersRes, rolesRes] = await Promise.allSettled([
          api.get('/api/users/all'),
          companyId
            ? api.get('/api/role', { params: { companyId } })
            : Promise.reject(new Error('Cannot resolve directory roles without a company ID.'))
        ]);
        if (rolesRes.status === 'rejected') {
          console.warn('Could not load directory roles:', rolesRes.reason);
        }

        const rawUsers = usersRes.status === 'fulfilled'
          ? (usersRes.value.data?.users || usersRes.value.data?.data || (Array.isArray(usersRes.value.data) ? usersRes.value.data : []))
          : [];

        const rawRoles = rolesRes.status === 'fulfilled'
          ? (rolesRes.value.data?.roles || rolesRes.value.data?.data || (Array.isArray(rolesRes.value.data) ? rolesRes.value.data : []))
          : [];
        const roleNamesById = new Map(
          (Array.isArray(rawRoles) ? rawRoles : [])
            .map(role => [
              String(role?._id || role?.id || '').toLowerCase(),
              String(role?.roleName || role?.name || role?.title || '').trim()
            ])
            .filter(([id, name]) => id && name)
        );

        const getDirectorySources = (u) => {
          const sources = [];
          const visited = new Set();
          const relatedFields = [
            'user',
            'userID',
            'userId',
            'employee',
            'employeeID',
            'employeeId',
            'profile',
            'roleId',
            'role',
            'designation',
            'department',
            'position'
          ];
          const visit = (value, depth = 0) => {
            if (!value || typeof value !== 'object' || Array.isArray(value) || visited.has(value) || depth > 4) return;
            visited.add(value);
            sources.push(value);
            relatedFields.forEach(field => visit(value[field], depth + 1));
          };
          visit(u);
          return sources;
        };

        const getDirectoryPhoto = (sources) => sources.map(source =>
          source.profilePhoto || source.profileImage || source.profileImg || source.photoUrl ||
          source.avatar || source.imageUrl || source.image || source.photo
        ).find(Boolean) || '';

        const getDirectoryText = (value) => {
          if (value && typeof value === 'object') {
            value = value.roleName || value.name || value.title || value.key || value.label || value.displayName || value._id || value.id || '';
          }
          return String(value || '').toLowerCase().trim();
        };
        const getDirectoryDisplayText = (value) => {
          if (value && typeof value === 'object') {
            value = value.roleName || value.name || value.title || value.label || value.displayName || '';
          }
          return String(value || '').trim();
        };

        const getDirectoryRole = (u) => {
          const sources = getDirectorySources(u);
          const roles = sources.flatMap(source => [
            source.role,
            source.userRole,
            source.roleType,
            source.roleName,
            source.roleId,
            source.designation,
            source.designationName,
            source.jobTitle,
            source.position
          ]).map(value => {
            const text = getDirectoryText(value);
            return roleNamesById.get(text) || text;
          }).filter(Boolean);
          const departments = sources.map(source =>
            getDirectoryText(source.department || source.departmentName || source.dept)
          );

          if (
            roles.some(role => /\bhr\b|human resources?/i.test(role)) ||
            departments.some(department => /\bhr\b|human resources?/i.test(department))
          ) {
            return { category: 'HR', roleFull: 'HR Manager' };
          }
          if (roles.some(role =>
            role.includes('team lead') ||
            role.includes('team_lead') ||
            role.includes('teamlead') ||
            role === 'tl' ||
            role.includes('lead')
          )) {
            return { category: 'TL', roleFull: 'Team Leader' };
          }
          if (roles.some(role => role.includes('admin') || role.includes('ceo'))) {
            return { category: 'ADMIN', roleFull: 'Administrator' };
          }
          if (roles.some(role =>
            role.includes('chartered accountant') ||
            role === 'ca' ||
            /\bca\b/i.test(role)
          ) || departments.some(department => department.includes('chartered accountant') || department === 'ca')) {
            return { category: 'CA', roleFull: 'Chartered Accountant (CA)' };
          }
          if (
            roles.some(role => role.includes('account')) ||
            departments.some(department => department.includes('account'))
          ) {
            return { category: 'ACCOUNTANT', roleFull: 'Accountant' };
          }
          if (roles.some(role =>
            role.includes('employee') ||
            role === 'staff' ||
            role.includes('developer') ||
            role.includes('designer') ||
            role.includes('engineer')
          )) {
            return { category: 'EMP', roleFull: 'Employee' };
          }
          return null;
        };

        const isAllowedDirectoryRole = (u) => {
          if (!u) return false;
          return Boolean(getDirectoryRole(u));
        };

        const seenKeys = new Map();
        const combined = [];

        rawUsers.forEach((u) => {
          if (!isAllowedDirectoryRole(u)) return;

          const sources = getDirectorySources(u);
          const emailKey = sources.map(source => String(source.email || '').toLowerCase().trim()).find(Boolean) || '';
          const nameKey = sources.map(source => String(source.name || source.fullName || '').toLowerCase().trim()).find(Boolean) || '';
          const uniqueKey = emailKey || nameKey;
          const { category, roleFull } = getDirectoryRole(u);

          if (uniqueKey && seenKeys.has(uniqueKey)) {
            const existingIndex = seenKeys.get(uniqueKey);
            const existing = combined[existingIndex];
            const categoryPriority = { EMP: 0, ACCOUNTANT: 1, CA: 2, TL: 3, ADMIN: 4, HR: 5 };
            const photo = getDirectoryPhoto(sources);
            if (photo && !existing.profilePhoto) {
              existing.profilePhoto = photo;
              existing.profileImage = photo;
            }
            if (categoryPriority[category] > categoryPriority[existing.role]) {
              combined[existingIndex] = {
                ...existing,
                role: category,
                roleFull,
                rawRole: getDirectoryDisplayText(u.role || u.userRole || u.roleName),
                designation: category === 'HR' ? 'HR' : roleFull
              };
            }
            return;
          }

          if (uniqueKey) seenKeys.set(uniqueKey, combined.length);

          combined.push({
            id: sources.map(source => source.employeeID || source.employeeId || source._id).find(Boolean) || 'EMP',
            name: sources.map(source => source.fullName || source.name).find(Boolean) || 'Company Member',
            email: emailKey,
            profilePhoto: getDirectoryPhoto(sources),
            profileImage: getDirectoryPhoto(sources),
            phone: sources.map(source => source.phone || source.phoneNumber || source.mobile).find(Boolean) || '',
            role: category,
            roleFull,
            rawRole: sources.map(source => getDirectoryDisplayText(source.role || source.userRole || source.roleName)).find(Boolean),
            dept: sources.map(source => getDirectoryDisplayText(source.department || source.departmentName || source.dept)).find(Boolean) || (category === 'ADMIN' ? 'Management' : category === 'HR' ? 'Human Resources' : 'Technology'),
            designation: sources.map(source => getDirectoryDisplayText(source.designation || source.designationName || source.jobTitle || source.position)).find(Boolean) || roleFull,
            status: sources.every(source => source.isActive === false) ? 'Inactive' : 'Active',
            bloodGroup: sources.map(source => source.bloodGroup).find(Boolean),
            address: sources.map(source => source.address || source.currentAddress).find(Boolean)
          });
        });

        setEmployees(combined);
      } catch (err) {
        console.error("Failed to load company employees:", err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchCompanyEmployees();
  }, [user]);

  const filtered = employees.filter(item => {
    const matchesRole =
      filterRole === 'ALL' ||
      item.role === filterRole ||
      (filterRole === 'EMP' && (item.role === 'EMP' || item.role === 'INT'));

    const q = search.toLowerCase();
    const matchesSearch =
      item.name.toLowerCase().includes(q) ||
      item.email.toLowerCase().includes(q) ||
      item.dept.toLowerCase().includes(q) ||
      item.designation.toLowerCase().includes(q) ||
      item.roleFull.toLowerCase().includes(q);

    return matchesRole && matchesSearch;
  });

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
            <Building2 size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Company Employee Directory</h2>
            {/* <p className="text-xs sm:text-sm text-slate-500">
              Company staff directory including Employees, Team Leaders, HR, Accountants, and CAs
            </p> */}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs self-start sm:self-auto flex-wrap">
          {[
            { tag: 'ALL', label: 'All Staff' },
            { tag: 'EMP', label: 'Employees' },
            { tag: 'TL', label: 'Team Leaders' },
            { tag: 'HR', label: 'HR' },
            { tag: 'ACCOUNTANT', label: 'Accountants' },
            { tag: 'CA', label: 'CA' },
            { tag: 'ADMIN', label: 'Admin' },
          ].map(({ tag, label }) => (
            <button
              key={tag}
              onClick={() => setFilterRole(tag)}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${filterRole === tag
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors space-y-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="relative w-full sm:max-w-sm">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, email, department, role..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <span className="text-xs text-slate-400 self-end sm:self-auto">
            Showing <span className="font-bold text-slate-700">{filtered.length}</span> of {employees.length} members
          </span>
        </div>

        {isLoading ? (
          <LoadingScreen message="Loading team members..." />
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <Users size={36} className="mx-auto text-slate-400 mb-2 opacity-60" />
            <p className="text-sm font-semibold text-slate-700">No members match your criteria</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-3 px-4 font-semibold">ID</th>
                  <th className="py-3 px-4 font-semibold">Name & Contact</th>
                  <th className="py-3 px-4 font-semibold">Role & Category</th>
                  <th className="py-3 px-4 font-semibold">Department & Designation</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((emp, i) => {
                  return (
                    <tr key={i} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-500 text-xs">
                        {emp.id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <EmployeeAvatar
                            employee={emp}
                            alt={`${emp.name} profile`}
                            className="h-8 w-8"
                          />
                          <div>
                            <div className="font-semibold text-slate-900">{emp.name}</div>
                            <div className="text-[11px] text-slate-400">{emp.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${emp.role === 'TL' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                            emp.role === 'HR' ? 'bg-rose-100 text-rose-800 border border-rose-300' :
                              emp.role === 'ADMIN' ? 'bg-purple-100 text-purple-800 border border-purple-300' :
                                emp.role === 'INT' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                                  'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          }`}>
                          {emp.roleFull}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800 font-medium">{emp.designation}</div>
                        <div className="text-[11px] text-slate-400">{emp.dept}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-emerald-600 text-xs font-semibold flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> {emp.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// 6. LEARNING HUB
export const LearningHubView = () => {
  const [modules] = useState([]);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-purple-50 text-purple-600 rounded-md">
            <BookOpen size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Employee Learning Hub</h2>
            <p className="text-xs sm:text-sm text-slate-500">Curated employee training modules, documentation guidelines, and developer roadmaps</p>
          </div>
        </div>
      </div>

      {modules.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-purple-50 text-purple-600 flex items-center justify-center mx-auto">
            <BookOpen size={24} />
          </div>
          <h4 className="text-sm font-bold text-slate-900">No Learning Modules Assigned</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Your mentor or team leader has not assigned any training modules to your account yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {modules.map((mod, idx) => (
            <div key={idx} className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-100 text-purple-700">
                    {mod.level}
                  </span>
                  <h4 className="text-base font-bold text-slate-900 mt-2">{mod.title}</h4>
                </div>
                <span className="text-xs font-semibold text-slate-500">{mod.hours}</span>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-medium text-slate-600">
                  <span>Completion Status</span>
                  <span>{mod.completed}%</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div className="bg-purple-600 h-full rounded-full" style={{ width: `${mod.completed}%` }} />
                </div>
              </div>

              <button className="w-full py-2 bg-slate-100 hover:bg-slate-200 rounded-md text-xs font-semibold text-slate-700 transition-colors cursor-pointer">
                {mod.completed === 100 ? 'Review Material' : 'Continue Module'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// 7. EMPLOYEE GROWTH TRACKER
export const EmployeeGrowthTrackerView = () => {
  const checkpoints = [];

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
            <GraduationCap size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Employee Growth Tracker</h2>
            <p className="text-xs sm:text-sm text-slate-500">Employee growth roadmap, quarterly evaluations, and checkpoints</p>
          </div>
        </div>
      </div>

      {checkpoints.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <GraduationCap size={24} />
          </div>
          <h4 className="text-sm font-bold text-slate-900">No Evaluation Checkpoints Yet</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Your monthly roadmap checkpoints and evaluation scores will appear here once submitted by your mentor.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {checkpoints.map((item, idx) => (
            <div key={idx} className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs space-y-3">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${item.status === 'Completed' ? 'bg-green-100 text-green-700' : item.status === 'In Progress' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-600'
                }`}>
                {item.status}
              </span>
              <h4 className="text-sm font-bold text-slate-900">{item.month}</h4>
              <div className="text-xs text-slate-500 space-y-1">
                <p>Evaluation Score: <span className="font-semibold text-slate-700">{item.score}</span></p>
                <p>Assigned Mentor: <span className="font-semibold text-slate-700">{item.mentor}</span></p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// 8. DOCUMENTS & CERTIFICATE
export const DocumentsView = () => {
  const { user, setCurrentTab } = useApp();
  const currentUserId = user?.id || user?._id || user?.employeeId || 'current_user';

  const [employeeDocs, setEmployeeDocs] = useState(() => {
    try {
      const saved = localStorage.getItem(`employee_documents_${currentUserId}`);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn('Could not read employee documents:', e);
    }
    return [];
  });

  useEffect(() => {
    const storageKey = `employee_documents_${currentUserId}`;
    const readEmployeeDocuments = () => {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) return JSON.parse(saved);
      } catch (error) {
        console.warn('Could not read employee documents:', error);
      }
      return [];
    };
    const refreshDocuments = () => setEmployeeDocs(readEmployeeDocuments());
    const handleDocumentUpdate = (event) => {
      if (String(event.detail?.userId || '') !== String(currentUserId)) return;
      setEmployeeDocs(Array.isArray(event.detail?.documents) ? event.detail.documents : readEmployeeDocuments());
    };
    const handleStorageUpdate = (event) => {
      if (event.key === storageKey) refreshDocuments();
    };

    window.addEventListener('kt_employee_documents_updated', handleDocumentUpdate);
    window.addEventListener('storage', handleStorageUpdate);
    refreshDocuments();
    return () => {
      window.removeEventListener('kt_employee_documents_updated', handleDocumentUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
    };
  }, [currentUserId]);

  const docs = [];

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
            <FileBadge size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Documents & Certificates</h2>
            <p className="text-xs sm:text-sm text-slate-500">Official onboarding documents, statutory identity proofs, and certificates</p>
          </div>
        </div>

        <button
          onClick={() => setCurrentTab('profile')}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer self-start sm:self-auto shadow-xs"
        >
          <span>Manage Identity Proofs in Profile</span>
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Statutory Identity Proofs Section */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Statutory Identity Documents (Aadhar, PAN & Photo)
          </h3>
          <button
            onClick={() => setCurrentTab('profile')}
            className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
          >
            Upload or Update in Profile &rarr;
          </button>
        </div>

        {employeeDocs.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-xl p-6 text-center text-xs text-slate-500">
            No identity proofs saved yet. You can upload your Aadhar Card, PAN Card, and photo from the{' '}
            <button onClick={() => setCurrentTab('profile')} className="text-indigo-600 font-semibold underline cursor-pointer">
              Profile section
            </button>.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {employeeDocs.slice(0, 3).map((doc) => (
              <div key={doc.id} className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-bold text-slate-900">{doc.title}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-green-50 text-green-700 border border-green-200">
                      {doc.status === 'uploaded' ? 'Uploaded' : 'Pending'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-500 mb-1">{doc.docNumber || 'Verified'}</p>
                  <p className="text-[11px] text-slate-400">{doc.fileName || 'Document record'} • {doc.uploadedAt || 'Recent'}</p>
                </div>

                <button
                  onClick={() => setCurrentTab('profile')}
                  className="mt-3 w-full py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-slate-200"
                >
                  <Eye size={13} /> View / Update in Profile
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Onboarding & HR Documents */}
      <div>
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
          Onboarding & Corporate Agreements
        </h3>
        {docs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
            No corporate agreements or onboarding documents currently issued.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {docs.map((doc, idx) => (
              <div key={idx} className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-slate-100 text-slate-600 rounded-md">
                    <FileText size={20} />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">{doc.title}</h4>
                    <p className="text-xs text-slate-500">{doc.date} • {doc.size}</p>
                  </div>
                </div>
                <button
                  onClick={() => showToast(`Viewing document: ${doc.title}`, 'info')}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                >
                  <Download size={13} /> View
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// 9. DAILY FOLLOW UP (Team Leader #2) - Live API integration
export { DailyFollowUpView } from '../follow-up/DailyFollowUpView.jsx';

// 10. TEAM TASK MANAGEMENT (Team Leader #3) - Live API integration
export const TeamTaskManagementView = () => {
  const { user, setSelectedTask } = useApp();
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewMode, setViewMode] = useState('kanban'); // 'kanban' | 'list'

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [deletingTask, setDeletingTask] = useState(null);
  const [alertNotice, setAlertNotice] = useState(null);

  // Form State
  const initialForm = {
    taskTitle: '',
    projectId: '',
    taskDescription: '',
    assignedTo: '',
    priority: 'medium',
    status: 'pending',
    startDate: '',
    dueDate: '',
    estimatedHours: ''
  };
  const [taskForm, setTaskForm] = useState(initialForm);
  const lastTaskActionTimeRef = useRef(0);
  const checkTaskActionCooldown = (cooldownMs = 300) => {
    const now = Date.now();
    if (now - lastTaskActionTimeRef.current < cooldownMs) {
      return false;
    }
    lastTaskActionTimeRef.current = now;
    return true;
  };

  const showAlert = (message, type = 'success') => {
    setAlertNotice({ message, type });
    setTimeout(() => setAlertNotice(null), 4000);
  };

  // Fetch live tasks, projects, and users
  const fetchAllData = async (isSilent = false) => {
    if (!isSilent) setIsLoading(true);
    try {
      // 1. Fetch tasks: GET /api/projectManage/task/all with fallback to /api/task/all
      let loadedTasks = [];
      try {
        const pmRes = await api.get('/api/projectManage/task/all');
        const d = pmRes.data?.data || pmRes.data?.tasks || pmRes.data;
        if (Array.isArray(d)) loadedTasks = d;
      } catch (pmErr) {
        try {
          const tRes = await api.get('/api/task/all');
          const d = tRes.data?.data || tRes.data?.tasks || tRes.data;
          if (Array.isArray(d)) loadedTasks = d;
        } catch (tErr) {
          console.error('Failed to load tasks:', tErr);
        }
      }
      setTasks(loadedTasks);

      // 2. Fetch projects: GET /api/projectManage/project/all
      try {
        const pRes = await api.get('/api/projectManage/project/all');
        const pList = pRes.data?.data || pRes.data?.projects || pRes.data;
        if (Array.isArray(pList)) {
          const userIdent = getLoggedInUserIdentifiers(user);
          const tlProjects = pList.filter(p => isProjectAssignedToLead(p, userIdent));
          setProjects(tlProjects.length > 0 ? tlProjects : pList);
        }
      } catch (pErr) {
        console.warn('Could not load projects for task dropdown:', pErr);
      }

      // 3. Fetch users: GET /api/users/all
      try {
        const uRes = await api.get('/api/users/all');
        const uList = uRes.data?.users || uRes.data?.data || uRes.data;
        if (Array.isArray(uList)) setUsersList(uList);
      } catch (uErr) {
        console.warn('Could not load users for task dropdown:', uErr);
      }
    } finally {
      if (!isSilent) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData(false);

    // Silent background auto-refresh every 10 seconds for Team Tasks
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!isCreateModalOpen && !editingTask && !deletingTask) {
        fetchAllData(true);
      }
    }, 10000);

    const handleFocus = () => {
      if (!isCreateModalOpen && !editingTask && !deletingTask) fetchAllData(true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !isCreateModalOpen && !editingTask && !deletingTask) {
        fetchAllData(true);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isCreateModalOpen, editingTask, deletingTask]);

  const normalizeStatus = (status = '') => normalizeTaskStatus(status);

  // Open Create Modal
  const handleOpenCreateModal = () => {
    if (!checkTaskActionCooldown(300)) return;
    setTaskForm({
      ...initialForm,
      projectId: projects[0]?._id || ''
    });
    setEditingTask(null);
    setIsCreateModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (task, e) => {
    if (e) e.stopPropagation();
    if (!checkTaskActionCooldown(300)) return;
    const assignedUser = task.assignedEmployee?._id || task.assignedEmployee?.id || task.assignedEmployee || task.assignedTo?._id || task.assignedTo || '';
    const projId = task.projectId?._id || task.projectId?.id || task.projectId || task.project?._id || task.project || '';
    const rawStart = task.startDate || task.taskStartDate || task.start || task.startingDate || task.start_date || '';
    const rawDue = task.dueDate || task.deadline || task.endDate || task.taskDueDate || task.due_date || '';
    setTaskForm({
      taskTitle: task.taskTitle || task.title || task.name || '',
      projectId: projId,
      taskDescription: task.taskDescription || task.description || task.details || '',
      assignedTo: assignedUser,
      priority: String(task.priority || 'medium').toLowerCase(),
      status: task.status ? normalizeTaskStatus(task.status) : 'pending',
      startDate: rawStart ? String(rawStart).split('T')[0] : '',
      dueDate: rawDue ? String(rawDue).split('T')[0] : '',
      estimatedHours: task.estimatedHours != null ? task.estimatedHours : ''
    });
    setEditingTask(task);
    setIsCreateModalOpen(true);
  };

  // CREATE or UPDATE Task
  const handleSaveTask = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!checkTaskActionCooldown(300)) return;
    if (!taskForm.taskTitle.trim()) {
      showToast('Please enter a task title.', 'error');
      return;
    }
    if (!taskForm.projectId) {
      showToast('Please select a project.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const autoProgress = getProgressForStatus(taskForm.status);
      const payload = {
        taskTitle: taskForm.taskTitle.trim(),
        projectId: taskForm.projectId,
        taskDescription: taskForm.taskDescription.trim(),
        priority: taskForm.priority || 'medium',
        status: taskForm.status || 'pending',
        progress: autoProgress !== null ? autoProgress : 0,
        estimatedHours: Number(taskForm.estimatedHours) || 0
      };
      if (taskForm.startDate) payload.startDate = taskForm.startDate;
      if (taskForm.dueDate) payload.dueDate = taskForm.dueDate;

      if (payload.startDate && payload.dueDate && payload.dueDate < payload.startDate) {
        showToast('Due date cannot be earlier than start date.', 'error');
        setIsSubmitting(false);
        return;
      }

      // Assign employee
      if (taskForm.assignedTo) {
        payload.assignedEmployee = taskForm.assignedTo;
      }

      // If user is TL, attach TL reference
      const myUserId = user?._id || user?.id || user?.profile?._id;
      const myEmpId = user?.employee?._id || user?.employee?.id;
      if (myUserId) payload.assignedTeamLeadUser = myUserId;
      if (myEmpId) payload.assignedTeamLeadEmployee = myEmpId;

      if (editingTask) {
        // UPDATE by TL: PUT /api/projectManage/task/update/:id
        try {
          await api.put(`/api/projectManage/task/update/${editingTask._id}`, payload);
        } catch (upErr) {
          const msg = upErr.response?.data?.message || upErr.message || '';
          if (!msg.includes('milestoneId')) {
            // Secondary fallback if route has another issue
            await api.put(`/api/task/update/${editingTask._id}`, payload);
          }
        }
        showAlert('Task updated successfully!');
      } else {
        // CREATE by TL: POST /api/projectManage/task/create
        try {
          await api.post('/api/projectManage/task/create', payload);
        } catch (crErr) {
          const msg = crErr.response?.data?.message || crErr.message || '';
          if (!msg.includes('milestoneId')) {
            throw crErr;
          }
        }
        showAlert('Task created successfully!');
      }

      setIsCreateModalOpen(false);
      setEditingTask(null);
      await fetchAllData();
      showToast('Task saved successfully!', 'success');
    } catch (err) {
      console.error('Failed to save task:', err);
      showToast(err.response?.data?.message || 'Failed to save task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Quick Status Change: PUT /api/projectManage/task/update/:id
  const handleQuickStatusChange = async (task, newStatus, e) => {
    if (e) e.stopPropagation();
    const newProgress = getProgressForStatus(newStatus);
    // Optimistic UI update
    setTasks(prev => prev.map(t => t._id === task._id ? {
      ...t,
      status: newStatus,
      progress: newProgress !== null ? newProgress : t.progress
    } : t));
    try {
      const payload = {
        status: newStatus,
        ...(newProgress !== null ? { progress: newProgress } : {})
      };
      try {
        await api.put(`/api/projectManage/task/update/${task._id}`, payload);
      } catch (upErr) {
        const msg = upErr.response?.data?.message || upErr.message || '';
        if (!msg.includes('milestoneId')) {
          await api.put(`/api/task/status/${task._id}`, { status: newStatus });
          if (newProgress !== null) {
            await api.put(`/api/task/update/${task._id}`, { progress: newProgress });
          }
        }
      }
      showAlert(`Task marked as ${newStatus.replace('_', ' ')}`);
    } catch (err) {
      console.error('Failed to update status:', err);
      fetchAllData();
    }
  };

  // DELETE Task: DELETE /api/projectManage/task/delete/:id
  const handleDeleteTask = async () => {
    if (!deletingTask?._id) return;
    setIsSubmitting(true);
    try {
      await api.delete(`/api/projectManage/task/delete/${deletingTask._id}`);
      showToast('Task deleted successfully!', 'success');
      setDeletingTask(null);
      await fetchAllData();
    } catch (err) {
      console.error('Failed to delete task:', err);
      showToast(err.response?.data?.message || 'Failed to delete task', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter Tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      const title = (task.taskTitle || task.title || '').toLowerCase();
      const desc = (task.taskDescription || task.description || '').toLowerCase();
      const pName = (task.projectId?.projectName || task.projectId?.name || '').toLowerCase();
      const empName = (task.assignedEmployee?.name || '').toLowerCase();
      const q = searchQuery.toLowerCase();

      const matchesSearch = !q || title.includes(q) || desc.includes(q) || pName.includes(q) || empName.includes(q);

      const pId = task.projectId?._id || task.projectId;
      const matchesProject = projectFilter === 'all' || pId === projectFilter;

      const prio = (task.priority || 'medium').toLowerCase();
      const matchesPriority = priorityFilter === 'all' || prio === priorityFilter.toLowerCase();

      const taskNorm = normalizeStatus(task.status);
      const matchesStatus = statusFilter === 'all' || taskNorm === statusFilter || (task.status || '').toLowerCase() === statusFilter;

      return matchesSearch && matchesProject && matchesPriority && matchesStatus;
    });
  }, [tasks, searchQuery, projectFilter, priorityFilter, statusFilter]);

  const todoTasks = filteredTasks.filter(t => ['pending', 'assigned'].includes(normalizeStatus(t.status)));
  const inProgressTasks = filteredTasks.filter(t => normalizeStatus(t.status) === 'in_progress');
  const delayedTasks = filteredTasks.filter(t => normalizeStatus(t.status) === 'delayed');
  const testingTasks = filteredTasks.filter(t => normalizeStatus(t.status) === 'testing');
  const reviewTasks = filteredTasks.filter(t => normalizeStatus(t.status) === 'review');
  const completedTasks = filteredTasks.filter(t => normalizeStatus(t.status) === 'completed');
  const cancelledTasks = filteredTasks.filter(t => normalizeStatus(t.status) === 'cancelled');

  const columns = [
    { title: 'To Do', count: todoTasks.length, statusKey: 'pending', tasks: todoTasks, accent: 'border-t-slate-400 bg-slate-50' },
    { title: 'In Progress', count: inProgressTasks.length, statusKey: 'in_progress', tasks: inProgressTasks, accent: 'border-t-blue-500 bg-blue-50/20' },
    { title: 'Delayed', count: delayedTasks.length, statusKey: 'delayed', tasks: delayedTasks, accent: 'border-t-amber-500 bg-amber-50/20' },
    { title: 'Testing', count: testingTasks.length, statusKey: 'testing', tasks: testingTasks, accent: 'border-t-purple-500 bg-purple-50/20' },
    { title: 'Review', count: reviewTasks.length, statusKey: 'review', tasks: reviewTasks, accent: 'border-t-indigo-500 bg-indigo-50/20' },
    { title: 'Completed', count: completedTasks.length, statusKey: 'completed', tasks: completedTasks, accent: 'border-t-emerald-500 bg-emerald-50/20' },
    { title: 'Cancelled', count: cancelledTasks.length, statusKey: 'cancelled', tasks: cancelledTasks, accent: 'border-t-rose-500 bg-rose-50/20' }
  ];

  const getPriorityBadge = (priority = 'medium') => {
    const p = String(priority || '').toLowerCase();
    if (['critical', 'urgent'].includes(p)) {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">Critical</span>;
    }
    if (p === 'high') {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700">High</span>;
    }
    if (p === 'low') {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">Low</span>;
    }
    return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700">Medium</span>;
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Toast Notification */}
      {alertNotice && (
        <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between shadow-md transition-all ${alertNotice.type === 'error'
          ? 'bg-rose-50 text-rose-800 border border-rose-200'
          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
          }`}>
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>{alertNotice.message}</span>
          </div>
          <button onClick={() => setAlertNotice(null)} className="cursor-pointer hover:opacity-75">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
            <ListTodo size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Team Task Management</h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Live task assignments, workload distribution, and deliverables
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={fetchAllData}
            disabled={isLoading}
            className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg transition-colors cursor-pointer"
            title="Refresh Tasks"
          >
            <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
          </button>

          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              onClick={() => setViewMode('kanban')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${viewMode === 'kanban' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600'
                }`}
            >
              <Layers size={14} /> Kanban
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${viewMode === 'list' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600'
                }`}
            >
              <CheckSquare size={14} /> List
            </button>
          </div>

          <button
            onClick={handleOpenCreateModal}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Plus size={16} /> Create Task
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {[
          { label: 'Total Tasks', value: tasks.length, border: 'border-l-indigo-600' },
          { label: 'To Do', value: tasks.filter(t => normalizeStatus(t.status) === 'pending').length, border: 'border-l-slate-400' },
          { label: 'In Progress', value: tasks.filter(t => normalizeStatus(t.status) === 'in_progress').length, border: 'border-l-blue-500' },
          { label: 'Testing', value: tasks.filter(t => normalizeStatus(t.status) === 'testing').length, border: 'border-l-purple-500' },
          { label: 'Review', value: tasks.filter(t => normalizeStatus(t.status) === 'review').length, border: 'border-l-indigo-500' },
          { label: 'Completed', value: tasks.filter(t => normalizeStatus(t.status) === 'completed').length, border: 'border-l-emerald-500' },
        ].map((item, idx) => (
          <div key={idx} className={`p-4 bg-white border border-slate-200/80 border-l-4 ${item.border} rounded-xl shadow-xs transition-all`}>
            <div className="flex items-start justify-between">
              <p className="text-2xs font-semibold uppercase tracking-wider text-slate-500 mt-1">{item.label}</p>
              <p className="text-xl font-bold text-slate-900">{item.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row gap-3 bg-white border border-slate-200/80 p-3.5 rounded-xl shadow-2xs">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by title, description, project, assignee..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-800"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
          >
            <option value="all">All Projects</option>
            {projects.map(p => (
              <option key={p._id} value={p._id}>{p.projectName || p.name}</option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none cursor-pointer"
          >
            <option value="all">All Stages</option>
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

      {/* Main Content Area */}
      {isLoading ? (
        <LoadingScreen message="Loading live team tasks..." />
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-12 text-center space-y-3">
          <div className="p-3 bg-slate-100 text-slate-400 rounded-full w-fit mx-auto">
            <ListTodo size={32} />
          </div>
          <h3 className="text-base font-bold text-slate-800">No tasks found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {searchQuery || projectFilter !== 'all' ? 'No tasks match the active filters.' : 'Get started by creating your team’s first project task.'}
          </p>
          <button
            onClick={handleOpenCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition cursor-pointer"
          >
            <Plus size={14} /> Create Task
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        /* Kanban Board View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {columns.map((col, idx) => (
            <div
              key={idx}
              className={`rounded-lg p-3.5 space-y-3 border border-slate-200 border-t-4 ${col.accent}`}
            >
              <div className="flex items-center justify-between pb-1 border-b border-slate-200/60">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {col.title}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-600 shadow-2xs">
                  {col.count}
                </span>
              </div>

              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                {col.tasks.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8 border border-dashed border-slate-200 rounded-md">
                    No tasks in this stage
                  </p>
                ) : (
                  col.tasks.map((task) => {
                    const assignedName = task.assignedEmployee?.name || 'Unassigned';
                    const projectName = task.projectId?.projectName || task.projectId?.name || 'Project';

                    return (
                      <div
                        key={task._id}
                        onClick={() => setSelectedTask && setSelectedTask(task)}
                        className="group p-3.5 bg-white border border-slate-200/80 rounded-xl shadow-2xs hover:shadow-xs hover:border-indigo-400 transition-all cursor-pointer space-y-2.5 relative"
                      >
                        {/* Top row: Project badge & Priority */}
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 truncate max-w-[130px]">
                            {projectName}
                          </span>
                          {getPriorityBadge(task.priority)}
                        </div>

                        {/* Task Title */}
                        <p className="font-semibold text-slate-900 text-xs line-clamp-2 leading-relaxed">
                          {task.taskTitle || task.title}
                        </p>

                        {/* Description excerpt */}
                        {task.taskDescription && (
                          <p className="text-[11px] text-slate-500 line-clamp-2">
                            {task.taskDescription}
                          </p>
                        )}

                        {/* Assignee & Due Date */}
                        <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                          <div className="flex items-center gap-1.5 truncate max-w-[140px]" title={assignedName}>
                            {task.assignedEmployee && (
                              <EmployeeAvatar
                                employee={task.assignedEmployee}
                                alt={`${assignedName} profile`}
                                className="h-5 w-5"
                              />
                            )}
                            <span className="truncate">{assignedName}</span>
                          </div>

                          <span className="font-mono text-[10px] text-slate-500 shrink-0">
                            {task.dueDate ? task.dueDate.split('T')[0] : 'No due date'}
                          </span>
                        </div>

                        {/* Action buttons (Edit, Delete, Advance Status) */}
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-1" onClick={e => e.stopPropagation()}>
                          {/* Quick Status Dropdown */}
                          <select
                            value={task.status || 'pending'}
                            onChange={(e) => handleQuickStatusChange(task, e.target.value, e)}
                            className="text-[10px] px-1.5 py-1 bg-slate-50 border border-slate-200 rounded text-slate-700 focus:outline-none"
                          >
                            <option value="pending">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="delayed">Delayed</option>
                            <option value="testing">Testing</option>
                            <option value="review">Review</option>
                            <option value="completed">Completed</option>
                            <option value="cancelled">Cancelled</option>
                          </select>

                          <div className="flex items-center gap-1">
                            <button
                              onClick={(e) => handleOpenEditModal(task, e)}
                              className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded transition cursor-pointer"
                              title="Edit Task"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeletingTask(task);
                              }}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
                              title="Delete Task"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* List View */
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Task Details</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Assignee</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTasks.map(task => (
                <tr key={task._id} className="hover:bg-slate-50 transition">
                  <td className="px-4 py-3.5 max-w-xs">
                    <span className="font-semibold text-slate-900 block">
                      {task.taskTitle || task.title}
                    </span>
                    {task.taskDescription && (
                      <span className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                        {task.taskDescription}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="font-medium text-slate-700">
                      {task.projectId?.projectName || task.projectId?.name || 'Project'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="text-slate-700">
                      {task.assignedEmployee?.name || 'Unassigned'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    {getPriorityBadge(task.priority)}
                  </td>
                  <td className="px-4 py-3.5">
                    <select
                      value={task.status || 'pending'}
                      onChange={(e) => handleQuickStatusChange(task, e.target.value)}
                      className="text-xs px-2 py-1 bg-slate-50 border border-slate-200 rounded text-slate-800"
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
                  <td className="px-4 py-3.5 font-mono text-[11px] text-slate-600">
                    {task.dueDate ? task.dueDate.split('T')[0] : '—'}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleOpenEditModal(task)}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded transition cursor-pointer"
                        title="Edit Task"
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        onClick={() => setDeletingTask(task)}
                        className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
                        title="Delete Task"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* CREATE & EDIT TASK MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingTask ? 'Edit Task' : 'Create New Task'}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingTask ? 'Update task assignment and details' : 'Assign a new task to your team'}
                </p>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-5 space-y-4">
              {/* Task Title */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Task Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Design authentication modal"
                  value={taskForm.taskTitle}
                  onChange={(e) => setTaskForm({ ...taskForm, taskTitle: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                />
              </div>

              {/* Project Dropdown */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Project *
                </label>
                <select
                  required
                  value={taskForm.projectId}
                  onChange={(e) => setTaskForm({ ...taskForm, projectId: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                >
                  <option value="">Select Project</option>
                  {projects.map(p => (
                    <option key={p._id} value={p._id}>{p.projectName || p.name}</option>
                  ))}
                </select>
              </div>

              {/* Assigned Member */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assignee
                </label>
                <select
                  value={taskForm.assignedTo}
                  onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                >
                  <option value="">Unassigned</option>
                  {usersList.map(u => {
                    const r = u.role?.roleName || u.role || 'employee';
                    return (
                      <option key={u._id || u.id} value={u._id || u.id}>
                        {u.name} ({r}) — {u.email}
                      </option>
                    );
                  })}
                  {taskForm.assignedTo && !usersList.some(u => String(u._id || u.id) === String(taskForm.assignedTo)) && (
                    <option value={taskForm.assignedTo}>
                      {editingTask?.assignedEmployee?.name || editingTask?.assignedEmployeeName || 'Assigned Member'}
                    </option>
                  )}
                </select>
              </div>

              {/* Priority & Status */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Priority
                  </label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={taskForm.status}
                    onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                  >
                    <option value="pending">To Do / Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="delayed">Delayed</option>
                    <option value="testing">Testing</option>
                    <option value="review">Review</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={taskForm.startDate || ''}
                    max={taskForm.dueDate || undefined}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTaskForm((prev) => ({
                        ...prev,
                        startDate: val,
                        ...(val && prev.dueDate && prev.dueDate < val ? { dueDate: val } : {})
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={taskForm.dueDate || ''}
                    min={taskForm.startDate || undefined}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val && taskForm.startDate && val < taskForm.startDate) {
                        showToast('Due date cannot be earlier than start date.', 'error');
                        return;
                      }
                      setTaskForm((prev) => ({ ...prev, dueDate: val }));
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                  />
                </div>
              </div>

              {/* Estimated Hours */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Estimated Hours
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="e.g. 16"
                  value={taskForm.estimatedHours || ''}
                  onChange={(e) => setTaskForm({ ...taskForm, estimatedHours: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                />
              </div>

              {/* Task Description */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  placeholder="Provide scope, requirements, or acceptance criteria..."
                  value={taskForm.taskDescription}
                  onChange={(e) => setTaskForm({ ...taskForm, taskDescription: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
                />
              </div>

              {/* Buttons */}
              <div className="flex items-center gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="flex-1 py-2.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 text-xs font-semibold text-white rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{ background: 'linear-gradient(100.88deg, #034665 -11.43%, #068DCB 85.83%)' }}
                >
                  {isSubmitting && <Loader2 size={13} className="animate-spin" />}
                  {editingTask ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingTask && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-sm w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-rose-100 text-rose-600 rounded-full">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">Delete Task</h4>
                <p className="text-xs text-slate-500">This action cannot be undone.</p>
              </div>
            </div>

            <p className="text-xs text-slate-600">
              Are you sure you want to delete <span className="font-semibold text-slate-900">"{deletingTask.taskTitle || deletingTask.title}"</span>?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setDeletingTask(null)}
                className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-md transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteTask}
                disabled={isSubmitting}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting && <Loader2 size={13} className="animate-spin" />}
                Delete Task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// 11. TEAM LEAVE MANAGEMENT (Team Leader #4) - Live API integration with strict assigned-team scoping
export const TeamLeaveManagementView = () => {
  const { user } = useApp();
  const [leaves, setLeaves] = useState([]);
  const [holidayDates, setHolidayDates] = useState([]);
  const [usersMap, setUsersMap] = useState({});
  const [assignedTeams, setAssignedTeams] = useState([]);
  const [assignedEmployeesCount, setAssignedEmployeesCount] = useState(0);
  const [usingEmployeeAssignmentFallback, setUsingEmployeeAssignmentFallback] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [leaveLoadError, setLeaveLoadError] = useState('');
  const leaveFetchInProgressRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [filterTab, setFilterTab] = useState('pending'); // 'pending' | 'all' | 'approved' | 'rejected'
  const [searchQuery, setSearchQuery] = useState('');

  // Approval / Rejection Modal
  const [actionModal, setActionModal] = useState(null); // { type: 'approve' | 'reject', leave: object }
  const [remarksText, setRemarksText] = useState('');
  const [alertNotice, setAlertNotice] = useState(null);

  const showAlert = (message, type = 'success') => {
    setAlertNotice({ message, type });
    setTimeout(() => setAlertNotice(null), 4000);
  };

  // Helper to resolve employee name and role from leave object or usersMap
  const resolveApplicantDetails = (l, uMap = usersMap) => {
    const emp = (typeof l.employeeId === 'object' && l.employeeId !== null) ? l.employeeId :
      (typeof l.employee === 'object' && l.employee !== null) ? l.employee :
        (typeof l.user === 'object' && l.user !== null) ? l.user : null;

    const idStr = (typeof l.employeeId === 'string' ? l.employeeId : '') ||
      (typeof l.employee === 'string' ? l.employee : '') ||
      (typeof l.user === 'string' ? l.user : '') ||
      (typeof l.applicantId === 'string' ? l.applicantId : '') ||
      (emp?._id ? String(emp._id) : '');

    const mappedUser = idStr && uMap ? uMap[idStr] : null;

    const rawName = emp?.name ||
      emp?.fullName ||
      (emp?.firstName ? `${emp.firstName} ${emp.lastName || ''}`.trim() : '') ||
      mappedUser?.name ||
      mappedUser?.fullName ||
      (mappedUser?.firstName ? `${mappedUser.firstName} ${mappedUser.lastName || ''}`.trim() : '') ||
      l.applicantName ||
      l.employeeName ||
      l.name ||
      (emp?.email ? emp.email.split('@')[0] : '') ||
      (mappedUser?.email ? mappedUser.email.split('@')[0] : '') ||
      'Team Member';

    // Proper capitalization
    const name = rawName
      .split(' ')
      .map(part => part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : '')
      .join(' ')
      .trim() || 'Team Member';

    // Professional role / designation resolution
    const rawRole = mappedUser?.designation ||
      emp?.designation ||
      mappedUser?.department ||
      emp?.department ||
      mappedUser?.role ||
      emp?.role ||
      l.applicantRole ||
      'Employee';

    const roleStr = typeof rawRole === 'object' ? (rawRole.roleName || rawRole.name || 'Employee') : String(rawRole);
    const role = roleStr.charAt(0).toUpperCase() + roleStr.slice(1);

    const email = emp?.email || mappedUser?.email || '';
    const photo = (
      emp?.profilePhoto || emp?.profileImage || emp?.photoUrl || emp?.avatar || emp?.image ||
      mappedUser?.profilePhoto || mappedUser?.profileImage || mappedUser?.photoUrl || mappedUser?.avatar || mappedUser?.image ||
      l.profilePhoto || l.photoUrl || l.avatar || ''
    );

    return { name, role, email, photo };
  };

  const getTlStatus = getTeamLeadLeaveStatus;

  // Fetch Live Leaves and User Directory with Team Scope filter
  const fetchLeaves = async (isSilent = false) => {
    if (leaveFetchInProgressRef.current) return false;
    leaveFetchInProgressRef.current = true;
    if (!isSilent) {
      setIsLoading(true);
      setLeaveLoadError('');
    }

    try {
      const fetchLeaveRecords = async () => {
        try {
          const response = await api.get('/api/leave/all', { timeout: 15000 });
          return extractLeaveList(response.data);
        } catch (primaryError) {
          try {
            const response = await api.get('/api/employee-panel/leaves/history', { timeout: 15000 });
            return extractLeaveList(response.data);
          } catch (fallbackError) {
            const describeError = (error) => {
              const status = error?.response?.status;
              return status ? `HTTP ${status}` : error?.message || 'request failed';
            };
            throw new Error(
              `Leave APIs failed — /api/leave/all: ${describeError(primaryError)}; ` +
              `/api/employee-panel/leaves/history: ${describeError(fallbackError)}.`
            );
          }
        }
      };

      // Load the leave list independently so a slow team lookup cannot delay it.
      let uMap = {};
      let directoryUsers = [];
      let employeeRecords = [];
      const [uRes, employeeRes, teamsData, holidaysRes, leavesResult] = await Promise.allSettled([
        api.get('/api/users/all', { timeout: 10000 }),
        api.get('/api/employee/list', { timeout: 10000 }),
        fetchTeamsList(),
        api.get('/api/holiday/all', { timeout: 10000 }),
        fetchLeaveRecords(),
      ]);

      if (holidaysRes.status === 'fulfilled') {
        const holidayPayload = holidaysRes.value.data?.holidays ||
          holidaysRes.value.data?.data ||
          holidaysRes.value.data;
        if (Array.isArray(holidayPayload)) {
          setHolidayDates(expandHolidayDates(holidayPayload));
        }
      } else {
        console.warn('Could not load holidays for leave totals:', holidaysRes.reason);
      }

      if (uRes.status === 'fulfilled') {
        const rawUsers = uRes.value.data?.users ||
          uRes.value.data?.data?.users ||
          uRes.value.data?.data ||
          (Array.isArray(uRes.value.data) ? uRes.value.data : []);
        if (Array.isArray(rawUsers)) {
          directoryUsers = rawUsers;
        }
      } else {
        console.warn('Could not load user directory for team leave approvals:', uRes.reason);
      }

      if (employeeRes.status === 'fulfilled') {
        const rawEmployees = employeeRes.value.data?.employees ||
          employeeRes.value.data?.employeesList ||
          employeeRes.value.data?.data?.employees ||
          employeeRes.value.data?.data ||
          (Array.isArray(employeeRes.value.data) ? employeeRes.value.data : []);
        if (Array.isArray(rawEmployees)) employeeRecords = rawEmployees;
      } else {
        console.warn('Could not load employee records for team leave approvals:', employeeRes.reason);
      }

      const directoryRecords = [...directoryUsers, ...employeeRecords];
      directoryRecords.forEach((record) => {
        if (!record || typeof record !== 'object') return;
        [
          record._id, record.id, record.userId, record.userID,
          record.employeeId, record.employeeID, record.empId,
          record.uniqueID, record.uniqueId, record.employeeCode,
        ].filter(Boolean).forEach((id) => {
          uMap[String(id).toLowerCase().trim()] = record;
        });
        if (record.email) uMap[record.email.toLowerCase().trim()] = record;
      });
      setUsersMap(uMap);

      // Identify the signed-in lead and enforce assigned-team scoping.
      const allTeams = teamsData.status === 'fulfilled' && Array.isArray(teamsData.value) ? teamsData.value : [];
      const userIdent = getLoggedInUserIdentifiers(user);
      extendUserIdentifiersFromRecords(userIdent, directoryRecords);
      const myTeams = allTeams.filter(team => isTeamOwnedByLead(team, userIdent));
      setAssignedTeams(myTeams);

      let teamScope = extractAssignedTeamEmployees(myTeams, uMap);
      let usingFallback = false;
      if (teamScope.memberIds.size === 0 && teamScope.memberEmails.size === 0 && teamScope.memberNames.size === 0) {
        const leadIdentifiers = new Set([...userIdent.ids, ...userIdent.names]);
        const assignedEmployees = directoryRecords.filter((record) =>
          getEmployeeTeamLeadReferenceIds(record).some((id) =>
            leadIdentifiers.has(String(id).toLowerCase().trim())
          )
        );
        if (assignedEmployees.length > 0) {
          teamScope = extractAssignedTeamEmployees([{ teamMembers: assignedEmployees }], uMap);
          usingFallback = true;
        }
      }
      setAssignedEmployeesCount(teamScope.memberIds.size);
      setUsingEmployeeAssignmentFallback(usingFallback);

      if (leavesResult.status === 'rejected') {
        throw leavesResult.reason;
      }

      const myTeamLeaves = leavesResult.value.filter((leave) =>
        isLeaveOfAssignedTeam(leave, teamScope, uMap)
      );
      setLeaves(myTeamLeaves);
      setLeaveLoadError('');
      return true;
    } catch (error) {
      console.error('Could not load team leave requests:', error);
      if (!isSilent) {
        setLeaveLoadError(error?.message || 'Leave requests could not be loaded. Please try again.');
      }
      return false;
    } finally {
      if (!isSilent) setIsLoading(false);
      leaveFetchInProgressRef.current = false;
    }
  };

  useEffect(() => {
    fetchLeaves(false);

    // Silent background auto-refresh every 10 seconds for real-time leave requests from team members
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!actionModal) {
        fetchLeaves(true);
      }
    }, 10000);

    const handleFocus = () => {
      if (!actionModal) fetchLeaves(true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !actionModal) {
        fetchLeaves(true);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, actionModal]);

  // APPROVE LEAVE: PUT /api/leave/teamlead/approve or /api/leave/teamlead-approval with status: 'approved'
  // When TL approves, it goes to HR for approval!
  const handleApprove = async () => {
    if (!actionModal?.leave?._id) return;
    setIsSubmitting(true);
    try {
      const leaveId = actionModal.leave._id;
      const remarks = remarksText.trim() || 'Approved by Team Leader';
      const payload = {
        leaveId,
        id: leaveId,
        status: 'approved',
        remark: remarks,
        remarks: remarks,
        teamLeadRemark: remarks
      };

      try {
        await api.put('/api/leave/teamlead/approve', payload);
      } catch (err1) {
        try {
          await api.put('/api/leave/teamlead-approval', payload);
        } catch (err2) {
          if (err2.response?.status === 404 || err2.response?.status === 400) {
            await api.put(`/api/leave/teamlead-approval/${leaveId}`, payload);
          } else {
            throw err2;
          }
        }
      }

      const applicantName = resolveApplicantDetails(actionModal.leave).name;
      showAlert(`Leave for ${applicantName} approved by you! Request has been forwarded to HR for final approval.`);
      setActionModal(null);
      setRemarksText('');
      await fetchLeaves();
      showToast('Leave approved successfully!', 'success');
    } catch (err) {
      console.error('Failed to approve leave:', err);
      const errMsg = err.response?.data?.message || err.response?.data?.error || err.message || 'Failed to approve leave';
      showToast(errMsg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // REJECT LEAVE: PUT /api/leave/teamlead/reject or /api/leave/teamlead-approval with status: 'rejected'
  const handleReject = async () => {
    if (!actionModal?.leave?._id) return;
    setIsSubmitting(true);
    try {
      const leaveId = actionModal.leave._id;
      const remarks = remarksText.trim() || 'Rejected by Team Leader';
      const payload = {
        leaveId,
        id: leaveId,
        status: 'rejected',
        remark: remarks,
        remarks: remarks,
        teamLeadRemark: remarks,
        rejectionReason: remarks
      };

      try {
        await api.put('/api/leave/teamlead/reject', payload);
      } catch (err1) {
        try {
          await api.put('/api/leave/teamlead-approval', payload);
        } catch (err2) {
          throw err1;
        }
      }

      const applicantName = resolveApplicantDetails(actionModal.leave).name;
      showAlert(`Leave for ${applicantName} has been rejected.`, 'error');
      setActionModal(null);
      setRemarksText('');
      await fetchLeaves();
      showToast(`Leave has been rejected.`, 'success');
    } catch (err) {
      console.error('Failed to reject leave:', err);
      const errMsg = err.response?.data?.message || err.response?.data?.error || err.message || 'Failed to reject leave';
      showToast(errMsg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredLeaves = useMemo(() => {
    return leaves.filter(l => {
      const tlStatus = getTlStatus(l);
      if (filterTab !== 'all' && tlStatus !== filterTab) return false;

      const applicant = resolveApplicantDetails(l, usersMap).name.toLowerCase();
      const reason = (l.reason || '').toLowerCase();
      const type = (l.leaveType || '').toLowerCase();
      const q = searchQuery.toLowerCase();

      return !q || applicant.includes(q) || reason.includes(q) || type.includes(q);
    });
  }, [leaves, filterTab, searchQuery, usersMap]);

  const pendingCount = leaves.filter(l => getTlStatus(l) === 'pending').length;
  const approvedCount = leaves.filter(l => getTlStatus(l) === 'approved').length;
  const rejectedCount = leaves.filter(l => getTlStatus(l) === 'rejected').length;

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (e) {
      return dateStr;
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Toast Notification */}
      {alertNotice && (
        <div className={`p-3.5 rounded-lg text-xs font-semibold flex items-center justify-between shadow-md transition-all ${alertNotice.type === 'error'
          ? 'bg-rose-50 text-rose-800 border border-rose-200'
          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
          }`}>
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>{alertNotice.message}</span>
          </div>
          <button onClick={() => setAlertNotice(null)} className="cursor-pointer hover:opacity-75">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-colors">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-rose-50 text-rose-600 rounded-xl">
            <CalendarX size={24} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Team Leave Approvals</h2>
            {/* <p className="text-xs sm:text-sm text-slate-500">
              Review and approve leave applications for your assigned team members before they proceed to HR
            </p> */}
          </div>
        </div>

        <button
          onClick={fetchLeaves}
          disabled={isLoading}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Team Assignment Banner */}
      {assignedTeams.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl text-xs">
          <div className="flex items-center gap-2 text-indigo-900">
            <Users size={16} className="text-indigo-600 shrink-0" />
            <span>
              Your Assigned Team: <strong>{assignedTeams.map(t => t.name || 'My Team').join(', ')}</strong> ({assignedEmployeesCount} Assigned Members)
            </span>
          </div>
          <span className="text-[11px] text-indigo-600 font-semibold bg-white px-2.5 py-1 rounded-md border border-indigo-200">
            Requests forward to HR upon your approval
          </span>
        </div>
      ) : usingEmployeeAssignmentFallback ? (
        <div className="flex items-center gap-2 p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-800">
          <Users size={16} className="text-indigo-600 shrink-0" />
          <span>
            Team directory is unavailable; your verified employee assignments are being used to scope leave requests ({assignedEmployeesCount} members).
          </span>
        </div>
      ) : !isLoading ? (
        <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
          <AlertCircle size={16} className="text-amber-600 shrink-0" />
          <span>
            No specific team currently assigned to your Team Lead account in <code>/api/teamLead/team</code>. Only leave requests from your assigned team members will appear here.
          </span>
        </div>
      ) : null}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Pending Your Approval', value: pendingCount, border: 'border-l-amber-500' },
          { label: 'Approved by You', value: approvedCount, border: 'border-l-emerald-500' },
          { label: 'Rejected by You', value: rejectedCount, border: 'border-l-rose-500' },
          { label: 'Team Total Requests', value: leaves.length, border: 'border-l-indigo-600' }
        ].map((item, idx) => (
          <div key={idx} className={`p-4 bg-white border border-slate-200/80 border-l-4 ${item.border} rounded-xl shadow-xs transition-all`}>
            <div className="flex items-start justify-between">
              <p className="text-2xs font-semibold uppercase tracking-wider text-slate-500 mt-1">{item.label}</p>
              <p className="text-xl font-bold text-slate-900">{item.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white border border-slate-200/80 p-3 rounded-xl shadow-2xs">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg w-full sm:w-auto">
          {[
            { key: 'pending', label: `Pending (${pendingCount})` },
            { key: 'all', label: `All (${leaves.length})` },
            { key: 'approved', label: `Approved (${approvedCount})` },
            { key: 'rejected', label: `Rejected (${rejectedCount})` }
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setFilterTab(tab.key)}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${filterTab === tab.key
                ? 'bg-white text-indigo-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search team applicant, reason..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-800"
          />
        </div>
      </div>

      {/* Applications List */}
      {isLoading ? (
        <LoadingScreen message="Loading team leave requests..." />
      ) : leaveLoadError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-8 text-center">
          <AlertCircle size={32} className="mx-auto text-rose-600" />
          <h3 className="mt-2 text-sm font-bold text-rose-800">Leave requests could not be loaded</h3>
          <p className="mt-1 text-xs text-rose-700">{leaveLoadError}</p>
          <button
            type="button"
            onClick={() => fetchLeaves(false)}
            className="mt-3 rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-800"
          >
            Try again
          </button>
        </div>
      ) : filteredLeaves.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center space-y-2">
          <CheckCircle2 size={36} className="text-emerald-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No leave requests found</h3>
          <p className="text-xs text-slate-500">
            {filterTab === 'pending'
              ? 'All caught up! No pending leave applications from your team members require your review.'
              : 'No leaves match the selected filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLeaves.map((l) => {
            const { name: applicantName, role: applicantRole, photo: applicantPhoto } = resolveApplicantDetails(l);
            const tlStatus = getTlStatus(l);
            const isPending = tlStatus === 'pending';
            const tlRemark = l.teamLeadRemark || l.adminRemark || l.hrRemark || l.remark;
            const isHalfDay = isHalfDayLeave(l);
            const halfDayType = getHalfDayType(l);
            const totalDays = calculateLeaveDays(
              l.startDate,
              l.endDate,
              holidayDates,
              isHalfDay
            );

            return (
              <div
                key={l._id}
                className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 transition hover:border-slate-300"
              >
                {/* Left: Applicant details and leave info */}
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <EmployeeAvatar
                      src={applicantPhoto}
                      alt={`${applicantName} profile`}
                      className="h-9 w-9 border border-slate-200 shadow-2xs"
                    />
                    <div>
                      <span className="font-bold text-sm text-slate-900 mr-2">
                        {applicantName}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                        {applicantRole}
                      </span>
                    </div>

                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${isHalfDay
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-indigo-100 text-indigo-700'
                      }`}>
                      {isHalfDay ? 'Half Day Leave' : 'Full Day Leave'}
                    </span>

                    {/* Status Badge */}
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${tlStatus === 'approved' ? 'bg-emerald-100 text-emerald-700' :
                      tlStatus === 'rejected' ? 'bg-rose-100 text-rose-700' :
                        'bg-amber-100 text-amber-700'
                      }`}>
                      {tlStatus === 'approved'
                        ? 'Approved by You • Awaiting HR Approval'
                        : tlStatus === 'rejected'
                          ? 'Rejected by You'
                          : 'Action Required (Your Team Member)'}
                    </span>
                  </div>

                  {/* Dates & Reason */}
                  <div className="text-xs text-slate-600 space-y-1">
                    <p>
                      Duration: <span className="font-semibold text-slate-900">
                        {formatDate(l.startDate)} {l.endDate && l.endDate !== l.startDate ? `to ${formatDate(l.endDate)}` : ''}
                      </span>
                      <span className="ml-2 text-slate-500">
                        ({totalDays} {totalDays === 1 || totalDays === 0.5 ? 'Day' : 'Days'})
                        {isHalfDay && (
                          <span className="ml-1 text-slate-500">
                            • {halfDayType === 'second-half'
                              ? 'Second Half'
                              : halfDayType === 'first-half'
                                ? 'First Half'
                                : 'Half Day'}
                          </span>
                        )}
                      </span>
                    </p>
                    <p className="italic text-slate-500">
                      Reason: "{l.reason || 'No reason specified'}"
                    </p>
                    {tlRemark && (
                      <p className="text-[11px] text-amber-700 bg-amber-50 px-2 py-1 rounded inline-block">
                        <span className="font-semibold">TL Note:</span> {tlRemark}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                  {isPending ? (
                    <>
                      <button
                        onClick={() => {
                          setActionModal({ type: 'approve', leave: l });
                          setRemarksText('Approved by Team Leader');
                        }}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                      >
                        <Check size={14} /> Approve & Forward to HR
                      </button>
                      <button
                        onClick={() => {
                          setActionModal({ type: 'reject', leave: l });
                          setRemarksText('Rejected by Team Leader');
                        }}
                        className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                      >
                        <X size={14} /> Reject
                      </button>
                    </>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {tlStatus === 'approved' ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md text-xs font-semibold">
                          <Check size={13} /> Approved by You (Sent to HR)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-3 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-md text-xs font-semibold">
                          <X size={13} /> Rejected by You
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* APPROVE / REJECT MODAL */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-full ${actionModal.type === 'approve'
                  ? 'bg-emerald-100 text-emerald-600'
                  : 'bg-rose-100 text-rose-600'
                  }`}>
                  {actionModal.type === 'approve' ? <Check size={18} /> : <X size={18} />}
                </div>
                <h4 className="text-sm font-bold text-slate-900">
                  {actionModal.type === 'approve' ? 'Approve & Forward to HR' : 'Reject Leave Request'}
                </h4>
              </div>
              <button
                onClick={() => setActionModal(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-md text-xs space-y-1">
              <p className="font-semibold text-slate-800">
                {resolveApplicantDetails(actionModal.leave).name}
                <span className="text-slate-500 font-normal ml-1.5">
                  ({resolveApplicantDetails(actionModal.leave).role})
                </span>
              </p>
              <p className="text-slate-500">
                {formatDate(actionModal.leave?.startDate)} to {formatDate(actionModal.leave?.endDate)} ({
                  calculateLeaveDays(
                    actionModal.leave?.startDate,
                    actionModal.leave?.endDate,
                    holidayDates,
                    isHalfDayLeave(actionModal.leave)
                  )} {isHalfDayLeave(actionModal.leave) ? 'Day' : 'Days'}
                {isHalfDayLeave(actionModal.leave) && (
                  <span className="ml-1">
                    • {getHalfDayType(actionModal.leave) === 'second-half'
                      ? 'Second Half'
                      : getHalfDayType(actionModal.leave) === 'first-half'
                        ? 'First Half'
                        : 'Half Day'}
                  </span>
                )})
              </p>
              <p className="text-slate-600 italic">
                "{actionModal.leave?.reason}"
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {actionModal.type === 'approve' ? 'Approval Remarks (Forwarded to HR)' : 'Rejection Reason / Remarks'}
              </label>
              <textarea
                rows={3}
                placeholder={actionModal.type === 'approve' ? 'e.g. Approved by Team Leader' : 'e.g. Rejected by Team Leader'}
                value={remarksText}
                onChange={(e) => setRemarksText(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-900"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-md transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={actionModal.type === 'approve' ? handleApprove : handleReject}
                disabled={isSubmitting}
                className={`px-4 py-1.5 text-xs font-semibold text-white rounded-md transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${actionModal.type === 'approve'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
                  }`}
              >
                {isSubmitting && <Loader2 size={13} className="animate-spin" />}
                {actionModal.type === 'approve' ? 'Approve & Forward to HR' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


// 13. REPORT / PERFORMANCE VIEW (Team Leader #7) - Aliased to live PerformanceView using GET /api/performance/:id
export const ReportView = PerformanceView;