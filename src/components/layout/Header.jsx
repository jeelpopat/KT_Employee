import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Bell, User, LogOut,
  Camera, CheckCircle2, AlertCircle, CheckCheck, Plus,
  Menu, X, Calendar, Clock, Edit3, Trash2, ExternalLink, Activity, Megaphone
} from 'lucide-react';
import { useApp, resolveEmployeeName, resolveEmployeeData, fetchLiveUserProfile } from '../../context/AppContext.jsx';
import api, { BASE_URL } from '../../api/axios.js';
import whiteLogo from '../../assets/white logo.png';
import { EmployeeAvatar } from '../common/EmployeeAvatar.jsx';
import { tabToPath, pathToTab } from '../../utils/navigation.js';
import { useConfirm } from '../common/ConfirmDialog.jsx';
import { showToast } from '../common/Toast.jsx';
import { getWebPushToken } from '../../services/webPushNotifications.js';
import { openNotificationDestination } from '../../utils/notificationNavigation.js';
import { filterAndSortAnnouncements } from '../../utils/announcementUtils.js';
import {
  getNotificationContentKey,
  shouldShowNotificationToast,
} from '../../utils/notificationToastDedupe.js';

let notificationAudio;

const playNotificationTone = () => {
  if (typeof Audio === 'undefined') return;

  if (!notificationAudio) {
    notificationAudio = new Audio('/notification-tone.mp3');
  }

  notificationAudio.currentTime = 0;
  notificationAudio.play().catch((error) => {
    console.warn('Could not play notification tone:', error);
  });
};

const showDesktopNotification = () => {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  try {
    new Notification('Kevalon Hub', {
      body: 'You have a new update in Kevalon Hub.',
      icon: '/logo.png',
      silent: false,
    });
  } catch (error) {
    console.warn('Could not show desktop notification:', error);
  }
};

const extractPhoto = (source) => {
  if (!source) return '';
  const empData = resolveEmployeeData(source);
  const profData = source.profile || source.user || source;
  return (
    empData.profilePhoto ||
    empData.profileImage ||
    empData.avatar ||
    empData.photoUrl ||
    empData.photo ||
    profData.profilePhoto ||
    profData.profileImage ||
    profData.avatar ||
    profData.photoUrl ||
    profData.photo ||
    source.profilePhoto ||
    source.profileImage ||
    source.avatar ||
    source.photoUrl ||
    source.photo ||
    ''
  );
};

const hasProfilePhotoFields = (source) => {
  if (!source || typeof source !== 'object') return false;
  const fields = ['profilePhoto', 'profileImage', 'avatar', 'photoUrl', 'photo', 'image'];
  if (fields.some(field => Object.prototype.hasOwnProperty.call(source, field))) return true;
  return ['profile', 'user', 'employee', 'employeeId', 'employeeID', 'emp', 'employeeDetails', 'data']
    .some(key => hasProfilePhotoFields(source[key]));
};

const getNotificationKey = (notification) => {
  const id = notification?._id || notification?.id;
  return id ? String(id) : null;
};

const showNotificationToast = (notification, fallbackTitle) => {
  const title = notification.title || fallbackTitle;
  const message = notification.message || 'You have a new update.';
  showToast(
    `${title}: ${message}`,
    'info',
    6000,
    getNotificationContentKey(notification, fallbackTitle)
  );
};

const isDeletableAdminNotification = (notification) => {
  const id = notification?._id || notification?.id;
  return Boolean(
    id &&
    notification.category !== 'announcement' &&
    notification.category !== 'request' &&
    !String(id).startsWith('leave_') &&
    !String(id).startsWith('holiday_')
  );
};

export const Header = ({ onSignOut }) => {
  const {
    user, setCurrentTab,
    attendanceStatus, handleCheckOut,
    userRole, updateUserProfile,
    isMobileSidebarOpen, setIsMobileSidebarOpen
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { confirm, confirmationDialog } = useConfirm();

  const isAdmin = userRole === 'admin' || userRole === 'hr';
  const isFinancePanel = location.pathname === '/finance' || location.pathname.startsWith('/finance/');

  const openHrmsPanel = () => {
    setCurrentTab('admin-dashboard');
    navigate(tabToPath['admin-dashboard']);
  };

  const handleOpenProfile = () => {
    setCurrentTab('profile');
    if (tabToPath && tabToPath['profile']) {
      navigate(tabToPath['profile']);
    }
    setIsProfileMenuOpen(false);
  };

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [headerProfileData, setHeaderProfileData] = useState(null);
  const profilePhotoResetKey = `user_profile_photo_reset_${user?.id || user?._id || user?.employeeId || 'current_user'}`;
  const [isProfilePhotoReset, setIsProfilePhotoReset] = useState(() => {
    try {
      return localStorage.getItem(profilePhotoResetKey) === 'true';
    } catch (error) {
      console.warn('Could not read profile photo reset state:', error);
      return false;
    }
  });
  const profilePhotoResetRef = useRef(isProfilePhotoReset);

  // Refs for click-outside functionality
  const notificationRef = useRef(null);
  const profileMenuRef = useRef(null);

  // --- Admin Notifications Feed States ---
  const [adminNotifications, setAdminNotifications] = useState([]);
  const [adminUnreadCount, setAdminUnreadCount] = useState(0);
  const [adminTab, setAdminTab] = useState('unread'); // 'unread' | 'all' | 'read'
  const [deletingNotificationIds, setDeletingNotificationIds] = useState(() => new Set());
  const [isDeletingAllNotifications, setIsDeletingAllNotifications] = useState(false);
  const previousAdminNotificationIdsRef = useRef(null);
  const pendingSocketNotificationIdsRef = useRef(new Set());
  const activeNotificationSessionRef = useRef(null);
  const notificationSocketCleanupRef = useRef(null);
  const displayedSocketNotificationIdsRef = useRef(new Set());
  const displayedNotificationContentKeysRef = useRef(new Set());

  // --- Global Announcement Management States (Admin) ---
  const [announcements, setAnnouncements] = useState([]);
  const [isLoadingAnnouncements, setIsLoadingAnnouncements] = useState(false);
  const [showAnnouncementModal, setShowAnnouncementModal] = useState(false);
  const [showAllAnnouncementsModal, setShowAllAnnouncementsModal] = useState(false);
  const [isSubmittingAnnouncement, setIsSubmittingAnnouncement] = useState(false);
  const [announcementForm, setAnnouncementForm] = useState({
    title: '',
    message: '',
    type: 'ANNOUNCEMENT'
  });
  const [announcementAudience, setAnnouncementAudience] = useState({
    targetType: 'ALL',
    targetRole: 'ALL',
    targetUserIds: [],
    targetDepartmentIds: [],
  });
  const [announcementRecipients, setAnnouncementRecipients] = useState({ employees: [], departments: [] });
  const [isLoadingAnnouncementRecipients, setIsLoadingAnnouncementRecipients] = useState(false);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState(null);

  // --- Employee / TL Private Notifications States ---
  const [employeeNotifications, setEmployeeNotifications] = useState([]);
  const [employeeUnreadCount, setEmployeeUnreadCount] = useState(0);
  const [employeeTab, setEmployeeTab] = useState('unread'); // 'unread' | 'all' | 'read'
  const previousEmployeeNotificationIdsRef = useRef(null);
  const [desktopNotificationPermission, setDesktopNotificationPermission] = useState(() => (
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  ));
  const [pushSetupStatus, setPushSetupStatus] = useState('idle');
  const pushTokenRegistrationRef = useRef(null);
  const notificationUserId = user?.id || user?._id || user?.userId || user?.employeeId;

  const registerWebPushToken = useCallback(async () => {
    if (!pushTokenRegistrationRef.current) {
      pushTokenRegistrationRef.current = (async () => {
        const token = await getWebPushToken();
        await api.post('/api/notification/register-token', {
          token,
          deviceType: 'web',
        });
      })();
    }

    try {
      await pushTokenRegistrationRef.current;
      setPushSetupStatus('ready');
    } finally {
      pushTokenRegistrationRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (desktopNotificationPermission !== 'granted' || !notificationUserId) return undefined;

    let cancelled = false;
    registerWebPushToken().catch((error) => {
      console.error('Could not register browser push notifications:', error);
      if (!cancelled) setPushSetupStatus('failed');
    });

    return () => {
      cancelled = true;
    };
  }, [desktopNotificationPermission, notificationUserId, registerWebPushToken]);

  // --- Click Outside Event Listener ---
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target)
      ) {
        setIsNotificationsOpen(false);
      }
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target)
      ) {
        setIsProfileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  // Helper date formatter: e.g. "9 Oct, 06:54 pm"
  const formatNotificationDate = (dateValue) => {
    if (!dateValue) return '';
    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) return dateValue;
    return parsedDate.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  const fetchAdminAnnouncements = useCallback(async () => {
    const token = localStorage.getItem('token') || localStorage.getItem('auth_token');
    setIsLoadingAnnouncements(true);
    try {
      const response = await fetch(`${BASE_URL}/api/notification/announcement/admin/all`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.data)) {
        throw new Error(data.message || `Failed to fetch announcements (HTTP ${response.status})`);
      }
      setAnnouncements(filterAndSortAnnouncements(data.data));
    } catch (error) {
      console.error('Could not load all announcements:', error);
      showToast(error.message || 'Could not load announcements.', 'error');
    } finally {
      setIsLoadingAnnouncements(false);
    }
  }, []);

  // Helper icons and backgrounds for notifications
  const getNotificationIcon = (type) => {
    switch (type) {
      case 'LEAVE_REQUEST':
        return <Calendar className="h-4 w-4 text-amber-600" />;
      case 'CHECKIN_REQUEST':
        return <Clock className="h-4 w-4 text-indigo-600" />;
      case 'ADJUSTMENT_REQUEST':
        return <AlertCircle className="h-4 w-4 text-purple-600" />;
      case 'ANNOUNCEMENT':
        return <Bell className="h-4 w-4 text-emerald-600" />;
      case 'HOLIDAY':
        return <Calendar className="h-4 w-4 text-rose-600" />;
      default:
        return <Activity className="h-4 w-4 text-blue-600" />;
    }
  };

  const getNotificationBg = (type) => {
    switch (type) {
      case 'LEAVE_REQUEST':
        return 'bg-amber-50 border-amber-200/70';
      case 'CHECKIN_REQUEST':
        return 'bg-indigo-50 border-indigo-200/70';
      case 'ADJUSTMENT_REQUEST':
        return 'bg-purple-50 border-purple-200/70';
      case 'ANNOUNCEMENT':
        return 'bg-emerald-50 border-emerald-200/70';
      case 'HOLIDAY':
        return 'bg-rose-50 border-rose-200/70';
      default:
        return 'bg-blue-50 border-blue-200/70';
    }
  };

  // ==========================================================
  // 1. ADMIN NOTIFICATIONS LOGIC (Runs ONLY for admin / hr)
  // ==========================================================
  const fetchAdminNotificationsFeed = useCallback(async () => {
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('auth_token');
      const readIds = new Set(JSON.parse(localStorage.getItem('adminReadNotifications') || '[]'));

      let unifiedList = [];
      let backendSucceeded = false;

      // Try unified backend endpoint first
      try {
        const response = await fetch(`${BASE_URL}/api/notification/admin/all`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.ok) {
          const data = await response.json();
          if (data.success && Array.isArray(data.data)) {
            unifiedList = data.data;
            backendSucceeded = true;
          }
        }
      } catch (e) {
        // Fallback to aggregation
      }

      // Client-side aggregation fallback if backend unified feed returned empty or failed
      if (!backendSucceeded) {
        let announcementsList = [];
        try {
          const annRes = await fetch(`${BASE_URL}/api/notification/announcement/admin/all`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const annData = await annRes.json();
          if (Array.isArray(annData)) {
            announcementsList = annData;
          } else if (annData.data && Array.isArray(annData.data)) {
            announcementsList = annData.data;
          } else if (annData.announcements && Array.isArray(annData.announcements)) {
            announcementsList = annData.announcements;
          }
        } catch (e) {
          console.error('Announcement fetch error:', e);
        }

        const sortedAnn = filterAndSortAnnouncements(
          announcementsList.filter((item) => item && (item.title || item.message))
        );

        setAnnouncements(sortedAnn);

        sortedAnn.forEach((ann) => {
          const id = ann._id || ann.id;
          unifiedList.push({
            _id: id,
            id: id,
            title: ann.title || 'Announcement',
            message: ann.message || '',
            type: ann.type || 'ANNOUNCEMENT',
            category: 'announcement',
            isRead: readIds.has(id),
            createdAt: ann.createdAt || new Date(),
          });
        });

        // Fetch pending leaves
        try {
          const leaveRes = await fetch(`${BASE_URL}/api/leave/all`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const leaveData = await leaveRes.json();
          const leaveList = Array.isArray(leaveData) ? leaveData : leaveData.data || [];
          const pendingLeaves = leaveList.filter((l) => (l.status || '').toLowerCase().includes('pending'));
          pendingLeaves.forEach((l) => {
            const id = `leave_${l._id || l.id}`;
            const applicantName = l.employeeName || l.employeeId?.name || 'Employee';
            unifiedList.push({
              _id: id,
              id: id,
              title: 'New Leave Application',
              message: `${applicantName} applied for ${l.leaveType || 'Leave'} (${l.totalDays || 1} day(s))`,
              type: 'LEAVE_REQUEST',
              category: 'request',
              isRead: readIds.has(id),
              createdAt: l.createdAt || l.startDate || new Date(),
              link: '/attendance/leave-request',
            });
          });
        } catch (e) {
          // ignore
        }

        // Fetch upcoming holidays
        try {
          const holRes = await api.get('/api/holiday/current-month', { timeout: 15000, ttl: 0 });
          const holData = holRes.data;
          if (holData?.success === false) throw new Error(holData.message || 'Holiday request failed');
          const holList = Array.isArray(holData)
            ? holData
            : holData.data || holData.holidays || holData.currentMonthHolidays || [];
          holList.forEach((h) => {
            const id = `holiday_${h._id || h.id || h.holidayName}`;
            unifiedList.push({
              _id: id,
              id: id,
              title: `Upcoming Holiday: ${h.holidayName || h.name || 'Holiday'}`,
              message: `Office Holiday on ${h.holidayDate ? new Date(h.holidayDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : 'this month'}`,
              type: 'HOLIDAY',
              category: 'announcement',
              isRead: readIds.has(id),
              createdAt: h.createdAt || new Date(),
              link: '/attendance/holidays',
            });
          });
        } catch (error) {
          console.warn('Upcoming holiday notifications could not be loaded:', error);
        }
      }

      if (isAdmin) {
        await fetchAdminAnnouncements();
      }

      // Apply read status from local storage
      const seenNotificationIds = new Set();
      const listWithReadStatus = unifiedList.filter((item) => {
        const key = getNotificationKey(item);
        if (!key) return true;
        if (seenNotificationIds.has(key)) return false;
        seenNotificationIds.add(key);
        return true;
      }).map((item) => {
        const itemId = item.id || item._id;
        return {
          ...item,
          isRead: item.isRead || readIds.has(itemId),
        };
      });

      listWithReadStatus.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      setAdminNotifications(listWithReadStatus);
      const unread = listWithReadStatus.filter((n) => !n.isRead).length;
      const previousIds = previousAdminNotificationIdsRef.current;
      const newlyArrived = previousIds === null
        ? listWithReadStatus.filter((notification) => {
          const key = getNotificationKey(notification);
          return !notification.isRead && key && pendingSocketNotificationIdsRef.current.has(key);
        })
        : listWithReadStatus.filter((notification) => {
          const key = getNotificationKey(notification);
          return !notification.isRead && key && !previousIds.has(key);
        });
      const displayedNotifications = newlyArrived.filter((notification) => {
        const contentKey = getNotificationContentKey(notification, 'New Admin Notification');
        if (displayedNotificationContentKeysRef.current.has(contentKey)) return false;
        displayedNotificationContentKeysRef.current.add(contentKey);
        return shouldShowNotificationToast({
          notification,
          fallbackTitle: 'New Admin Notification',
          userId: notificationUserId,
          storage: window.localStorage,
        });
      });
      const socketArrivals = displayedNotifications.filter((notification) => (
        pendingSocketNotificationIdsRef.current.has(getNotificationKey(notification))
      ));

      if (displayedNotifications.length > 0) {
        playNotificationTone();
        if (socketArrivals.length > 0) showDesktopNotification();
        displayedNotifications.forEach((notification) => {
          showNotificationToast(notification, 'New Admin Notification');
        });
      }

      previousAdminNotificationIdsRef.current = new Set(
        listWithReadStatus.map(getNotificationKey).filter(Boolean)
      );
      listWithReadStatus.forEach((notification) => {
        const key = getNotificationKey(notification);
        if (key) pendingSocketNotificationIdsRef.current.delete(key);
      });
      setAdminUnreadCount(unread);
    } catch (err) {
      console.error('Error in fetchAdminNotificationsFeed:', err);
    }
  }, [fetchAdminAnnouncements, isAdmin, notificationUserId]);

  const handleAdminMarkAsRead = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      const readIds = new Set(JSON.parse(localStorage.getItem('adminReadNotifications') || '[]'));
      if (id) readIds.add(id);
      localStorage.setItem('adminReadNotifications', JSON.stringify(Array.from(readIds)));

      const token = localStorage.getItem('token') || localStorage.getItem('auth_token');
      if (token && id && !id.startsWith('leave_') && !id.startsWith('holiday_')) {
        fetch(`${BASE_URL}/api/notification/read/${id}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => { });
      }
      setAdminNotifications((prev) =>
        prev.map((n) => (n.id === id || n._id === id ? { ...n, isRead: true } : n))
      );
      setAdminUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Error marking admin notification as read:', err);
    }
  };

  const handleAdminMarkAllAsRead = async () => {
    try {
      const allIds = adminNotifications.map((n) => n.id || n._id);
      localStorage.setItem('adminReadNotifications', JSON.stringify(allIds));

      const token = localStorage.getItem('token') || localStorage.getItem('auth_token');
      if (token) {
        fetch(`${BASE_URL}/api/notification/read-all`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => { });
      }
      setAdminNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setAdminUnreadCount(0);
    } catch (err) {
      console.error('Error marking all admin notifications as read:', err);
    }
  };

  const handleAdminNotificationClick = (item) => {
    const id = item.id || item._id;
    if (!item.isRead) {
      handleAdminMarkAsRead(id);
    }
    openNotificationDestination({
      notification: item,
      role: userRole,
      navigate,
      setCurrentTab,
      closeDropdown: () => setIsNotificationsOpen(false),
    });
  };

  useEffect(() => {
    if (!showAnnouncementModal || !isAdmin) return undefined;
    let active = true;
    setIsLoadingAnnouncementRecipients(true);
    api.get('/api/notification/announcement/recipients')
      .then((response) => {
        if (!active || !response.data?.success) return;
        setAnnouncementRecipients({
          employees: response.data.data?.employees || [],
          departments: response.data.data?.departments || [],
        });
      })
      .catch((error) => {
        if (!active) return;
        console.error('Could not load announcement recipients:', error);
        showToast(error.response?.data?.message || 'Could not load employees and departments.', 'error');
      })
      .finally(() => {
        if (active) setIsLoadingAnnouncementRecipients(false);
      });

    return () => {
      active = false;
    };
  }, [showAnnouncementModal, isAdmin]);

  const handleAnnouncementSubmit = async () => {
    if (isSubmittingAnnouncement) return;
    if (!isAdmin) {
      showToast('Only Admin and HR can manage announcements.', 'error');
      return;
    }

    if (!announcementForm.title.trim() || !announcementForm.message.trim()) {
      showToast('Please fill both title and message before posting.', 'error');
      return;
    }
    if (announcementAudience.targetType === 'PERSON' && announcementAudience.targetUserIds.length === 0) {
      showToast('Select at least one employee for this announcement.', 'error');
      return;
    }
    if (announcementAudience.targetType === 'DEPARTMENT' && announcementAudience.targetDepartmentIds.length === 0) {
      showToast('Select at least one department for this announcement.', 'error');
      return;
    }
    if (announcementAudience.targetType === 'ROLE' && announcementAudience.targetRole === 'ALL') {
      showToast('Select a role for this announcement.', 'error');
      return;
    }

    setIsSubmittingAnnouncement(true);
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('auth_token');
      const payload = {
        title: announcementForm.title.trim(),
        message: announcementForm.message.trim(),
        type: announcementForm.type || 'ANNOUNCEMENT',
        ...announcementAudience,
      };

      const endpoint = editingAnnouncementId
        ? `${BASE_URL}/api/notification/announcement/${editingAnnouncementId}`
        : `${BASE_URL}/api/notification/announcement/create`;
      const method = editingAnnouncementId ? 'PUT' : 'POST';

      const response = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => null);
      const success = response.ok && (data?.success || data?.message || data?.data);
      if (success) {
        setAnnouncementForm({
          title: '',
          message: '',
          type: 'ANNOUNCEMENT',
        });
        setAnnouncementAudience({ targetType: 'ALL', targetRole: 'ALL', targetUserIds: [], targetDepartmentIds: [] });
        setEditingAnnouncementId(null);
        setShowAnnouncementModal(false);
        await fetchAdminNotificationsFeed();
        await fetchAdminAnnouncements();
        showToast('Announcement published successfully!', 'success');
      } else {
        showToast(data?.message || 'Failed to save announcement. Please try again.', 'error');
      }
    } catch (error) {
      console.error('Error posting announcement:', error);
      showToast('Failed to save announcement. Please try again.', 'error');
    } finally {
      setIsSubmittingAnnouncement(false);
    }
  };

  const handleAnnouncementEdit = (announcement) => {
    if (!isAdmin) return;

    setAnnouncementForm({
      title: announcement.title || '',
      message: announcement.message || '',
      type: announcement.type || 'ANNOUNCEMENT',
    });
    const targetType = announcement.targetType ||
      (announcement.targetRole && announcement.targetRole !== 'ALL' ? 'ROLE' : 'ALL');
    setAnnouncementAudience({
      targetType: ['PERSON', 'DEPARTMENT', 'ROLE'].includes(targetType) ? targetType : 'ALL',
      targetRole: announcement.targetRole || 'ALL',
      targetUserIds: (announcement.targetUserIds || []).map((id) => String(id?._id || id)),
      targetDepartmentIds: (announcement.targetDepartmentIds || []).map((id) => String(id?._id || id)),
    });
    setEditingAnnouncementId(announcement._id || announcement.id || null);
    setShowAnnouncementModal(true);
  };

  const handleAnnouncementDelete = async (announcementId) => {
    if (!isAdmin) return;

    const confirmed = await confirm({
      title: 'Delete announcement?',
      message: 'Are you sure you want to delete this announcement?',
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;

    try {
      const token = localStorage.getItem('token') || localStorage.getItem('auth_token');
      const response = await fetch(
        `${BASE_URL}/api/notification/announcement/${announcementId}`,
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (response.ok) {
        await fetchAdminNotificationsFeed();
        await fetchAdminAnnouncements();
      }
    } catch (error) {
      console.error('Error deleting announcement:', error);
    }
  };

  useEffect(() => {
    if (!isAdmin) return undefined;
    const handleOpenAnnouncements = () => {
      setIsNotificationsOpen(false);
      setShowAllAnnouncementsModal(true);
      fetchAdminAnnouncements();
    };
    window.addEventListener('open-admin-announcements', handleOpenAnnouncements);
    return () => window.removeEventListener('open-admin-announcements', handleOpenAnnouncements);
  }, [fetchAdminAnnouncements, isAdmin]);

  // Admin filter lists
  const unreadAdminList = adminNotifications.filter((n) => !n.isRead);
  const readAdminList = adminNotifications.filter((n) => n.isRead);

  const filteredAdminNotifications = adminNotifications.filter((n) => {
    if (adminTab === 'unread') return !n.isRead;
    if (adminTab === 'read') return n.isRead;
    return true;
  });

  // ==========================================================
  // 2. EMPLOYEE & TL ISOLATED NOTIFICATIONS (userRole !== 'admin')
  // ==========================================================
  const fetchEmployeeNotifications = useCallback(async () => {
    try {
      const res = await api.get('/api/employee-panel/notifications');
      if (res.data?.success) {
        const fetchedList = res.data.data || [];
        const currentUnread = res.data.unreadCount ?? fetchedList.filter((n) => !n.isRead).length;
        const previousIds = previousEmployeeNotificationIdsRef.current;
        const newlyArrived = previousIds === null
          ? fetchedList.filter((notification) => {
            const key = getNotificationKey(notification);
            return !notification.isRead && key && pendingSocketNotificationIdsRef.current.has(key);
          })
          : fetchedList.filter((notification) => {
            const key = getNotificationKey(notification);
            return !notification.isRead && key && !previousIds.has(key);
          });
        const displayedNotifications = newlyArrived.filter((notification) => {
          const contentKey = getNotificationContentKey(notification, 'Kevalon Notification');
          if (displayedNotificationContentKeysRef.current.has(contentKey)) return false;
          displayedNotificationContentKeysRef.current.add(contentKey);
          return shouldShowNotificationToast({
            notification,
            fallbackTitle: 'Kevalon Notification',
            userId: notificationUserId,
            storage: window.localStorage,
          });
        });
        const socketArrivals = displayedNotifications.filter((notification) => (
          pendingSocketNotificationIdsRef.current.has(getNotificationKey(notification))
        ));

        if (displayedNotifications.length > 0) {
          playNotificationTone();
          if (socketArrivals.length > 0) showDesktopNotification();
          displayedNotifications.forEach((notification) => {
            showNotificationToast(notification, 'Kevalon Notification');
          });
        }

        previousEmployeeNotificationIdsRef.current = new Set(
          fetchedList.map(getNotificationKey).filter(Boolean)
        );
        fetchedList.forEach((notification) => {
          const key = getNotificationKey(notification);
          if (key) pendingSocketNotificationIdsRef.current.delete(key);
        });
        setEmployeeNotifications(fetchedList);
        setEmployeeUnreadCount(currentUnread);
      }
    } catch (error) {
      console.error('Failed to fetch employee notifications:', error);
    }
  }, [notificationUserId]);

  useEffect(() => {
    let token;
    try {
      token = localStorage.getItem('auth_token') || localStorage.getItem('token');
    } catch (error) {
      console.error('Could not read the session token for notifications:', error);
      return undefined;
    }

    if (!token) return undefined;

    const pendingNotificationIds = pendingSocketNotificationIdsRef.current;
    const sessionKey = String(user?.id || user?._id || user?.userId || user?.employeeId || token);
    if (
      activeNotificationSessionRef.current !== null &&
      activeNotificationSessionRef.current !== sessionKey
    ) {
      previousAdminNotificationIdsRef.current = null;
      previousEmployeeNotificationIdsRef.current = null;
      pendingSocketNotificationIdsRef.current.clear();
      displayedSocketNotificationIdsRef.current.clear();
      displayedNotificationContentKeysRef.current.clear();
      setAdminNotifications([]);
      setAdminUnreadCount(0);
      setEmployeeNotifications([]);
      setEmployeeUnreadCount(0);
    }
    activeNotificationSessionRef.current = sessionKey;

    const fetchCurrentNotifications = () => (
      isAdmin ? fetchAdminNotificationsFeed() : fetchEmployeeNotifications()
    );
    const socket = io(BASE_URL, {
      auth: { token },
      autoConnect: false,
    });

    const handleNotification = (payload) => {
      const notificationId = typeof payload === 'string'
        ? payload
        : payload?.notificationId || payload?.id || payload?._id;

      if (!notificationId) {
        console.error('Received a notification event without a saved notification ID.');
        return;
      }

      const key = String(notificationId);
      if (displayedSocketNotificationIdsRef.current.has(key)) return;
      displayedSocketNotificationIdsRef.current.add(key);
      pendingSocketNotificationIdsRef.current.add(key);
      fetchCurrentNotifications();
    };

    const handleSocketConnectError = (error) => {
      console.error('Notification socket connection failed:', error);
    };

    fetchCurrentNotifications();
    socket.on('connect', fetchCurrentNotifications);
    socket.on('notification:new', handleNotification);
    socket.on('connect_error', handleSocketConnectError);
    window.addEventListener('focus', fetchCurrentNotifications);
    socket.connect();

    const cleanupSocket = () => {
      socket.off('connect', fetchCurrentNotifications);
      socket.off('notification:new', handleNotification);
      socket.off('connect_error', handleSocketConnectError);
      window.removeEventListener('focus', fetchCurrentNotifications);
      socket.disconnect();
      pendingNotificationIds.clear();
      if (notificationSocketCleanupRef.current === cleanupSocket) {
        notificationSocketCleanupRef.current = null;
      }
    };
    notificationSocketCleanupRef.current = cleanupSocket;
    return cleanupSocket;
  }, [
    isAdmin,
    user?.id,
    user?._id,
    user?.userId,
    user?.employeeId,
    fetchAdminNotificationsFeed,
    fetchEmployeeNotifications,
  ]);

  const handleEnableDesktopNotifications = async () => {
    if (!('Notification' in window)) {
      setDesktopNotificationPermission('unsupported');
      showToast('Desktop notifications are not supported by this browser.', 'warning');
      return;
    }

    try {
      const permission = desktopNotificationPermission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      setDesktopNotificationPermission(permission);
      if (permission === 'granted') {
        setPushSetupStatus('loading');
        await registerWebPushToken();
        showToast('Desktop notifications enabled.', 'success');
      } else {
        showToast('Desktop notifications are disabled. In-app notifications will still work.', 'warning');
      }
    } catch (error) {
      console.error('Could not request desktop notification permission:', error);
      setPushSetupStatus('failed');
      showToast(error.message || 'Could not enable desktop notifications.', 'error');
    }
  };

  const handleEmployeeMarkAsRead = async (id) => {
    try {
      await api.put(`/api/employee-panel/notifications/${id}/read`);
      setEmployeeNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
      );
      setEmployeeUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (error) {
      console.error('Failed to mark employee notification as read:', error);
    }
  };

  const handleEmployeeMarkAllAsRead = async () => {
    try {
      await api.put('/api/employee-panel/notifications/read-all/read');
      setEmployeeNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setEmployeeUnreadCount(0);
    } catch (error) {
      console.error('Failed to mark all employee notifications as read:', error);
    }
  };

  const handleEmployeeNotificationClick = (notification) => {
    const id = notification?._id || notification?.id;
    if (id && !notification.isRead) {
      handleEmployeeMarkAsRead(id);
    }
    openNotificationDestination({
      notification,
      role: userRole,
      navigate,
      setCurrentTab,
      closeDropdown: () => setIsNotificationsOpen(false),
    });
  };

  const filteredEmployeeNotifications = employeeNotifications.filter((n) => {
    if (employeeTab === 'unread') return !n.isRead;
    if (employeeTab === 'read') return n.isRead;
    return true;
  });

  const handleDeleteNotification = async (notification) => {
    const id = notification?._id || notification?.id;
    if (!id || deletingNotificationIds.has(id) || isDeletingAllNotifications) return;

    const confirmed = await confirm({
      title: 'Delete notification?',
      message: 'This will permanently delete the notification from the database.',
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;

    setDeletingNotificationIds((prev) => new Set(prev).add(id));
    try {
      const response = await api.delete(`/api/notification/${encodeURIComponent(id)}`);
      if (response.data?.success === false) {
        throw new Error(response.data.message || 'Failed to delete notification.');
      }

      if (isAdmin) {
        setAdminNotifications((prev) => prev.filter((item) => (item._id || item.id) !== id));
        if (!notification.isRead) setAdminUnreadCount((prev) => Math.max(0, prev - 1));
      } else {
        setEmployeeNotifications((prev) => prev.filter((item) => (item._id || item.id) !== id));
        if (!notification.isRead) setEmployeeUnreadCount((prev) => Math.max(0, prev - 1));
      }
      showToast('Notification deleted successfully.', 'success');
    } catch (error) {
      console.error('Failed to delete notification:', error);
      showToast(error.response?.data?.message || error.message || 'Failed to delete notification.', 'error');
    } finally {
      setDeletingNotificationIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleDeleteAllNotifications = async () => {
    if (isDeletingAllNotifications) return;

    const confirmed = await confirm({
      title: 'Delete all notifications?',
      message: 'This will permanently delete your notifications from the database.',
      confirmLabel: 'Delete all',
    });
    if (!confirmed) return;

    setIsDeletingAllNotifications(true);
    try {
      const response = await api.delete('/api/notification/delete-all');
      if (response.data?.success === false) {
        throw new Error(response.data.message || 'Failed to delete notifications.');
      }

      if (isAdmin) {
        const remainingNotifications = adminNotifications.filter(
          (item) => !isDeletableAdminNotification(item)
        );
        setAdminNotifications(remainingNotifications);
        const unreadCount = remainingNotifications.filter((item) => !item.isRead).length;
        setAdminUnreadCount(unreadCount);
      } else {
        setEmployeeNotifications([]);
        setEmployeeUnreadCount(0);
      }
      showToast('All notifications deleted successfully.', 'success');
    } catch (error) {
      console.error('Failed to delete all notifications:', error);
      showToast(error.response?.data?.message || error.message || 'Failed to delete notifications.', 'error');
    } finally {
      setIsDeletingAllNotifications(false);
    }
  };

  // User Profile Data
  useEffect(() => {
    let isMounted = true;
    const fetchHeaderProfile = async () => {
      try {
        const pData = await fetchLiveUserProfile();
        if (pData && isMounted) {
          const serverPhoto = extractPhoto(pData);
          if (serverPhoto) {
            profilePhotoResetRef.current = false;
            setIsProfilePhotoReset(false);
            localStorage.removeItem(profilePhotoResetKey);
            updateUserProfile({
              profilePhoto: serverPhoto,
              profileImage: serverPhoto,
              photoUrl: serverPhoto,
              avatar: serverPhoto,
              image: serverPhoto,
              photo: serverPhoto
            });
          } else if (hasProfilePhotoFields(pData)) {
            const clearedPhotoFields = {
              profilePhoto: '',
              profileImage: '',
              photoUrl: '',
              avatar: '',
              image: '',
              photo: ''
            };
            profilePhotoResetRef.current = true;
            setIsProfilePhotoReset(true);
            localStorage.setItem(profilePhotoResetKey, 'true');
            updateUserProfile(clearedPhotoFields);
          }
          setHeaderProfileData(profilePhotoResetRef.current ? null : pData);
          const resolved = resolveEmployeeName(pData);
          if (resolved && updateUserProfile && user?.name !== resolved) {
            updateUserProfile({
              name: resolved,
              fullName: resolved,
              ...(!profilePhotoResetRef.current && { employee: resolveEmployeeData(pData) })
            });
          }
        }
      } catch (error) {
        console.error('Failed to load profile for header:', error);
      }
    };
    fetchHeaderProfile();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    try {
      profilePhotoResetRef.current = localStorage.getItem(profilePhotoResetKey) === 'true';
      setIsProfilePhotoReset(profilePhotoResetRef.current);
    } catch (error) {
      console.warn('Could not sync profile photo reset state:', error);
    }

    const handleProfilePhotoUpdated = (event) => {
      if (!Object.prototype.hasOwnProperty.call(event.detail || {}, 'photoUrl')) return;
      profilePhotoResetRef.current = !event.detail.photoUrl;
      setIsProfilePhotoReset(profilePhotoResetRef.current);
      if (profilePhotoResetRef.current) {
        setHeaderProfileData(null);
      }
    };

    window.addEventListener('kt_profile_photo_updated', handleProfilePhotoUpdated);
    return () => window.removeEventListener('kt_profile_photo_updated', handleProfilePhotoUpdated);
  }, [profilePhotoResetKey]);

  const displayName = resolveEmployeeName(headerProfileData) || resolveEmployeeName(user) || (user?.email ? user.email.split('@')[0] : '') || '';
  const displayEmail =
    user?.email ||
    user?.employee?.email ||
    user?.profile?.email ||
    headerProfileData?.email ||
    headerProfileData?.employee?.email ||
    '';
  const displayPhoto = isProfilePhotoReset ? '' : extractPhoto(user) || extractPhoto(headerProfileData);
  const activeUnreadCount = isAdmin ? adminUnreadCount : employeeUnreadCount;

  return (
    <header
      className="fixed top-0 left-0 right-0 w-full z-50 h-16 border-b border-[#083b4e] text-white transition-colors shadow-xs font-poppins"
      style={{ background: 'linear-gradient(106.46deg, #034665 -20.74%, #068DCB 92.5%)' }}
    >
      <div className="flex h-full items-center justify-between gap-1 px-2 sm:px-6">

        {/* Left: Mobile Sidebar Toggle & White Brand Logo */}
        <div className="flex min-w-0 items-center gap-1 sm:gap-4">
          <button
            type="button"
            onClick={() => {
              setIsMobileSidebarOpen((prev) => !prev);
              setIsNotificationsOpen(false);
              setIsProfileMenuOpen(false);
            }}
            aria-label={isMobileSidebarOpen ? 'Close navigation' : 'Open navigation'}
            className="p-1.5 rounded-lg text-white/90 hover:bg-white/10 hover:text-white focus:outline-none cursor-pointer lg:hidden transition-colors"
          >
            {isMobileSidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <div
            onClick={() => {
              const homeTab = (userRole === 'admin' || userRole === 'hr') ? 'admin-dashboard' : 'dashboard';
              setCurrentTab(homeTab);
              if (tabToPath && tabToPath[homeTab]) {
                navigate(tabToPath[homeTab]);
              }
            }}
            className="flex items-center cursor-pointer select-none py-0.5"
            title="Kevalon Technology"
          >
            <img
              src={whiteLogo}
              alt="Kevalon Technology"
              className="h-8 w-[56px] object-contain sm:h-11 sm:w-auto md:h-12 max-h-12 shrink-0 drop-shadow-xs"
            />
          </div>
          {userRole === 'admin' && (
            <div
              role="group"
              aria-label="Panel switch"
              className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-white/25 bg-white/10 p-0.5"
            >
              <button
                type="button"
                aria-pressed={!isFinancePanel}
                onClick={openHrmsPanel}
                className={`rounded-md px-1.5 py-1.5 text-[10px] sm:px-2.5 sm:text-xs font-semibold transition-colors ${
                  !isFinancePanel
                    ? 'bg-white text-[#0b4d68] shadow-xs'
                    : 'text-white/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                HRMS
              </button>
              <button
                type="button"
                aria-pressed={isFinancePanel}
                onClick={() => navigate('/finance')}
                className={`rounded-md px-1.5 py-1.5 text-[10px] sm:px-2.5 sm:text-xs font-semibold transition-colors ${
                  isFinancePanel
                    ? 'bg-white text-[#0b4d68] shadow-xs'
                    : 'text-white/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="sm:hidden">Fin</span>
                <span className="hidden sm:inline">Finance</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Actions, Notifications, Profile & Mobile Menu */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-4 font-poppins">
          {/* Active monitoring badge button for employees and team leads (Commented out) */}
          {/* {userRole !== 'hr' && userRole !== 'admin' && attendanceStatus === 'checked_in' && (
            <button
              type="button"
              onClick={() => setCurrentTab('admin-screenshots')}
              title="Screenshot Monitoring is Active"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-xs font-medium hover:bg-emerald-100/70 transition-colors cursor-pointer"
            >
              <Camera size={14} className="text-emerald-600" />
              <span>Monitoring Active</span>
            </button>
          )} */}

          {/* Admin Announcement Trigger Button - Exact match to reference screenshot */}
          {(userRole === 'admin' || userRole === 'hr') && (
            <button
              type="button"
              title="Post Announcement"
              onClick={() => {
                setAnnouncementForm({ title: '', message: '', type: 'ANNOUNCEMENT' });
                setAnnouncementAudience({ targetType: 'ALL', targetRole: 'ALL', targetUserIds: [], targetDepartmentIds: [] });
                setEditingAnnouncementId(null);
                setShowAnnouncementModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-2 py-1.5 sm:px-3.5 sm:py-1.5 rounded-md bg-white text-[#0b4d68] hover:bg-slate-50 text-xs sm:text-[13px] font-medium font-poppins transition-colors cursor-pointer shadow-xs border-0"
            >
              <Plus size={14} strokeWidth={2.2} className="text-[#0b4d68]" />
              <span className="hidden sm:inline">Announcement</span>
            </button>
          )}

          {/* Notifications Button */}
          <div className="relative" ref={notificationRef}>
            <button
              type="button"
              onClick={() => {
                setIsNotificationsOpen((prev) => !prev);
                setIsProfileMenuOpen(false);
              }}
              aria-label={`Notifications${activeUnreadCount > 0 ? `, ${activeUnreadCount} unread` : ''}`}
              title="View notifications"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-white/10 transition-colors relative cursor-pointer"
            >
              <Bell size={20} strokeWidth={1.8} className="text-white" />
              {activeUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 bg-rose-500 text-white font-bold rounded-full text-[9px] ring-2 ring-[#0b4d68] flex items-center justify-center">
                  {activeUnreadCount > 99 ? '99+' : activeUnreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown - Tailored per role */}
            {isNotificationsOpen && (
              <div className="fixed inset-x-2.5 top-[68px] sm:top-full sm:mt-2 sm:absolute sm:right-0 sm:left-auto sm:inset-x-auto sm:w-[440px] sm:max-w-[calc(100vw-2rem)] bg-white border border-slate-200/90 rounded-xl shadow-2xl z-50 overflow-hidden animate-fade-in text-xs">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-slate-100 bg-white">
                  <span className="min-w-0 text-[11px] leading-4 text-slate-600">
                    {desktopNotificationPermission === 'granted'
                      ? pushSetupStatus === 'ready'
                        ? 'Background push notifications enabled'
                        : pushSetupStatus === 'failed'
                          ? 'Push setup failed — retry below'
                          : 'Setting up background notifications'
                      : desktopNotificationPermission === 'denied'
                        ? 'Blocked in browser settings'
                        : desktopNotificationPermission === 'unsupported'
                          ? 'Desktop notifications unavailable'
                          : 'Enable system notifications'}
                  </span>
                  <button
                    type="button"
                    onClick={handleEnableDesktopNotifications}
                    disabled={
                      desktopNotificationPermission === 'denied' ||
                      desktopNotificationPermission === 'unsupported' ||
                      pushSetupStatus === 'ready' ||
                      pushSetupStatus === 'loading'
                    }
                    className="shrink-0 whitespace-nowrap rounded-md bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {pushSetupStatus === 'loading'
                      ? 'Setting up...'
                      : pushSetupStatus === 'ready'
                        ? 'Enabled'
                        : desktopNotificationPermission === 'granted'
                          ? 'Retry Push Setup'
                          : 'Enable Desktop Notifications'}
                  </button>
                </div>
                {isAdmin ? (
                  <>
                    {/* Admin Header */}
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/80">
                      <div className="flex items-center gap-2">
                        <h3 className="whitespace-nowrap font-semibold text-slate-900 text-sm">Notifications</h3>
                        {adminUnreadCount > 0 && (
                          <span className="whitespace-nowrap bg-rose-100 text-rose-700 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                            {adminUnreadCount} unread
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                        {adminNotifications.some(isDeletableAdminNotification) && (
                          <button
                            type="button"
                            onClick={handleDeleteAllNotifications}
                            disabled={isDeletingAllNotifications || deletingNotificationIds.size > 0}
                            className="shrink-0 whitespace-nowrap text-[11px] font-medium text-rose-600 hover:text-rose-800 flex items-center gap-1 transition-colors hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Delete all notifications"
                          >
                            <Trash2 size={13} /> Delete all
                          </button>
                        )}
                        {adminUnreadCount > 0 && (
                          <button
                            type="button"
                            onClick={handleAdminMarkAllAsRead}
                            disabled={isDeletingAllNotifications}
                            className="shrink-0 whitespace-nowrap text-[11px] font-medium text-indigo-600 hover:text-indigo-800 flex items-center gap-1 transition-colors hover:underline cursor-pointer"
                            title="Mark all as read"
                          >
                            <CheckCheck size={13} /> Mark all read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsNotificationsOpen(false);
                            setAnnouncementForm({ title: '', message: '', type: 'ANNOUNCEMENT' });
                            setEditingAnnouncementId(null);
                            setShowAnnouncementModal(true);
                          }}
                          className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-md border border-indigo-100 cursor-pointer transition-colors"
                        >
                          <Plus size={13} /> New
                        </button>
                      </div>
                    </div>

                    {/* Admin Filter Tabs */}
                    <div className="flex items-center border-b border-slate-100 bg-white px-2 pt-1 gap-1 text-[11px] overflow-x-auto no-scrollbar">
                      <button
                        type="button"
                        onClick={() => setAdminTab('unread')}
                        className={`px-2.5 py-1.5 rounded-t-md font-medium border-b-2 transition-all shrink-0 cursor-pointer ${adminTab === 'unread'
                          ? 'border-indigo-600 text-indigo-600 bg-indigo-50/40'
                          : 'border-transparent text-slate-500 hover:text-slate-700'
                          }`}
                      >
                        Unread ({unreadAdminList.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminTab('all')}
                        className={`px-2.5 py-1.5 rounded-t-md font-medium border-b-2 transition-all shrink-0 cursor-pointer ${adminTab === 'all'
                          ? 'border-indigo-600 text-indigo-600 bg-indigo-50/40'
                          : 'border-transparent text-slate-500 hover:text-slate-700'
                          }`}
                      >
                        All ({adminNotifications.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminTab('read')}
                        className={`px-2.5 py-1.5 rounded-t-md font-medium border-b-2 transition-all shrink-0 cursor-pointer ${adminTab === 'read'
                          ? 'border-indigo-600 text-indigo-600 bg-indigo-50/40'
                          : 'border-transparent text-slate-500 hover:text-slate-700'
                          }`}
                      >
                        Read ({readAdminList.length})
                      </button>
                    </div>

                    {/* Admin Items List */}
                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-100/80">
                      {filteredAdminNotifications.length === 0 ? (
                        <div className="p-6 text-center text-slate-400">
                          {adminTab === 'unread' ? (
                            <>
                              <CheckCircle2 className="h-8 w-8 mx-auto mb-1.5 text-emerald-500 opacity-80" />
                              <p className="font-semibold text-slate-700 text-xs">All Caught Up!</p>
                              <p className="text-[10px] text-slate-400 mt-0.5">No unread notifications at the moment.</p>
                            </>
                          ) : (
                            <>
                              <Bell className="h-8 w-8 mx-auto mb-1.5 text-slate-300 opacity-60" />
                              <p className="font-medium text-slate-600 text-xs">No notifications in this tab</p>
                            </>
                          )}
                        </div>
                      ) : (
                        filteredAdminNotifications.slice(0, 30).map((item, idx) => (
                          <div
                            key={item._id || item.id || idx}
                            onClick={() => handleAdminNotificationClick(item)}
                            className={`p-3 transition-colors flex items-start gap-2.5 cursor-pointer group ${!item.isRead ? 'bg-indigo-50/30 hover:bg-indigo-50/60' : 'hover:bg-slate-50 opacity-85'
                              }`}
                          >
                            <div className={`p-1.5 rounded-lg border shrink-0 mt-0.5 ${getNotificationBg(item.type)}`}>
                              {getNotificationIcon(item.type)}
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <p className={`text-xs break-words leading-snug ${!item.isRead ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'}`}>
                                  {item.title}
                                </p>
                                {!item.isRead && (
                                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 shrink-0 mt-1" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 mt-1 leading-relaxed break-words whitespace-pre-wrap">
                                {item.message}
                              </p>
                              <div className="flex items-center justify-between mt-1.5 text-[10px] text-slate-400">
                                <span>{formatNotificationDate(item.createdAt)}</span>
                                <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                  {item.category === 'announcement' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleAnnouncementEdit(item);
                                        }}
                                        className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                                        title="Edit"
                                      >
                                        <Edit3 size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleAnnouncementDelete(item._id || item.id);
                                        }}
                                        className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                        title="Delete"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </>
                                  )}
                                  {isDeletableAdminNotification(item) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteNotification(item);
                                      }}
                                      disabled={deletingNotificationIds.has(item._id || item.id) || isDeletingAllNotifications}
                                      className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                      title="Delete notification"
                                      aria-label="Delete notification"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  )}
                                  {item.link && (
                                    <span className="text-indigo-600 font-medium flex items-center gap-0.5 text-[10px]">
                                      Open <ExternalLink size={10} />
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Admin Footer */}
                    <div className="flex items-center justify-between border-t border-slate-100 px-3.5 py-2.5 bg-slate-50/60">
                      <button
                        type="button"
                        onClick={() => {
                          setIsNotificationsOpen(false);
                          setShowAllAnnouncementsModal(true);
                        }}
                        className="text-[11px] font-medium text-slate-600 hover:text-indigo-600 transition-colors cursor-pointer"
                      >
                        View all Announcements
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsNotificationsOpen(false);
                          navigate('/attendance/leave-request');
                          if (setCurrentTab) {
                            setCurrentTab(pathToTab['/attendance/leave-request'] || 'admin-leave-requests');
                          }
                        }}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-0.5 cursor-pointer"
                      >
                        All Requests &rarr;
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Employee / TL Isolated View */}
                    <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50/80 border-b border-slate-100">
                      <span className="text-xs font-semibold text-slate-800">
                        Notifications ({employeeUnreadCount} unread)
                      </span>
                      <div className="flex items-center gap-2">
                        {employeeNotifications.length > 0 && (
                          <button
                            type="button"
                            onClick={handleDeleteAllNotifications}
                            disabled={isDeletingAllNotifications || deletingNotificationIds.size > 0}
                            className="text-[11px] font-medium text-rose-600 hover:text-rose-700 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <Trash2 size={13} /> Delete all
                          </button>
                        )}
                        {employeeUnreadCount > 0 && (
                          <button
                            type="button"
                            onClick={handleEmployeeMarkAllAsRead}
                            disabled={isDeletingAllNotifications}
                            className="text-[11px] font-medium text-indigo-600 hover:text-indigo-700 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <CheckCheck size={13} /> Mark all read
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Employee Filter Tabs */}
                    <div className="flex items-center border-b border-slate-100 bg-white px-2 pt-1 gap-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setEmployeeTab('unread')}
                        className={`px-2.5 py-1.5 rounded-t-md font-medium border-b-2 transition-all cursor-pointer ${employeeTab === 'unread'
                          ? 'border-indigo-600 text-indigo-600 bg-indigo-50/40'
                          : 'border-transparent text-slate-500 hover:text-slate-700'
                          }`}
                      >
                        Unread ({employeeNotifications.filter((n) => !n.isRead).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmployeeTab('all')}
                        className={`px-2.5 py-1.5 rounded-t-md font-medium border-b-2 transition-all cursor-pointer ${employeeTab === 'all'
                          ? 'border-indigo-600 text-indigo-600 bg-indigo-50/40'
                          : 'border-transparent text-slate-500 hover:text-slate-700'
                          }`}
                      >
                        All ({employeeNotifications.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmployeeTab('read')}
                        className={`px-2.5 py-1.5 rounded-t-md font-medium border-b-2 transition-all cursor-pointer ${employeeTab === 'read'
                          ? 'border-indigo-600 text-indigo-600 bg-indigo-50/40'
                          : 'border-transparent text-slate-500 hover:text-slate-700'
                          }`}
                      >
                        Read ({employeeNotifications.filter((n) => n.isRead).length})
                      </button>
                    </div>

                    {/* Employee Items List */}
                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                      {filteredEmployeeNotifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400">
                          No notifications available
                        </div>
                      ) : (
                        filteredEmployeeNotifications.map((notif) => (
                          <div
                            key={notif._id}
                            onClick={() => handleEmployeeNotificationClick(notif)}
                            className={`p-3 sm:p-3.5 flex items-start gap-2.5 cursor-pointer hover:bg-slate-50/80 transition-colors ${!notif.isRead ? 'bg-indigo-50/30' : ''
                              }`}
                          >
                            <div className="mt-0.5 shrink-0 text-slate-500">
                              {notif.type === 'SYSTEM' ? (
                                <CheckCircle2 size={15} className="text-indigo-600" />
                              ) : notif.type === 'ANNOUNCEMENT' ? (
                                <Bell size={15} className="text-amber-500" />
                              ) : (
                                <AlertCircle size={15} className="text-slate-400" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0 text-xs">
                              <div className="font-semibold text-slate-800 flex justify-between items-start gap-2">
                                <span className="break-words leading-snug">{notif.title}</span>
                                <span className="text-[10px] text-slate-400 font-mono shrink-0 mt-0.5">
                                  {formatNotificationDate(notif.createdAt)}
                                </span>
                              </div>
                              <p className="text-slate-600 mt-1 text-[11px] leading-relaxed break-words whitespace-pre-wrap">
                                {notif.message}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteNotification(notif);
                              }}
                              disabled={deletingNotificationIds.has(notif._id || notif.id) || isDeletingAllNotifications}
                              className="mt-0.5 shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              title="Delete notification"
                              aria-label="Delete notification"
                            >
                              <Trash2 size={13} />
                            </button>
                            {!notif.isRead && (
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 self-center shrink-0 ml-1" />
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Profile Menu Dropdown */}
          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => {
                setIsProfileMenuOpen((prev) => !prev);
                setIsNotificationsOpen(false);
              }}
              className="flex items-center gap-2.5 p-1 pl-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer bg-transparent font-poppins"
            >
              <div className="relative shrink-0">
                <EmployeeAvatar
                  employee={headerProfileData}
                  user={user}
                  src={displayPhoto}
                  forceCompanyLogo={isProfilePhotoReset}
                  alt={`${displayName || 'User'} profile`}
                  className="h-8 w-8 shadow-xs"
                />
              </div>

              <div className="hidden sm:flex items-center pr-1">
                <span className="text-xs sm:text-[13px] font-medium tracking-wide text-white uppercase font-poppins">
                  {displayName || 'HARSH KOTHARI'}
                </span>
              </div>
            </button>

            {/* Profile Dropdown */}
            {isProfileMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] bg-white border border-slate-200/80 rounded-xl shadow-card z-50 py-1 divide-y divide-slate-100 animate-fade-in">
                <div
                  onClick={handleOpenProfile}
                  className="px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer hover:bg-slate-50 transition-colors"
                  title="View full profile"
                >
                  <EmployeeAvatar
                    employee={headerProfileData}
                    user={user}
                    src={displayPhoto}
                    forceCompanyLogo={isProfilePhotoReset}
                    alt={`${displayName || 'User'} profile`}
                    className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50"
                  />
                  <div className="overflow-hidden min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{displayName}</p>
                    <p className="text-[10px] text-slate-400 truncate">{displayEmail}</p>
                  </div>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={handleOpenProfile}
                    className="w-full px-3.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2 transition-colors cursor-pointer text-left"
                  >
                    <User size={14} className="text-slate-400" />
                    <span>My Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCheckOut();
                      setIsProfileMenuOpen(false);
                      notificationSocketCleanupRef.current?.();
                      if (onSignOut) onSignOut();
                    }}
                    className="w-full px-3.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50/80 flex items-center gap-2 transition-colors cursor-pointer text-left"
                  >
                    <LogOut size={14} className="text-rose-500" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>


        </div>
      </div>

      {/* =======================================================
          GLOBAL MODALS (Portaled to body for unrestricted z-index)
          ======================================================= */}
      {typeof document !== 'undefined' && createPortal(
        <>
          {/* Post / Edit Announcement Modal */}
          {showAnnouncementModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm animate-fade-in sm:p-5">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="announcement-modal-title"
                className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/40 bg-white shadow-2xl"
              >
                <div className="flex items-start justify-between gap-4 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 px-5 py-5 text-white sm:px-7">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                      <Megaphone className="h-5 w-5 text-indigo-100" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-200">Company communication</p>
                      <h3 id="announcement-modal-title" className="mt-1 text-lg font-bold tracking-tight sm:text-xl">
                        {editingAnnouncementId ? 'Edit announcement' : 'Post an announcement'}
                      </h3>
                      <p className="mt-1 text-xs text-slate-300">Share a clear update with the right people.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAnnouncementModal(false);
                      setAnnouncementForm({ title: '', message: '', type: 'ANNOUNCEMENT' });
                      setAnnouncementAudience({ targetType: 'ALL', targetRole: 'ALL', targetUserIds: [], targetDepartmentIds: [] });
                      setEditingAnnouncementId(null);
                    }}
                    disabled={isSubmittingAnnouncement}
                    aria-label="Close announcement editor"
                    className="rounded-lg p-2 text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid gap-5 overflow-y-auto p-4 sm:p-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(250px,0.65fr)]">
                  <div className="space-y-4">
                  <div>
                    <label htmlFor="announcement-title" className="mb-1.5 block text-xs font-semibold text-slate-700">Announcement title</label>
                    <input
                      id="announcement-title"
                      type="text"
                      placeholder="What should everyone know?"
                      value={announcementForm.title}
                      onChange={(e) => setAnnouncementForm({ ...announcementForm, title: e.target.value })}
                      maxLength={120}
                      disabled={isSubmittingAnnouncement}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50"
                    />
                    <p className="mt-1 text-right text-[10px] text-slate-400">{announcementForm.title.length}/120</p>
                  </div>

                  <div>
                    <label htmlFor="announcement-message" className="mb-1.5 block text-xs font-semibold text-slate-700">Message</label>
                    <textarea
                      id="announcement-message"
                      placeholder="Write the details and any action employees should take..."
                      value={announcementForm.message}
                      onChange={(e) => setAnnouncementForm({ ...announcementForm, message: e.target.value })}
                      rows="6"
                      maxLength={4000}
                      disabled={isSubmittingAnnouncement}
                      className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50"
                    />
                    <p className="mt-1 text-right text-[10px] text-slate-400">{announcementForm.message.length}/4000</p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <label htmlFor="announcement-audience" className="mb-1.5 block text-xs font-semibold text-slate-700">Audience</label>
                    <select
                      id="announcement-audience"
                      value={announcementAudience.targetType}
                      onChange={(event) => setAnnouncementAudience({
                        targetType: event.target.value,
                        targetRole: 'ALL',
                        targetUserIds: [],
                        targetDepartmentIds: [],
                      })}
                      disabled={isSubmittingAnnouncement}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-100"
                    >
                      <option value="ALL">Everyone</option>
                      <option value="ROLE">Role</option>
                      <option value="PERSON">Specific employee(s)</option>
                      <option value="DEPARTMENT">Department(s)</option>
                    </select>
                    <p className="mt-1.5 text-[11px] leading-5 text-slate-500">Choose who receives this update. You can target the whole company or a specific group.</p>
                  </div>

                  {announcementAudience.targetType === 'ROLE' && (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Choose role</label>
                      <select
                        value={announcementAudience.targetRole}
                        onChange={(event) => setAnnouncementAudience((current) => ({
                          ...current,
                          targetRole: event.target.value,
                        }))}
                        disabled={isSubmittingAnnouncement}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                      >
                        <option value="ALL" disabled>Select a role</option>
                        <option value="employee">Employee</option>
                        <option value="team lead">Team Lead</option>
                        <option value="intern">Intern</option>
                        <option value="hr">HR</option>
                        <option value="admin">Admin</option>
                        <option value="Accountant">Accountant</option>
                        <option value="CA">CA</option>
                      </select>
                    </div>
                  )}

                  {announcementAudience.targetType === 'PERSON' && (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Choose employee(s)</label>
                      <select
                        multiple
                        size="5"
                        value={announcementAudience.targetUserIds}
                        onChange={(event) => setAnnouncementAudience((current) => ({
                          ...current,
                          targetUserIds: Array.from(event.target.selectedOptions, (option) => option.value),
                        }))}
                        disabled={isLoadingAnnouncementRecipients || announcementRecipients.employees.length === 0}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                      >
                        {announcementRecipients.employees.map((employee) => (
                          <option key={employee.id} value={employee.id}>
                            {employee.name}{employee.department ? ` · ${employee.department}` : ''}{employee.email ? ` (${employee.email})` : ''}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {isLoadingAnnouncementRecipients
                          ? 'Loading employees…'
                          : announcementRecipients.employees.length
                            ? 'Use Ctrl/Cmd to select multiple employees.'
                            : 'No active employees are available.'}
                      </p>
                    </div>
                  )}

                  {announcementAudience.targetType === 'DEPARTMENT' && (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Choose department(s)</label>
                      <select
                        multiple
                        size="4"
                        value={announcementAudience.targetDepartmentIds}
                        onChange={(event) => setAnnouncementAudience((current) => ({
                          ...current,
                          targetDepartmentIds: Array.from(event.target.selectedOptions, (option) => option.value),
                        }))}
                        disabled={isLoadingAnnouncementRecipients || announcementRecipients.departments.length === 0}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                      >
                        {announcementRecipients.departments.map((department) => (
                          <option key={department.id} value={department.id}>{department.name}</option>
                        ))}
                      </select>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {isLoadingAnnouncementRecipients
                          ? 'Loading departments…'
                          : announcementRecipients.departments.length
                            ? 'Every active employee in the selected department(s) will receive it.'
                            : 'No active departments with employees are available.'}
                      </p>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAnnouncementForm({ title: '', message: '', type: 'ANNOUNCEMENT' });
                        setAnnouncementAudience({ targetType: 'ALL', targetRole: 'ALL', targetUserIds: [], targetDepartmentIds: [] });
                        setEditingAnnouncementId(null);
                        setShowAnnouncementModal(false);
                      }}
                      disabled={isSubmittingAnnouncement}
                      className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAnnouncementSubmit}
                      disabled={
                        !announcementForm.title.trim() ||
                        !announcementForm.message.trim() ||
                        isSubmittingAnnouncement ||
                        isLoadingAnnouncementRecipients ||
                        (announcementAudience.targetType === 'ROLE' && announcementAudience.targetRole === 'ALL') ||
                        (announcementAudience.targetType === 'PERSON' && announcementAudience.targetUserIds.length === 0) ||
                        (announcementAudience.targetType === 'DEPARTMENT' && announcementAudience.targetDepartmentIds.length === 0)
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Megaphone size={14} />
                      {isSubmittingAnnouncement ? 'Publishing…' : editingAnnouncementId ? 'Save changes' : 'Publish announcement'}
                    </button>
                  </div>
                  </div>

                  <aside className="hidden lg:block">
                    <div className="sticky top-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                      <div className="bg-gradient-to-br from-indigo-700 to-violet-700 p-4 text-white">
                        <div className="flex items-center justify-between gap-3">
                          <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide">Preview</span>
                          <Megaphone size={17} className="text-indigo-100" />
                        </div>
                        <h4 className="mt-5 break-words text-base font-bold leading-6">
                          {announcementForm.title.trim() || 'Your announcement title'}
                        </h4>
                        <p className="mt-2 line-clamp-6 whitespace-pre-wrap break-words text-xs leading-5 text-indigo-50">
                          {announcementForm.message.trim() || 'The announcement message will appear here as employees see it.'}
                        </p>
                      </div>
                      <div className="space-y-2 p-4">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Sending to</p>
                        <p className="text-xs font-semibold text-slate-800">
                          {announcementAudience.targetType === 'ROLE'
                            ? announcementAudience.targetRole === 'ALL' ? 'Select a role' : announcementAudience.targetRole
                            : announcementAudience.targetType === 'PERSON'
                              ? `${announcementAudience.targetUserIds.length} selected employee${announcementAudience.targetUserIds.length === 1 ? '' : 's'}`
                              : announcementAudience.targetType === 'DEPARTMENT'
                                ? `${announcementAudience.targetDepartmentIds.length} selected department${announcementAudience.targetDepartmentIds.length === 1 ? '' : 's'}`
                                : 'Everyone'}
                        </p>
                        <p className="text-[10px] leading-4 text-slate-500">
                          {announcementAudience.targetType === 'ALL'
                            ? 'All active employees will receive this announcement.'
                            : 'Only the selected audience will receive this announcement.'}
                        </p>
                      </div>
                    </div>
                  </aside>
                </div>
              </div>
            </div>
          )}

          {/* View All Announcements Modal */}
          {showAllAnnouncementsModal && (
            <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white w-full max-w-xl rounded-xl shadow-xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[80vh]">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                  <h3 className="text-xs font-semibold text-slate-900">All Announcements</h3>
                  <button
                    type="button"
                    onClick={() => setShowAllAnnouncementsModal(false)}
                    className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="p-4 overflow-y-auto space-y-3 flex-1">
                  {isLoadingAnnouncements ? (
                    <div className="text-center py-6 text-xs text-slate-400">
                      Loading announcements…
                    </div>
                  ) : announcements.length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                      No announcements
                    </div>
                  ) : (
                    announcements.map((announcement, index) => (
                      <div key={announcement._id || index} className="min-w-0 p-3 rounded-lg bg-slate-50/60 border border-slate-100">
                        <div className="flex min-w-0 items-start justify-between gap-3">
                          <h4 className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] text-xs font-semibold text-slate-900">{announcement.title}</h4>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {formatNotificationDate(announcement.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs text-slate-600">{announcement.message}</p>
                        {isAdmin && (
                          <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-slate-200/60 pt-1.5">
                            <button
                              onClick={() => handleAnnouncementEdit(announcement)}
                              className="flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </button>
                            <button
                              onClick={() => handleAnnouncementDelete(announcement._id || announcement.id)}
                              className="flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/50 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAllAnnouncementsModal(false)}
                    className="bg-slate-900 text-white px-4 py-1.5 rounded-lg text-xs font-medium hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Confirmation Dialog from useConfirm */}
          {confirmationDialog}
        </>,
        document.body
      )}
    </header>
  );
};

export default Header;