import React, { useEffect, useRef, useState } from "react";
import { LoadingScreen, PageSkeleton } from "../components/common/Loader.jsx";
import { EmployeeAvatar } from "../components/common/EmployeeAvatar.jsx";
import { useNavigate } from "react-router-dom";
import {
  Users,
  FolderKanban,
  Briefcase,
  Cake,
  Palmtree,
  SquareUser,
  CheckCircle2,
  AlertCircle,
  X,
  UserX,
  UserPlus,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Clock,
  ArrowUpRight,
  Calendar,
  Sparkles,
  RefreshCw,
  Building2,
  FileText,
  Search
} from "lucide-react";
import api from "../api/axios";
import { BASE_URL } from "../api/config";
import { getUserCompanyId } from "../utils/auth.js";
import { useConfirm } from "../components/common/ConfirmDialog";
import { showToast } from "../components/common/Toast";
import { useApp } from "../context/AppContext.jsx";
import {
  isFinanceOrExcludedUser,
  filterOutFinanceUsers,
  filterOutUnknownUsers,
  isUnknownEmployeeOrUser,
  isTeamLeadRole,
  resolveRoleName,
  isUserActive
} from "../utils/roleFilters";

export default function Dashboard() {
  const { confirmationDialog } = useConfirm();
  const { user, userRole } = useApp();
  const navigate = useNavigate();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [stats, setStats] = useState([
    {
      id: 1,
      name: "Total Employees",
      value: 0,
      icon: Users,
      badge: "Full-Time",
      accent: "indigo",
    },
    {
      id: 2,
      name: "Total Projects",
      value: 0,
      icon: FolderKanban,
      badge: "Active",
      accent: "amber",
    },
    {
      id: 3,
      name: "Total Team Leads",
      value: 0,
      icon: Briefcase,
      badge: "Management",
      accent: "purple",
    },
  ]);


  const [leaves, setLeaves] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [showAbsentModal, setShowAbsentModal] = useState(false);
  const [showPresentModal, setShowPresentModal] = useState(false);
  const [showTeamLeadsModal, setShowTeamLeadsModal] = useState(false);
  const [teamLeadRecords, setTeamLeadRecords] = useState([]);
  const [absentPage, setAbsentPage] = useState(1);
  const [absentSearch, setAbsentSearch] = useState("");
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState("");
  const [leaveRemark, setLeaveRemark] = useState("");
  const [upcomingHolidays, setUpcomingHolidays] = useState([]);
  const [birthdays, setBirthdays] = useState([]);
  const [absentRecords, setAbsentRecords] = useState([]);
  const [presentRecords, setPresentRecords] = useState([]);
  const [dashboardCounts, setDashboardCounts] = useState({
    employeeCount: null,
    projectCount: null,
    teamLeadCount: null,
  });
  const [moduleStates, setModuleStates] = useState({
    employees: "loading",
    projects: "loading",
    teamLeads: "loading",
    leaves: "loading",
    holidays: "loading",
    attendance: "loading",
  });
  const [moduleErrors, setModuleErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const absentCardRef = useRef(null);
  const [absentPosition, setAbsentPosition] = useState(null);

  useEffect(() => {
    if (!showTeamLeadsModal) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [showTeamLeadsModal]);

  const isAutoAbsentTimeReached = () => {
    const now = new Date();
    return now.getHours() > 10 || (now.getHours() === 10 && now.getMinutes() >= 30);
  };

  const renderPresentEmployeeCard = (record, index) => {
    const displayName = record.employee?.name || record.employeeName || record.user?.name || record.name || "N/A";
    const role = record.employee?.role || record.role || record.user?.role || record.employee?.designation?.name || "Team Member";

    return (
      <div
        key={record._id || record.id || index}
        className="bg-slate-50/80 hover:bg-white border border-slate-200/70 hover:border-[#068DCB]/40 rounded-xl p-3 flex flex-col items-center justify-center text-center w-full min-w-0 transition-all hover:-translate-y-0.5 hover:shadow-sm"
      >
        <EmployeeAvatar
          employee={record.employee || record.user || record}
          alt={`${displayName} profile`}
          className="h-10 w-10 shadow-xs"
        />
        <p className="mt-2 text-xs font-bold text-slate-900 truncate w-full" title={displayName}>
          {displayName}
        </p>
        <p className="text-[10px] text-slate-500 font-medium mt-0.5 truncate w-full">
          {role}
        </p>
        <span className="mt-1.5 inline-flex items-center gap-1 text-[9px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60">
          <span className="w-1 h-1 rounded-full bg-emerald-500" />
          Present
        </span>
      </div>
    );
  };

  const runModule = async (module, request) => {
    setModuleStates((previous) => ({ ...previous, [module]: "loading" }));
    setModuleErrors((previous) => {
      const next = { ...previous };
      delete next[module];
      return next;
    });

    try {
      await request();
      setModuleStates((previous) => ({ ...previous, [module]: "success" }));
      return true;
    } catch (error) {
      console.error(`Dashboard ${module} request failed:`, error);
      setModuleStates((previous) => ({ ...previous, [module]: "error" }));
      setModuleErrors((previous) => ({
        ...previous,
        [module]: error?.response?.data?.message || error?.message || "Request failed",
      }));
      return false;
    }
  };

  const dashboardRequests = [
    ["employees", () => fetchUsers()],
    ["projects", () => fetchProjects()],
    ["teamLeads", () => fetchTeamLeads()],
    ["leaves", () => fetchLeaves()],
    ["holidays", () => fetchHolidays()],
    ["attendance", () => fetchAbsentAttendance()],
  ];

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      setLoading(true);
      try {
        await Promise.all(
          dashboardRequests.map(([module, request]) => runModule(module, request))
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all(
        dashboardRequests.map(([module, request]) => runModule(module, request))
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  const retryDashboardModule = (module) => {
    const request = dashboardRequests.find(([name]) => name === module)?.[1];
    if (request) runModule(module, request);
  };

  const extractDashboardList = (payload, keys) => {
    if (payload?.success === false) {
      throw new Error(payload.message || "The server returned an unsuccessful response");
    }

    const pending = [payload];
    const visited = new Set();
    let emptyList = null;
    while (pending.length) {
      const current = pending.shift();
      if (Array.isArray(current)) {
        if (current.length) return current;
        emptyList = current;
        continue;
      }
      if (!current || typeof current !== "object" || visited.has(current)) continue;
      visited.add(current);
      keys.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(current, key)) pending.push(current[key]);
      });
    }

    if (emptyList) return emptyList;
    throw new Error("The server response did not contain a list");
  };

  const formatShortDate = (val) => {
    if (!val) return "-";
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val).slice(0, 10);
    return d.toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
  };

  useEffect(() => {
    const handleFocus = () => {
      runModule("attendance", fetchAbsentAttendance);
      runModule("leaves", fetchLeaves);
      runModule("employees", fetchUsers);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        handleFocus();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("attendance_updated", handleFocus);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("attendance_updated", handleFocus);
    };
  }, []);

  useEffect(() => {
    setStats([
      {
        id: 1,
        name: "Total Employees",
        value: dashboardCounts.employeeCount,
        icon: Users,
        badge: "Full-Time",
        accent: "indigo",
      },
      {
        id: 2,
        name: "Total Projects",
        value: dashboardCounts.projectCount,
        icon: FolderKanban,
        badge: "Active",
        accent: "amber",
      },
      {
        id: 3,
        name: "Total Team Leads",
        value: dashboardCounts.teamLeadCount,
        icon: Briefcase,
        badge: "Management",
        accent: "purple",
      },
    ]);
  }, [dashboardCounts.employeeCount, dashboardCounts.projectCount, dashboardCounts.teamLeadCount]);

  async function fetchUsers() {
    const [employeeResult, usersResult] = await Promise.allSettled([
      api.get("/api/employee/list", { timeout: 15000, ttl: 0 }),
      api.get("/api/users/all", { timeout: 15000, ttl: 0 }),
    ]);

    if (employeeResult.status === "rejected" && usersResult.status === "rejected") {
      throw employeeResult.reason;
    }

    const employees = employeeResult.status === "fulfilled"
      ? extractDashboardList(employeeResult.value.data, [
        "employees",
        "employeesList",
        "employeeList",
        "data",
      ])
      : [];
    const users = usersResult.status === "fulfilled"
      ? extractDashboardList(usersResult.value.data, ["users", "employees", "data"])
      : [];

    const filteredEmployees = filterOutUnknownUsers(filterOutFinanceUsers(employees))
      .filter(isUserActive);
    const filteredUsers = filterOutUnknownUsers(filterOutFinanceUsers(users))
      .filter(isUserActive);
    const identities = new Set();
    const allEmployees = [...filteredEmployees, ...filteredUsers].filter((person) => {
      const email = String(person?.email || person?.userID?.email || person?.userId?.email || "")
        .trim()
        .toLowerCase();
      const employeeRecordId = String(person?.employeeRecordId || person?.employee?._id || "").trim().toLowerCase();
      const employeeId = String(person?.employeeID || person?.employeeId || person?.employeeCode || "").trim().toLowerCase();
      const userId = String(person?._id || person?.id || "").trim().toLowerCase();
      const personIdentities = [
        ...(employeeRecordId ? [`employee:${employeeRecordId}`] : []),
        ...(employeeId ? [`code:${employeeId}`] : []),
        ...(userId ? [`user:${userId}`] : []),
        ...(email ? [`email:${email}`] : []),
      ];
      if (personIdentities.some((identity) => identities.has(identity))) return false;
      personIdentities.forEach((identity) => identities.add(identity));
      return true;
    });

    const formattedBirthdays = allEmployees
      .map((user) => ({
        id: user._id || user.id,
        name: user.name || user.fullName || "N/A",
        role: user.role || "N/A",
        dob: user.dob || user.dateOfBirth || user.birthDate || user.birthday || null,
      }))
      .filter((user) => user.dob && isBirthdayInCurrentMonth(user.dob))
      .sort((a, b) => {
        const aDate = parseBirthdayDate(a.dob);
        const bDate = parseBirthdayDate(b.dob);

        if (!aDate || !bDate) return 0;
        return aDate.getMonth() - bDate.getMonth() || aDate.getDate() - bDate.getDate();
      });

    setBirthdays(formattedBirthdays);
    setDashboardCounts((prev) => ({
      ...prev,
      employeeCount: allEmployees.length,
    }));
  }

  async function fetchTeamLeads() {
    const companyId = getUserCompanyId(user);
    if (!companyId) {
      throw new Error("Your company could not be resolved from the signed-in session.");
    }

    const [usersResult, employeesResult, rolesResult] = await Promise.allSettled([
      api.get("/api/users/all", { timeout: 15000, ttl: 0 }),
      api.get("/api/employee/list", { timeout: 15000, ttl: 0 }),
      api.get("/api/role", { params: { companyId }, timeout: 15000, ttl: 0 }),
    ]);
    if (usersResult.status === "rejected" && employeesResult.status === "rejected") {
      throw usersResult.reason;
    }
    const userList = usersResult.status === "fulfilled"
      ? extractDashboardList(usersResult.value.data, ["users", "employees", "data"])
      : [];
    const employeeList = employeesResult.status === "fulfilled"
      ? extractDashboardList(employeesResult.value.data, [
        "employees",
        "employeesList",
        "employeeList",
        "data",
      ])
      : [];
    const roleList = rolesResult.status === "fulfilled"
      ? extractDashboardList(rolesResult.value.data, ["roles", "data"])
      : [];
    const roleNamesById = new Map(
      roleList.map((role) => [
        String(role?._id || role?.id || role?.role_id || role?.roleID || "").toLowerCase(),
        String(role?.roleName || role?.name || role?.title || role?.displayName || "").trim(),
      ]).filter(([id, name]) => id && name)
    );

    const normalizeId = (value) => String(value?._id || value?.id || value?.userId || value?.userID || value || '').trim().toLowerCase();
    const findEmployee = (user) => {
      const userIds = [user?._id, user?.id, user?.userId, user?.userID, user?.employeeID, user?.employeeId]
        .map(normalizeId)
        .filter(Boolean);
      const userEmail = String(user?.email || '').trim().toLowerCase();

      return employeeList.find((employee) => {
        const employeeIds = [
          employee?._id,
          employee?.id,
          employee?.userID,
          employee?.userId,
          employee?.employeeID,
          employee?.employeeId,
        ].map(normalizeId).filter(Boolean);
        const employeeEmail = String(employee?.email || employee?.userID?.email || employee?.userId?.email || '')
          .trim()
          .toLowerCase();
        return userIds.some((id) => employeeIds.includes(id)) ||
          Boolean(userEmail && employeeEmail && userEmail === employeeEmail);
      });
    };

    const teamLeadsFromUsers = [...userList, ...employeeList]
      .filter((user) => {
        if (!isUserActive(user)) return false;
        const employee = findEmployee(user);
        const member = { ...employee, ...user };
        const roleName = resolveRoleName(member, roleNamesById);
        const name = member.name || member.fullName ||
          [member.firstName, member.lastName].filter(Boolean).join(" ").trim();
        return isTeamLeadRole({ ...member, role: roleName || member.role }, employee) &&
          !isFinanceOrExcludedUser(member) &&
          !isUnknownEmployeeOrUser({ ...member, name });
      });
    const teamLeadEntries = teamLeadsFromUsers.map((teamLead) => {
      const employee = findEmployee(teamLead);
      const member = { ...employee, ...teamLead };
      const email = String(member.email || "").trim().toLowerCase();
      const id = email || normalizeId(
        teamLead._id || teamLead.id || teamLead.employeeID || teamLead.employeeId
      );
      const name = member.name || member.fullName ||
        [member.firstName, member.lastName].filter(Boolean).join(" ").trim();
      return [id, { ...member, id, name }];
    }).filter(([id]) => Boolean(id));
    const teamLeadList = Array.from(new Map(teamLeadEntries).values());

    setTeamLeadRecords(teamLeadList);
    setDashboardCounts((prev) => ({
      ...prev,
      teamLeadCount: teamLeadList.length,
    }));
  }

  async function fetchProjects() {
    const response = await api.get("/api/projectManage/project/all", { timeout: 15000, ttl: 0 });
    const projectList = extractDashboardList(response.data, ["projects", "data"]);
    const activeProjectCount = projectList.filter((project) => {
      const status = String(project?.status || "").toLowerCase().trim().replace(/[- ]/g, "_");
      return ["in_progress", "testing", "review", "active"].includes(status);
    }).length;

    setDashboardCounts((prev) => ({
      ...prev,
      projectCount: activeProjectCount,
    }));
  }

  async function fetchLeaves() {
    const response = await api.get("/api/leave/all", { timeout: 15000, ttl: 0 });
    const leaveArray = extractDashboardList(response.data, ["leaves", "data"]);

    const validLeaves = leaveArray.filter((leave) => {
      if (!leave || isUnknownEmployeeOrUser(leave)) return false;
      if (isFinanceOrExcludedUser(leave)) return false;
      if (leave.employeeId && (isFinanceOrExcludedUser(leave.employeeId) || isUnknownEmployeeOrUser(leave.employeeId))) return false;
      return true;
    });
    setLeaves(validLeaves);
  }
  async function fetchHolidays() {
    const response = await api.get("/api/holiday/current-month", { timeout: 15000, ttl: 0 });
    const holidays = extractDashboardList(response.data, [
      "holidays",
      "holiday",
      "currentMonthHolidays",
      "result",
      "data",
    ]);

    const formatted = holidays
      .filter((holiday) => {
        const targetDate = holiday.holidayDate || holiday.date;
        return isHolidayUpcomingInCurrentMonth(targetDate);
      })
      .map((holiday) => {
        const targetDate = holiday.holidayDate || holiday.date;
        return {
          id: holiday._id || holiday.id,
          name: holiday.holidayName || holiday.name || "Holiday",
          date: formatHolidayDate(targetDate),
          rawDate: targetDate,
          day: holiday.day || null,
          image: holiday.imagePhotographer || null,
          photographer: holiday.imagePhotographer || null,
          photographerUrl: holiday.imagePhotographerUrl || null,
          unsplashUrl: holiday.imageUnsplashUrl || null,
          isDefault: holiday.isDefault || false,
        };
      })
      .sort((a, b) => {
        const aDate = parseBirthdayDate(a.rawDate || a.date);
        const bDate = parseBirthdayDate(b.rawDate || b.date);
        if (!aDate || !bDate) return 0;
        return aDate.getDate() - bDate.getDate();
      });

    setUpcomingHolidays(formatted);
  }

  const getLocalDateKey = (dateValue) => {
    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(parsedDate);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}-${values.month}-${values.day}`;
  };

  const normalizeAttendanceRecords = (payload) => {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];

    const nestedCandidates = [
      payload.data,
      payload.records,
      payload.result,
      payload.attendance,
      payload.absent,
      payload.notCheckedIn,
      payload.notCheckedInList,
      payload.users,
      payload.employees,
      payload.data?.data,
      payload.data?.records,
      payload.data?.users,
      payload.data?.employees,
    ];

    for (const candidate of nestedCandidates) {
      if (Array.isArray(candidate)) return candidate;
    }

    return [];
  };

  const getAttendanceStatus = (record) => {
    const rawStatus =
      record?.status ||
      record?.attendanceStatus ||
      record?.currentStatus ||
      record?.state ||
      record?.attendance?.status ||
      "";
    const status = String(rawStatus).trim().toLowerCase();

    if (["present", "on time", "approved"].includes(status)) return "present";
    if (record?.checkInTime || record?.checkinTime || record?.punchIn || record?.approvedCheckInTime) {
      return "present";
    }
    return status;
  };

  const getAttendanceDate = (record) =>
    record?.date ||
    record?.attendanceDate ||
    record?.attendance?.date ||
    record?.createdAt ||
    record?.checkInTime ||
    record?.checkinTime ||
    record?.updatedAt;

  async function fetchAbsentAttendance() {
    const [absentResult, attendanceResult] = await Promise.allSettled([
      api.get("/api/attendance/absent/all", { timeout: 15000, ttl: 0 }),
      api.get("/api/attendance/admin/all", { timeout: 15000, ttl: 0 }),
    ]);

    if (attendanceResult.status === "rejected") throw attendanceResult.reason;

    const attendanceList = extractDashboardList(attendanceResult.value.data, [
      "attendance",
      "records",
      "users",
      "employees",
      "data",
    ]);
    const todayKey = getLocalDateKey(new Date());
    const eligibleRecord = (record) =>
      record &&
      !isFinanceOrExcludedUser(record) &&
      !isUnknownEmployeeOrUser(record) &&
      !(record.user && (isFinanceOrExcludedUser(record.user) || isUnknownEmployeeOrUser(record.user))) &&
      !(record.employee && (isFinanceOrExcludedUser(record.employee) || isUnknownEmployeeOrUser(record.employee))) &&
      !(record.userId && (isFinanceOrExcludedUser(record.userId) || isUnknownEmployeeOrUser(record.userId)));
    const isToday = (record) => getLocalDateKey(getAttendanceDate(record)) === todayKey;
    const todayPresent = attendanceList.filter((record) =>
      eligibleRecord(record) && isToday(record) && getAttendanceStatus(record) === "present"
    );

    const absentList = absentResult.status === "fulfilled"
      ? extractDashboardList(absentResult.value.data, ["attendance", "records", "absent", "data"])
      : attendanceList;
    const normalizedAbsent = absentList
      .filter((record) =>
        eligibleRecord(record) && isToday(record) && getAttendanceStatus(record) === "absent"
      )
      .map((record, index) => ({
        ...record,
        _id: record._id || record.id || `absent-${index}`,
        employeeName: record.employeeName || record.name || record.user?.name || record.employee?.name || "N/A",
        role: record.role || record.user?.role || record.employee?.role || "N/A",
      }));

    setAbsentRecords(normalizedAbsent);
    setPresentRecords(todayPresent);
  }

  const openAbsentDetails = () => {
    setAbsentSearch("");
    setAbsentPage(1);
    setShowAbsentModal(true);
  };

  const openTeamLeads = () => {
    setShowTeamLeadsModal(true);
  };

  const handleLeaveStatusClick = (leaveId, status) => {
    setSelectedLeave(leaveId);
    setSelectedStatus(status);
    setLeaveRemark("");
    setShowModal(true);
  };

  const updateLeaveStatus = async (leaveId, status, remark = "") => {
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(`${BASE_URL}/api/leave/admin/approve`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ leaveId, status, remark, description: remark }),
      });
      const data = await response.json();
      if (data.success) fetchLeaves();
    } catch (error) {
      console.error(error);
    }
  };

  const confirmAction = async () => {
    if (!leaveRemark || !leaveRemark.trim()) {
      showToast("Please enter a description / remark.", "error");
      return;
    }
    await updateLeaveStatus(selectedLeave, selectedStatus, leaveRemark);
    setShowModal(false);
    setLeaveRemark("");
  };



  const formatHolidayDate = (dateValue) => {
    if (!dateValue) return "";
    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) return dateValue;
    return parsedDate.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  };

  const parseBirthdayDate = (dateValue) => {
    if (!dateValue) return null;

    if (dateValue instanceof Date && !Number.isNaN(dateValue.getTime())) {
      return dateValue;
    }

    const value = String(dateValue).trim();
    if (!value) return null;

    const isoMatch = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
      const [, year, month, day] = isoMatch;
      const parsedDate = new Date(Number(year), Number(month) - 1, Number(day));
      if (!Number.isNaN(parsedDate.getTime())) return parsedDate;
    }

    const ddmmyyyyMatch = value.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (ddmmyyyyMatch) {
      const [, day, month, year] = ddmmyyyyMatch;
      const parsedDate = new Date(Number(year), Number(month) - 1, Number(day));
      if (!Number.isNaN(parsedDate.getTime())) return parsedDate;
    }

    const parsedDate = new Date(value);
    if (!Number.isNaN(parsedDate.getTime())) return parsedDate;

    return null;
  };

  const formatBirthdayDate = (dateValue) => {
    const parsedDate = parseBirthdayDate(dateValue);
    if (!parsedDate) return "";
    return parsedDate.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  };

  const isBirthdayInCurrentMonth = (dateValue) => {
    const parsedDate = parseBirthdayDate(dateValue);
    if (!parsedDate) return false;

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    if (parsedDate.getMonth() !== currentMonth) return false;

    const birthdayThisYear = new Date(currentYear, parsedDate.getMonth(), parsedDate.getDate());
    const today = new Date(currentYear, currentMonth, now.getDate());

    return birthdayThisYear.getTime() >= today.getTime();
  };

  const isHolidayUpcomingInCurrentMonth = (dateValue) => {
    const parsedDate = parseBirthdayDate(dateValue);
    if (!parsedDate) return false;

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    if (parsedDate.getMonth() !== currentMonth || parsedDate.getFullYear() !== currentYear) {
      return false;
    }

    const holidayDate = new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate());
    const today = new Date(currentYear, currentMonth, now.getDate());

    return holidayDate.getTime() >= today.getTime();
  };

  const metricValue = (module, value) => {
    if (moduleStates[module] === "loading" && value === null) return "…";
    if (moduleStates[module] === "error" && value === null) return "—";
    return value ?? "—";
  };

  const getAccentStyles = (accent) => {
    switch (accent) {
      case "amber":
        return {
          iconBg: "bg-amber-50 text-amber-600 border border-amber-200/60",
          badgeBg: "bg-amber-50 text-amber-700 border border-amber-200/60",
        };
      case "purple":
        return {
          iconBg: "bg-purple-50 text-purple-600 border border-purple-200/60",
          badgeBg: "bg-purple-50 text-purple-700 border border-purple-200/60",
        };
      default:
        return {
          iconBg: "bg-indigo-50 text-indigo-600 border border-indigo-200/60",
          badgeBg: "bg-indigo-50 text-indigo-700 border border-indigo-200/60",
        };
    }
  };



  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 sm:space-y-4.5 font-poppins">
      {loading ? (
        <PageSkeleton />
      ) : (
        <>
          {confirmationDialog}
          {Object.keys(moduleErrors).length > 0 && (
            <section
              aria-live="polite"
              className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              <p className="font-semibold">Some dashboard information could not be loaded.</p>
              <div className="mt-2 flex flex-wrap gap-3">
                {Object.entries(moduleErrors).map(([module, message]) => (
                  <div key={module} className="flex items-center gap-2">
                    <span>{module}: {message}</span>
                    <button
                      type="button"
                      onClick={() => retryDashboardModule(module)}
                      className="font-semibold underline underline-offset-2"
                    >
                      Retry
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
          {/* Executive Portal Header Banner */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#034665] via-[#045d86] to-[#068DCB] p-5 sm:p-6 text-white shadow-lg">
            <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-white/10 blur-2xl pointer-events-none" />
            <div className="absolute -bottom-10 -left-10 w-40 h-40 rounded-full bg-cyan-400/15 blur-2xl pointer-events-none" />

            <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 backdrop-blur-md text-white border border-white/20 tracking-wide uppercase">
                    {/* <Sparkles className="w-3 h-3 text-amber-300" /> */}
                    {userRole === 'hr' ? 'HR Management Portal' : 'Executive Administration'}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  Welcome back, {user?.name || (userRole === 'hr' ? 'HR Director' : 'Administrator')}
                </h1>
              </div>

              <div className="flex flex-col items-start md:items-end gap-1.5 self-start md:self-center shrink-0">
                <span className="text-[11px] text-white/75">
                  {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleManualRefresh}
                    disabled={isRefreshing}
                    aria-label={isRefreshing ? 'Refreshing dashboard data' : 'Refresh dashboard data'}
                    className="inline-flex items-center justify-center p-2.5 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-xs font-semibold text-white border border-white/25 backdrop-blur-md transition-all cursor-pointer shadow-xs disabled:opacity-50"
                    title="Refresh Live Dashboard Data"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/attendance/employees')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#034665] hover:bg-cyan-50 active:scale-95 text-xs font-bold transition-all cursor-pointer shadow-md"
                  >
                    <Users className="w-3.5 h-3.5 text-[#034665]" />
                    <span>Employees</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Top 4 Modern Enterprise KPI Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 font-poppins">
            {/* Total Employees */}
            <div
              onClick={() => navigate('/attendance/employees')}
              className="group relative bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer hover:-translate-y-0.5 overflow-hidden"
            >
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#034665] to-[#068DCB] opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Total Employees
                  </p>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1 tracking-tight">
                    {metricValue("employees", dashboardCounts.employeeCount)}
                  </h3>
                </div>
                <div className="w-11 h-11 rounded-xl bg-[#edf4f8] text-[#034665] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                  <Users className="w-5 h-5 text-[#034665]" />
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-[#068DCB]">
                <span>View directory</span>
                <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </div>
            </div>

            {/* Total Projects */}
            <div
              onClick={() => navigate('/projects')}
              className="group relative bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer hover:-translate-y-0.5 overflow-hidden"
            >
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#068DCB] to-cyan-400 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Active Projects
                  </p>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1 tracking-tight">
                    {metricValue("projects", dashboardCounts.projectCount)}
                  </h3>
                </div>
                <div className="w-11 h-11 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                  <FolderKanban className="w-5 h-5 text-cyan-600" />
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-[#068DCB]">
                <span>Manage projects</span>
                <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </div>
            </div>

            {/* Total Team Leads */}
            <div
              onClick={openTeamLeads}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  openTeamLeads();
                }
              }}
              className="group relative bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer hover:-translate-y-0.5 overflow-hidden"
            >
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 to-purple-500 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Team Leaders
                  </p>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1 tracking-tight">
                    {metricValue("teamLeads", dashboardCounts.teamLeadCount)}
                  </h3>
                </div>
                <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                  <Building2 className="w-5 h-5 text-indigo-600" />
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-indigo-600">
                <span>View team leads</span>
                <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </div>
            </div>

            {/* Absent Today */}
            <div
              ref={absentCardRef}
              onClick={openAbsentDetails}
              className="group relative bg-white rounded-2xl border border-rose-200/70 p-4 sm:p-5 shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer hover:-translate-y-0.5 overflow-hidden"
            >
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-500 to-amber-500 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Absent Today
                  </p>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-rose-600 mt-1 tracking-tight">
                    {moduleStates.attendance === "loading" && absentRecords.length === 0
                      ? "…"
                      : moduleStates.attendance === "error" && absentRecords.length === 0
                        ? "—"
                        : absentRecords.length}
                  </h3>
                </div>
                <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-xs">
                  <UserX className="w-5 h-5 text-rose-600" />
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-rose-600">
                <span>View absentees</span>
                <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </div>
            </div>
          </div>

          {/* Present Today Live Workforce Ribbon */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 font-poppins">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#edf4f8] flex items-center justify-center text-[#034665] shrink-0">
                  <SquareUser className="w-5 h-5 text-[#034665]" />
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setShowPresentModal(true)}
                    aria-haspopup="dialog"
                    className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2 hover:text-[#068DCB] transition-colors"
                  >
                    Present Today
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-center">
                <span
                  className="text-white text-xs font-bold px-3 py-1 rounded-lg shadow-xs font-poppins"
                  style={{ background: "linear-gradient(95.91deg, #034665 12.65%, #068DCB 77.27%)" }}
                >
                  {moduleStates.attendance === "loading" && presentRecords.length === 0
                    ? "Loading"
                    : moduleStates.attendance === "error" && presentRecords.length === 0
                      ? "Unavailable"
                      : `${presentRecords.length} Active`}
                </span>
              </div>
            </div>

            <div className="pb-1">
              {moduleStates.attendance === "loading" && presentRecords.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400 font-poppins bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                  Loading today&apos;s attendance…
                </div>
              ) : moduleStates.attendance === "error" ? (
                <div className="text-center py-8 text-xs text-rose-600 font-poppins bg-rose-50/50 rounded-xl border border-dashed border-rose-200">
                  Attendance could not be loaded. Use Retry above.
                </div>
              ) : presentRecords.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400 font-poppins bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                  No present records logged today yet.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 pt-0.5">
                  {presentRecords.slice(0, 8).map(renderPresentEmployeeCard)}
                </div>
              )}
            </div>
          </div>

          {/* Corporate Events & Celebrations (Holidays & Birthdays) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4 font-poppins">
            {/* Holidays Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
                    <Palmtree className="w-5 h-5 text-emerald-600" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">Upcoming Holidays</h2>
                    <p className="text-[11px] text-slate-500">Official company recognized days off</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2.5 py-1 rounded-lg">
                  {moduleStates.holidays === "loading" && upcomingHolidays.length === 0
                    ? "Loading…"
                    : moduleStates.holidays === "error"
                      ? "Unavailable"
                      : `${upcomingHolidays.length} Upcoming`}
                </span>
              </div>

              <div>
                {moduleStates.holidays === "loading" && upcomingHolidays.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-400 font-poppins bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    Loading upcoming holidays…
                  </div>
                ) : moduleStates.holidays === "error" ? (
                  <div className="text-center py-6 text-xs text-rose-600 font-poppins bg-rose-50/50 rounded-xl border border-dashed border-rose-200">
                    Holidays could not be loaded. Use Retry above.
                  </div>
                ) : upcomingHolidays.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-400 font-poppins bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    No upcoming holidays scheduled this month.
                  </div>
                ) : (
                  <div className="flex items-start gap-4 overflow-x-auto pb-1 pt-1 custom-scrollbar">
                    {upcomingHolidays.map((holiday) => {
                      const parsedDate = parseBirthdayDate(holiday.rawDate || holiday.date);
                      const day = parsedDate ? parsedDate.getDate() : ((holiday.date || "").trim().split(" ")[0] || "14");
                      const month = parsedDate
                        ? parsedDate.toLocaleDateString("en-US", { month: "short" }).toUpperCase()
                        : (((holiday.date || "").trim().split(" ").slice(1).join(" ") || "JAN").substring(0, 3).toUpperCase());
                      const dayName = holiday.day || (parsedDate ? parsedDate.toLocaleDateString("en-US", { weekday: "long" }) : "Saturday");

                      return (
                        <div
                          key={holiday.id}
                          className="flex flex-col items-center text-center shrink-0 w-24 p-2 rounded-xl hover:bg-slate-50 transition-colors"
                        >
                          <div
                            className="w-11 h-11 rounded-full text-white flex flex-col items-center justify-center shadow-xs shrink-0"
                            style={{ background: "linear-gradient(180deg, #034665 0%, #068DCB 100%)" }}
                          >
                            <span className="text-xs sm:text-[13px] font-bold leading-tight font-poppins">
                              {day}
                            </span>
                            <span className="text-[7px] sm:text-[8px] font-bold uppercase tracking-wider leading-none mt-0.5 font-poppins">
                              {month}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-[#034665] mt-1.5 font-poppins">
                            {dayName}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-800 truncate w-full mt-0.5 font-poppins" title={holiday.name}>
                            {holiday.name}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Birthdays Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
                    <Cake className="w-5 h-5 text-amber-600" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">Upcoming Birthdays</h2>
                    <p className="text-[11px] text-slate-500">Employee celebrations this month</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/70 px-2.5 py-1 rounded-lg">
                  {moduleStates.employees === "loading" && birthdays.length === 0
                    ? "Loading…"
                    : moduleStates.employees === "error"
                      ? "Unavailable"
                      : `${birthdays.length} This Month`}
                </span>
              </div>

              <div>
                {moduleStates.employees === "loading" && birthdays.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-400 font-poppins bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    Loading birthdays…
                  </div>
                ) : moduleStates.employees === "error" ? (
                  <div className="text-center py-6 text-xs text-rose-600 font-poppins bg-rose-50/50 rounded-xl border border-dashed border-rose-200">
                    Birthday information could not be loaded. Use Retry above.
                  </div>
                ) : birthdays.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-400 font-poppins bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    No birthdays scheduled this month.
                  </div>
                ) : (
                  <div className="flex items-start gap-4 overflow-x-auto pb-1 pt-1 custom-scrollbar">
                    {birthdays.map((person) => {
                      const bDate = person.dob ? parseBirthdayDate(person.dob) : null;
                      const day = bDate ? bDate.getDate() : "14";
                      const month = bDate ? bDate.toLocaleDateString("en-US", { month: "short" }).toUpperCase() : "JAN";
                      const currentYear = new Date().getFullYear();
                      const thisYearBday = bDate ? new Date(currentYear, bDate.getMonth(), bDate.getDate()) : null;
                      const dayName = thisYearBday ? thisYearBday.toLocaleDateString("en-US", { weekday: "long" }) : "Saturday";

                      return (
                        <div
                          key={person.id}
                          className="flex flex-col items-center text-center shrink-0 w-24 p-2 rounded-xl hover:bg-slate-50 transition-colors"
                        >
                          <div
                            className="w-11 h-11 rounded-full text-white flex flex-col items-center justify-center shadow-xs shrink-0"
                            style={{ background: "linear-gradient(180deg, #034665 0%, #068DCB 100%)" }}
                          >
                            <span className="text-xs sm:text-[13px] font-bold leading-tight font-poppins">
                              {day}
                            </span>
                            <span className="text-[7px] sm:text-[8px] font-bold uppercase tracking-wider leading-none mt-0.5 font-poppins">
                              {month}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-[#034665] mt-1.5 font-poppins">
                            {dayName}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-800 truncate w-full mt-0.5 font-poppins" title={person.name}>
                            {person.name}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>



          {showPresentModal && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-poppins"
              onClick={() => setShowPresentModal(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="present-today-title"
                onClick={(event) => event.stopPropagation()}
                className="w-full max-w-4xl max-h-[85vh] bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden font-poppins animate-scale-in flex flex-col"
              >
                <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 shrink-0">
                  <div className="flex items-center gap-2.5 text-[#034665]">
                    <SquareUser className="h-5 w-5 text-[#034665]" strokeWidth={2} />
                    <div>
                      <h3 id="present-today-title" className="text-base sm:text-lg font-bold text-[#034665]">
                        Present Today
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {moduleStates.attendance === "loading" && presentRecords.length === 0
                          ? "Loading attendance…"
                          : moduleStates.attendance === "error" && presentRecords.length === 0
                            ? "Attendance unavailable"
                            : `${presentRecords.length} employees present`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPresentModal(false)}
                    className="text-[#034665] hover:text-slate-600 p-1 rounded-lg transition-colors cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" strokeWidth={2} />
                  </button>
                </div>
                <div className="p-4 sm:p-5 overflow-y-auto">
                  {moduleStates.attendance === "loading" && presentRecords.length === 0 ? (
                    <div className="text-center py-8 text-xs text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                      Loading today&apos;s attendance…
                    </div>
                  ) : moduleStates.attendance === "error" && presentRecords.length === 0 ? (
                    <div className="text-center py-8 text-xs text-rose-600 bg-rose-50/50 rounded-xl border border-dashed border-rose-200">
                      Attendance could not be loaded.
                    </div>
                  ) : presentRecords.length === 0 ? (
                    <div className="text-center py-8 text-xs text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                      No present records logged today yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {presentRecords.map(renderPresentEmployeeCard)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {showTeamLeadsModal && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-poppins"
              onClick={() => setShowTeamLeadsModal(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="team-leads-title"
                onClick={(event) => event.stopPropagation()}
                className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden font-poppins animate-scale-in"
              >
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div className="flex items-center gap-2.5 text-[#034665]">
                    <Building2 className="h-5 w-5" />
                    <h3 id="team-leads-title" className="text-base font-bold">Team Leaders</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTeamLeadsModal(false)}
                    className="text-[#034665] hover:text-slate-600 p-1 rounded-lg transition-colors cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="p-4 sm:p-5">
                  <p className="mb-3 text-xs text-slate-500">
                    {metricValue("teamLeads", dashboardCounts.teamLeadCount)} team leaders in your organization
                  </p>
                  {moduleStates.teamLeads === "loading" && teamLeadRecords.length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      Loading team leaders…
                    </div>
                  ) : moduleStates.teamLeads === "error" && teamLeadRecords.length === 0 ? (
                    <div className="text-center py-6 text-xs text-rose-600 bg-rose-50 rounded-xl border border-dashed border-rose-200">
                      Team leaders could not be loaded.
                    </div>
                  ) : teamLeadRecords.length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      No team leader details available.
                    </div>
                  ) : (
                    <div className="max-h-[55vh] overflow-y-auto overscroll-contain space-y-2">
                      {teamLeadRecords.map((teamLead, index) => {
                        const name = teamLead.name || teamLead.fullName ||
                          [teamLead.firstName, teamLead.lastName].filter(Boolean).join(" ").trim() ||
                          teamLead.email || "Team Lead";
                        const role = teamLead.designation?.name || teamLead.role || "Team Lead";

                        return (
                          <div
                            key={teamLead.id || teamLead._id || teamLead.email || index}
                            className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/80 p-3"
                          >
                            <EmployeeAvatar
                              employee={teamLead}
                              alt={`${name} profile`}
                              className="h-10 w-10 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-800">{name}</p>
                              <p className="truncate text-xs text-slate-500">{role}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}


          {/* Absent Today Modal matching Image 4 */}
          {showAbsentModal && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-poppins"
              onClick={() => setShowAbsentModal(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="absent-today-title"
                onClick={(event) => event.stopPropagation()}
                className="w-full max-w-[460px] bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden font-poppins animate-scale-in"
              >
                {/* Modal Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                  <div className="flex items-center gap-2.5 text-[#034665]">
                    <UserPlus className="h-5 w-5 text-[#034665]" strokeWidth={2} />
                    <h3 id="absent-today-title" className="text-base sm:text-lg font-bold text-[#034665]">
                      Absent Today
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAbsentModal(false)}
                    className="text-[#034665] hover:text-slate-600 p-1 rounded-lg transition-colors cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" strokeWidth={2} />
                  </button>
                </div>

                {/* Modal Content */}
                <div className="p-4 sm:p-5">
                  {/* Search absent employee */}
                  <div className="relative mb-3.5">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={absentSearch}
                      onChange={(e) => {
                        setAbsentSearch(e.target.value);
                        setAbsentPage(1);
                      }}
                      placeholder="Search absent employee or role..."
                      className="w-full text-xs pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#068DCB] focus:bg-white transition-all font-poppins"
                    />
                    {absentSearch && (
                      <button
                        type="button"
                        onClick={() => setAbsentSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {moduleStates.attendance === "loading" && absentRecords.length === 0 ? (
                    <div className="text-center py-8 text-xs text-slate-400 font-poppins bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                      Loading today&apos;s attendance…
                    </div>
                  ) : moduleStates.attendance === "error" && absentRecords.length === 0 ? (
                    <div className="text-center py-8 text-xs text-rose-600 font-poppins bg-rose-50/50 rounded-xl border border-dashed border-rose-200">
                      Attendance could not be loaded.{" "}
                      <button
                        type="button"
                        onClick={() => retryDashboardModule("attendance")}
                        className="font-semibold underline underline-offset-2"
                      >
                        Retry
                      </button>
                    </div>
                  ) : (() => {
                    const filtered = absentRecords.filter((record) => {
                      if (!absentSearch.trim()) return true;
                      const q = absentSearch.toLowerCase();
                      const displayName = record.employee?.name || record.employeeName || record.user?.name || record.name || "";
                      const rawRole = record.employee?.designation?.name || record.employee?.role || record.role || record.user?.role || "";
                      return displayName.toLowerCase().includes(q) || rawRole.toLowerCase().includes(q);
                    });

                    const totalPages = Math.max(1, Math.ceil(filtered.length / 6));

                    if (filtered.length === 0) {
                      return (
                        <div className="text-center py-8 text-xs text-slate-400 font-poppins bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                          {absentSearch ? "No employees match your search" : "No absent records today"}
                        </div>
                      );
                    }

                    return (
                      <>
                        {/* Responsive grid: 2 cols on mobile, 3 cols on tablet/desktop */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                          {filtered
                            .slice((absentPage - 1) * 6, absentPage * 6)
                            .map((record, index) => {
                              const displayName =
                                record.employee?.name ||
                                record.employeeName ||
                                record.user?.name ||
                                record.name ||
                                "N/A";

                              const rawRole =
                                record.employee?.designation?.name ||
                                record.employee?.role ||
                                record.role ||
                                record.user?.role ||
                                "Employee";

                              const roleCleaned = String(rawRole).replace(/[-_]/g, " ").trim();
                              const role =
                                roleCleaned.toLowerCase() === "team lead" || roleCleaned.toLowerCase() === "teamlead"
                                  ? "Team lead"
                                  : roleCleaned.charAt(0).toUpperCase() + roleCleaned.slice(1).toLowerCase();

                              return (
                                <div
                                  key={record._id || record.id || index}
                                  className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col items-center justify-center text-center shadow-xs transition-shadow hover:shadow-sm"
                                >
                                  <EmployeeAvatar
                                    employee={record.employee || record.user || record}
                                    alt={`${displayName} profile`}
                                    className="h-11 w-11 shadow-xs"
                                  />

                                  {/* Employee Name */}
                                  <p
                                    className="mt-2 text-xs font-bold text-[#034665] truncate w-full text-center font-poppins"
                                    title={displayName}
                                  >
                                    {displayName}
                                  </p>

                                  {/* Designation / Role */}
                                  <p
                                    className="mt-0.5 text-[10px] font-medium text-slate-400 truncate w-full text-center font-poppins"
                                    title={role}
                                  >
                                    {role}
                                  </p>

                                  {/* Absent Badge */}
                                  <span className="mt-1.5 px-2 py-0.5 text-[10px] font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-full select-none">
                                    Absent
                                  </span>
                                </div>
                              );
                            })}
                        </div>

                        {/* Pagination chevrons matching Image 4 */}
                        <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100">
                          <p className="text-[11px] text-slate-400 font-medium font-poppins">
                            Page {absentPage} of {totalPages} ({filtered.length} total)
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setAbsentPage((prev) => Math.max(1, prev - 1))}
                              disabled={absentPage === 1}
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-[#034665] transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                              aria-label="Previous Page"
                            >
                              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setAbsentPage((prev) => Math.min(totalPages, prev + 1))}
                              disabled={absentPage >= totalPages}
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-[#034665] transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                              aria-label="Next Page"
                            >
                              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}

          {/* Confirmation Modal */}
          {showModal && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in font-poppins">
              <div className="bg-white w-full max-w-sm rounded-xl p-5 text-center shadow-xl border border-slate-200/90 font-poppins">
                <div
                  className={`mx-auto h-9 w-9 rounded-full flex items-center justify-center mb-3 ${selectedStatus === "approved" ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                    }`}
                >
                  <AlertCircle className="h-5 w-5" />
                </div>

                <h3 className="text-sm font-semibold text-slate-900">Confirm Decision</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Set leave status to <span className="font-semibold text-slate-800 uppercase">{selectedStatus}</span>?
                </p>

                <div className="mt-3 text-left">
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Description / Remark <span className="text-rose-500 font-bold">* (Required)</span>
                  </label>
                  <textarea
                    rows={2}
                    value={leaveRemark}
                    onChange={(e) => setLeaveRemark(e.target.value)}
                    placeholder="Enter description or remark (Required)..."
                    className="w-full text-xs p-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
                  />
                  {!leaveRemark?.trim() && (
                    <p className="text-[10px] text-rose-500 mt-1">
                      * Description is required before confirming.
                    </p>
                  )}
                </div>

                <div className="flex gap-2 mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowModal(false);
                      setLeaveRemark("");
                    }}
                    className="flex-1 border border-slate-200 bg-white py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmAction}
                    disabled={!leaveRemark?.trim()}
                    className={`flex-1 py-2 rounded-lg text-xs font-medium text-white transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed ${selectedStatus === "approved" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
                      }`}
                  >
                    Confirm
                  </button>
                </div>
              </div>
            </div>
          )}


        </>
      )}
    </div>
  );
}