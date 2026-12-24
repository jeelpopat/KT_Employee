import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight, Banknote, Bell, BookOpen, Building2, CalendarDays, CircleDollarSign,
  FileMinus, FileText, GitBranch, HandCoins, Landmark, Package, Percent, Receipt,
  ReceiptText, Scale, ScrollText, ShoppingCart, TrendingUp, Truck, UserRound, Users,
  CircleHelp
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { tabToPath } from '../../utils/navigation.js';
import { canViewFinanceModule, financePermissionModuleForPath } from '../../utils/permissions.js';
import api from '../../api/axios.js';
import { getPendingAttendanceCountForDate } from '../../services/attendanceService.js';
import { EmployeeAvatar } from '../common/EmployeeAvatar.jsx';
import { getTeamLeadLeaveStatus } from '../../utils/leaveUtils.js';
import { getEmployeeRequestCounts } from '../../utils/employeeRequestCounts.js';
import { isUnknownEmployeeOrUser } from '../../utils/roleFilters.js';
import {
  extractAssignedTeamEmployees,
  fetchTeamsList,
  getLoggedInUserIdentifiers,
  isLeaveOfAssignedTeam,
  isTeamOwnedByLead,
} from '../../utils/teamLeadUtils.js';

const extractLeaveList = (responseData) => {
  const candidates = [
    responseData,
    responseData?.data,
    responseData?.leaves,
    responseData?.history,
    responseData?.requests,
    responseData?.result,
    responseData?.data?.leaves,
    responseData?.data?.history,
    responseData?.data?.requests,
    responseData?.data?.result,
  ];

  return candidates.find((candidate) => Array.isArray(candidate) && candidate.length > 0) ||
    candidates.find(Array.isArray) ||
    [];
};

const getTodayLocalDate = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

const getAssignedTeamPendingLeaveCount = async (user) => {
  const [teamsResult, usersResult] = await Promise.allSettled([
    fetchTeamsList(),
    api.get('/api/users/all'),
  ]);
  const allTeams = teamsResult.status === 'fulfilled' ? teamsResult.value : [];
  const usersData = usersResult.status === 'fulfilled' ? usersResult.value.data : {};
  const rawUsers = usersData?.users || usersData?.data || (Array.isArray(usersData) ? usersData : []);
  const usersMap = {};

  if (Array.isArray(rawUsers)) {
    rawUsers.forEach((userRecord) => {
      [
        userRecord._id, userRecord.id, userRecord.userId, userRecord.userID,
        userRecord.employeeId, userRecord.employeeID, userRecord.empId,
        userRecord.uniqueID, userRecord.uniqueId, userRecord.employeeCode,
      ].filter(Boolean).forEach((id) => {
        usersMap[String(id).toLowerCase().trim()] = userRecord;
      });
      if (userRecord.email) usersMap[userRecord.email.toLowerCase().trim()] = userRecord;
    });
  }

  let leaveResponse;
  try {
    leaveResponse = await api.get('/api/leave/all');
  } catch (leaveError) {
    try {
      leaveResponse = await api.get('/api/employee-panel/leaves/history');
    } catch {
      throw leaveError;
    }
  }

  const userIdent = getLoggedInUserIdentifiers(user);
  const assignedTeams = allTeams.filter((team) => isTeamOwnedByLead(team, userIdent));
  const teamScope = extractAssignedTeamEmployees(assignedTeams, usersMap);

  return extractLeaveList(leaveResponse.data).filter((leave) =>
    isLeaveOfAssignedTeam(leave, teamScope, usersMap) &&
    getTeamLeadLeaveStatus(leave) === 'pending'
  ).length;
};

// ==========================================================
// EXACT REFERENCE ICONS MATCHING USER SCREENSHOT (media_1792663861944.png)
// ==========================================================

// 1. Dashboard: 4 rounded squares in 2x2 grid
const DashboardIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

// 2. Performance: Axis with 3 vertical columns and upward trending line
const PerformanceIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M3 3v16a2 2 0 0 0 2 2h16" />
    <path d="M7 17v-4" />
    <path d="M12 17v-7" />
    <path d="M17 17v-11" />
    <path d="m6 13 5-4 4 2 5-6" />
    <path d="M18 5h2v2" />
  </svg>
);

// 3. Attendance Logs: Document with folded top-right corner, 2 lines and plus at bottom-right
const AttendanceLogsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h6" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="8" y1="12" x2="13" y2="12" />
    <line x1="8" y1="16" x2="11" y2="16" />
    <line x1="18" y1="15" x2="18" y2="21" />
    <line x1="15" y1="18" x2="21" y2="18" />
  </svg>
);

// 4. Check-ins Requests: Circular clock
const CheckInsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <circle cx="12" cy="12" r="9" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);

// 5. Leave Requests: Calendar with binder rings
const LeaveRequestsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="3" y="4" width="18" height="18" rx="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

// 6. Adjustments: Cog / Settings gear
const AdjustmentsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

// 7. Holidays and Events: Umbrella
const HolidaysIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M22 12a10.06 10.06 0 0 0-20 0Z" />
    <path d="M12 12v8a2 2 0 0 0 4 0" />
    <path d="M12 2v1" />
  </svg>
);

const AnnouncementIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M3 11v2a1 1 0 0 0 1 1h2l4 4v-14l-4 4H4a1 1 0 0 0-1 1Z" />
    <path d="M10 8a9 9 0 0 1 0 8" />
    <path d="M14 5a14 14 0 0 1 0 14" />
  </svg>
);

// 8. Employee: Two users outline
const EmployeeIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

// 9. Employee Requests: Single user with plus sign
const EmployeeRequestsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <line x1="19" y1="8" x2="19" y2="14" />
    <line x1="22" y1="11" x2="16" y2="11" />
  </svg>
);

// 10. Team Members: 3 people grouped together
const TeamMembersIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M17 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M7 21v-2a4 4 0 0 1 3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    <path d="M8 3.13a4 4 0 0 0 0 7.75" />
    <circle cx="12" cy="7" r="4" />
    <path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" />
  </svg>
);

// 11. Team Leads: Award ribbon medallion
const TeamLeadsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <circle cx="12" cy="8" r="6" />
    <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
  </svg>
);

// 12. Salary & Payroll: Wallet
const SalaryIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
    <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
    <circle cx="18" cy="14" r="1" fill="currentColor" />
  </svg>
);

// Deduction Icon: Document with minus sign
const DeductionIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="9" y1="15" x2="15" y2="15" strokeWidth="2.5" />
  </svg>
);

// 13. Task Management: Checklist
const TaskManagementIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <line x1="3" y1="6" x2="3.01" y2="6" strokeWidth="3" />
    <line x1="3" y1="12" x2="3.01" y2="12" strokeWidth="3" />
    <line x1="3" y1="18" x2="3.01" y2="18" strokeWidth="3" />
  </svg>
);

// 14. Screenshot Monitoring: Camera
const ScreenshotIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
    <circle cx="12" cy="13" r="3" />
  </svg>
);

const AuditLogsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M12 8v4l3 2" />
    <circle cx="12" cy="12" r="9" />
    <path d="M5 3 3 5M19 3l2 2" />
  </svg>
);

// 15. Applications: ID badge card
const ApplicationsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <rect x="6" y="8" width="4" height="4" rx="0.5" />
    <line x1="13" y1="9" x2="18" y2="9" />
    <line x1="13" y1="12" x2="18" y2="12" />
    <line x1="6" y1="16" x2="18" y2="16" />
  </svg>
);

// 16. Positions: Storefront with awning & door
const PositionsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7" />
    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
    <path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4" />
    <path d="M2 7h20" />
    <path d="M22 7v3a2 2 0 0 1-2 2v0a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12v0a2 2 0 0 1-2-2V7" />
  </svg>
);

// 17. Contacts: Single user outline
const ContactsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

// 18. Profile: Solid black silhouette user (EXACT MATCH to reference screenshot)
const ProfileIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="none" className={className}>
    <circle cx="12" cy="7.5" r="4" />
    <path d="M20 21v-1.5A5.5 5.5 0 0 0 14.5 14h-5A5.5 5.5 0 0 0 4 19.5V21h16Z" />
  </svg>
);

// 19. Projects: Briefcase
const ProjectsIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
    <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
  </svg>
);

// 20. Daily Report: File Text
const DailyReportIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
    <polyline points="10 9 9 9 8 9" />
  </svg>
);

// 21. Log Out: Red arrow exiting bracket
const LogOutIcon = ({ size = 18, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

export const Sidebar = ({ onSignOut }) => {
  const {
    user,
    currentTab, setCurrentTab,
    isMobileSidebarOpen, setIsMobileSidebarOpen,
    attendanceStatus, handleCheckOut, userRole,
    rolePermissions
  } = useApp();
  const [requestCountState, setRequestCountState] = useState({ role: '', checkIn: 0, leave: 0, employee: 0, deduction: 0 });
  const requestCounts = requestCountState.role === userRole
    ? requestCountState
    : { checkIn: 0, leave: 0, employee: 0, deduction: 0 };
  const navigate = useNavigate();
  const location = useLocation();
  const isFinancePanel = location.pathname === '/finance' || location.pathname.startsWith('/finance/');

  useEffect(() => {
    if (isFinancePanel || (userRole !== 'admin' && userRole !== 'hr' && userRole !== 'team_leader')) {
      return undefined;
    }

    let isMounted = true;
    let isRefreshing = false;
    const refreshRequestCounts = async () => {
      if (isRefreshing) return;
      isRefreshing = true;
      try {
        const [responseResult, checkInCountResult, employeeUsersResult] = await Promise.allSettled([
          api.get('/api/leave/sidebar-counts', { ttl: 0 }),
          getPendingAttendanceCountForDate(getTodayLocalDate()),
          userRole === 'admin' || userRole === 'hr'
            ? api.get('/api/users/all', { ttl: 0 })
            : Promise.resolve(null),
        ]);
        if (responseResult.status !== 'fulfilled') throw responseResult.reason;
        if (checkInCountResult.status !== 'fulfilled') throw checkInCountResult.reason;
        const response = responseResult.value;
        const counts = response.data?.data;
        const countKeys = ['leave', 'deduction'];
        if (!counts || countKeys.some((key) => !Number.isFinite(Number(counts[key])))) {
          throw new TypeError('Sidebar counts response is incomplete.');
        }

        const leaveCount = userRole === 'team_leader'
          ? await getAssignedTeamPendingLeaveCount(user)
          : Number(counts.leave);
        const employeeUsersResponse = employeeUsersResult.status === 'fulfilled'
          ? employeeUsersResult.value?.data
          : null;
        const employeeUsers = Array.isArray(employeeUsersResponse)
          ? employeeUsersResponse
          : employeeUsersResponse?.users ||
            employeeUsersResponse?.data?.users ||
            employeeUsersResponse?.data ||
            [];
        const employeePendingCount = Array.isArray(employeeUsers)
          ? getEmployeeRequestCounts(employeeUsers.filter((record) => !isUnknownEmployeeOrUser(record))).pending
          : null;

        if (isMounted) {
          setRequestCountState((previous) => ({
            role: userRole,
            checkIn: checkInCountResult.value,
            leave: leaveCount,
            employee: employeePendingCount ??
              (previous.role === userRole ? previous.employee : 0),
            deduction: Number(counts.deduction),
          }));
        }
      } catch (error) {
        if (isMounted) {
          console.warn('Could not refresh sidebar request counts:', error?.message || error);
        }
      } finally {
        isRefreshing = false;
      }
    };

    refreshRequestCounts();
    const intervalId = window.setInterval(refreshRequestCounts, 30000);
    const handleFocus = () => refreshRequestCounts();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshRequestCounts();
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('kt_employee_requests_updated', refreshRequestCounts);
    window.addEventListener('attendance_updated', refreshRequestCounts);
    window.addEventListener('attendance_adjusted', refreshRequestCounts);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('kt_employee_requests_updated', refreshRequestCounts);
      window.removeEventListener('attendance_updated', refreshRequestCounts);
      window.removeEventListener('attendance_adjusted', refreshRequestCounts);
    };
  }, [isFinancePanel, userRole, user]);

  const isTabActive = (itemTab, itemPath) => {
    if (itemPath && location.pathname === itemPath) return true;
    if (currentTab === itemTab) return true;

    // Check location pathname match with tabToPath
    const currentPath = location.pathname;
    if (tabToPath && tabToPath[itemTab] && tabToPath[itemTab] === currentPath) {
      return true;
    }

    // Check common aliases across role views
    const aliases = {
      'admin-performance': ['performance', 'admin-performance'],
      'performance': ['performance', 'admin-performance'],
      'admin-dashboard': ['dashboard', 'admin-dashboard'],
      'dashboard': ['dashboard', 'admin-dashboard'],
      'admin-salary': ['salary', 'admin-salary'],
      'salary': ['salary', 'admin-salary'],
      'admin-team-tasks': ['team-tasks', 'admin-team-tasks'],
      'team-tasks': ['team-tasks', 'admin-team-tasks'],
      'admin-holidays': ['holiday', 'admin-holidays'],
      'holiday': ['holiday', 'admin-holidays'],
      'admin-audit-logs': ['admin-audit-logs'],
      'admin-members': ['team-members', 'admin-members'],
      'team-members': ['team-members', 'admin-members'],
      'admin-employees': ['employees', 'admin-employees'],
      'employees': ['employees', 'admin-employees'],
      'admin-leave-requests': ['team-leaves', 'admin-leave-requests'],
      'team-leaves': ['team-leaves', 'admin-leave-requests'],
      'admin-settings': ['settings', 'admin-settings', 'setting'],
      'settings': ['settings', 'admin-settings', 'setting'],
      'admin-checkin-requests': ['admin-checkin-requests', 'team-checkin-requests', 'checkin-requests'],
      'team-checkin-requests': ['admin-checkin-requests', 'team-checkin-requests', 'checkin-requests'],
      'employee-deductions': ['employee-deductions', 'deduction-approvals', 'deductions'],
      'team-deductions': ['team-deductions', 'employee-deductions'],
      'my-deductions': ['my-deductions'],
    };

    if (aliases[itemTab] && aliases[itemTab].includes(currentTab)) {
      return true;
    }

    return false;
  };

  const handleNavClick = (tab, path) => {
    if (tab === 'admin-announcements') {
      window.dispatchEvent(new CustomEvent('open-admin-announcements'));
      setIsMobileSidebarOpen(false);
      return;
    }

    setCurrentTab(tab);
    if (path) {
      navigate(path);
    } else if (tabToPath && tabToPath[tab]) {
      navigate(tabToPath[tab]);
    }
    setIsMobileSidebarOpen(false);
  };

  // Structured menu sections matching Admin Panel organization & typography
  const ADMIN_SECTIONS = [
    {
      title: "OVERVIEW",
      items: [
        { tab: 'admin-dashboard', label: 'Dashboard', icon: DashboardIcon },
        { tab: 'admin-performance', label: 'Performance', icon: PerformanceIcon },
      ]
    },
    {
      title: "ATTENDANCE AND LEAVES",
      items: [
        { tab: 'admin-attendance-logs', label: 'Attendance Logs', icon: AttendanceLogsIcon },
        { tab: 'admin-checkin-requests', label: 'Check-in Requests', icon: CheckInsIcon, requestCount: requestCounts.checkIn },
        { tab: 'admin-outside-permissions', label: 'Outside Permission Requests', icon: CheckInsIcon },
        { tab: 'admin-leave-requests', label: 'Leave Requests', icon: LeaveRequestsIcon, requestCount: requestCounts.leave },
        { tab: 'admin-adjustments', label: 'Adjustments', icon: AdjustmentsIcon },
        { tab: 'admin-holidays', label: 'Holidays and Events', icon: HolidaysIcon },
        { tab: 'admin-daily-task', label: 'Daily Task', icon: DailyReportIcon },
        { tab: 'admin-announcements', label: 'Announcements', icon: AnnouncementIcon },
      ]
    },
    {
      title: "SHIFT & WFH MANAGEMENT",
      items: [
        { tab: 'shift-dashboard', label: 'Shift Dashboard', icon: CheckInsIcon },
        { tab: 'shift-master', label: 'Shift Master', icon: AdjustmentsIcon },
        { tab: 'shift-assignments', label: 'Shift Assignments', icon: TeamMembersIcon },
        { tab: 'shift-rotations', label: 'Shift Rotations', icon: ArrowLeftRight },
        { tab: 'shift-change-requests', label: 'Shift Change Requests', icon: LeaveRequestsIcon },
        { tab: 'wfh-dashboard', label: 'WFH Dashboard', icon: HolidaysIcon },
        { tab: 'wfh-requests', label: 'WFH Requests', icon: LeaveRequestsIcon },
        { tab: 'wfh-policies', label: 'WFH Policy', icon: BookOpen },
        { tab: 'wfh-calendar', label: 'WFH Calendar', icon: CalendarDays },
        { tab: 'shift-wfh-reports', label: 'Reports', icon: PerformanceIcon },
        { tab: 'shift-wfh-exceptions', label: 'Exceptions', icon: AdjustmentsIcon },
        { tab: 'shift-wfh-history', label: 'History & Audit', icon: AuditLogsIcon },
      ]
    },
    {
      title: "PEOPLE AND ORGANIZATION",
      items: [
        { tab: 'admin-employees', label: 'Employee', icon: EmployeeIcon },
        { tab: 'admin-employee-requests', label: 'Employee Requests', icon: EmployeeRequestsIcon, requestCount: requestCounts.employee },
        { tab: 'admin-members', label: 'Team Members', icon: TeamMembersIcon },
        { tab: 'admin-team-lead', label: 'Team Leads', icon: TeamLeadsIcon },
        { tab: 'salary', label: 'Salary & Payroll', icon: SalaryIcon },
        { tab: 'projects', label: 'Project Management', icon: ProjectsIcon },
        { tab: 'deduction-master', label: 'Deduction Master', icon: DeductionIcon },
        { tab: 'employee-deductions', label: 'Employee Deductions', icon: DeductionIcon, requestCount: requestCounts.deduction },
        { tab: 'deduction-reports', label: 'Deduction Reports', icon: PerformanceIcon },
        { tab: 'admin-team-tasks', label: 'Task Management', icon: TaskManagementIcon },
      ]
    },
    {
      title: "MONITORING AND SECURITY",
      items: [
        // { tab: 'admin-screenshots', label: 'Screenshot Monitoring', icon: ScreenshotIcon },
        { tab: 'admin-audit-logs', label: 'Audit Logs', icon: AuditLogsIcon },
      ]
    },
    {
      title: "APPRAISAL MANAGEMENT",
      items: [
        { tab: 'appraisal-dashboard', label: 'Appraisal Dashboard', icon: PerformanceIcon },
        { tab: 'appraisal-cycles', label: 'Appraisal Cycles', icon: CalendarDays },
        { tab: 'appraisal-records', label: 'Employee Appraisals', icon: EmployeeIcon },
        { tab: 'appraisal-final', label: 'Final Approval', icon: CheckInsIcon },
        { tab: 'appraisal-increments', label: 'Increment & Promotion', icon: SalaryIcon },
        { tab: 'appraisal-history', label: 'Appraisal History', icon: AttendanceLogsIcon },
        { tab: 'appraisal-reports', label: 'Reports & Analytics', icon: PerformanceIcon },
        { tab: 'appraisal-audit', label: 'Audit History', icon: AuditLogsIcon },
      ]
    },
    {
      title: "USER GUIDE & HELP",
      items: [
        { tab: 'user-guide', label: 'How to Use CRM', icon: CircleHelp }
      ]
    },
    // {
    //   title: "RECRUITMENT AND LEADS",
    //   items: [
    //     { tab: 'admin-applications', label: 'Applications', icon: ApplicationsIcon },
    //     { tab: 'admin-positions', label: 'Positions', icon: PositionsIcon },
    //     { tab: 'admin-contacts', label: 'Contacts', icon: ContactsIcon },
    //   ]
    // },
    {
      title: "ACCOUNT",
      items: [
        { tab: 'profile', label: 'Profile', icon: ProfileIcon },
      ]
    }
  ];

  const HR_SECTIONS = [
    {
      title: "OVERVIEW",
      items: [
        { tab: 'admin-dashboard', label: 'Dashboard', icon: DashboardIcon },
        { tab: 'admin-performance', label: 'Performance', icon: PerformanceIcon },
      ]
    },
    {
      title: "HR RESOURCES",
      items: [
        { tab: 'hr-policies', label: 'Company Policies', icon: BookOpen },
      ]
    },
    {
      title: "ATTENDANCE AND LEAVES",
      items: [
        { tab: 'attendance', label: 'My Attendance', icon: CheckInsIcon, badge: attendanceStatus === 'checked_in' ? 'Active' : undefined },
        { tab: 'leave', label: 'My Leaves', icon: LeaveRequestsIcon },
        { tab: 'admin-attendance-logs', label: 'Attendance Logs', icon: AttendanceLogsIcon },
        { tab: 'admin-checkin-requests', label: 'Check-in Requests', icon: CheckInsIcon, requestCount: requestCounts.checkIn },
        { tab: 'admin-outside-permissions', label: 'Outside Permission Requests', icon: CheckInsIcon },
        { tab: 'admin-leave-requests', label: 'Leave Requests', icon: LeaveRequestsIcon, requestCount: requestCounts.leave },
        { tab: 'admin-adjustments', label: 'Adjustments', icon: AdjustmentsIcon },
        { tab: 'admin-holidays', label: 'Holidays and Events', icon: HolidaysIcon },
        { tab: 'admin-daily-task', label: 'Daily Task', icon: DailyReportIcon },
      ]
    },
    {
      title: "SHIFT & WFH MANAGEMENT",
      items: [
        { tab: 'shift-dashboard', label: 'Shift Dashboard', icon: CheckInsIcon },
        { tab: 'shift-master', label: 'Shift Master', icon: AdjustmentsIcon },
        { tab: 'shift-assignments', label: 'Shift Assignments', icon: TeamMembersIcon },
        { tab: 'shift-rotations', label: 'Shift Rotations', icon: ArrowLeftRight },
        { tab: 'shift-change-requests', label: 'Shift Change Requests', icon: LeaveRequestsIcon },
        { tab: 'wfh-dashboard', label: 'WFH Dashboard', icon: HolidaysIcon },
        { tab: 'wfh-requests', label: 'WFH Requests', icon: LeaveRequestsIcon },
        { tab: 'wfh-policies', label: 'WFH Policy', icon: BookOpen },
        { tab: 'wfh-calendar', label: 'WFH Calendar', icon: CalendarDays },
        { tab: 'shift-wfh-reports', label: 'Reports', icon: PerformanceIcon },
        { tab: 'shift-wfh-exceptions', label: 'Exceptions', icon: AdjustmentsIcon },
        { tab: 'shift-wfh-history', label: 'History', icon: AuditLogsIcon },
      ]
    },
    {
      title: "PEOPLE AND ORGANIZATION",
      items: [
        { tab: 'admin-employees', label: 'Employees', icon: EmployeeIcon },
        // { tab: 'admin-employee-requests', label: 'Employee Requests', icon: EmployeeRequestsIcon, requestCount: requestCounts.employee },
        { tab: 'admin-members', label: 'Team Members', icon: TeamMembersIcon },
        { tab: 'salary', label: 'Salary & Payroll', icon: SalaryIcon },
        { tab: 'projects', label: 'Project Management', icon: ProjectsIcon },
        { tab: 'deduction-master', label: 'Deduction Master', icon: DeductionIcon },
        { tab: 'employee-deductions', label: 'Employee Deductions', icon: DeductionIcon, requestCount: requestCounts.deduction },
        { tab: 'deduction-reports', label: 'Deduction Reports', icon: PerformanceIcon },
        { tab: 'admin-team-tasks', label: 'Task Management', icon: TaskManagementIcon },
      ]
    },
    {
      title: "MONITORING AND SECURITY",
      items: [
        // { tab: 'admin-screenshots', label: 'Screenshot Monitoring', icon: ScreenshotIcon },
        { tab: 'admin-audit-logs', label: 'Audit Logs', icon: AuditLogsIcon },
      ]
    },
    {
      title: "APPRAISAL MANAGEMENT",
      items: [
        { tab: 'appraisal-dashboard', label: 'Appraisal Dashboard', icon: PerformanceIcon },
        { tab: 'appraisal-cycles', label: 'Appraisal Cycles', icon: CalendarDays },
        { tab: 'appraisal-records', label: 'Employee Appraisals', icon: EmployeeIcon },
        { tab: 'appraisal-hr', label: 'HR Review', icon: CheckInsIcon },
        { tab: 'appraisal-increments', label: 'Increment & Promotion', icon: SalaryIcon },
        { tab: 'appraisal-history', label: 'Appraisal History', icon: AttendanceLogsIcon },
        { tab: 'appraisal-reports', label: 'Reports & Analytics', icon: PerformanceIcon },
        { tab: 'appraisal-audit', label: 'Audit History', icon: AuditLogsIcon },
      ]
    },
    {
      title: "USER GUIDE & HELP",
      items: [
        { tab: 'user-guide', label: 'How to Use CRM', icon: CircleHelp }
      ]
    },
    // {
    //   title: "RECRUITMENT AND HIRING",
    //   items: [
    //     { tab: 'admin-applications', label: 'Applications', icon: ApplicationsIcon },
    //     { tab: 'admin-positions', label: 'Positions', icon: PositionsIcon },
    //     { tab: 'admin-contacts', label: 'Contacts', icon: ContactsIcon },
    //   ]
    // },
    {
      title: "ACCOUNT",
      items: [
        { tab: 'profile', label: 'Profile', icon: ProfileIcon },
      ]
    }
  ];

  const TL_SECTIONS = [
    {
      title: "OVERVIEW",
      items: [
        { tab: 'dashboard', label: 'Dashboard', icon: DashboardIcon },
        { tab: 'performance', label: 'Performance', icon: PerformanceIcon },
      ]
    },
    {
      title: "TEAM MANAGEMENT",
      items: [
        { tab: 'admin-checkin-requests', label: 'Check-in Requests', icon: CheckInsIcon, requestCount: requestCounts.checkIn },
        { tab: 'team-tasks', label: 'Task Management', icon: TaskManagementIcon },
        { tab: 'team-leaves', label: 'Team Leave Requests', icon: LeaveRequestsIcon, requestCount: requestCounts.leave },
        { tab: 'team-deductions', label: 'Team Deductions', icon: DeductionIcon, requestCount: requestCounts.deduction },
        { tab: 'daily-follow-up', label: 'Daily Follow-Up', icon: CheckInsIcon },
        { tab: 'team-members', label: 'Team Members', icon: TeamMembersIcon },
        { tab: 'employees', label: 'Employees', icon: EmployeeIcon },
      ]
    },
    {
      title: "SHIFT & WFH MANAGEMENT",
      items: [
        { tab: 'shift-dashboard', label: 'Team Shift Dashboard', icon: CheckInsIcon },
        { tab: 'shift-assignments', label: 'Team Shift Schedule', icon: TeamMembersIcon },
        { tab: 'shift-change-requests', label: 'Shift Change Requests', icon: LeaveRequestsIcon },
        { tab: 'wfh-requests', label: 'Team WFH Requests', icon: LeaveRequestsIcon },
        { tab: 'wfh-dashboard', label: 'WFH Approvals', icon: HolidaysIcon },
        { tab: 'wfh-calendar', label: 'Team WFH Calendar', icon: CalendarDays },
        { tab: 'shift-wfh-reports', label: 'Team Reports', icon: PerformanceIcon },
        { tab: 'shift-wfh-exceptions', label: 'Team Exceptions', icon: AdjustmentsIcon },
      ]
    },
    {
      title: "MY WORKSPACE",
      items: [
        { tab: 'attendance', label: 'My Attendance', icon: CheckInsIcon, badge: attendanceStatus === 'checked_in' ? 'Active' : undefined },
        { tab: 'tasks', label: 'My Tasks', icon: TaskManagementIcon },
        { tab: 'projects', label: 'My Projects', icon: ProjectsIcon },
        { tab: 'leave', label: 'My Leaves', icon: LeaveRequestsIcon },
        { tab: 'salary', label: 'My Salary', icon: SalaryIcon },
        { tab: 'my-deductions', label: 'My Deductions', icon: DeductionIcon },
        { tab: 'daily-report', label: 'Daily Report', icon: DailyReportIcon },
        { tab: 'holiday', label: 'Holidays', icon: HolidaysIcon },
      ]
    },
    {
      title: "APPRAISAL MANAGEMENT",
      items: [
        { tab: 'appraisal-dashboard', label: 'Appraisal Dashboard', icon: PerformanceIcon },
        { tab: 'appraisal-team', label: 'Team Appraisals', icon: TeamMembersIcon },
        { tab: 'appraisal-pending', label: 'Pending Reviews', icon: CheckInsIcon },
        { tab: 'appraisal-history', label: 'Review History', icon: AttendanceLogsIcon },
        { tab: 'appraisal-self', label: 'My Appraisal', icon: CheckInsIcon },
      ]
    },
    {
      title: "USER GUIDE & HELP",
      items: [
        { tab: 'user-guide', label: 'How to Use CRM', icon: CircleHelp }
      ]
    },
    {
      title: "POLICIES",
      items: [
        { tab: 'team-lead-policies', label: 'Team Lead Policies', icon: BookOpen },
      ]
    },
    {
      title: "ACCOUNT",
      items: [
        { tab: 'profile', label: 'Profile', icon: ProfileIcon },
      ]
    }
  ];

  const EMP_SECTIONS = [
    {
      title: "OVERVIEW",
      items: [
        { tab: 'dashboard', label: 'Dashboard', icon: DashboardIcon },
        { tab: 'performance', label: 'My Performance', icon: PerformanceIcon },
      ]
    },
    {
      title: "MY WORK",
      items: [
        { tab: 'tasks', label: 'My Tasks', icon: TaskManagementIcon },
        { tab: 'projects', label: 'My Projects', icon: ProjectsIcon },
        { tab: 'daily-report', label: 'Daily Report', icon: DailyReportIcon },
      ]
    },
    {
      title: "APPRAISAL MANAGEMENT",
      items: [
        { tab: 'appraisal-dashboard', label: 'Appraisal Dashboard', icon: PerformanceIcon },
        { tab: 'appraisal-self', label: 'My Appraisal', icon: CheckInsIcon },
        { tab: 'appraisal-history', label: 'My Appraisal History', icon: AttendanceLogsIcon },
      ]
    },
    {
      title: "ATTENDANCE & PEOPLE",
      items: [
        { tab: 'attendance', label: 'My Attendance', icon: CheckInsIcon, badge: attendanceStatus === 'checked_in' ? 'Active' : undefined },
        { tab: 'leave', label: 'My Leaves', icon: LeaveRequestsIcon },
        { tab: 'salary', label: 'Salary', icon: SalaryIcon },
        { tab: 'my-deductions', label: 'My Deductions', icon: DeductionIcon },
        { tab: 'holiday', label: 'Holidays', icon: HolidaysIcon },
        { tab: 'team-members', label: 'Team Members', icon: TeamMembersIcon },
        { tab: 'employees', label: 'Employees', icon: EmployeeIcon },
      ]
    },
    {
      title: "SHIFT & WFH",
      items: [
        { tab: 'shift-dashboard', label: 'My Shift', icon: CheckInsIcon },
        { tab: 'shift-assignments', label: 'My Shift Schedule', icon: CalendarDays },
        { tab: 'shift-change-requests', label: 'My Shift Change Requests', icon: LeaveRequestsIcon },
        { tab: 'wfh-dashboard', label: 'My WFH Dashboard', icon: HolidaysIcon },
        { tab: 'wfh-requests', label: 'Apply / My WFH', icon: LeaveRequestsIcon },
        { tab: 'wfh-calendar', label: 'My WFH Calendar', icon: CalendarDays },
        { tab: 'wfh-policies', label: 'WFH Policy', icon: BookOpen },
        { tab: 'shift-wfh-exceptions', label: 'My Attendance Exceptions', icon: AdjustmentsIcon },
      ]
    },
    {
      title: "USER GUIDE & HELP",
      items: [
        { tab: 'user-guide', label: 'How to Use CRM', icon: CircleHelp }
      ]
    },
    {
      title: "POLICIES",
      items: [
        { tab: 'employee-policies', label: 'Employee Policies', icon: BookOpen },
      ]
    },
    {
      title: "ACCOUNT",
      items: [
        { tab: 'profile', label: 'Profile', icon: ProfileIcon },
      ]
    }
  ];

  const FINANCE_SECTIONS = [
    {
      title: 'OVERVIEW',
      items: [
        { tab: 'finance-overview', label: 'Finance Overview', path: '/finance', icon: CircleDollarSign },
      ]
    },
    {
      title: 'ORGANIZATION & SETUP',
      items: [
        { tab: 'finance-company-profile', label: 'Company Profile', path: '/finance/company-profile', icon: Building2 },
        { tab: 'finance-branch-management', label: 'Branch Management', path: '/finance/branch-management', icon: GitBranch },
        { tab: 'finance-financial-year', label: 'Financial Year', path: '/finance/financial-year', icon: CalendarDays },
        { tab: 'finance-user-management', label: 'User Management', path: '/finance/user-management', icon: Users },
      ]
    },
    {
      title: 'MASTERS',
      items: [
        { tab: 'finance-customers', label: 'Customers', path: '/finance/customers', icon: UserRound },
        { tab: 'finance-suppliers', label: 'Suppliers', path: '/finance/suppliers', icon: Truck },
        { tab: 'finance-products-services', label: 'Products & Services', path: '/finance/products-services', icon: Package },
        { tab: 'finance-tax-master', label: 'Tax Master', path: '/finance/tax-master', icon: Percent },
        { tab: 'finance-bank-cash-accounts', label: 'Bank & Cash Accounts', path: '/finance/bank-cash-accounts', icon: Landmark },
        { tab: 'finance-account-transfer', label: 'Account Transfer', path: '/finance/account-transfer', icon: ArrowLeftRight },
        { tab: 'finance-coa', label: 'Chart of Accounts (COA)', path: '/finance/coa', icon: BookOpen },
      ]
    },
    {
      title: 'PURCHASE & PAYABLES',
      items: [
        { tab: 'finance-purchase-orders', label: 'Purchase Orders', path: '/finance/purchase-orders', icon: ShoppingCart },
        { tab: 'finance-purchase-bills', label: 'Purchase Bills', path: '/finance/purchase-bills', icon: Receipt },
        { tab: 'finance-debit-notes', label: 'Debit Notes', path: '/finance/debit-notes', icon: FileMinus },
      ]
    },
    {
      title: 'SALES & RECEIVABLES',
      items: [
        { tab: 'finance-sales-invoices', label: 'Sales Invoices', path: '/finance/sales-invoices', icon: FileText },
        { tab: 'finance-customer-payments', label: 'Customer Payments', path: '/finance/customer-payments', icon: Banknote },
        { tab: 'finance-income', label: 'Other Income', path: '/finance/income', icon: CircleDollarSign },
        { tab: 'finance-credit-notes', label: 'Credit Notes', path: '/finance/credit-notes', icon: FileMinus },
      ]
    },
    {
      title: 'LOANS & FINANCING',
      items: [
        { tab: 'finance-lending', label: 'Lending / Money Given', path: '/finance/lending', icon: HandCoins },
        { tab: 'finance-loans', label: 'Borrowings / Loans Taken', path: '/finance/loans', icon: Landmark },
      ]
    },
    {
      title: 'EXPENSES & PAYROLL',
      items: [
        { tab: 'finance-expenses', label: 'Expenses', path: '/finance/expenses', icon: Receipt },
        { tab: 'finance-salaries', label: 'Salary & Payroll', path: '/finance/salaries', icon: Banknote },
      ]
    },
    {
      title: 'ASSETS & DEPRECIATION',
      items: [
        { tab: 'finance-fixed-assets', label: 'Fixed Assets', path: '/finance/fixed-assets', icon: Building2 },
      ]
    },
    {
      title: 'ACCOUNTING & JOURNALS',
      items: [
        { tab: 'finance-journal-entries', label: 'Journal Entries', path: '/finance/journal-entries', icon: BookOpen },
      ]
    },
    {
      title: 'TAX & COMPLIANCE',
      items: [
        { tab: 'finance-gst-returns', label: 'GST Returns', path: '/finance/gst-returns', icon: FileText },
      ]
    },
    {
      title: 'REPORTS',
      items: [
        { tab: 'finance-profit-loss', label: 'Profit & Loss', path: '/finance/reports/profit-loss', icon: TrendingUp },
        { tab: 'finance-balance-sheet', label: 'Balance Sheet', path: '/finance/reports/balance-sheet', icon: Scale },
        { tab: 'finance-trial-balance', label: 'Trial Balance', path: '/finance/reports/trial-balance', icon: BookOpen },
        { tab: 'finance-gst-report', label: 'GST Report', path: '/finance/reports/gst-report', icon: ReceiptText },
      ]
    },
    {
      title: 'AUDIT & ACTIVITY',
      items: [
        { tab: 'finance-notifications', label: 'Notifications', path: '/finance/notifications', icon: Bell },
        { tab: 'finance-audit-logs', label: 'Audit Logs', path: '/finance/audit-logs', icon: ScrollText },
      ]
    },
    {
      title: 'MY ACCOUNT',
      items: [
        { tab: 'profile', label: 'My Profile', icon: ProfileIcon },
      ]
    },
    {
      title: 'USER GUIDE & HELP',
      items: [
        { tab: 'user-guide', label: 'How to Use CRM', icon: CircleHelp }
      ]
    }
  ];

  const authorizedFinanceSections = FINANCE_SECTIONS
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => (
        item.path &&
        canViewFinanceModule(
          rolePermissions,
          financePermissionModuleForPath(item.path),
          userRole
        )
      )),
    }))
    .filter((section) => section.items.length > 0);
  const baseMenuSections =
    userRole === 'admin' ? ADMIN_SECTIONS :
      userRole === 'hr' ? HR_SECTIONS :
        userRole === 'team_leader' ? TL_SECTIONS :
        EMP_SECTIONS;
  const menuSections = isFinancePanel
    ? authorizedFinanceSections
    : [...baseMenuSections, ...authorizedFinanceSections];

  const roleLabels = {
    admin: 'Administrator',
    hr: 'HR Manager',
    team_leader: 'Team Leader',
    finance: 'Finance',
    it: 'IT',
    management: 'Management',
    employee: 'Employee'
  };

  return (
    <>
      {/* Backdrop (Mobile only) */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 top-16 bg-slate-900/30 backdrop-blur-xs z-30 lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* Sidebar Container positioned seamlessly below the full-width navbar */}
      <aside
        className={`fixed top-16 left-0 bottom-0 h-[calc(100dvh-4rem)] max-h-[calc(100dvh-4rem)] w-64 max-w-[85vw] bg-white border-r border-[#e5ecf2] flex flex-col z-40 transition-transform duration-200 ease-in-out font-poppins
          ${isMobileSidebarOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"} 
          lg:translate-x-0 lg:w-60 lg:shadow-xs`}
      >
        {/* Navigation Area - scrolls smoothly above pinned footer */}
        <nav className="flex-1 min-h-0 overflow-y-auto font-poppins scrollbar-thin scrollbar-thumb-slate-200">
          {menuSections.map((section) => (
            <div key={section.title} className="w-full">
              {/* Full-width section header banner matching Image 1 */}
              <div className="w-full bg-[#edf3f8] px-4 py-2 border-y border-[#e2edf5] first:border-t-0 select-none">
                <span className="text-[11px] font-semibold text-[#6f8294] uppercase tracking-wider block font-poppins">
                  {section.title}
                </span>
              </div>

              {/* Items in this section */}
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = isTabActive(item.tab, item.path);
                const isProfile = item.tab === 'profile';

                return (
                  <button
                    key={item.tab}
                    type="button"
                    data-guide-tour={item.tab}
                    onClick={() => handleNavClick(item.tab, item.path)}
                    className={`w-full flex items-center justify-between px-4 py-2.5 transition-colors cursor-pointer text-left border-b border-[#edf2f7] font-poppins relative select-none rounded-none ${isActive
                      ? "text-white font-medium shadow-none"
                      : "bg-white text-[#1e293b] hover:bg-[#f6f9fc] font-medium"
                      }`}
                    style={
                      isActive
                        ? { background: 'linear-gradient(106.46deg, #034665 -20.74%, #068DCB 92.5%)' }
                        : undefined
                    }
                  >
                    {/* Left Dark Accent Stripe on Active Item (exact match to Image 1) */}
                    {isActive && (
                      <span className="absolute left-0 top-0 bottom-0 w-1 bg-[#022e43]" />
                    )}

                    <div className="flex items-center gap-3.5 min-w-0">
                      <Icon
                        size={18}
                        className={`shrink-0 ${isActive ? 'text-white' : isProfile ? 'text-black fill-current' : 'text-[#1e293b]'}`}
                      />
                      <span className="truncate text-[13px] tracking-normal font-poppins">{item.label}</span>
                    </div>

                    {item.badge && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 shrink-0">
                        {item.badge}
                      </span>
                    )}
                    {item.requestCount > 0 && (
                      <span
                        title={item.tab === 'admin-checkin-requests' ? 'Pending check-in requests for today' : undefined}
                        className="min-w-5 h-5 px-1.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-semibold flex items-center justify-center shrink-0"
                      >
                        {item.requestCount}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Role Card & Log Out placed right under ACCOUNT Profile matching Image 1 */}
              {section.title === "ACCOUNT" && (
                <div className="bg-white border-b border-[#edf2f7] pb-2">
                  <div className="mx-3 mt-2.5 mb-2 p-3 rounded-md bg-[#f8fafc] border border-[#cfdbe5] font-poppins shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] uppercase font-semibold tracking-wider leading-none">
                        Role
                      </span>
                      <span
                        className="text-[11px] font-medium px-2.5 py-0.5 rounded text-white capitalize leading-tight"
                        style={{ background: 'linear-gradient(106.46deg, #034665 -20.74%, #068DCB 92.5%)' }}
                      >
                        {roleLabels[userRole] || 'Employee'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileSidebarOpen(false);
                      handleCheckOut();
                      if (onSignOut) onSignOut();
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2 text-[13px] font-medium text-red-600 hover:bg-red-50/50 transition-colors cursor-pointer font-poppins"
                  >
                    <LogOutIcon size={18} className="shrink-0 text-red-500" />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </nav>

        {/* Pinned Mobile Footer - ALWAYS visible at bottom of mobile sidebar without scrolling */}
        <div className="shrink-0 p-3 bg-white border-t border-[#e2edf5] font-poppins lg:hidden shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
          <div className="flex items-center justify-between gap-2 mb-2 px-1">
            <div className="flex items-center gap-2 min-w-0">
              <EmployeeAvatar
                employee={user}
                alt={`${user?.name || 'User'} profile`}
                className="h-7 w-7 border border-slate-200"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate leading-tight">
                  {user?.name || 'User'}
                </p>
                <span className="text-[10px] text-slate-500 capitalize leading-tight block">
                  {roleLabels[userRole] || userRole}
                </span>
              </div>
            </div>
            <span
              className="text-[10px] font-semibold px-2 py-0.5 rounded text-white capitalize shrink-0"
              style={{ background: 'linear-gradient(106.46deg, #034665 -20.74%, #068DCB 92.5%)' }}
            >
              {userRole === 'admin' ? 'Admin' : (userRole === 'hr' ? 'HR' : (userRole === 'team_leader' ? 'TL' : 'Employee'))}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsMobileSidebarOpen(false);
              handleCheckOut();
              if (onSignOut) onSignOut();
            }}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
          >
            <LogOutIcon size={16} className="text-red-500 shrink-0" />
            <span>Log Out</span>
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;