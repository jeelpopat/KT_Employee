import React, { useState, useEffect, useMemo, useRef } from 'react';
import { LoadingScreen } from '../common/Loader.jsx';
import {
  Briefcase, Calendar, Users, CheckCircle2, Clock, 
  Search, Filter, Loader2, RefreshCw, FolderKanban,
  CheckSquare, TrendingUp, AlertCircle, X, ExternalLink,
  Mail, Award, UserCheck, ChevronRight, User,
  Plus, Edit3, Trash2, Save, Check
} from 'lucide-react';
import api from '../../api/axios.js';
import { useApp, deriveUserRole } from '../../context/AppContext.jsx';
import { 
  getLoggedInUserIdentifiers, 
  isProjectAssignedToLead, 
  isTeamLeadRole, 
  isAdminRole,
  fetchTeamsList
} from '../../utils/teamLeadUtils.js';
import { normalizeTaskStatus, getProgressForStatus } from '../../utils/taskUtils.js';
import { isUserActive, isUnknownEmployeeOrUser } from '../../utils/roleFilters.js';
import { showToast } from '../common/Toast.jsx';
import { EmployeeAvatar } from '../common/EmployeeAvatar.jsx';

// Helper to normalize and build assigned member list from project and /members endpoint data
const buildAssignedMemberList = (proj, membersData, hasLiveAssignments = false) => {
  const list = [];
  const addedIds = new Set();
  const addedEmails = new Set();

  const addMember = (m, defaultRole, roleType, isLead = false) => {
    if (!m) return;
    const id = m._id || m.id;
    const email = (m.email || '').toLowerCase().trim();

    // Deduplicate by ID or email
    if (id && addedIds.has(String(id))) return;
    if (email && addedEmails.has(email)) return;

    if (id) addedIds.add(String(id));
    if (email) addedEmails.add(email);

    const name = m.fullName || m.name || (m.firstName ? `${m.firstName} ${m.lastName || ''}`.trim() : (email ? email.split('@')[0] : 'Team Member'));

    list.push({
      id: id || `mem-${Math.random()}`,
      name,
      email: m.email || '',
      employeeID: m.employeeID || '',
      profilePhoto: m.profilePhoto || m.profileImage || m.profileImg || m.photoUrl || m.avatar || m.imageUrl || m.image || m.photo ||
        m.user?.profilePhoto || m.user?.profileImage || m.user?.profileImg || m.user?.photoUrl ||
        m.employee?.profilePhoto || m.employee?.profileImage || m.employee?.profileImg || m.employee?.photoUrl,
      profileImage: m.profileImage || m.profilePhoto || m.profileImg || m.photoUrl || m.avatar || m.imageUrl || m.image || m.photo ||
        m.user?.profileImage || m.user?.profilePhoto || m.user?.profileImg || m.user?.photoUrl ||
        m.employee?.profileImage || m.employee?.profilePhoto || m.employee?.profileImg || m.employee?.photoUrl,
      role: m.role || defaultRole,
      roleType,
      isLead
    });
  };

  // 1. Team Lead Employee & User
  const liveTlEmp = membersData?.teamLeadEmployee;
  const liveTlUser = membersData?.teamLeadUser;
  const fallbackTlEmp = proj.teamLeadEmployee;
  const fallbackTlUser = proj.teamLeadUser;
  const tlEmp = hasLiveAssignments ? liveTlEmp : liveTlEmp || fallbackTlEmp;
  const tlUser = hasLiveAssignments ? liveTlUser : liveTlUser || fallbackTlUser;
  const tl = tlEmp || tlUser || (
    hasLiveAssignments
      ? membersData?.teamLead || membersData?.lead || membersData?.teamLeader || membersData?.assignedTL || membersData?.teamLeadId
      : proj.teamLead || proj.lead || proj.teamLeader || proj.assignedTL || proj.teamLeadId
  );
  if (tl) {
    addMember(
      typeof tl === 'object'
        ? { ...tl, name: tl.fullName || tl.name || tlUser?.name }
        : tl,
      'Team Leader',
      'TL',
      true
    );
  }

  // 2. Assigned Employees from membersData + proj.employees
  const emps = hasLiveAssignments
    ? (Array.isArray(membersData?.employees) ? membersData.employees : [])
    : [
        ...(Array.isArray(membersData?.employees) ? membersData.employees : []),
        ...(Array.isArray(proj.employees) ? proj.employees : [])
      ];
  emps.forEach(emp => {
    if (emp) {
      // Find if we have richer name or fields in proj.employees
      const enriched = (Array.isArray(proj.employees) 
        ? proj.employees.find(pe => pe?._id === emp._id || (pe?.email && pe?.email === emp.email)) 
        : null) || emp;
      addMember(enriched, 'Employee', 'EMP', false);
    }
  });

  return list;
};

const matchesUserAssignment = (assignment, userIdentifiers) => {
  if (!assignment || !userIdentifiers) return false;
  if (Array.isArray(assignment)) {
    return assignment.some(value => matchesUserAssignment(value, userIdentifiers));
  }
  if (typeof assignment !== 'object') {
    const value = String(assignment).trim().toLowerCase();
    return userIdentifiers.ids.has(value) || userIdentifiers.emails.has(value);
  }

  const idValues = [
    assignment._id,
    assignment.id,
    assignment.userId,
    assignment.employeeId,
    assignment.employeeID,
    assignment.empId
  ].filter(Boolean);
  const ids = idValues
    .filter(value => typeof value !== 'object')
    .map(value => String(value).trim().toLowerCase());
  const emails = [
    assignment.email,
    assignment.user?.email,
    assignment.employee?.email,
    assignment.profile?.email
  ]
    .filter(Boolean)
    .map(value => String(value).trim().toLowerCase());

  return ids.some(id => userIdentifiers.ids.has(id)) ||
    emails.some(email => userIdentifiers.emails.has(email)) ||
    (assignment.user && matchesUserAssignment(assignment.user, userIdentifiers)) ||
    (assignment.employee && matchesUserAssignment(assignment.employee, userIdentifiers)) ||
    (assignment.profile && matchesUserAssignment(assignment.profile, userIdentifiers)) ||
    idValues.some(value => typeof value === 'object' && matchesUserAssignment(value, userIdentifiers));
};

const getStaffIdentity = (staff) => {
  if (!staff) return null;
  const id = staff._id || staff.id || staff.userId || staff.employeeId || staff.employeeID;
  const email = String(staff.email || '').toLowerCase().trim();
  const name = String(staff.fullName || staff.name || '').toLowerCase().trim();
  return { id: id ? String(id) : '', email, name };
};

const getStaffRole = (staff) => String(
  staff?.role?.name ||
  staff?.roleName ||
  staff?.userRole ||
  staff?.position ||
  staff?.designation ||
  staff?.role ||
  ''
).toLowerCase().trim();

const isEmployeeStaff = (staff) => {
  const role = getStaffRole(staff);
  if (!role) return true;
  if (isTeamLeadRole(role, staff) || isAdminRole(role, staff)) return false;
  return ['employee', 'team member', 'staff', 'user'].includes(role) ||
    role.includes('employee') ||
    role.includes('team member');
};

const getTeamLeadCandidates = (team) => {
  if (!team) return [];
  return [
    team.teamLeadUser,
    team.teamLeadEmployee,
    team.teamLead,
    team.lead,
    team.leader,
    team.teamLeader,
    team.teamLeaderId,
    team.teamLeadId
  ].filter(Boolean);
};


const buildTeamLeadOptions = (teamRoster, companyStaff) => {
  const options = new Map();

  teamRoster.forEach(team => {
    getTeamLeadCandidates(team).forEach(candidate => {
      if (typeof candidate !== 'object') {
        const key = String(candidate).trim();
        if (!key) return;
        const match = companyStaff.find(st => {
          const identity = getStaffIdentity(st);
          return identity.id === key || identity.email === key.toLowerCase() ||
            identity.name === key.toLowerCase();
        });
        const enriched = match ? { ...match } : { _id: key, id: key, name: key };
        const id = String(enriched._id || enriched.id || key);
        if (!options.has(id)) options.set(id, enriched);
        return;
      }

      const enriched = companyStaff.find(st => {
        const staffIdentity = getStaffIdentity(st);
        const candidateIdentity = getStaffIdentity(candidate);
        return [candidateIdentity.id, candidateIdentity.email, candidateIdentity.name]
          .some(key => key && (
            staffIdentity.id === key ||
            staffIdentity.email === key ||
            staffIdentity.name === key
          ));
      });
      const lead = enriched ? { ...enriched } : { ...candidate };
      const id = String(lead._id || lead.id || lead.userId || lead.employeeId || lead.employeeID || '');
      if (id && !options.has(id)) options.set(id, lead);
    });
  });

  if (options.size === 0) {
    companyStaff.forEach(st => {
      if (isTeamLeadRole(getStaffRole(st), st)) {
        const id = String(st._id || st.id || '');
        if (id) options.set(id, st);
      }
    });
  }

  return Array.from(options.values());
};

export const ProjectView = () => {
  const { user, userRole, setSelectedTask } = useApp();

  // Role detection: employees cannot create, edit, or delete projects, nor view client details or budgets
  const rawRole = userRole || deriveUserRole(user);
  const normalizedRole = String(rawRole || '').toLowerCase().trim();
  const isAdmin = isAdminRole(normalizedRole, user) || normalizedRole === 'hr';
  const isTL = !isAdmin && isTeamLeadRole(normalizedRole, user);
  const isEmployee = !isAdmin && !isTL && normalizedRole === 'employee';
  const userIdentifiers = useMemo(() => {
    const identifiers = getLoggedInUserIdentifiers(user);
    const ids = new Set(identifiers.ids);
    [
      user?.employeeID,
      user?.employee?.employeeID,
      user?.profile?.employeeID
    ].filter(Boolean).forEach(id => ids.add(String(id).trim().toLowerCase()));
    return { ...identifiers, ids };
  }, [user]);

  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('all');
  const [assignedFilter, setAssignedFilter] = useState('all'); // 'all' | 'assigned_to_me'
  const [selectedProjectModal, setSelectedProjectModal] = useState(null);

  // Modals and form state for Create / Edit / Delete projects
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [deletingProject, setDeletingProject] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const lastProjectClickTimeRef = useRef(0);
  const [companyStaff, setCompanyStaff] = useState([]);
  const [teamRoster, setTeamRoster] = useState([]);
  const [formError, setFormError] = useState('');
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffError, setStaffError] = useState('');

  useEffect(() => {
    if (!selectedProjectModal) return;
    const refreshedProject = projects.find(
      project => String(project._id) === String(selectedProjectModal._id)
    );
    if (refreshedProject && refreshedProject !== selectedProjectModal) {
      setSelectedProjectModal(refreshedProject);
    }
  }, [projects, selectedProjectModal]);

  const initialFormState = {
    projectName: '',
    clientName: '',
    clientEmail: '',
    projectDescription: '',
    projectBudget: '',
    startDate: '',
    endDate: '',
    priority: 'medium',
    status: 'pending',
    teamLeadUser: '',
    employees: []
  };
  const [formData, setFormData] = useState(initialFormState);

  const teamLeads = useMemo(
    () => buildTeamLeadOptions(teamRoster, companyStaff),
    [teamRoster, companyStaff]
  );

  const employeeOptions = useMemo(() => {
    if (!formData.teamLeadUser) return [];

    const selectedLead = companyStaff.find(st => String(st._id || st.id) === String(formData.teamLeadUser));
    if (!selectedLead) return [];

    const leadIdentity = getStaffIdentity(selectedLead);
    const leadKeys = new Set(
      [leadIdentity.id, leadIdentity.email, leadIdentity.name].filter(Boolean)
    );

    const matchesLead = (value) => {
      if (!value) return false;
      if (typeof value === 'object') {
        const nested = getStaffIdentity(value);
        return [nested.id, nested.email, nested.name].some(key => key && leadKeys.has(key));
      }
      const key = String(value).toLowerCase().trim();
      return leadKeys.has(key);
    };

    const memberIds = new Set();
    teamRoster.forEach(team => {
      const leadValue = team.teamLeadUser || team.teamLeadEmployee || team.teamLead ||
        team.lead || team.leader || team.teamLeader || team.teamLeaderId || team.teamLeadId;
      if (!matchesLead(leadValue)) return;

      const members = [
        ...(Array.isArray(team.employees) ? team.employees : []),
        ...(Array.isArray(team.teamMembers) ? team.teamMembers : []),
        ...(Array.isArray(team.members) ? team.members : []),
        ...(Array.isArray(team.team?.members) ? team.team.members : [])
      ];
      members.forEach(member => {
        if (!member) return;
        const identity = getStaffIdentity(member);
        [identity.id, identity.email, identity.name].filter(Boolean).forEach(key => memberIds.add(key));
      });
    });

    return companyStaff.filter(st => {
      if (!isEmployeeStaff(st)) return false;
      const identity = getStaffIdentity(st);
      if (memberIds.size > 0) {
        return [identity.id, identity.email, identity.name].some(key => key && memberIds.has(key));
      }

      const reportingLead = st.teamLeadId || st.teamLead || st.reportingManager ||
        st.teamLeader || st.manager;
      return matchesLead(reportingLead);
    });
  }, [companyStaff, teamRoster, formData.teamLeadUser]);

  // Fetch company staff for assigning team leads, employees
  useEffect(() => {
    const fetchStaff = async () => {
      setStaffLoading(true);
      setStaffError('');
      try {
        const [staffRes, employeeRes, teams] = await Promise.allSettled([
          api.get('/api/users/all?includeInactive=false'),
          api.get('/api/employee/list?includeInactive=false'),
          fetchTeamsList()
        ]);
        const readList = (result, fields) => result.status === 'fulfilled'
          ? (result.value.data?.[fields[0]] ||
             result.value.data?.[fields[1]] ||
             (Array.isArray(result.value.data) ? result.value.data : []) ||
             [])
          : [];
        const users = readList(staffRes, ['users', 'data']);
        const employees = readList(employeeRes, ['employees', 'employeesList']);
        const combined = [...users, ...employees].filter((staff) =>
          staff &&
          isUserActive(staff) &&
          !isUnknownEmployeeOrUser(staff)
        );
        const staffById = new Map();
        combined.forEach((staff) => {
          const id = String(staff._id || staff.id || staff.employeeID || staff.employeeId || '').trim();
          const email = String(staff.email || '').trim().toLowerCase();
          const key = id ? `id:${id}` : email ? `email:${email}` : '';
          if (key && !staffById.has(key)) staffById.set(key, staff);
        });
        const list = Array.from(staffById.values());
        setCompanyStaff(list);
        setTeamRoster(teams.status === 'fulfilled' && Array.isArray(teams.value) ? teams.value : []);
        if (staffRes.status === 'rejected' && employeeRes.status === 'rejected') {
          throw staffRes.reason || employeeRes.reason;
        }
      } catch (e) {
        console.warn('Could not load company staff for project assignments', e);
        setCompanyStaff([]);
        setStaffError(e?.response?.data?.message || e?.message || 'Unable to load team leaders.');
      } finally {
        setStaffLoading(false);
      }
    };
    fetchStaff();
  }, []);

  const openCreateModal = () => {
    if (isEmployee) return;
    setEditingProject(null);
    setFormData(initialFormState);
    setFormError('');
    setIsFormModalOpen(true);
  };

  const openEditModal = (prj) => {
    if (isEmployee) return;
    setEditingProject(prj);
    setFormError('');
    setFormData({
      projectName: prj.projectName || '',
      clientName: prj.clientName || '',
      clientEmail: prj.clientEmail || '',
      projectDescription: prj.projectDescription || '',
      projectBudget: prj.projectBudget || '',
      startDate: prj.startDate ? prj.startDate.split('T')[0] : '',
      endDate: prj.endDate ? prj.endDate.split('T')[0] : '',
      priority: prj.priority || 'medium',
      status: prj.status || 'pending',
      teamLeadUser: prj.teamLeadUser?._id || prj.teamLeadUser || '',
      employees: Array.isArray(prj.employees) ? prj.employees.map(e => typeof e === 'object' ? e._id : e) : []
    });
    setIsFormModalOpen(true);
  };

  const handleSaveProject = async (e) => {
    e.preventDefault();
    if (isEmployee) return;

    const now = Date.now();
    if (now - lastProjectClickTimeRef.current < 300) return;
    lastProjectClickTimeRef.current = now;
    if (isSubmitting) return;

    if (!formData.projectName.trim() || !formData.clientName.trim()) {
      setFormError('Project Name and Client Name are required.');
      return;
    }
    setIsSubmitting(true);
    setFormError('');

    try {
      const payload = {
        projectName: formData.projectName.trim(),
        clientName: formData.clientName.trim(),
        clientEmail: formData.clientEmail.trim(),
        projectDescription: formData.projectDescription.trim(),
        priority: formData.priority,
        status: formData.status
      };
      if (formData.projectBudget) payload.projectBudget = Number(formData.projectBudget);
      if (formData.startDate) payload.startDate = formData.startDate;
      if (formData.endDate) payload.endDate = formData.endDate;

      if (payload.startDate && payload.endDate && payload.endDate < payload.startDate) {
        setFormError('Target end date cannot be earlier than start date.');
        setIsSubmitting(false);
        return;
      }
      if (formData.teamLeadUser) payload.teamLeadUser = formData.teamLeadUser;
      payload.employees = formData.employees || [];

      if (editingProject) {
        // UPDATE PROJECT: PUT /api/projectManage/project/:id
        await api.put(`/api/projectManage/project/${editingProject._id}`, payload);
      } else {
        // CREATE PROJECT: POST /api/projectManage/project/create
        await api.post('/api/projectManage/project/create', payload);
      }

      setIsFormModalOpen(false);
      setEditingProject(null);
      await fetchLiveProjectsAndTasks();
    } catch (err) {
      console.error('Failed to save project:', err);
      setFormError(err.response?.data?.message || err.message || 'Failed to save project.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteProject = async () => {
    if (isEmployee) return;
    if (!deletingProject?._id) return;
    setIsSubmitting(true);
    try {
      // DELETE PROJECT: DELETE /api/projectManage/project/delete/:id
      await api.delete(`/api/projectManage/project/delete/${deletingProject._id}`);
      setDeletingProject(null);
      if (selectedProjectModal?._id === deletingProject._id) {
        setSelectedProjectModal(null);
      }
      await fetchLiveProjectsAndTasks();
      showToast('Project deleted successfully.', 'success');
    } catch (err) {
      console.error('Failed to delete project:', err);
      showToast(err.response?.data?.message || 'Failed to delete project', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Fetch live projects from /api/projectManage/project/all, members from /api/projectManage/project/members/:id, and tasks from /api/task/all
  const fetchLiveProjectsAndTasks = async () => {
    setIsLoading(true);
    try {
      // 1. Fetch live tasks and projects in parallel
      const [projectsRes, tasksRes] = await Promise.allSettled([
        api.get('/api/projectManage/project/all'),
        api.get('/api/task/all')
      ]);

      const liveTasks = tasksRes.status === 'fulfilled' 
        ? (tasksRes.value.data?.data || tasksRes.value.data?.tasks || []) 
        : [];
      const tasksList = Array.isArray(liveTasks) ? liveTasks : [];
      setTasks(tasksList);

      let baseProjects = [];
      if (projectsRes.status === 'fulfilled' && Array.isArray(projectsRes.value.data?.data)) {
        baseProjects = projectsRes.value.data.data;
      }

      // If /api/projectManage/project/all didn't return projects, fallback to aggregating from tasks
      if (baseProjects.length === 0) {
        const projectMap = new Map();
        for (const task of tasksList) {
          if (!task.projectId) continue;
          const p = task.projectId;
          const pId = typeof p === 'object' ? p._id : p;
          if (!pId) continue;

          if (!projectMap.has(pId)) {
            projectMap.set(pId, {
              _id: pId,
              projectName: (typeof p === 'object' ? p.projectName : null) || 'Project ' + String(pId).slice(-4),
              projectDescription: typeof p === 'object' ? (p.projectDescription || '') : '',
              clientName: typeof p === 'object' ? p.clientName : null,
              clientEmail: typeof p === 'object' ? p.clientEmail : null,
              projectBudget: typeof p === 'object' ? p.projectBudget : null,
              startDate: typeof p === 'object' ? p.startDate : null,
              endDate: typeof p === 'object' ? p.endDate : null,
              status: typeof p === 'object' ? (p.status || 'active') : 'active',
              priority: typeof p === 'object' ? (p.priority || 'medium') : 'medium',
              progress: typeof p === 'object' ? (p.progress || 0) : 0,
              employees: typeof p === 'object' ? (p.employees || []) : []
            });
          }
        }
        baseProjects = Array.from(projectMap.values());
      }

      // 2. Fetch live assignments so embedded project fields cannot keep removed members assigned.
      const projectWithMembersList = await Promise.all(
        baseProjects.map(async (proj) => {
          let membersData = null;
          let hasLiveAssignments = false;
          if (proj._id) {
            try {
              const memRes = await api.get(`/api/projectManage/project/members/${proj._id}`);
              if (memRes.data?.success && memRes.data?.data) {
                membersData = memRes.data.data;
                hasLiveAssignments = true;
              }
            } catch (err) {
              console.warn(`Could not load live assignments for project ${proj._id}:`, err);
            }
          }

          // Build unified assigned members list
          const allAssigned = buildAssignedMemberList(proj, membersData, hasLiveAssignments);

          // Find team lead
          const leadMember = allAssigned.find(m => m.isLead) || null;

          // Find tasks belonging to this project
          const projectTasks = tasksList.filter(t => {
            if (!t.projectId) return false;
            const tPId = typeof t.projectId === 'object' ? t.projectId._id : t.projectId;
            return String(tPId) === String(proj._id);
          });

          // Calculate dynamic progress strictly dependent on task progress and status
          let progressVal = 0;
          if (String(proj.status || '').toLowerCase() === 'completed') {
            progressVal = 100;
          } else if (projectTasks.length > 0) {
            const activeTasks = projectTasks.filter(t => String(t.status || '').toLowerCase() !== 'cancelled');
            if (activeTasks.length > 0) {
              const totalTaskProgress = activeTasks.reduce((sum, t) => {
                const s = normalizeTaskStatus(t.status);
                if (typeof t.progress === 'number' && !isNaN(t.progress) && t.progress > 0) {
                  if (s === 'completed') return sum + 100;
                  if (s === 'cancelled') return sum + 0;
                  return sum + Math.min(100, Math.max(0, t.progress));
                }
                const autoProgress = getProgressForStatus(t.status);
                if (autoProgress !== null) return sum + autoProgress;
                return sum;
              }, 0);
              progressVal = Math.round(totalTaskProgress / activeTasks.length);
            }
          } else if (typeof proj.progress === 'number' && !isNaN(proj.progress)) {
            progressVal = Math.min(100, Math.max(0, proj.progress));
          }

          return {
            ...proj,
            ...(hasLiveAssignments ? {
              teamLeadUser: membersData.teamLeadUser || null,
              teamLeadEmployee: membersData.teamLeadEmployee || null,
              teamLead: membersData.teamLead || null,
              teamLeadId: membersData.teamLeadId || null,
              teamLeadName: membersData.teamLeadName || '',
              assignedTL: membersData.assignedTL || null,
              employees: Array.isArray(membersData.employees) ? membersData.employees : []
            } : {}),
            members: membersData,
            hasLiveAssignments,
            allAssigned,
            leadMember,
            tasks: projectTasks,
            progress: progressVal
          };
        })
      );

      setProjects(projectWithMembersList);
    } catch (error) {
      console.error("Failed to fetch live projects/members/tasks:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveProjectsAndTasks();
  }, []);

  // Scope non-admin views to projects assigned to the signed-in user.
  const accessibleProjects = useMemo(() => {
    if (isEmployee) {
      return projects.filter(project => {
        const projectEmployees = [
          ...(Array.isArray(project.employees) ? project.employees : []),
          ...(Array.isArray(project.members?.employees) ? project.members.employees : []),
          ...(Array.isArray(project.allAssigned) ? project.allAssigned.filter(member => !member.isLead) : [])
        ];
        const isAssignedToProject = projectEmployees.some(member =>
          matchesUserAssignment(member, userIdentifiers)
        );
        const isAssignedToProjectTask = (project.tasks || []).some(task =>
          matchesUserAssignment(task.assignedEmployee, userIdentifiers)
        );

        return isAssignedToProject || isAssignedToProjectTask;
      });
    }
    if (isTL) return projects.filter(project => isProjectAssignedToLead(project, userIdentifiers));
    return projects;
  }, [projects, isEmployee, isTL, userIdentifiers]);

  // Filter projects by search, status, and assignment
  const filteredProjects = useMemo(() => {
    const userEmail = (user?.email || user?.user?.email || '').toLowerCase().trim();
    const userId = String(user?._id || user?.id || user?.employee?._id || user?.employeeId || '');

    return accessibleProjects.filter(p => {
      const q = searchQuery.toLowerCase().trim();

      // Search matches project name, client (only for non-employees), description, or any assigned member's name/email
      const matchesSearch = !q || (
        (p.projectName || '').toLowerCase().includes(q) ||
        (p.projectDescription || '').toLowerCase().includes(q) ||
        (!isEmployee && (p.clientName || '').toLowerCase().includes(q)) ||
        (p.allAssigned || []).some(m => 
          (m.name || '').toLowerCase().includes(q) || 
          (m.email || '').toLowerCase().includes(q)
        )
      );

      // Status filter
      const statusLower = String(p.status || '').toLowerCase().trim().replace(/[- ]/g, '_');
      const filterLower = String(selectedStatusFilter || '').toLowerCase().trim().replace(/[- ]/g, '_');
      const matchesStatus = 
        filterLower === 'all' || 
        statusLower === filterLower ||
        (filterLower === 'in_progress' && (statusLower === 'active'));

      // Assignment filter ("Assigned to Me" vs "All") - only relevant for non-TL users
      let matchesAssignment = true;
      if (!isTL && assignedFilter === 'assigned_to_me') {
        const hasMemberMatch = (p.allAssigned || []).some(m => {
          const mEmail = (m.email || '').toLowerCase();
          const mId = String(m.id || '');
          return (userEmail && mEmail === userEmail) || (userId && mId === userId);
        });

        // Also check if any task inside the project is assigned to user
        const hasTaskMatch = (p.tasks || []).some(t => {
          const aEmp = t.assignedEmployee;
          const aTlU = t.assignedTeamLeadUser;
          const aTlE = t.assignedTeamLeadEmployee;

          const ids = [
            typeof aEmp === 'object' ? aEmp?._id : aEmp,
            typeof aTlU === 'object' ? aTlU?._id : aTlU,
            typeof aTlE === 'object' ? aTlE?._id : aTlE,
          ].filter(Boolean).map(String);

          const emails = [
            typeof aEmp === 'object' ? aEmp?.email : null,
            typeof aTlU === 'object' ? aTlU?.email : null,
            typeof aTlE === 'object' ? aTlE?.email : null,
          ].filter(Boolean).map(e => String(e).toLowerCase());

          return (userId && ids.includes(userId)) || (userEmail && emails.includes(userEmail));
        });

        matchesAssignment = hasMemberMatch || hasTaskMatch;
      }

      return matchesSearch && matchesStatus && matchesAssignment;
    });
  }, [accessibleProjects, searchQuery, selectedStatusFilter, assignedFilter, user, isEmployee, isTL]);

  // Overall KPI metrics
  const totalProjects = accessibleProjects.length;
  const activeProjects = accessibleProjects.filter(p => {
    const s = String(p.status || '').toLowerCase().trim().replace(/[- ]/g, '_');
    return s === 'in_progress' || s === 'testing' || s === 'review' || s === 'active';
  }).length;
  const completedProjects = accessibleProjects.filter(p => String(p.status || '').toLowerCase() === 'completed').length;
  
  // Total unique assigned members across all projects
  const totalUniqueAssignedMembers = useMemo(() => {
    const set = new Set();
    accessibleProjects.forEach(p => {
      (p.allAssigned || []).forEach(m => {
        if (m.email) set.add(m.email.toLowerCase());
        else if (m.id) set.add(m.id);
      });
    });
    return set.size;
  }, [accessibleProjects]);

  const getStatusBadge = (status = 'pending') => {
    const s = String(status || '').toLowerCase().trim().replace(/[- ]/g, '_');
    if (s === 'completed' || s === 'done') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Completed
        </span>
      );
    }
    if (s === 'review' || s === 'in_review') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
          Review
        </span>
      );
    }
    if (s === 'testing') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
          Testing
        </span>
      );
    }
    if (s === 'in_progress' || s === 'active' || s === 'working') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          In Progress
        </span>
      );
    }
    if (s === 'cancelled' || s === 'canceled') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          Cancelled
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
        Pending
      </span>
    );
  };


  const getPriorityBadge = (priority = 'medium') => {
    const p = String(priority).toLowerCase();
    if (p === 'high' || p === 'urgent' || p === 'critical') {
      return <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 text-[10px] font-bold border border-rose-200">High</span>;
    }
    if (p === 'medium') {
      return <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-200">Medium</span>;
    }
    return <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium border border-slate-200">Low</span>;
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl">
        <div className="flex items-center gap-3">
          {/* <div className="p-2 bg-indigo-50 border border-indigo-200/60 text-indigo-600 rounded-lg shadow-xs">
            <FolderKanban size={20} />
          </div> */}
          <div>
            <h2 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight font-poppins">Projects & Teams</h2>
            {/* <p className="text-xs text-slate-400">
              Active projects, assigned team members, deliverables, and progress tracking
            </p> */}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isEmployee && (
            <button
              onClick={openCreateModal}
              disabled={isSubmitting}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus size={14} />
              <span>Create Project</span>
            </button>
          )}

          <button
            onClick={fetchLiveProjectsAndTasks}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-medium transition-colors cursor-pointer border border-slate-200 shadow-xs disabled:opacity-60"
          >
            <RefreshCw size={13} className={isLoading ? 'animate-spin text-indigo-600' : 'text-slate-400'} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 font-poppins">
        {[
          { label: 'Total Projects', value: totalProjects },
          { label: 'Active Projects', value: activeProjects },
          { label: 'Completed', value: completedProjects },
          { label: 'Assigned Members', value: totalUniqueAssignedMembers }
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
              className="relative z-10 ml-[6px] flex-1 h-[60px] bg-white rounded-[10px] px-4 sm:px-5 flex items-center justify-between shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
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

      {/* Controls Bar: Search, Status Filter & Assignment Filter */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col lg:flex-row items-center justify-between gap-4 transition-colors shadow-xs">
        {/* Search */}
        <div className="relative w-full lg:w-96">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder={isEmployee ? "Search by project or assigned member name/email..." : "Search by project, client, or assigned member name/email..."}
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 transition-colors"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-start lg:justify-end">
          {/* Assignment Filter Pills */}
          {isEmployee ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold">
              <UserCheck size={14} />
              <span>My Assigned Projects ({accessibleProjects.length})</span>
            </div>
          ) : !isTL ? (
            <div className="flex items-center bg-slate-100 p-1 rounded-lg text-xs">
              <button
                onClick={() => setAssignedFilter('all')}
                className={`px-3 py-1.5 rounded-md font-medium transition cursor-pointer ${
                  assignedFilter === 'all'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Projects
              </button>
              <button
                onClick={() => setAssignedFilter('assigned_to_me')}
                className={`px-3 py-1.5 rounded-md font-medium transition cursor-pointer flex items-center gap-1.5 ${
                  assignedFilter === 'assigned_to_me'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck size={13} />
                <span>Assigned to Me</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold">
              <UserCheck size={14} />
              <span>Assigned Projects ({accessibleProjects.length})</span>
            </div>
          )}

          {/* Status Dropdown */}
          <div className="flex items-center gap-2">
            <Filter size={15} className="text-slate-400" />
            <select
              value={selectedStatusFilter}
              onChange={e => setSelectedStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none transition-colors cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="testing">Testing</option>
              <option value="review">Review</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>
      </div>

      {/* Projects Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs space-y-4">
              <div className="flex items-start justify-between">
                <div className="space-y-1.5 w-3/4">
                  <div className="h-5 w-40 bg-slate-100 skeleton-shimmer rounded" />
                  <div className="h-3 w-28 bg-slate-100 skeleton-shimmer rounded" />
                </div>
                <div className="w-16 h-6 bg-slate-100 skeleton-shimmer rounded-full" />
              </div>
              <div className="h-3 w-full bg-slate-100 skeleton-shimmer rounded" />
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex justify-between">
                  <div className="h-3 w-16 bg-slate-100 skeleton-shimmer rounded" />
                  <div className="h-3 w-12 bg-slate-100 skeleton-shimmer rounded" />
                </div>
                <div className="h-2 w-full bg-slate-100 skeleton-shimmer rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center shadow-xs">
          <FolderKanban size={40} className="mx-auto text-slate-400 mb-3 opacity-60" />
          <h3 className="text-base font-bold text-slate-800">No Projects Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
            {isTL
              ? 'You do not have any projects assigned to you as Team Lead.'
              : assignedFilter === 'assigned_to_me'
                ? 'You do not have any projects assigned to you directly or via tasks.'
                : searchQuery 
                  ? 'No projects or assigned members match your search query.' 
                  : 'There are currently no active projects linked to the system.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map((prj) => {
            const completedTasks = prj.tasks.filter(t => {
              const s = String(t.status || '').toLowerCase();
              return s === 'completed' || s === 'done';
            }).length;

            const targetDateStr = prj.endDate ? prj.endDate.split('T')[0] : 'N/A';
            const assignedMembers = prj.allAssigned || [];
            const lead = prj.leadMember;

            return (
              <div 
                key={prj._id} 
                className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs transition-all hover:border-indigo-300 flex flex-col justify-between space-y-4 hover:shadow-card"
              >
                {/* Card Top */}
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-600 border border-indigo-200 uppercase">
                          PRJ-{String(prj._id).slice(-4)}
                        </span>
                        {prj.priority && getPriorityBadge(prj.priority)}
                      </div>
                      <h4 className="text-base font-bold text-slate-900 mt-2 truncate" title={prj.projectName}>
                        {prj.projectName}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {getStatusBadge(prj.status)}
                      {!isEmployee && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(prj);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 transition cursor-pointer"
                            title="Edit Project"
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingProject(prj);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 transition cursor-pointer"
                            title="Delete Project"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {prj.projectDescription && (
                    <p className="text-xs text-slate-500 mt-2 line-clamp-2 leading-relaxed">
                      {prj.projectDescription}
                    </p>
                  )}
                </div>

                {/* Assigned Members Section */}
                <div className="p-3 bg-slate-50/80 rounded-lg border border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 flex items-center gap-1.5">
                      <Users size={13} className="text-indigo-500" /> Assigned Team
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      {assignedMembers.length} {assignedMembers.length === 1 ? 'Member' : 'Members'}
                    </span>
                  </div>

                  {/* Team Lead Indicator */}
                  {lead && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <EmployeeAvatar
                        employee={lead}
                        alt={`${lead.name} profile`}
                        className="h-5 w-5 border border-amber-200"
                      />
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {lead.name}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-50 text-amber-600 border border-amber-200 shrink-0">
                        Lead
                      </span>
                    </div>
                  )}

                  {/* Member Avatars Stack */}
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center -space-x-1.5 overflow-hidden">
                      {assignedMembers.slice(0, 4).map((member, mIdx) => {
                        return (
                          <EmployeeAvatar
                            key={member.id || mIdx}
                            employee={member}
                            alt={`${member.name} profile`}
                            title={`${member.name} (${member.role}) - ${member.email}`}
                            className={`h-7 w-7 border-2 border-white shadow-xs cursor-pointer ${
                              member.isLead ? 'ring-1 ring-amber-400' : ''
                            }`}
                          />
                        );
                      })}
                      {assignedMembers.length > 4 && (
                        <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center text-[10px] font-bold border-2 border-white">
                          +{assignedMembers.length - 4}
                        </div>
                      )}
                    </div>

                    <span className="text-[11px] text-slate-500 font-mono">
                      {prj.tasks.length} {prj.tasks.length === 1 ? 'task' : 'tasks'}
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-xs font-medium text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <TrendingUp size={13} className="text-indigo-500" /> Progress
                    </span>
                    <span className="font-mono font-bold text-slate-900">{prj.progress}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-indigo-600 h-full rounded-full transition-all duration-300" 
                      style={{ width: `${Math.min(100, Math.max(0, prj.progress))}%` }} 
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                    <span>{completedTasks} of {prj.tasks.length} tasks completed</span>
                  </div>
                </div>

                {/* Metadata & Actions */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {!isEmployee ? (
                      <>
                        <div>
                          <span className="block text-[10px] uppercase font-semibold text-slate-400">Client</span>
                          <span className="font-medium text-slate-700 truncate block">
                            {prj.clientName || 'In-House'}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase font-semibold text-slate-400">Target Date</span>
                          <span className="font-medium text-slate-700 font-mono">
                            {targetDateStr}
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <span className="block text-[10px] uppercase font-semibold text-slate-400">Target Date</span>
                          <span className="font-medium text-slate-700 font-mono">
                            {targetDateStr}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase font-semibold text-slate-400">Tasks</span>
                          <span className="font-medium text-slate-700 font-mono">
                            {completedTasks} / {prj.tasks.length} Done
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedProjectModal(prj)}
                    className="w-full py-2 bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 border border-slate-200 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>View Project & Team ({assignedMembers.length} Members)</span>
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Project Details Modal */}
      {selectedProjectModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
          onClick={() => setSelectedProjectModal(null)}
        >
          <div 
            className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-lg">
                  <Briefcase size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-slate-400 uppercase font-semibold">PRJ-{String(selectedProjectModal._id).slice(-4)}</span>
                    {getStatusBadge(selectedProjectModal.status)}
                    {getPriorityBadge(selectedProjectModal.priority)}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 truncate mt-0.5">
                    {selectedProjectModal.projectName}
                  </h3>
                </div>
              </div>
              <button 
                onClick={() => setSelectedProjectModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6">
              {/* Project Overview Details */}
              <div className={`grid grid-cols-2 ${isEmployee ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs`}>
                {!isEmployee && (
                  <>
                    <div>
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block mb-1">Client Name</span>
                      <span className="font-semibold text-slate-800">{selectedProjectModal.clientName || 'In-House'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block mb-1">Client Email</span>
                      <span className="font-mono text-slate-600 truncate block">{selectedProjectModal.clientEmail || 'N/A'}</span>
                    </div>
                  </>
                )}
                <div>
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block mb-1">Start Date</span>
                  <span className="font-mono text-slate-700">
                    {selectedProjectModal.startDate ? selectedProjectModal.startDate.split('T')[0] : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block mb-1">Target End Date</span>
                  <span className="font-mono text-slate-700">
                    {selectedProjectModal.endDate ? selectedProjectModal.endDate.split('T')[0] : 'N/A'}
                  </span>
                </div>
                {!isEmployee && selectedProjectModal.projectBudget && (
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block mb-1">Project Budget</span>
                    <span className="font-bold font-mono text-emerald-600">${Number(selectedProjectModal.projectBudget).toLocaleString()}</span>
                  </div>
                )}
                <div>
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block mb-1">Progress</span>
                  <span className="font-bold font-mono text-indigo-600">{selectedProjectModal.progress}%</span>
                </div>
              </div>

              {/* Description */}
              {selectedProjectModal.projectDescription && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">Description</h4>
                  <p className="text-xs text-slate-600 bg-slate-50 p-3.5 rounded-lg border border-slate-200 leading-relaxed whitespace-pre-wrap">
                    {selectedProjectModal.projectDescription}
                  </p>
                </div>
              )}

              {/* Assigned Project Team Members (Live /members API) */}
              <div>
                <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-3 flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Users size={15} className="text-indigo-600" />
                    <span>Assigned Project Members ({selectedProjectModal.allAssigned?.length || 0})</span>
                  </span>
                  <span className="text-[11px] text-slate-400 font-normal">
                    {selectedProjectModal.hasLiveAssignments
                      ? 'Fetched from live project assignments'
                      : 'Showing project assignment details'}
                  </span>
                </h4>

                {(!selectedProjectModal.allAssigned || selectedProjectModal.allAssigned.length === 0) ? (
                  <p className="text-xs text-slate-400 text-center py-5 bg-slate-50 rounded-lg border border-slate-200">
                    No team members are currently assigned to this project.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {/* Team Leader Card */}
                    {selectedProjectModal.leadMember && (
                       <div className="p-4 bg-amber-50/50 border border-amber-200 rounded-lg flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <EmployeeAvatar
                            employee={selectedProjectModal.leadMember}
                            alt={`${selectedProjectModal.leadMember.name} profile`}
                            className="h-10 w-10 shadow-xs ring-1 ring-amber-300"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h5 className="text-sm font-bold text-slate-900 truncate">
                                {selectedProjectModal.leadMember.name}
                              </h5>
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                Team Leader
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-slate-500 mt-0.5">
                              {selectedProjectModal.leadMember.employeeID && (
                                <span className="font-mono font-medium">ID: {selectedProjectModal.leadMember.employeeID}</span>
                              )}
                              {selectedProjectModal.leadMember.email && (
                                <a 
                                  href={`mailto:${selectedProjectModal.leadMember.email}`} 
                                  className="flex items-center gap-1 hover:text-indigo-600 truncate"
                                >
                                  <Mail size={12} /> {selectedProjectModal.leadMember.email}
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Assigned Employees Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {selectedProjectModal.allAssigned
                        .filter(m => !m.isLead)
                        .map((member, idx) => {
                          return (
                            <div 
                              key={member.id || idx}
                              className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <EmployeeAvatar
                                  employee={member}
                                  alt={`${member.name} profile`}
                                  className="h-9 w-9 shadow-xs"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <h5 className="text-xs font-bold text-slate-800 truncate">
                                      {member.name}
                                    </h5>
                                    <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                      Employee
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                    {member.employeeID && <span className="font-mono mr-2">ID: {member.employeeID}</span>}
                                    <span>{member.email}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>

              {/* Associated Live Tasks */}
              <div>
                <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-3 flex items-center justify-between">
                  <span>Linked Tasks ({selectedProjectModal.tasks.length})</span>
                </h4>

                {selectedProjectModal.tasks.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4 bg-slate-50 rounded-lg border border-slate-200">
                    No tasks currently created for this project.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedProjectModal.tasks.map((task) => (
                      <div 
                        key={task._id}
                        onClick={() => {
                          setSelectedProjectModal(null);
                          if (setSelectedTask) setSelectedTask(task);
                        }}
                        className="p-3.5 bg-slate-50 hover:bg-indigo-50/50 border border-slate-200 hover:border-indigo-300 rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0 flex-1">
                          <h5 className="text-xs font-bold text-slate-800 truncate">
                            {task.taskTitle || task.title}
                          </h5>
                          <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-400">
                            <span>Assignee: {task.assignedEmployee?.name || 'Unassigned'}</span>
                            {task.dueDate && <span>Due: {task.dueDate.split('T')[0]}</span>}
                            <span>Progress: {task.progress || 0}%</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {getPriorityBadge(task.priority)}
                          {getStatusBadge(task.status)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              {!isEmployee ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const p = selectedProjectModal;
                      setSelectedProjectModal(null);
                      openEditModal(p);
                    }}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Edit3 size={13} />
                    <span>Edit Project</span>
                  </button>
                  <button
                    onClick={() => {
                      const p = selectedProjectModal;
                      setSelectedProjectModal(null);
                      setDeletingProject(p);
                    }}
                    className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border border-rose-200"
                  >
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </button>
                </div>
              ) : (
                <div />
              )}

              <button 
                onClick={() => setSelectedProjectModal(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-md text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Project Modal */}
      {!isEmployee && isFormModalOpen && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
          onClick={() => !isSubmitting && setIsFormModalOpen(false)}
        >
          <div 
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                  {editingProject ? <Edit3 size={18} /> : <Plus size={18} />}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingProject ? 'Edit Project' : 'Create New Project'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {editingProject ? 'Update deliverables, client, and team allocation' : 'Configure deliverables, budget, and assign team members'}
                  </p>
                </div>
              </div>
              <button
                disabled={isSubmitting}
                onClick={() => setIsFormModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveProject} className="p-6 overflow-y-auto space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Project Name */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Project Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. KT CRM & HRMS"
                    value={formData.projectName}
                    onChange={e => setFormData({ ...formData, projectName: e.target.value })}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Client Name */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Kevalon Technology"
                    value={formData.clientName}
                    onChange={e => setFormData({ ...formData, clientName: e.target.value })}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Client Email */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client Email
                  </label>
                  <input
                    type="email"
                    placeholder="client@company.com"
                    value={formData.clientEmail}
                    onChange={e => setFormData({ ...formData, clientEmail: e.target.value })}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Budget */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Budget ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="e.g. 50000"
                    value={formData.projectBudget}
                    onChange={e => setFormData({ ...formData, projectBudget: e.target.value })}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>

                {/* Priority */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Priority
                  </label>
                  <select
                    value={formData.priority}
                    onChange={e => setFormData({ ...formData, priority: e.target.value })}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                {/* Status */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="testing">Testing</option>
                    <option value="review">Review</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                {/* Dates */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={formData.startDate}
                    max={formData.endDate || undefined}
                    onChange={e => {
                      const val = e.target.value;
                      setFormData(prev => ({
                        ...prev,
                        startDate: val,
                        ...(val && prev.endDate && prev.endDate < val ? { endDate: val } : {})
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target End Date
                  </label>
                  <input
                    type="date"
                    value={formData.endDate}
                    min={formData.startDate || undefined}
                    onChange={e => {
                      const val = e.target.value;
                      if (val && formData.startDate && val < formData.startDate) {
                        setFormError('Target end date cannot be earlier than start date.');
                        return;
                      }
                      setFormError('');
                      setFormData(prev => ({ ...prev, endDate: val }));
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>

                {/* Team Leader */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assign Team Leader
                  </label>
                  <select
                    value={formData.teamLeadUser}
                    onChange={e => setFormData(prev => ({
                      ...prev,
                      teamLeadUser: e.target.value,
                      employees: []
                    }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="">
                      {staffLoading
                        ? 'Loading team leaders...'
                        : staffError
                          ? 'Team leader list unavailable'
                          : teamLeads.length === 0
                            ? 'No eligible team leaders'
                            : '-- Select Team Leader --'}
                    </option>
                    {teamLeads.map(st => (
                      <option key={st._id || st.id || st.employeeId} value={st._id || st.id || st.employeeId}>
                        {st.fullName || st.name || st.email} ({getStaffRole(st) || 'Team Leader'}) - {st.email}
                      </option>
                    ))}
                  </select>
                </div>

                {formData.teamLeadUser && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assign Employees <span className="text-slate-400">(Multiple)</span>
                    </label>
                    {employeeOptions.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-3 border border-slate-200 rounded-lg bg-slate-50">
                        {employeeOptions.map(st => {
                          const id = String(st._id || st.id);
                          const checked = formData.employees.includes(id);
                          return (
                            <label key={id} className="flex items-center gap-2 p-2 rounded-md bg-white border border-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={e => setFormData(prev => ({
                                  ...prev,
                                  employees: e.target.checked
                                    ? [...prev.employees, id]
                                    : prev.employees.filter(employeeId => employeeId !== id)
                                }))}
                                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                              />
                              <span className="text-xs text-slate-700">
                                {st.fullName || st.name || st.email}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="px-3 py-2 text-xs text-slate-500 border border-slate-200 rounded-lg bg-slate-50">
                        No employees assigned to this Team Leader.
                      </div>
                    )}
                  </div>
                )}

                {/* Description */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Project Description
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Overview of project scope, objectives, and deliverables..."
                    value={formData.projectDescription}
                    onChange={e => setFormData({ ...formData, projectDescription: e.target.value })}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 border-t border-slate-200 flex items-center gap-3">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setIsFormModalOpen(false)}
                  className="flex-1 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs disabled:opacity-60"
                  style={{ background: 'linear-gradient(100.88deg, #034665 -11.43%, #068DCB 85.83%)' }}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save size={14} />
                      <span>{editingProject ? 'Update Project' : 'Create Project'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {!isEmployee && deletingProject && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
          onClick={() => !isSubmitting && setDeletingProject(null)}
        >
          <div 
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-11 h-11 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
              <Trash2 size={20} />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">Delete Project?</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Are you sure you want to delete <span className="font-semibold text-slate-800">{deletingProject.projectName}</span>? This action cannot be undone.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setDeletingProject(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleDeleteProject}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
              >
                {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                <span>Delete Project</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
