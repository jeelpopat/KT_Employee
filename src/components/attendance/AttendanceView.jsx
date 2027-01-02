import React, { useState, useEffect, useRef } from 'react';
import { LoadingScreen } from '../common/Loader.jsx';
import {
  Clock, Calendar, Search, RotateCcw,
  CheckCircle2, AlertTriangle, PlayCircle, StopCircle, Coffee, Loader2, MapPin
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import api from '../../api/axios.js';
import { getTodayAttendance } from '../../services/attendanceService.js';
import { useAttendanceRules } from '../../hooks/useAttendanceRules.js';
import {
  computeNineHourTimeline,
  isTodayDate,
  formatISOToLocalTime,
  normalizeAttendanceRecord,
  deriveAttendanceStatus,
  deduplicateAttendanceRecordsByDate,
  getAttendanceTimelineRecords,
  filterAttendanceRecordsByMonth,
} from '../../utils/timelineUtils.js';
import {
  DEFAULT_SATURDAY_HOLIDAY_WEEKS,
  expandHolidayDates,
  isAttendanceHoliday,
  normalizeSaturdayHolidayWeeks
} from '../../utils/holidayUtils.js';

const getCurrentMonthString = () => {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
};

const getAttendanceSummary = (payload, depth = 0) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || depth > 3) return {};
  if (payload.summary && typeof payload.summary === 'object') return payload.summary;

  for (const key of ['data', 'result', 'payload', 'response']) {
    const summary = getAttendanceSummary(payload[key], depth + 1);
    if (Object.keys(summary).length > 0) return summary;
  }

  return {};
};

export const AttendanceView = () => {
  const { userRole } = useApp();
  const { attendanceRules } = useAttendanceRules();
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [attendanceError, setAttendanceError] = useState('');
  const [holidayError, setHolidayError] = useState('');
  const [holidayDates, setHolidayDates] = useState([]);
  const [saturdayHolidayWeeks, setSaturdayHolidayWeeks] = useState(DEFAULT_SATURDAY_HOLIDAY_WEEKS);
  const [holidaysLoaded, setHolidaysLoaded] = useState(false);
  const [summaryStats, setSummaryStats] = useState({
    totalWorkingHours: 0,
    presentDays: 0,
    absentDays: 0,
    halfDays: 0,
    averageWorkingHours: 0
  });
  const [isLoading, setIsLoading] = useState(true);

  const [activeFilterTab, setActiveFilterTab] = useState('10days');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('all');
  const [selectedMonthStr, setSelectedMonthStr] = useState(getCurrentMonthString);
  const latestAttendanceRequest = useRef(0);

  const fetchHolidayDates = async () => {
    setHolidayError('');
    const errors = [];
    try {
      const response = await api.get('/api/holiday/all', { skipCache: true });
      const payload = response.data;
      const holidays = Array.isArray(payload)
        ? payload
        : payload?.holidays || payload?.data?.holidays || payload?.data;
      if (!Array.isArray(holidays)) {
        throw new Error('Holiday response has an invalid format.');
      }

      setHolidayDates(expandHolidayDates(holidays.filter((holiday) => holiday && holiday.isDefault !== true)));
    } catch (error) {
      console.error('Failed to fetch holidays for attendance:', error);
      errors.push('Could not verify official holidays. Some holiday dates may still appear.');
    }

    try {
      const settingsResponse = await api.get('/api/office/settings', { skipCache: true });
      const settingsPayload = settingsResponse.data?.settings ||
        settingsResponse.data?.data?.settings ||
        settingsResponse.data?.data ||
        settingsResponse.data;
      if (settingsResponse.data?.success === false || !settingsPayload || typeof settingsPayload !== 'object') {
        throw new Error(settingsResponse.data?.message || 'Office schedule settings have an invalid format.');
      }
      setSaturdayHolidayWeeks(normalizeSaturdayHolidayWeeks(settingsPayload?.saturdayHolidayWeeks));
    } catch (error) {
      console.error('Failed to fetch Saturday schedule settings for attendance:', error);
      try {
        const savedSettings = JSON.parse(localStorage.getItem('kt_office_settings') || '{}');
        setSaturdayHolidayWeeks(normalizeSaturdayHolidayWeeks(savedSettings?.saturdayHolidayWeeks));
      } catch (storageError) {
        console.warn('Could not read cached Saturday schedule:', storageError);
        setSaturdayHolidayWeeks(DEFAULT_SATURDAY_HOLIDAY_WEEKS);
      }
      errors.push("Could not load company Saturday settings; using this browser's saved schedule or the default 2nd and 4th Saturdays.");
    } finally {
      setHolidayError(errors.join(' '));
      setHolidaysLoaded(true);
    }
  };

  useEffect(() => {
    // Purge any stale rejection overrides from localStorage so real server data is always loaded
    try {
      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('kt_attendance_rejected_') || key.startsWith('kt_rejection_reason_')) {
          localStorage.removeItem(key);
        }
      });
    } catch (e) {}
  }, []);

  useEffect(() => {
    fetchHolidayDates();
  }, []);

  const fetchAttendance = async (isSilent = false) => {
    const requestId = ++latestAttendanceRequest.current;
    if (!isSilent) setIsLoading(true);

    try {
      let endpoint = `/api/employee-panel/attendance/timeline`;
      let requestParams = undefined;

      if (activeFilterTab === 'month' && selectedMonthStr) {
        const [year, month] = selectedMonthStr.split('-');
        const startDate = `${year}-${month}-01`;
        const endD = new Date(Number(year), Number(month), 0);
        const endDate = `${endD.getFullYear()}-${String(endD.getMonth() + 1).padStart(2, '0')}-${String(endD.getDate()).padStart(2, '0')}`;
        requestParams = { startDate, endDate };
      } else if (activeFilterTab === 'month') {
        requestParams = { filter: 'thisMonth' };
      } else if (activeFilterTab === '10days') {
        requestParams = { filter: 'last10days' };
      } else if (activeFilterTab === '7days') {
        requestParams = { filter: 'last7days' };
      } else if (activeFilterTab === 'today') {
        requestParams = { filter: 'today' };
      }

      // Fetch timeline records and authoritative today's attendance simultaneously
      const [tlResponse, todayResponse] = await Promise.allSettled([
        api.get(endpoint, { params: requestParams, skipCache: true }),
        activeFilterTab === 'today' ? Promise.resolve(null) : getTodayAttendance()
      ]);

      if (requestId !== latestAttendanceRequest.current) return;

      let data = [];
      let summary = {};
      if (tlResponse.status === 'fulfilled') {
        const records = getAttendanceTimelineRecords(tlResponse.value.data);
        if (records) {
          data = records;
          summary = getAttendanceSummary(tlResponse.value.data);
          setAttendanceError('');
        } else {
          console.error('Attendance timeline response did not contain a records array.');
          setAttendanceError('Could not read attendance history. Please try again.');
        }
      } else {
        console.error('Failed to fetch attendance timeline:', tlResponse.reason);
        setAttendanceError('Could not load attendance history. Please try again.');
      }

      let todayDoc = null;
      const todayPayload = todayResponse.status === 'fulfilled' && todayResponse.value
        ? todayResponse.value.data
        : activeFilterTab === 'today' && tlResponse.status === 'fulfilled'
          ? tlResponse.value.data
          : null;
      const todayRecords = getAttendanceTimelineRecords(todayPayload);
      if (todayRecords) {
        todayDoc = todayRecords.find((record) =>
          isTodayDate(record?.date) ||
          isTodayDate(record?.createdAt) ||
          (record?.checkInTime && isTodayDate(record.checkInTime))
        ) || null;
      }

      const today = new Date();
      const todayLocalStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const todayStr = todayLocalStr;

      // Purge any stale rejection flags from localStorage
      localStorage.removeItem('kt_attendance_rejected_' + todayStr);
      localStorage.removeItem('kt_attendance_rejected_' + todayLocalStr);
      localStorage.removeItem('kt_rejection_reason_' + todayStr);
      localStorage.removeItem('kt_rejection_reason_' + todayLocalStr);

      const todayStatusLower = String(todayDoc?.status || '').toLowerCase();
      const todayApprvLower = String(todayDoc?.approvalStatus || '').toLowerCase();
      const todayAdminLower = String(todayDoc?.adminStatus || '').toLowerCase();

      // Only reject if authoritative server record explicitly states rejection
      const isTodayRejected = Boolean(
        todayDoc?.isRejected === true ||
        todayStatusLower === 'rejected' ||
        todayStatusLower.includes('reject') ||
        todayApprvLower === 'rejected' ||
        todayApprvLower.includes('reject') ||
        todayAdminLower === 'rejected' ||
        todayAdminLower.includes('reject')
      );

      // Merge authoritative today's state into attendance records
      let todayFound = false;
      const mergedRecords = data.map((record) => {
        const isRecToday = isTodayDate(record.date) || isTodayDate(record.checkInTime);
        if (isRecToday) {
          todayFound = true;
          const statusLower = String(record.status || todayDoc?.status || '').toLowerCase();
          const apprvLower = String(record.approvalStatus || todayDoc?.approvalStatus || '').toLowerCase();
          const adminLower = String(record.adminStatus || todayDoc?.adminStatus || '').toLowerCase();

          const isRej = Boolean(
            isTodayRejected ||
            record.isRejected === true ||
            statusLower === 'rejected' ||
            statusLower.includes('reject') ||
            apprvLower === 'rejected' ||
            apprvLower.includes('reject') ||
            adminLower === 'rejected' ||
            adminLower.includes('reject')
          );

          if (isRej) {
            return {
              ...record,
              ...(todayDoc || {}),
              status: 'rejected',
              approvalStatus: 'rejected',
              isRejected: true,
              rejectionReason: todayDoc?.rejectionReason || record.rejectionReason || 'Rejected by admin',
              timelineSegments: [],
              totalWorkTime: 0,
              totalWorkTimeDisplay: '0h'
            };
          } else if (todayDoc) {
            return {
              ...record,
              ...todayDoc,
              status: todayDoc.status || record.status,
              approvalStatus: todayDoc.approvalStatus || record.approvalStatus,
              timelineSegments: record.timelineSegments || todayDoc.timelineSegments || []
            };
          }
        }
        return record;
      });

      // If today's record wasn't returned by timeline API but exists with verified check-in or was rejected today, ensure it appears
      const hasTodayValidAttendance = Boolean(
        isTodayRejected ||
        (todayDoc && (
          (todayDoc.checkInTime && todayDoc.checkInTime !== '--:--' && todayDoc.checkInTime !== '00:00:00') ||
          (todayDoc.status && !['not_checked_in', 'not-checked-in', 'not checked in', 'absent', 'none', 'idle'].includes(String(todayDoc.status).toLowerCase()))
        ))
      );
      if (!todayFound && hasTodayValidAttendance && (activeFilterTab === 'today' || activeFilterTab === '10days' || activeFilterTab === '7days' || activeFilterTab === 'month')) {
        mergedRecords.push({
          _id: todayDoc?._id || `today-${todayStr}`,
          date: todayDoc?.date || new Date().toISOString(),
          checkInTime: todayDoc?.checkInTime || todayDoc?.inTime || (isTodayRejected ? '--:--' : null),
          checkOutTime: todayDoc?.checkOutTime || todayDoc?.outTime,
          status: isTodayRejected ? 'rejected' : (todayDoc?.status || 'present'),
          approvalStatus: isTodayRejected ? 'rejected' : todayDoc?.approvalStatus,
          isRejected: isTodayRejected,
          rejectionReason: isTodayRejected ? (todayDoc?.rejectionReason || 'Rejected by admin') : undefined,
          timelineSegments: isTodayRejected ? [] : (todayDoc?.timelineSegments || []),
          totalWorkTime: isTodayRejected ? 0 : (todayDoc?.totalWorkTime || 0),
          totalWorkTimeDisplay: isTodayRejected ? '0h' : (todayDoc?.totalWorkTimeDisplay || '0h'),
          totalBreakTime: isTodayRejected ? 0 : (todayDoc?.totalBreakTime || 0)
        });
      }

      const sortedRecords = [...mergedRecords].sort((a, b) => new Date(b.date || b.checkInTime) - new Date(a.date || a.checkInTime));
      // Normalize records without inventing a checkout time.
      const normalizedRecords = sortedRecords.map(normalizeAttendanceRecord);
      const visibleRecords = userRole === 'hr'
        ? deduplicateAttendanceRecordsByDate(normalizedRecords)
        : normalizedRecords;
      setAttendanceRecords(visibleRecords);

      let totalWorkHrs = summary.totalWorkingHours || 0;
      if (visibleRecords.length > 0) {
        const computedTotal = visibleRecords.reduce((acc, r) => acc + (r.isRejected ? 0 : (parseFloat(r.totalWorkTime) || 0)), 0);
        if (computedTotal > totalWorkHrs) {
          totalWorkHrs = Number(computedTotal.toFixed(1));
        }
      }

      setSummaryStats({
        totalWorkingHours: totalWorkHrs,
        presentDays: summary.presentDays || visibleRecords.filter(r => (r.status === 'present' || r.checkInTime) && !r.isRejected && r.status !== 'rejected').length,
        absentDays: (summary.absentDays || 0) + (isTodayRejected ? 1 : 0),
        halfDays: summary.halfDays || 0,
        averageWorkingHours: summary.averageWorkingHours || (visibleRecords.length > 0 ? Number((totalWorkHrs / visibleRecords.length).toFixed(1)) : 0)
      });

    } catch (error) {
      if (requestId !== latestAttendanceRequest.current) return;
      console.error("Failed to fetch timeline attendance:", error);
      setAttendanceError('Could not load attendance history. Please try again.');
      setAttendanceRecords([]);
    } finally {
      if (requestId === latestAttendanceRequest.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAttendance(false);

    // Silent background auto-refresh every 12 seconds
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchAttendance(true);
    }, 12000);

    const handleFocus = () => fetchAttendance(true);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') fetchAttendance(true);
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      latestAttendanceRequest.current += 1;
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeFilterTab, selectedMonthStr]);

  const isHolidayRecord = (record) => isAttendanceHoliday(
    record.date || record.checkInTime || record.inTime,
    holidayDates,
    saturdayHolidayWeeks
  );
  const hasNoAttendance = (record) => {
    const status = String(record.status || '').toLowerCase().replace(/[-_]/g, ' ').trim();
    const otherStatuses = [
      record.approvalStatus,
      record.adminStatus,
      record.checkInStatus,
      record.leaveStatus
    ].map((value) => String(value || '').toLowerCase());
    const checkInTime = String(record.checkInTime || record.inTime || record.checkIn || '').trim();
    const hasCheckIn = Boolean(
      checkInTime &&
      !['--:--', 'null', 'undefined', '00:00', '00:00:00'].includes(checkInTime)
    );

    return !hasCheckIn &&
      !record.isRejected &&
      !record.isPending &&
      !['leave', 'on leave', 'pending', 'rejected'].some((value) => status.includes(value)) &&
      !otherStatuses.some((value) => value.includes('leave') || value.includes('pending') || value.includes('reject')) &&
      !['present', 'late', 'half day', 'checked in', 'on break', 'completed'].includes(status);
  };
  const monthRecords = activeFilterTab === 'month'
    ? filterAttendanceRecordsByMonth(attendanceRecords, selectedMonthStr)
    : attendanceRecords;
  const excludedHolidayAbsences = monthRecords.filter((record) =>
    isHolidayRecord(record) && hasNoAttendance(record)
  ).length;
  const absentDaysWithoutHolidays = Math.max(0, summaryStats.absentDays - excludedHolidayAbsences);

  const filteredRecords = monthRecords.filter(record => {
    if (isHolidayRecord(record)) return false;
    const matchesSearch = (record.date || '').includes(searchQuery);
    const matchesStatus = selectedStatusFilter === 'all' || 
      (record.status || '').toLowerCase() === selectedStatusFilter.toLowerCase() ||
      (selectedStatusFilter === 'rejected' && (record.isRejected || (record.status || '').toLowerCase().includes('reject')));
    return matchesSearch && matchesStatus;
  });

  const getDayName = (dateString) => {
    if (!dateString) return 'Unknown Day';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return date.toLocaleDateString('en-US', { weekday: 'long' });
  };

  const getMonthDate = (dateString) => {
    if (!dateString) return { day: '--', month: '---' };
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return { day: '--', month: '---' };
    return {
      day: date.toLocaleDateString('en-US', { day: '2-digit' }),
      month: date.toLocaleDateString('en-US', { month: 'short' })
    };
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">

      {(attendanceError || holidayError) && (
        <div role="alert" className="flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{[attendanceError, holidayError].filter(Boolean).join(' ')}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (attendanceError) fetchAttendance(false);
              if (holidayError) fetchHolidayDates();
            }}
            className="shrink-0 font-semibold underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 font-poppins">
        {[
          { label: 'Total Hours', value: `${summaryStats.totalWorkingHours.toFixed(1)}h` },
          { label: 'Present Days', value: summaryStats.presentDays },
          { label: 'Absent Days', value: absentDaysWithoutHolidays },
          { label: 'Half Days', value: summaryStats.halfDays },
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
                {item.value}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200/80 rounded-xl p-3 flex flex-col md:flex-row items-center justify-between gap-4 transition-all shadow-xs">

        <div className="flex items-center gap-1.5 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
          {[
            { id: 'today', label: 'Today' },
            { id: '7days', label: 'Last 7 Days' },
            { id: '10days', label: 'Last 10 Days' },
            { id: 'month', label: 'Monthly View' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveFilterTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${activeFilterTab === tab.id
                  ? 'bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200/80 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">

          {activeFilterTab === 'month' && (
            <div>
              <label htmlFor="monthPicker" className="sr-only">Select Month</label>
              <input
                id="monthPicker"
                name="monthPicker"
                type="month"
                value={selectedMonthStr}
                onChange={(e) => setSelectedMonthStr(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none transition-colors cursor-pointer"
              />
            </div>
          )}

          <div className="relative flex-1 sm:w-48">
            <label htmlFor="searchDate" className="sr-only">Search by Date</label>
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="searchDate"
              name="searchDate"
              type="text"
              placeholder="Search date..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>

          <div>
            <label htmlFor="statusFilter" className="sr-only">Filter by Status</label>
            <select
              id="statusFilter"
              name="statusFilter"
              value={selectedStatusFilter}
              onChange={e => setSelectedStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none transition-colors cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="present">Present / On Time</option>
              <option value="late">Late</option>
              <option value="half day">Half Day</option>
              <option value="absent">Absent</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <button
            onClick={() => { setActiveFilterTab('10days'); setSearchQuery(''); setSelectedStatusFilter('all'); }}
            className="p-2 text-slate-500 hover:text-slate-800 bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer shadow-xs"
            title="Reset Filters"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {isLoading || !holidaysLoaded ? (
          <div className="xl:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 skeleton-shimmer" />
                    <div className="space-y-1.5">
                      <div className="w-24 h-4 bg-slate-100 skeleton-shimmer rounded" />
                      <div className="w-16 h-3 bg-slate-100 skeleton-shimmer rounded" />
                    </div>
                  </div>
                  <div className="w-20 h-6 bg-slate-100 skeleton-shimmer rounded-full" />
                </div>
                <div className="pt-2 grid grid-cols-3 gap-2">
                  <div className="h-8 bg-slate-50 skeleton-shimmer rounded-lg" />
                  <div className="h-8 bg-slate-50 skeleton-shimmer rounded-lg" />
                  <div className="h-8 bg-slate-50 skeleton-shimmer rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="xl:col-span-2 flex flex-col items-center justify-center p-16 space-y-4 bg-white border border-slate-200/80 rounded-xl shadow-xs">
            <Calendar size={48} className="text-slate-300" />
            <span className="text-sm font-medium text-slate-500">No attendance records found for this criteria.</span>
          </div>
        ) : (
          filteredRecords.map((record) => {
            const dateObj = getMonthDate(record.date);
            const statusLabel = (record.status || 'unknown').toLowerCase();
            const isToday = isTodayDate(record.date) || isTodayDate(record.checkInTime);

            const isRecordRejected = Boolean(
              record.isRejected === true ||
              statusLabel === 'rejected' ||
              statusLabel.includes('reject') ||
              String(record.approvalStatus || '').toLowerCase().includes('reject') ||
              String(record.adminStatus || '').toLowerCase().includes('reject') ||
              String(record.checkInStatus || '').toLowerCase().includes('reject')
            );

            const isRecordPending = Boolean(
              !isRecordRejected && (
                record.isPending === true ||
                statusLabel.includes('pending') ||
                String(record.approvalStatus || '').toLowerCase().includes('pending') ||
                String(record.adminStatus || '').toLowerCase().includes('pending') ||
                String(record.checkInStatus || '').toLowerCase().includes('pending') ||
                record.isApproved === false
              )
            );

            // Fixed 9-Hour Timeline Computation
            const isRecordCheckedOut = !isRecordRejected && !isRecordPending && Boolean(
              record.checkOutTime &&
              record.checkOutTime !== '--:--' &&
              record.checkOutTime !== 'null' &&
              record.checkOutTime !== 'undefined' &&
              record.checkOutTime !== '00:00:00' &&
              record.checkOutTime !== '00:00'
            );
            const nineHourTimeline = computeNineHourTimeline({
              checkInTime: record.checkInTime,
              checkOutTime: isRecordCheckedOut ? record.checkOutTime : null,
              timelineSegments: isRecordRejected || isRecordPending ? [] : (record.timelineSegments || []),
              breaks: record.breaks || [],
              isOnBreak: !isRecordRejected && !isRecordPending && (record.isOnBreak || statusLabel === 'on_break'),
              isCheckedIn: !isRecordRejected && !isRecordPending && Boolean(record.checkInTime || record.status),
              isCheckedOut: isRecordCheckedOut,
              isRejected: isRecordRejected,
              isPending: isRecordPending
            });

            const displayRejectionReason = isRecordRejected ? (record.rejectionReason || '') : '';

            return (
              <div key={record._id} className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 flex flex-col transition-all shadow-xs hover:shadow-card">

                <div className="flex items-start justify-between border-b border-slate-100 pb-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-200 flex flex-col items-center justify-center shrink-0">
                      <span className="text-lg font-bold text-slate-800 leading-none">{dateObj.day}</span>
                      <span className="text-[9px] font-semibold text-slate-500 uppercase mt-1">{dateObj.month}</span>
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {getDayName(record.date)}
                      </h3>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 font-medium font-mono">
                        <MapPin size={12} className="text-slate-400" /> Verified Geofence
                      </p>
                      {isRecordRejected && displayRejectionReason && (
                        <p className="text-[11px] text-red-600 mt-1 font-medium">
                          Rejected: {displayRejectionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    {(() => {
                      const derived = deriveAttendanceStatus({
                        checkInTime: record.checkInTime,
                        checkOutTime: record.checkOutTime,
                        totalBreakMinutes: record.totalBreakTime,
                        adminStatus: record.adminStatus || record.approvalStatus,
                        approvalStatus: record.approvalStatus,
                        checkInStatus: record.checkInStatus,
                        isRejected: isRecordRejected,
                        isPending: isRecordPending,
                        rejectionReason: displayRejectionReason,
                        status: isRecordRejected ? 'rejected' : record.status,
                        isCompleted: Boolean(record.checkOutTime && record.checkOutTime !== '--:--' && record.checkOutTime !== 'null'),
                        attendanceRules
                      });

                      if (isRecordRejected || derived.status === 'rejected') {
                        return (
                          <span className="px-2.5 py-1 rounded-md bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                            Rejected from Admin
                          </span>
                        );
                      }

                      if (isRecordPending || derived.status === 'pending') {
                        return (
                          <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                            Pending
                          </span>
                        );
                      }

                      if (isToday) {
                        if (record.checkOutTime && record.checkOutTime !== '--:--' && record.checkOutTime !== 'null') {
                          return (
                            <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold uppercase tracking-wider">
                              Checked Out ({derived.label})
                            </span>
                          );
                        } else if (record.isOnBreak || statusLabel === 'on_break') {
                          return (
                            <span className="px-2.5 py-1 rounded-md bg-amber-50 text-[#F59E0B] border border-amber-200 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] animate-pulse"></span>
                              On Break
                            </span>
                          );
                        } else if (record.checkInTime) {
                          return (
                            <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-[#00E676] border border-[#00E676]/30 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#00E676] animate-pulse"></span>
                              Working ({derived.label})
                            </span>
                          );
                        } else {
                          return (
                            <span className="px-2.5 py-1 rounded-md bg-slate-50 text-slate-500 border border-slate-200 text-[10px] font-medium uppercase tracking-wider">
                              Not Checked In
                            </span>
                          );
                        }
                      } else {
                        if (record.isAutoCheckedOut) {
                          return <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold uppercase tracking-wider">Auto Checked Out</span>;
                        }
                        return (
                          <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider border ${derived.badgeClass || 'bg-slate-100 text-slate-700'}`}>
                            {derived.label}
                          </span>
                        );
                      }
                    })()}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-3 mb-6">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase flex items-center gap-1 mb-1"><PlayCircle size={10} className="text-green-500" /> In</span>
                    <span className="text-sm font-bold text-slate-800">{formatISOToLocalTime(record.checkInTime)}</span>
                  </div>
                  <div className="flex flex-col border-l border-slate-100 pl-3">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase flex items-center gap-1 mb-1"><StopCircle size={10} className="text-red-500" /> Out</span>
                    <span className="text-sm font-bold text-slate-800">{formatISOToLocalTime(record.checkOutTime)}</span>
                  </div>
                  <div className="flex flex-col border-l border-slate-100 pl-3">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase flex items-center gap-1 mb-1"><Coffee size={10} className="text-amber-500" /> Break</span>
                    <span className="text-sm font-bold text-slate-800">{isRecordRejected ? '0m' : `${Math.round(parseFloat(String(record.totalBreakTime || 0).replace(/[^\d.-]/g, '')) || 0)}m`}</span>
                  </div>
                  <div className="flex flex-col border-l border-slate-100 pl-3">
                    <span className="text-[10px] font-semibold text-indigo-600 uppercase mb-1">Work</span>
                    <span className="text-sm font-bold text-indigo-600">{isRecordRejected ? '0h' : (record.totalWorkTimeDisplay || `${Math.round(parseFloat(String(record.totalWorkTime || 0)) || 0)}h`)}</span>
                  </div>
                </div>

                {/* --- 9-Hour Fixed Shift Timeline --- */}
                <div className="mt-auto pt-3 border-t border-slate-100">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 mb-2">

                    <div className="flex items-center gap-3 text-[10px]">
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
                        Work
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#F59E0B]"></span>
                        Break
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                        Extra Break
                      </span>
                    </div>
                  </div>

                  {/* Fixed 9-Hour Track (Grey Base for Early Out / Remaining Time) */}
                  <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden flex relative group cursor-help shadow-inner">
                    {nineHourTimeline.displaySegments.map((seg) => (
                      <div
                        key={seg.id}
                        title={seg.label}
                        style={{ left: `${seg.leftPercent}%`, width: `${seg.widthPercent}%` }}
                        className={`absolute top-0 bottom-0 h-full ${seg.colorClass} hover:brightness-110 transition-all border-r border-white/20`}
                      />
                    ))}
                  </div>

                </div>

              </div>
            );
          })
        )}
      </div>
    </div>
  );
};