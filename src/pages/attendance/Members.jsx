import { useEffect, useState } from 'react';
import { BASE_URL } from "../../api/config";
import { LoadingScreen, TableSkeleton } from "../../components/common/Loader.jsx";
import { EmployeeAvatar } from "../../components/common/EmployeeAvatar.jsx";
import { 
  Users, 
  UserPlus, 
  Mail, 
  Briefcase, 
  Clock, 
  ChevronRight,
  ChevronDown,
  Search,
  Filter,
  MoreVertical,
  UserCheck,
  UserX,
  Activity,
  Calendar,
  X,
  Phone,
  MapPin,
  Award,
  BookOpen,
  Smile,
  Star,
  Building2,
  BadgeCheck,
  Loader2,
  FolderOpen,
  FileText,
  RefreshCw,
  Shield
} from 'lucide-react';
import { getEmploymentStatus, isFinanceOrExcludedUser, isTeamLeadRole, isUnknownEmployeeOrUser } from '../../utils/roleFilters';
import { getTaskProgress } from '../../utils/taskUtils';
import {
  matchesEmployeeDepartment,
  matchesEmployeeRole
} from '../../utils/employeeRoles';

const avatarColors = [
  'from-indigo-500 to-indigo-600',
  'from-amber-500 to-amber-600',
  'from-rose-500 to-rose-600',
  'from-emerald-500 to-emerald-600',
  'from-sky-500 to-sky-600',
  'from-purple-500 to-purple-600',
  'from-pink-500 to-pink-600',
  'from-teal-500 to-teal-600'
];

const getAvatarColor = (index) => avatarColors[index % avatarColors.length];

const getInitials = (name) => {
  const words = name.split(' ').filter(Boolean);
  if (words.length === 0) return 'EM';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
};

const getStatusStyle = (status) => {
  const normalizedStatus = (status || '').toLowerCase();
   
  const statusMap = {
    'active': { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400', label: 'Active' },
    'active now': { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400', label: 'Active Now' },
    'inactive': { bg: 'bg-slate-50', text: 'text-slate-600', dot: 'bg-slate-400', label: 'Inactive' },
    'on leave': { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400', label: 'On Leave' },
    'remote': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-400', label: 'Remote' },
    'busy': { bg: 'bg-rose-50', text: 'text-rose-700', dot: 'bg-rose-400', label: 'Busy' },
  };
  
  return statusMap[normalizedStatus] || { bg: 'bg-slate-50', text: 'text-slate-600', dot: 'bg-slate-400', label: status || 'Unknown' };
};

const getPunctualityIcon = (status) => {
  const normalized = (status || '').toLowerCase();
  if (normalized.includes('online') || normalized.includes('active') || normalized.includes('probation')) return <Activity className="w-3 h-3 text-emerald-500" />;
  if (normalized.includes('away') || normalized.includes('break')) return <Clock className="w-3 h-3 text-amber-500" />;
  if (normalized.includes('offline') || normalized.includes('inactive')) return <UserX className="w-3 h-3 text-slate-400" />;
  return <UserCheck className="w-3 h-3 text-blue-500" />;
};

const getAttendanceStatusStyle = (status) => {
  const normalized = (status || '').toLowerCase();

  if (normalized.includes('present') || normalized.includes('active') || normalized.includes('on time')) {
    return { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' };
  }

  if (normalized.includes('late')) {
    return { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400' };
  }

  if (normalized.includes('absent') || normalized.includes('leave')) {
    return { bg: 'bg-rose-50', text: 'text-rose-700', dot: 'bg-rose-400' };
  }

  if (normalized.includes('half')) {
    return { bg: 'bg-violet-50', text: 'text-violet-700', dot: 'bg-violet-400' };
  }

  return { bg: 'bg-slate-50', text: 'text-slate-600', dot: 'bg-slate-400' };
};

const normalizeAttendanceRecords = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.attendance)) return payload.attendance;
  if (Array.isArray(payload.logs)) return payload.logs;
  if (Array.isArray(payload.records)) return payload.records;
  return [];
};

const getAttendanceStatusText = (record) => {
  const rawStatus = record?.status || record?.attendanceStatus || record?.currentStatus || record?.state || record?.attendance?.status || '';
  return rawStatus ? String(rawStatus).trim() : 'No status';
};

const getAttendanceName = (record) => {
  const candidates = [
    record?.employeeName,
    record?.name,
    record?.employee?.name,
    record?.employee?.fullName,
    record?.user?.name,
    record?.user?.fullName,
    [record?.employee?.firstName, record?.employee?.lastName].filter(Boolean).join(' '),
    [record?.user?.firstName, record?.user?.lastName].filter(Boolean).join(' '),
  ];

  return candidates.find(Boolean) || '';
};

const getAttendanceEmail = (record) => {
  return record?.email || record?.employee?.email || record?.user?.email || '';
};
 
const getAttendanceId = (record) => {
  return record?.employeeID || record?.employeeId || record?.employee?._id || record?.user?._id || record?.employee?._id || record?.id || record?._id || '';
};

const isAttendanceMatch = (member, record) => {
  const memberEmail = String(member?.email || '').trim().toLowerCase();
  const recordEmail = String(getAttendanceEmail(record)).trim().toLowerCase();
  if (memberEmail && recordEmail && memberEmail === recordEmail) return true;

  const memberUserId = String(member?.userId || member?.id || '').trim().toLowerCase();
  const recordUserId = String(getAttendanceId(record)).trim().toLowerCase();
  if (memberUserId && recordUserId && memberUserId === recordUserId) return true;

  const memberName = String(member?.name || '').trim().toLowerCase();
  const recordName = String(getAttendanceName(record)).trim().toLowerCase();
  if (memberName && recordName && (memberName === recordName || recordName.includes(memberName) || memberName.includes(recordName))) {
    return true;
  }

  const memberEmpId = String(member?.employeeId || '').trim().toLowerCase();
  if (memberEmpId && recordUserId && memberEmpId === recordUserId) {
    if (!memberEmail || !recordEmail || memberEmail === recordEmail) {
      return true;
    }
  }

  return false;
};

const API_BASE = `${BASE_URL}/api`;
const PROJECT_API_BASE = `${API_BASE}/projectManage`;

const normalizeArrayPayload = (payload, depth = 0) => {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object' || depth > 4) return [];

  let emptyArray = null;
  for (const key of ['data', 'projects', 'tasks', 'items', 'dailyUpdates', 'dailyReports', 'updates', 'reports']) {
    if (Array.isArray(payload[key])) {
      if (payload[key].length > 0) return payload[key];
      emptyArray = payload[key];
      continue;
    }
    if (payload[key] && typeof payload[key] === 'object') {
      const nested = normalizeArrayPayload(payload[key], depth + 1);
      if (nested.length > 0) return nested;
    }
  }

  if (emptyArray) return emptyArray;
  return payload._id || payload.id || payload.todaysWork ? [payload] : [];
};

const getMemberIdentityValues = (member = {}) => {
  const candidates = [
    member?.id,
    member?._id,
    member?.employeeId,
    member?.userId,
    member?.employeeID,
    member?.userID,
    member?.email,
  ].filter(Boolean);

  return candidates
    .map((value) => String(value).trim().toLowerCase())
    .filter(Boolean);
};

const hasMemberMatch = (value, member) => {
  if (!value || !member) return false;

  if (Array.isArray(value)) {
    return value.some((item) => hasMemberMatch(item, member));
  }

  const memberIds = getMemberIdentityValues(member);

  if (typeof value === 'object') {
    const objectIds = [
      value?._id,
      value?.id,
      value?.userId,
      value?.employeeId,
      value?.userID,
      value?.employeeID,
      value?.email,
    ]
      .filter(Boolean)
      .map((id) => String(id).trim().toLowerCase());

    if (objectIds.some((id) => memberIds.includes(id))) return true;

    return [
      value?.user,
      value?.employee,
      value?.assignedTo,
      value?.assignee,
      value?.userId,
      value?.employeeId,
      value?.userID,
      value?.employeeID,
    ]
      .some((nested) => nested && hasMemberMatch(nested, member));
  }

  const valueId = String(value).trim().toLowerCase();

  return memberIds.includes(valueId);
};

const projectMatchesMember = (project, member) => {
  if (!project || !member) return false;

  const fields = [
    // Team Lead
    project?.teamLeadUser,
    project?.teamLeadEmployee,
    project?.teamLead,

    // Members
    project?.employees,

    // Other possible fields
    project?.assignedEmployee,
    project?.assignedTL,
    project?.createdBy,
    project?.projectLead,
    project?.members,
    project?.projectMembers,
    project?.assignedTo,
    project?.employee,
    project?.user
  ];

  return fields.some((field) => hasMemberMatch(field, member));
};

const taskMatchesMember = (task, member) => {
  if (!task || !member) return false;

  const fields = [
    task?.assignedTo,
    task?.assignedToUser,
    task?.assignedUserId,
    task?.assignedEmployee,
    task?.assignedEmployees,
    task?.assignedEmployeeId,
    task?.assignedEmployeeID,
    task?.assignedTeamLeadUser,
    task?.assignedTeamLeadEmployee,
    task?.employee,
    task?.employeeId,
    task?.employeeID,
    task?.user,
    task?.assignedUser,
    task?.assignee,
    task?.assigneeId,
  ];

  return fields.some((field) => hasMemberMatch(field, member));
};

export default function Members() {
  const [members, setMembers] = useState([]);
  const [filteredMembers, setFilteredMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [selectedEmployeeRole, setSelectedEmployeeRole] = useState('all');
  const [selectedMember, setSelectedMember] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [attendanceStatusMap, setAttendanceStatusMap] = useState({});
  const [memberInsights, setMemberInsights] = useState({ projects: [], tasks: [], dailyUpdates: [] });
  const [memberInsightsLoading, setMemberInsightsLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let isMounted = true;

const fetchAllMembers = async () => {
  setLoading(true);
  setError('');

  try {
    const token = localStorage.getItem('token') || localStorage.getItem('auth_token');

    const headers = token
      ? { Authorization: `Bearer ${token}` }
      : {};

    // ==========================================
    // 1. FETCH USERS: GET /api/users/all
    // ==========================================
    let usersList = [];
    try {
      const usersRes = await fetch(
        `${API_BASE}/users/all?includeInactive=true`,
        { headers }
      );
      if (usersRes.ok) {
        const usersData = await usersRes.json();
        usersList =
          usersData?.users ||
          usersData?.data ||
          (Array.isArray(usersData) ? usersData : []);
      }
    } catch (uErr) {
      console.warn('Error fetching /api/users/all:', uErr);
    }

    // ==========================================
    // 2. FETCH EMPLOYEES: GET /api/employee/list
    // ==========================================
    let employeesList = [];
    try {
      const employeesRes = await fetch(
        `${API_BASE}/employee/list?includeInactive=true`,
        { headers }
      );
      if (employeesRes.ok) {
        const employeesData = await employeesRes.json();
        employeesList =
          employeesData?.employees ||
          employeesData?.data ||
          employeesData?.employeesList ||
          (Array.isArray(employeesData) ? employeesData : []);
      }
    } catch (eErr) {
      console.warn('Error fetching /api/employee/list:', eErr);
    }

    // ==========================================
    // 3. FETCH TEAMS: GET /api/teamLead/team
    // ==========================================
    let teamsList = [];
    try {
      const teamsRes = await fetch(
        `${API_BASE}/teamLead/team`,
        { headers }
      );
      if (teamsRes.ok) {
        const teamsData = await teamsRes.json();
        teamsList =
          teamsData?.teams ||
          teamsData?.teamLeads ||
          teamsData?.teamLead ||
          teamsData?.data ||
          (Array.isArray(teamsData) ? teamsData : []);
      }
    } catch (tErr) {
      console.warn('Error fetching /api/teamLead/team:', tErr);
    }

    // ==========================================
    // HELPERS
    // ==========================================
    const formatDate = (dateStr) => {
      if (!dateStr) return 'N/A';
      const date = new Date(dateStr);
      return isNaN(date.getTime()) ? 'N/A' : date.toLocaleDateString('en-GB');
    };

    const normalize = (value) =>
      value === null || value === undefined ? '' : String(value).trim().toLowerCase();

    // ==========================================
    // INDEX TEAM LEADS FROM /api/teamLead/team
    // ==========================================
    const teamLeadIdSet = new Set();
    const teamLeadEmailSet = new Set();
    const teamLeadNameSet = new Set();
    const teamLeadAssignedMap = new Map();

    teamsList.forEach((team) => {
      if (!team || typeof team !== 'object') return;
      const leadObj = team.teamLead || team.lead || null;
      const tlId = team.teamLeadId || team.leadId || leadObj?._id || leadObj?.id || leadObj?.userId || leadObj?.employeeId;
      if (tlId) teamLeadIdSet.add(normalize(tlId));

      const uRef = team.teamLeadUser;
      if (uRef) {
        if (typeof uRef === 'string') teamLeadIdSet.add(normalize(uRef));
        else if (typeof uRef === 'object') {
          if (uRef._id) teamLeadIdSet.add(normalize(uRef._id));
          if (uRef.email) teamLeadEmailSet.add(normalize(uRef.email));
        }
      }

      const eRef = team.teamLeadEmployee;
      if (eRef) {
        if (typeof eRef === 'string') teamLeadIdSet.add(normalize(eRef));
        else if (typeof eRef === 'object') {
          if (eRef._id) teamLeadIdSet.add(normalize(eRef._id));
          if (eRef.email) teamLeadEmailSet.add(normalize(eRef.email));
        }
      }

      if (leadObj && typeof leadObj === 'object') {
        if (leadObj._id) teamLeadIdSet.add(normalize(leadObj._id));
        if (leadObj.id) teamLeadIdSet.add(normalize(leadObj.id));
        if (leadObj.userId) teamLeadIdSet.add(normalize(leadObj.userId));
        if (leadObj.employeeId) teamLeadIdSet.add(normalize(leadObj.employeeId));
        if (leadObj.email) teamLeadEmailSet.add(normalize(leadObj.email));
        const leadName = leadObj.name || leadObj.fullName;
        if (leadName) teamLeadNameSet.add(normalize(leadName));
      }

      const assigned = team.employees || team.teamMembers || team.members || [];
      const cleanAssigned = Array.isArray(assigned) ? assigned.filter(Boolean) : [];
      if (tlId) teamLeadAssignedMap.set(normalize(tlId), cleanAssigned);
    });

    // ==========================================
    // FIND EMPLOYEE RECORD FOR USER (Exact ID & Email, prevent EMP1001 duplicate collision)
    // ==========================================
    const findEmployeeForUser = (user) => {
      const userId = normalize(user?._id || user?.id || user?.userID || user?.userId);
      const email = normalize(user?.email);

      // Match 1: EXACT match by User ID
      if (userId) {
        const match = employeesList.find((emp) => {
          const empUserId = normalize(
            emp?.userID?._id || emp?.userID || emp?.userId?._id || emp?.userId
          );
          return empUserId && empUserId === userId;
        });
        if (match) return match;
      }

      // Match 2: EXACT match by Email
      if (email && email.includes('@')) {
        const match = employeesList.find((emp) => {
          const empEmail = normalize(
            emp?.email || emp?.userID?.email || emp?.userId?.email
          );
          return empEmail && empEmail === email;
        });
        if (match) return match;
      }

      // Match 3: employeeID ONLY if email does NOT conflict
      const userEmpId = normalize(user?.employeeID || user?.employeeId);
      if (userEmpId) {
        const match = employeesList.find((emp) => {
          const empIdVal = normalize(emp?.employeeID || emp?.employeeId);
          if (!empIdVal || empIdVal !== userEmpId) return false;
          const empEmail = normalize(emp?.email || emp?.userID?.email || emp?.userId?.email);
          if (empEmail && email && empEmail !== email) return false;
          return true;
        });
        if (match) return match;
      }

      return null;
    };

    // ==========================================
    // FIND USER RECORD FOR EMPLOYEE
    // ==========================================
    const findUserForEmployee = (employee) => {
      const employeeUserId = normalize(
        employee?.userID?._id || employee?.userID || employee?.userId?._id || employee?.userId
      );
      const employeeEmail = normalize(
        employee?.email || employee?.userID?.email || employee?.userId?.email
      );

      if (employeeUserId) {
        const match = usersList.find((u) => {
          const uId = normalize(u?._id || u?.id || u?.userID || u?.userId);
          return uId && uId === employeeUserId;
        });
        if (match) return match;
      }

      if (employeeEmail && employeeEmail.includes('@')) {
        const match = usersList.find((u) => {
          const uEmail = normalize(u?.email);
          return uEmail && uEmail === employeeEmail;
        });
        if (match) return match;
      }

      return null;
    };

    // ==========================================
    // BUILD SINGLE MEMBER OBJECT
    // ==========================================
    const buildMember = (user, employee, index) => {
      if (!user && !employee) return null;
      if (user && isUnknownEmployeeOrUser(user)) return null;
      if (!user && employee && isUnknownEmployeeOrUser(employee)) return null;

      const getRoleText = (value) => {
        if (value && typeof value === 'object') {
          value = value.roleName || value.name || value.title || value.key || value.label || '';
        }
        return String(value || '').toLowerCase().trim();
      };

      const roleValues = [
        user?.role,
        user?.userRole,
        user?.roleName,
        employee?.role,
        employee?.userRole,
        employee?.roleName,
        user?.designation,
        user?.designationName,
        employee?.designation,
        employee?.designationName
      ].map(getRoleText).filter(Boolean);

      const isAdmin =
        roleValues.some((v) => /\badmin\b|administrator/i.test(v)) ||
        normalize(user?.role) === 'admin' ||
        normalize(employee?.role) === 'admin' ||
        normalize(user?.designation).includes('system administrator') ||
        normalize(user?.designation) === 'admin';

      if (isAdmin) return null;

      const isHr =
        roleValues.some((v) => /\bhr\b|human resources?/i.test(v)) ||
        normalize(user?.role) === 'hr' ||
        normalize(employee?.role) === 'hr' ||
        normalize(user?.designation).includes('hr manager');

      const isTl =
        !isHr && (
          teamLeadIdSet.has(normalize(user?._id)) ||
          teamLeadIdSet.has(normalize(user?.id)) ||
          teamLeadIdSet.has(normalize(employee?._id)) ||
          teamLeadIdSet.has(normalize(employee?.userID)) ||
          teamLeadIdSet.has(normalize(employee?.userId)) ||
          teamLeadEmailSet.has(normalize(user?.email)) ||
          teamLeadEmailSet.has(normalize(employee?.email)) ||
          (user?.name && teamLeadNameSet.has(normalize(user?.name))) ||
          isTeamLeadRole(user, employee) ||
          employee?.isTeamLead === true ||
          normalize(user?.role) === 'team lead' ||
          normalize(employee?.role) === 'team lead'
        );

      const roleType = isHr ? 'hr' : isTl ? 'tl' : 'employee';

      // Always choose unambiguous canonical name
      const candidateNames = [
        user?.name,
        employee?.name,
        [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim(),
        [employee?.firstName, employee?.lastName].filter(Boolean).join(' ').trim(),
        user?.fullName,
        employee?.fullName
      ].filter((n) => n && !isUnknownEmployeeOrUser(n));

      const fullName = candidateNames[0] || 'Team Member';

      // Designation
      let designation =
        roleType === 'hr'
          ? 'HR'
          : roleType === 'tl'
          ? 'Team Lead'
          : 'Employee';

      const desigCandidate =
        (typeof employee?.designation === 'object'
          ? employee.designation?.designationName || employee.designation?.name
          : employee?.designation) ||
        employee?.designationName ||
        (typeof user?.designation === 'object'
          ? user.designation?.designationName || user.designation?.name
          : user?.designation) ||
        user?.designationName;

      if (desigCandidate && String(desigCandidate).trim()) {
        designation = String(desigCandidate).trim();
      }

      // Department
      let department = 'Unassigned';
      const deptCandidate =
        (typeof employee?.department === 'object'
          ? employee.department?.departmentName || employee.department?.name
          : employee?.department) ||
        employee?.departmentName ||
        (typeof user?.department === 'object'
          ? user.department?.departmentName || user.department?.name
          : user?.department) ||
        user?.departmentName;

      if (deptCandidate && String(deptCandidate).trim()) {
        department = String(deptCandidate).trim();
      }

      // Personal details
      const dob =
        employee?.dob ||
        employee?.dateOfBirth ||
        user?.dob ||
        user?.dateOfBirth ||
        null;

      const bloodGroup =
        employee?.bloodGroup ||
        user?.bloodGroup ||
        'N/A';

      const currentAddress =
        employee?.address ||
        employee?.currentAddress ||
        user?.address ||
        user?.currentAddress ||
        'N/A';

      const permanentAddress =
        employee?.permanentAddress ||
        employee?.permanent_address ||
        user?.permanentAddress ||
        user?.permanent_address ||
        'N/A';

      const mobile =
        employee?.mobile ||
        employee?.phone ||
        employee?.phoneNumber ||
        user?.mobile ||
        user?.phone ||
        user?.phoneNumber ||
        'N/A';

      const skills =
        Array.isArray(employee?.skills)
          ? employee.skills
          : Array.isArray(user?.skills)
          ? user.skills
          : [];

      const status = getEmploymentStatus(employee, user);
      const joiningDate = employee?.joiningDate || user?.joiningDate || null;

      const finalEmployeeId =
        employee?.employeeID ||
        employee?.employeeId ||
        user?.employeeID ||
        user?.employeeId ||
        `${roleType.toUpperCase()}${String(index + 1).padStart(4, '0')}`;

      const assignedEmployees =
        teamLeadAssignedMap.get(normalize(user?._id)) ||
        teamLeadAssignedMap.get(normalize(employee?._id)) ||
        teamLeadAssignedMap.get(normalize(finalEmployeeId)) ||
        teamLeadAssignedMap.get(normalize(user?.email)) ||
        teamLeadAssignedMap.get(normalize(employee?.email)) ||
        [];

      return {
        id: employee?._id || user?._id || user?.id || `${roleType}-${index}`,
        userId: user?._id || user?.id || employee?.userID || employee?.userId || '',
        profileImage:
          user?.profilePhoto || user?.profileImage || user?.photoUrl || user?.avatar ||
          employee?.profilePhoto || employee?.profileImage || employee?.photoUrl || employee?.avatar || '',
        employeeId: finalEmployeeId,
        name: fullName,
        firstName: user?.firstName || employee?.firstName || '',
        lastName: user?.lastName || employee?.lastName || '',
        email: user?.email || employee?.email || 'No email',
        mobile,
        phone: employee?.phone || employee?.phoneNumber || user?.phone || user?.phoneNumber || 'N/A',
        dob: formatDate(dob),
        bloodGroup,
        currentAddress,
        permanentAddress,
        designation,
        department,
        status,
        currentAction: employee?.currentAction || user?.currentAction || 'Available',
        skills,
        joiningDate: formatDate(joiningDate),
        role: roleValues[0] || (roleType === 'tl' ? 'team lead' : roleType),
        roleType,
        initials: getInitials(fullName),
        avatarColor: getAvatarColor(index),
        assignedEmployees
      };
    };

    // ==========================================
    // STRICT DEDUPLICATION - NO EXTRA DATA ON REFRESH
    // ==========================================
    const membersMap = new Map();

    // Pass 1: Add from live users (/api/users/all) - TL, HR, EMPLOYEES (Admin excluded)
    usersList.forEach((user, index) => {
      if (!user || isUnknownEmployeeOrUser(user)) return;
      const role = normalize(user.role);
      const desig = normalize(user.designation);
      if (role === 'admin' || desig.includes('administrator') || desig === 'admin') return;

      const employee = findEmployeeForUser(user);
      const employeeRecordId = normalize(employee?._id || employee?.id);
      const employeeCode = normalize(employee?.employeeID || employee?.employeeId);
      const userId = normalize(user._id || user.id);
      const email = normalize(user.email);
      const dedupeKey = employeeRecordId
        ? `employee:${employeeRecordId}`
        : employeeCode
          ? `code:${employeeCode}`
          : userId
            ? `user:${userId}`
            : email
              ? `email:${email}`
              : '';
      if (!dedupeKey || membersMap.has(dedupeKey)) return;

      const member = buildMember(user, employee, index);
      if (member) {
        membersMap.set(dedupeKey, member);
      }
    });

    // Pass 2: Add any remaining employees from live employee list (/api/employee/list)
    employeesList.forEach((employee, index) => {
      if (!employee || isUnknownEmployeeOrUser(employee)) return;
      const role = normalize(employee.role);
      const desig = normalize(employee.designation);
      if (role === 'admin' || desig.includes('administrator') || desig === 'admin') return;

      const employeeRecordId = normalize(employee._id || employee.id);
      const employeeCode = normalize(employee.employeeID || employee.employeeId);
      const userId = normalize(employee.userID?._id || employee.userID || employee.userId?._id || employee.userId);
      const email = normalize(employee.email || employee.userID?.email || employee.userId?.email);
      const dedupeKey = employeeRecordId
        ? `employee:${employeeRecordId}`
        : employeeCode
          ? `code:${employeeCode}`
          : userId
            ? `user:${userId}`
            : email
              ? `email:${email}`
              : '';
      if (!dedupeKey || membersMap.has(dedupeKey)) return;

      const user = findUserForEmployee(employee);

      const member = buildMember(user, employee, membersMap.size + index);
      if (member) {
        membersMap.set(dedupeKey, member);
      }
    });

    const allMembers = Array.from(membersMap.values());

    if (isMounted) {
      setMembers(allMembers);
      setFilteredMembers(allMembers);
    }
  } catch (err) {
    console.error('❌ Error fetching members:', err);
    if (isMounted) {
      setError(err.message || 'Unable to load team members.');
      setMembers([]);
      setFilteredMembers([]);
    }
  } finally {
    if (isMounted) {
      setLoading(false);
    }
  }
};

    fetchAllMembers();

    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    let isMounted = true;

    if (!members.length) {
      setAttendanceStatusMap({});
      return () => {
        isMounted = false;
      };
    }

    const fetchAttendanceStatuses = async () => {
      const token = localStorage.getItem('token') || localStorage.getItem('auth_token');
      if (!token) return;

      try {
        const response = await fetch(`${API_BASE}/attendance/admin/all`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        if (!response.ok) return;

        const data = await response.json();
        const attendanceRecords = normalizeAttendanceRecords(data);

        const nextStatusMap = {};
        members.forEach((member) => {
          const matchedRecord = attendanceRecords.find((record) => isAttendanceMatch(member, record));
          nextStatusMap[member.id] = matchedRecord ? getAttendanceStatusText(matchedRecord) : '';
        });

        if (isMounted) {
          setAttendanceStatusMap(nextStatusMap);
        }
      } catch (err) {
        console.error('❌ Error fetching attendance status:', err);
      }
    };

    fetchAttendanceStatuses();

    return () => {
      isMounted = false;
    };
  }, [members]);

  useEffect(() => {
    let filtered = members;

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      filtered = filtered.filter(member =>
        member.name?.toLowerCase().includes(q) ||
        member.email?.toLowerCase().includes(q) ||
        member.department?.toLowerCase().includes(q) ||
        member.designation?.toLowerCase().includes(q)
      );
    }

    if (selectedDepartment !== 'all') {
      filtered = filtered.filter(member =>
        matchesEmployeeDepartment(member, selectedDepartment)
      );
    }

    if (selectedEmployeeRole !== 'all') {
      filtered = filtered.filter(member =>
        matchesEmployeeRole(member, selectedEmployeeRole)
      );
    }

    if (selectedRole !== 'all') {
      filtered = filtered.filter(member =>
        member.roleType === selectedRole
      );
    }

    if (selectedStatus !== 'all') {
      filtered = filtered.filter(member =>
        String(member.status || '').toLowerCase() === selectedStatus.toLowerCase()
      );
    }

    setFilteredMembers(filtered);
  }, [searchTerm, selectedRole, selectedStatus, selectedDepartment, selectedEmployeeRole, members]);

  const resolveTeamMemberDetails = async (memberIds, allMembers, token) => {
  if (!Array.isArray(memberIds) || memberIds.length === 0) {
    return [];
  }

  return memberIds
    .map((id) => {
      if (!id) return null;

      const projectMemberId = String(
        id?._id ||
        id?.id ||
        id?.userId ||
        id?.userID ||
        id
      )
        .trim()
        .toLowerCase();

      return allMembers.find((member) => {
        const memberIds = [
          member?.id,
          member?._id,
          member?.userId,
          member?.employeeId
        ]
          .filter(Boolean)
          .map((x) => String(x).trim().toLowerCase());

        return memberIds.includes(projectMemberId);
      });
    })
    .filter(Boolean);
};

  const handleMemberClick = async (member) => {
    setSelectedMember(member);
    setShowDetailModal(true);
    setMemberInsightsLoading(true);
    setMemberInsights({ projects: [], tasks: [], dailyUpdates: [] });

    const memberIdentifiers = [...new Set(
      [member?.id, member?.userId, member?.employeeId]
        .filter(Boolean)
        .map((value) => String(value).trim())
    )];
    const token = localStorage.getItem('token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      const projectsPromise = fetch(
        `${PROJECT_API_BASE}/project/all`,
        { headers }
      ).then(async (response) => {
        if (!response.ok) return [];

        const payload = await response.json();

        return normalizeArrayPayload(payload)
          .filter((project) => projectMatchesMember(project, member));
      });

      const tasksPromise = (async () => {
        const fetchTasks = async (url) => {
          const response = await fetch(url, { headers });
          if (!response.ok) {
            console.warn(`Failed to fetch member tasks from ${url}:`, response.status);
            return [];
          }
          return normalizeArrayPayload(await response.json());
        };

        for (const identifier of memberIdentifiers) {
          for (const baseUrl of [`${API_BASE}/task`, `${PROJECT_API_BASE}/task`]) {
            try {
              const tasks = await fetchTasks(
                `${baseUrl}/employee/${encodeURIComponent(identifier)}`
              );
              const matchingTasks = tasks.filter((task) => taskMatchesMember(task, member));
              if (matchingTasks.length > 0) return matchingTasks;
            } catch (error) {
              console.warn('Member-specific task lookup failed:', error);
            }
          }
        }

        for (const endpoint of [
          `${API_BASE}/task/all`,
          `${PROJECT_API_BASE}/task/all`,
        ]) {
          try {
            const tasks = (await fetchTasks(endpoint))
              .filter((task) => taskMatchesMember(task, member));
            if (tasks.length > 0) return tasks;
          } catch (error) {
            console.warn(`Task list fallback failed for ${endpoint}:`, error);
          }
        }

        return [];
      })();

      const [projects, tasks] = await Promise.all([projectsPromise, tasksPromise]);

      const enrichedProjects = await Promise.all(
        projects.map(async (project) => {
          const tlIds = Array.isArray(project?.teamLead) ? project.teamLead : project?.teamLead ? [project.teamLead] : [];
          const empIds = Array.isArray(project?.employees) ? project.employees : project?.employees ? [project.employees] : [];

          const teamLeads = await resolveTeamMemberDetails(tlIds, members, token);
          const employees = await resolveTeamMemberDetails(empIds, members, token);

          return {
            ...project,
            resolvedTeamLeads: teamLeads,
            resolvedEmployees: employees
          };
        })
      );

      let dailyUpdates = [];
      try {
        const res = await fetch(`${API_BASE}/dailyUpdate/list`, { headers });
        if (res.ok) {
          const payload = await res.json();
          const allReports = normalizeArrayPayload(payload);
          const taskIds = new Set(tasks.map(t => String(t?._id || t?.id || t?.taskId || '')));

          const getReportTaskReferences = (report) => [
            ...(Array.isArray(report?.taskReferences) ? report.taskReferences : []),
            ...(Array.isArray(report?.tasks) ? report.tasks : []),
            report?.taskId,
            report?.task,
          ].filter(Boolean);

          dailyUpdates = allReports.filter(report => {
            if (!report) return false;
            const matchesTask = getReportTaskReferences(report).some((ref) => {
              const refId = String(
                typeof ref === 'object' ? (ref._id || ref.id || ref.taskId || '') : ref
              );
              return refId && taskIds.has(refId);
            });
            const matchesMember = [
              report.employeeId,
              report.employeeID,
              report.employee,
              report.userId,
              report.user,
              report.createdBy,
              report.submittedBy,
              report.employeeEmail || report.email,
            ].some((value) => hasMemberMatch(value, member));
            const reportName = String(report.employeeName || report.userName || '').trim().toLowerCase();
            const memberName = String(member?.name || '').trim().toLowerCase();
            return matchesTask || matchesMember || (reportName && memberName && reportName === memberName);
          }).map(report => ({
            ...report,
            updateText: report.todaysWork || report.workUpdate || report.updateText || report.description || report.message || 'Daily Update',
            taskTitle:
              report.taskTitle ||
              report.taskName ||
              report.taskReferences?.[0]?.taskTitle ||
              report.tasks?.[0]?.taskTitle ||
              tasks.find((task) => {
                const taskId = String(task?._id || task?.id || task?.taskId || '');
                return getReportTaskReferences(report).some((ref) =>
                  String(typeof ref === 'object' ? (ref?._id || ref?.id || ref?.taskId || '') : ref) === taskId
                );
              })?.taskTitle ||
              tasks.find((task) => {
                const taskId = String(task?._id || task?.id || task?.taskId || '');
                return getReportTaskReferences(report).some((ref) =>
                  String(typeof ref === 'object' ? (ref?._id || ref?.id || ref?.taskId || '') : ref) === taskId
                );
              })?.title ||
              report.projectName ||
              'Project Task'
          }));
        } else {
          console.warn('Failed to fetch member daily reports:', res.status);
        }
      } catch (err) {
        console.error('❌ Error fetching daily updates list:', err);
      }

      setMemberInsights({
        projects: enrichedProjects.slice(0, 5),
        tasks: tasks.slice(0, 5),
        dailyUpdates: dailyUpdates
          .sort((a, b) => new Date(b.createdAt || b.updatedAt || 0) - new Date(a.createdAt || a.updatedAt || 0))
          .slice(0, 5)
      });
    } catch (err) {
      console.error('❌ Error fetching member project insights:', err);
      setMemberInsights({ projects: [], tasks: [], dailyUpdates: [] });
    } finally {
      setMemberInsightsLoading(false);
    }
  };

  const getMemberDepartment = (member) => String(
    member?.department?.departmentName ||
    member?.departmentName ||
    member?.department ||
    ''
  ).trim();
  const getMemberDesignation = (member) => String(
    member?.designation?.name ||
    member?.designation?.designationName ||
    member?.designation ||
    member?.position ||
    ''
  ).trim();
  const departments = [...new Map(
    members
      .map(getMemberDepartment)
      .filter(Boolean)
      .map((department) => [department.toLowerCase(), department])
  ).values()].sort((a, b) => a.localeCompare(b));
  const employeeRoles = [...new Map(
    members
      .filter((member) => selectedDepartment === 'all' || matchesEmployeeDepartment(member, selectedDepartment))
      .map(getMemberDesignation)
      .filter(Boolean)
      .map((designation) => [designation.toLowerCase(), designation])
  ).values()].sort((a, b) => a.localeCompare(b));
  const roles = ['all', ...new Set(members.map(m => m.roleType).filter(Boolean))];
  const statuses = ['all', ...new Set(members.map(m => String(m.status || '').toLowerCase()).filter(Boolean))];

  const getRoleLabel = (role) => {
    const labels = {
      'hr': 'HR Executives',
      'tl': 'Team Leads',
      'employee': 'Employees',
      'all': 'All Roles'
    };
    return labels[role] || role;
  };

  const getRoleIcon = (roleType) => {
    const icons = {
      'hr': <BadgeCheck className="w-3.5 h-3.5" />,
      'tl': <Star className="w-3.5 h-3.5" />,
      'employee': <Building2 className="w-3.5 h-3.5" />
    };
    return icons[roleType] || <UserCheck className="w-3.5 h-3.5" />;
  };

  const getRoleBadgeStyle = (roleType) => {
    const styles = {
      'hr': 'bg-purple-50 text-purple-700 border-purple-300',
      'tl': 'bg-amber-50 text-amber-700 border-amber-300',
      'employee': 'bg-blue-50 text-blue-700 border-blue-300'
    };
    return styles[roleType] || 'bg-slate-50 text-slate-700 border-slate-300';
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#e0f2fe] text-[#004b73] flex items-center justify-center shrink-0">
            <Users size={18} />
          </div>
          
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Team Members</h1>
            {/* <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
              Manage and overview all staff, team leads, and employees
            </p> */}
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            title="Refresh team members"
            className="h-10 px-3.5 bg-white border border-slate-200/80 hover:bg-slate-50 text-slate-700 rounded-lg shadow-xs text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-[#0088cc]' : 'text-slate-500'}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* 4 METRIC CARDS (UI Standard Design, Clickable to Filter) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {[
          { key: 'all', label: 'TOTAL MEMBERS', value: members.length },
          { key: 'tl', label: 'TEAM LEADS', value: members.filter(m => m.roleType === 'tl').length },
          { key: 'hr', label: 'HR EXECUTIVES', value: members.filter(m => m.roleType === 'hr').length },
          { key: 'employee', label: 'EMPLOYEES', value: members.filter(m => m.roleType === 'employee').length },
        ].map((item) => {
          const isSelected = selectedRole === item.key;
          return (
            <div
              key={item.key}
              onClick={() => setSelectedRole(selectedRole === item.key && item.key !== 'all' ? 'all' : item.key)}
              title={`Click to filter by ${item.label}`}
              className={`bg-white rounded-xl shadow-xs border p-4 sm:p-5 flex items-center justify-between cursor-pointer transition-all ${
                isSelected
                  ? 'border-[#0088cc] ring-2 ring-[#0088cc]/20 shadow-xs'
                  : 'border-slate-100 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className={`w-1.5 h-7 rounded-full ${isSelected ? 'bg-[#0088cc]' : 'bg-[#004b73]'}`} />
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{item.label}</p>
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-slate-900">{item.value}</p>
            </div>
          );
        })}
      </div>

      {/* Filters Section */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-3 sm:p-4 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Department Filter */}
          <div className="relative min-w-[150px] flex-1">
              <select
                value={selectedDepartment}
                onChange={(e) => {
                  const nextDept = e.target.value;
                  setSelectedDepartment(nextDept);
                  if (nextDept !== 'all' && selectedEmployeeRole !== 'all') {
                    const rolesInDept = members
                      .filter((member) => matchesEmployeeDepartment(member, nextDept))
                      .map(getMemberDesignation);
                    if (!rolesInDept.some((role) => role.toLowerCase() === selectedEmployeeRole.toLowerCase())) {
                      setSelectedEmployeeRole('all');
                    }
                  }
                }}
                className="w-full h-10 pl-3.5 pr-8 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0088cc]/20 focus:border-[#0088cc] bg-white appearance-none cursor-pointer font-medium text-slate-700"
              >
                <option value="all">All Departments</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
              <Filter className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          </div>

          <button
            type="button"
            aria-label={isSearchOpen ? 'Close member search' : 'Open member search'}
            title={isSearchOpen ? 'Close search' : 'Search members'}
            onClick={() => {
              if (isSearchOpen) {
                setIsSearchOpen(false);
                setSearchTerm('');
              } else {
                setIsSearchOpen(true);
              }
            }}
            className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-[#0088cc] focus:outline-none focus:ring-2 focus:ring-[#0088cc]/20"
          >
            {isSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
          </button>

          {isSearchOpen && (
            <div className="relative min-w-[200px] flex-[1.5]">
              <input
                type="text"
                autoFocus
                placeholder="Search members by name, email, designation..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-10 px-3.5 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0088cc]/20 focus:border-[#0088cc] bg-white transition-all placeholder:text-slate-400"
              />
            </div>
          )}

          {/* Employee Role Filter */}
          <div className="relative min-w-[150px] flex-1">
              <select
                value={selectedEmployeeRole}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  setSelectedEmployeeRole(nextRole);
                }}
                className="w-full h-10 pl-3.5 pr-8 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0088cc]/20 focus:border-[#0088cc] bg-white appearance-none cursor-pointer font-medium text-slate-700"
              >
                <option value="all">All Roles</option>
                {employeeRoles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
              <Filter className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          </div>

          {/* System Role Filter */}
          <div className="relative min-w-[140px] flex-1">
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="w-full h-10 pl-3.5 pr-8 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0088cc]/20 focus:border-[#0088cc] bg-white appearance-none cursor-pointer font-medium text-slate-700"
              >
                {roles.map(role => (
                  <option key={role} value={role}>
                    {getRoleLabel(role)}
                  </option>
                ))}
              </select>
              <Filter className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          </div>

          {/* Status Filter */}
          <div className="relative min-w-[130px] flex-1">
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="w-full h-10 pl-3.5 pr-8 text-xs sm:text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0088cc]/20 focus:border-[#0088cc] bg-white appearance-none cursor-pointer font-medium text-slate-700"
              >
                {statuses.map(status => (
                  <option key={status} value={status}>
                    {status === 'all' ? 'All Status' : status.charAt(0).toUpperCase() + status.slice(1)}
                  </option>
                ))}
              </select>
              <Filter className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          </div>
        </div>

        {/* Clear Filters shortcut */}
        {(selectedDepartment !== 'all' || selectedEmployeeRole !== 'all' || selectedRole !== 'all' || selectedStatus !== 'all' || searchTerm) && (
          <div className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={() => {
                setSelectedDepartment('all');
                setSelectedEmployeeRole('all');
                setSelectedRole('all');
                setSelectedStatus('all');
                setSearchTerm('');
                setIsSearchOpen(false);
              }}
              className="text-xs text-indigo-600 hover:text-indigo-800 font-medium transition-colors"
            >
              Clear all filters
            </button>
          </div>
        )}
      </div>

        {/* Content */}
        {loading ? (
          <TableSkeleton rows={7} cols={5} />
        ) : error ? (
          <div className="border border-rose-200 bg-rose-50/80 rounded-xl px-4 py-3 text-rose-700 flex items-center gap-2.5 text-sm">
            <UserX className="w-4 h-4 text-rose-600 flex-shrink-0" />
            <span>{error}</span>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-2xl bg-white p-8 text-center shadow-xs">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <h3 className="text-sm font-semibold text-slate-900">No members found</h3>
            <p className="text-xs text-slate-500 mt-0.5">Try adjusting your search terms or filters</p>
          </div>
        ) : ( 
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredMembers.map((member) => {
              const statusStyle = getStatusStyle(member.status);
              const attendanceStatus = attendanceStatusMap[member.id] || 'No status';
              const attendanceStatusStyle = getAttendanceStatusStyle(attendanceStatus);
              const roleBadgeStyle = getRoleBadgeStyle(member.roleType);
              
              return (
                <div
                  key={member.id}
                  onClick={() => handleMemberClick(member)}
                  className="group relative bg-white border border-slate-200/80 hover:border-indigo-300 rounded-xl p-4 transition-all shadow-xs hover:shadow-md cursor-pointer flex flex-col justify-between"
                >
                  <button className="absolute top-2.5 right-2.5 p-1 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-slate-100 transition-opacity">
                    <MoreVertical className="w-3.5 h-3.5 text-slate-400" />
                  </button>

                  <div className="flex gap-3 items-start">
                    <div className="relative flex-shrink-0">
                      <EmployeeAvatar
                        employee={member}
                        className="h-11 w-11 rounded-xl border border-slate-200 shadow-xs"
                        alt={`${member.name} profile`}
                      />
                      <div className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full ${statusStyle.dot} ring-2 ring-white`}></div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <h3 className="text-sm font-bold text-slate-900 truncate max-w-[130px] sm:max-w-[150px]">
                          {member.name}
                        </h3>
                      </div>
                      
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Briefcase className="w-3 h-3 text-slate-400 flex-shrink-0" />
                        <span className="truncate">{member.designation}</span>
                      </div>
                      
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md border ${roleBadgeStyle}`}>
                          {getRoleIcon(member.roleType)}
                          {member.roleType === 'tl' ? 'Lead' : member.roleType === 'hr' ? 'HR' : 'Employee'}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md ${statusStyle.bg} ${statusStyle.text}`}>
                          {member.status}
                        </span>
                        <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-semibold rounded-md ${attendanceStatusStyle.bg} ${attendanceStatusStyle.text}`}>
                          {getPunctualityIcon(attendanceStatus)}
                          {attendanceStatus}
                        </span>
                      </div>
                    </div>

                    <div className="self-center p-1 text-slate-300 group-hover:text-indigo-600 transition-colors">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

      {/* Member Detail Modal - Compact */}
      {showDetailModal && selectedMember && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col border border-slate-200/80 rounded-xl overflow-hidden">
            
            <div className="sticky top-0 bg-white/95 backdrop-blur-xs border-b border-slate-200/80 px-4 py-3 flex items-center justify-between z-10">
              <div className="flex items-center gap-2.5 min-w-0">
                <EmployeeAvatar
                  employee={selectedMember}
                  className="h-8 w-8 rounded-full border border-slate-200"
                  alt={`${selectedMember.name} profile`}
                />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 truncate">{selectedMember.name}</h2>
                  <p className="text-[11px] text-slate-500 truncate">{selectedMember.designation}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowDetailModal(false);
                  setSelectedMember(null);
                  setMemberInsights({ projects: [], tasks: [], dailyUpdates: [] });
                }}
                className="p-1 hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="bg-indigo-50/40 p-2 text-center border border-indigo-300">
                  <div className="text-xs font-bold text-indigo-700 truncate">{selectedMember.employeeId}</div>
                  <div className="text-[9px] text-slate-400 font-medium mt-0.5">ID</div>
                </div>
                <div className="bg-amber-50/40 p-2 text-center border border-amber-300">
                  <div className="text-xs font-bold text-amber-700 uppercase truncate">{selectedMember.bloodGroup}</div>
                  <div className="text-[9px] text-slate-400 font-medium mt-0.5">Blood</div>
                </div>
                <div className="bg-rose-50/40 p-2 text-center border border-rose-300">
                  <div className="text-xs font-bold text-rose-700 capitalize truncate">{selectedMember.currentAction}</div>
                  <div className="text-[9px] text-slate-400 font-medium mt-0.5">Action</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5 pb-1 border-b border-slate-300">
                    <Smile className="w-3.5 h-3.5 text-indigo-500" />
                    Personal Info
                  </h3>
                  
                  <div className="space-y-1.5">
                    <div className="flex gap-2 p-2 bg-slate-50/60 border border-slate-200 items-center">
                      <Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-[9px] text-slate-400">Email</div>
                        <div className="text-xs font-medium text-slate-700 truncate">{selectedMember.email}</div>
                      </div>
                    </div>

                    <div className="flex gap-2 p-2 bg-slate-50/60 border border-slate-200 items-center">
                      <Phone className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <div className="flex-1">
                        <div className="text-[9px] text-slate-400">Mobile</div>
                        <div className="text-xs font-medium text-slate-700 truncate">{selectedMember.mobile}</div>
                      </div>
                    </div>

                    <div className="flex gap-2 p-2 bg-slate-50/60 border border-slate-200 items-center">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <div className="flex-1">
                        <div className="text-[9px] text-slate-400">DOB</div>
                        <div className="text-xs font-medium text-slate-700">{selectedMember.dob}</div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5 pb-1 border-b border-slate-300">
                    <Briefcase className="w-3.5 h-3.5 text-indigo-500" />
                    Work Details
                  </h3>
                  
                  <div className="space-y-1.5">
                    <div className="flex gap-2 p-2 bg-slate-50/60 border border-slate-200 items-center">
                      <Award className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <div className="flex-1">
                        <div className="text-[9px] text-slate-400">Role</div>
                        <div className="text-xs font-medium text-slate-700 truncate">{selectedMember.designation}</div>
                      </div>
                    </div>

                    <div className="flex gap-2 p-2 bg-slate-50/60 border border-slate-200 items-start">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <div className="text-[9px] text-slate-400">Address</div>
                        <div className="text-xs font-medium text-slate-700 leading-tight truncate">{selectedMember.currentAddress}</div>
                      </div>
                    </div>

                    <div className="flex gap-2 p-2 bg-slate-50/60 border border-slate-200 items-center">
                      <Activity className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <div className="flex-1 flex justify-between items-center">
                        <div>
                          <div className="text-[9px] text-slate-400">Joined</div>
                          <div className="text-xs font-medium text-slate-700">{selectedMember.joiningDate}</div>
                        </div>
                        <div className="flex gap-1">
                          <span className={`inline-flex items-center px-1.5 py-0.5 text-[9px] font-medium ${getStatusStyle(selectedMember.status).bg} ${getStatusStyle(selectedMember.status).text}`}>
                            {selectedMember.status}
                          </span>
                          <span className={`inline-flex items-center px-1.5 py-0.5 text-[9px] font-medium ${getAttendanceStatusStyle(attendanceStatusMap[selectedMember.id] || 'No status').bg} ${getAttendanceStatusStyle(attendanceStatusMap[selectedMember.id] || 'No status').text}`}>
                            {attendanceStatusMap[selectedMember.id] || 'No status'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {selectedMember.skills && selectedMember.skills.length > 0 && (
                <div className="pt-1">
                  <h3 className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5 mb-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                    Skills
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {selectedMember.skills.map((skill, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-medium border border-indigo-200"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-1">
                <div className="border border-slate-200 bg-slate-50/60 p-3">
                  <div className="flex items-center gap-1.5 mb-2">
                    <FolderOpen className="w-3.5 h-3.5 text-indigo-500" />
                    <h3 className="text-[11px] font-bold text-slate-800">Assigned Projects</h3>
                  </div>

                  {memberInsightsLoading ? (
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Loading projects...
                    </div>
                  ) : memberInsights.projects.length > 0 ? (
                    <ul className="space-y-2.5">
                      {memberInsights.projects.map((project, idx) => (
                        <li key={project?._id || project?.id || idx} className="text-[11px] text-slate-700 border border-slate-300 p-2 bg-white">
                          <div className="font-medium truncate mb-1.5">{project?.projectName || project?.name || 'Untitled Project'}</div>
                          <div className="text-[10px] text-slate-500 mb-1.5">{project?.status || 'In progress'} • Budget: {project?.projectBudget || 'N/A'}</div>
                          
                          {/* Team Leads */}
                          {project?.resolvedTeamLeads && project.resolvedTeamLeads.length > 0 && (
                            <div className="mb-1.5 pb-1.5 border-b border-slate-200">
                              <div className="text-[9px] font-semibold text-amber-700 mb-1">Team Leads:</div>
                              <div className="flex flex-wrap gap-1">
                                {project.resolvedTeamLeads.map((tl) => (
                                  <span key={tl?.id} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-amber-50 text-amber-700 text-[9px] font-medium border border-amber-200">
                                    <Star className="w-2.5 h-2.5" />
                                    {tl?.name || 'TL'}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          
                          {/* Employees */}
                          {project?.resolvedEmployees && project.resolvedEmployees.length > 0 && (
                            <div className="mb-1.5 pb-1.5 border-b border-slate-200">
                              <div className="text-[9px] font-semibold text-blue-700 mb-1">Employees:</div>
                              <div className="flex flex-wrap gap-1">
                                {project.resolvedEmployees.map((emp) => (
                                  <span key={emp?.id} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-blue-50 text-blue-700 text-[9px] font-medium border border-blue-200">
                                    <Building2 className="w-2.5 h-2.5" />
                                    {emp?.name || (emp?.email ? emp.email.split('@')[0] : 'Member')}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500">No assigned projects found.</p>
                  )}
                </div>

                <div className="border border-slate-200 bg-slate-50/60 p-3">
                  <div className="flex items-center gap-1.5 mb-2">
                    <FileText className="w-3.5 h-3.5 text-indigo-500" />
                    <h3 className="text-[11px] font-bold text-slate-800">Assigned Tasks</h3>
                  </div>

                  {memberInsightsLoading ? (
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Loading tasks...
                    </div>
                  ) : memberInsights.tasks.length > 0 ? (
                    <ul className="space-y-1.5">
                      {memberInsights.tasks.map((task, idx) => (
                        <li key={task?._id || task?.id || idx} className="text-[11px] text-slate-700">
                          <div className="font-medium truncate">{task?.taskTitle || task?.title || 'Untitled Task'}</div>
                          <div className="text-[10px] text-slate-500 capitalize">{(task?.status || 'pending').replace(/_/g, ' ')} • {getTaskProgress(task)}%</div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500">No assigned tasks found.</p>
                  )}
                </div>

                <div className="border border-slate-200 bg-slate-50/60 p-3">
                  <div className="flex items-center gap-1.5 mb-2">
                    <Activity className="w-3.5 h-3.5 text-indigo-500" />
                    <h3 className="text-[11px] font-bold text-slate-800">Daily Reports</h3>
                  </div>

                  {memberInsightsLoading ? (
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Loading reports...
                    </div>
                  ) : memberInsights.dailyUpdates.length > 0 ? (
                    <ul className="space-y-1.5">
                      {memberInsights.dailyUpdates.map((update, idx) => (
                        <li key={update?._id || update?.id || idx} className="text-[11px] text-slate-700">
                          <div className="font-medium truncate">{update?.taskTitle || 'Task update'}</div>
                          <div className="text-[10px] text-slate-500">{update?.updateText || update?.todaysWork || update?.workUpdate || update?.description || update?.message || 'No details provided'}</div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500">No daily reports found.</p>
                  )}
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  ); 
}