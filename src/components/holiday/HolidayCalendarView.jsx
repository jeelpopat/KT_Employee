import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, X, Sparkles, Calendar as CalendarIcon, Info } from 'lucide-react';
import api from '../../api/axios.js';
import { expandHolidayDates } from '../../utils/holidayUtils.js';

const toStandardDateString = (input) => {
  if (!input) return '';
  const str = String(input).trim();
  const ymdMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return str.slice(0, 10);
};

export const HolidayCalendarView = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [holidays, setHolidays] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedDayInfo, setSelectedDayInfo] = useState(null);

  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();

  // Fetch holidays purely from backend API (dynamic only, no static data)
  const fetchHolidays = async (isSilent = false) => {
    if (!isSilent) setIsLoading(true);
    setLoadError("");
    try {
      const holidaysData = [];
      let successfulResponses = 0;
      const requestErrors = [];

      // 1. Fetch real MongoDB holidays from /current-month (authoritative database collection)
      try {
        const cmRes = await api.get('/api/holiday/current-month', { skipCache: true });
        const cmData = cmRes.data;
        if (cmData?.success === false) throw new Error(cmData.message || 'Current-month holiday request failed');
        const list = Array.isArray(cmData) ? cmData : cmData?.holidays || cmData?.data || [];
        holidaysData.push(...list);
        successfulResponses += 1;
      } catch (cmErr) {
        console.warn('current-month fetch failed in calendar view:', cmErr);
        requestErrors.push(cmErr);
      }

      // 2. Also check /all for any custom non-default items
      try {
        const allRes = await api.get('/api/holiday/all', { skipCache: true });
        const allData = allRes.data;
        if (allData?.success === false) throw new Error(allData.message || 'Holiday list request failed');
        const allList = Array.isArray(allData) ? allData : allData?.holidays || allData?.data || [];
        for (const item of allList) {
          if (item && !item.isDefault && (item._id || item.id)) {
            if (!holidaysData.some(h => (h._id || h.id) === (item._id || item.id))) {
              holidaysData.push(item);
            }
          }
        }
        successfulResponses += 1;
      } catch (allErr) {
        console.warn('all fetch failed in calendar view:', allErr);
        requestErrors.push(allErr);
      }

      if (successfulResponses === 0) {
        throw requestErrors[0] || new Error('Both holiday endpoints failed');
      }

      // Filter only real holidays from backend (exclude generated default weekly offs)
      const realHolidays = holidaysData.filter((item) => {
        if (!item) return false;
        if (item.isDefault === true) return false;
        const name = (item.holidayName || item.name || item.title || '').trim();
        return Boolean(name && (item.holidayDate || item.date || item.startDate));
      });

      const expanded = [];
      for (const item of realHolidays) {
        const rawName = (item.holidayName || item.name || item.title || 'Holiday').trim();
        const startRaw = item.startDate || item.fromDate || item.holidayDate || item.date;
        const endRaw = item.endDate || item.toDate || startRaw;

        const startStr = toStandardDateString(startRaw);
        const endStr = toStandardDateString(endRaw);

        let derivedType = 'public';
        const lowerName = rawName.toLowerCase();
        if (
          lowerName.includes('diwali') ||
          lowerName.includes('holi') ||
          lowerName.includes('raksha') ||
          lowerName.includes('eid') ||
          lowerName.includes('christmas') ||
          lowerName.includes('navratri') ||
          lowerName.includes('dussehra') ||
          lowerName.includes('visarjan') ||
          lowerName.includes('ganesh') ||
          lowerName.includes('sankranti') ||
          lowerName.includes('fest')
        ) {
          derivedType = 'festival';
        }

        const holidayObj = {
          id: item._id || item.id,
          name: rawName,
          type: derivedType,
          description: item.description || (derivedType === 'festival' ? 'Official Festival Celebration' : 'Official Public Holiday'),
          isBackend: true
        };

        if (startStr && endStr && startStr < endStr) {
          const rangeDates = expandHolidayDates([{ startDate: startStr, endDate: endStr }]);
          for (const rDate of rangeDates) {
            expanded.push({
              ...holidayObj,
              id: item._id || item.id || `${rDate}-${rawName}`,
              date: rDate
            });
          }
        } else if (startStr) {
          expanded.push({
            ...holidayObj,
            id: item._id || item.id || `${startStr}-${rawName}`,
            date: startStr
          });
        }
      }

      setHolidays(expanded);
      if (requestErrors.length) {
        setLoadError('Some holiday data could not be refreshed. Showing results from the available endpoint.');
      }
    } catch (err) {
      console.warn('Error fetching holidays from backend:', err);
      setLoadError('Unable to load holidays. Check your connection and retry.');
    } finally {
      if (!isSilent) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchHolidays(false);

    const handleFocus = () => fetchHolidays(true);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') fetchHolidays(true);
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentYear]);

  // Calendar Helpers (MON to SUN)
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const prevMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  // Math for 42 grid cells (6 rows x 7 cols) starting on Monday
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

  // getDay(): 0 = Sun, 1 = Mon ... 6 = Sat
  // Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6
  const rawFirstDay = new Date(currentYear, currentMonth, 1).getDay();
  const startOffset = rawFirstDay === 0 ? 6 : rawFirstDay - 1;

  const today = new Date();
  const isCurrentMonthActive = today.getFullYear() === currentYear && today.getMonth() === currentMonth;

  // Build 42 grid cells
  const gridCells = [];

  // 1. Previous month overflow days
  for (let i = startOffset - 1; i >= 0; i--) {
    const dayNumber = daysInPrevMonth - i;
    const dateObj = new Date(currentYear, currentMonth - 1, dayNumber);
    const dateStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
    const holiday = holidays.find((item) => item.date === dateStr);
    gridCells.push({
      day: dayNumber,
      isOverflow: true,
      overflowType: 'prev',
      holidayName: holiday?.name || '',
      key: `prev-${dayNumber}`
    });
  }

  // 2. Current month days
  let holidaysInCurrentMonthCount = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateObj = new Date(currentYear, currentMonth, day);
    const dayOfWeek = dateObj.getDay(); // 0 = Sun, 6 = Sat
    const isSunday = dayOfWeek === 0;
    const isSaturday = dayOfWeek === 6;
    const isToday = isCurrentMonthActive && today.getDate() === day;

    const paddedM = String(currentMonth + 1).padStart(2, '0');
    const paddedD = String(day).padStart(2, '0');
    const dateStr = `${currentYear}-${paddedM}-${paddedD}`;

    const matchingHolidays = holidays.filter((h) => h.date === dateStr);

    const hasHoliday = matchingHolidays.length > 0;
    const festival = matchingHolidays.find((h) => h.type === 'festival');
    const publicHol = matchingHolidays.find((h) => h.type === 'public');
    const holidayName = matchingHolidays[0]?.name || festival?.name || publicHol?.name || '';

    // Count this day towards total holidays only if a real backend holiday exists
    if (hasHoliday) {
      holidaysInCurrentMonthCount++;
    }

    gridCells.push({
      day,
      dateStr,
      isOverflow: false,
      isToday,
      isSunday,
      isSaturday,
      festival,
      publicHol,
      holidayName,
      hasHoliday,
      holidays: matchingHolidays,
      key: `day-${day}`
    });
  }

  // 3. Next month overflow days (fill up to exact 42 cells = 6 rows)
  const remainingCells = 42 - gridCells.length;
  for (let nextDay = 1; nextDay <= remainingCells; nextDay++) {
    const dateObj = new Date(currentYear, currentMonth + 1, nextDay);
    const dateStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`;
    const holiday = holidays.find((item) => item.date === dateStr);
    gridCells.push({
      day: nextDay,
      isOverflow: true,
      overflowType: 'next',
      holidayName: holiday?.name || '',
      key: `next-${nextDay}`
    });
  }

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <span>{loadError}</span>
          <button type="button" onClick={() => fetchHolidays(false)} className="shrink-0 font-semibold underline underline-offset-2">
            Retry
          </button>
        </div>
      )}
      {/* Main Single Calendar Card Matching KT-admin Design */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden transition-colors">
        
        {/* Card Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <div>
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              HOLIDAYS & EVENTS
            </span>
            <h2 className="text-base font-semibold text-slate-900 tracking-tight">
              {monthNames[currentMonth]} {currentYear}
            </h2>
          </div>

          {/* Navigation Chevron Buttons */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={prevMonth}
              aria-label="Previous month"
              title="Previous month"
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              <ChevronLeft size={15} strokeWidth={2} />
            </button>
            <button
              onClick={nextMonth}
              aria-label="Next month"
              title="Next month"
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              <ChevronRight size={15} strokeWidth={2} />
            </button>
          </div>
        </div>

        {isLoading && holidays.length === 0 && (
          <div className="px-5 py-3 text-xs text-slate-500" role="status">
            Loading company holidays…
          </div>
        )}

        {/* Weekday Header Row (Mon to Sun: M T W T F S S) */}
        <div className="grid grid-cols-7 border-t border-b border-slate-200 bg-white">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((dayChar, idx) => (
            <div
              key={idx}
              className="py-2 text-center text-[11px] sm:text-xs font-bold text-slate-700 select-none tracking-wide"
            >
              {dayChar}
            </div>
          ))}
        </div>

        {/* 7x6 Grid (42 Cells) */}
        <div className="grid grid-cols-7">
          {gridCells.map((cell, idx) => {
            const colIndex = idx % 7;
            const isLastCol = colIndex === 6;

            // Dividers
            const borderClasses = `${!isLastCol ? 'border-r' : ''} border-b border-slate-100`;
            const cellHeight = 'min-h-[64px] sm:min-h-[74px] md:min-h-[82px]';
            const holidayName = cell.holidayName || cell.holidays?.[0]?.name || cell.festival?.name || cell.publicHol?.name || '';

            // Case 1: Overflow Day (Prev / Next Month)
            if (cell.isOverflow) {
              return (
                <div
                  key={cell.key}
                  className={`${cellHeight} p-1.5 sm:p-2 flex flex-col justify-between select-none ${borderClasses} bg-slate-50/40`}
                >
                  <div className="text-xs font-semibold text-slate-400">
                    {cell.day}
                  </div>
                  {cell.holidayName && (
                    <div className="text-[9px] sm:text-[10px] text-slate-400 font-semibold truncate leading-tight" title={cell.holidayName}>
                      {cell.holidayName}
                    </div>
                  )}
                </div>
              );
            }

            // Case 2: Today (Current Day)
            if (cell.isToday) {
              return (
                <div
                  key={cell.key}
                  onClick={() => setSelectedDayInfo(cell)}
                  className={`${cellHeight} p-1 sm:p-1.5 flex flex-col justify-between cursor-pointer select-none ${borderClasses} bg-white relative`}
                >
                  <div className="w-full h-full border-2 border-orange-500 rounded-md p-1 sm:p-1.5 flex flex-col justify-between shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="w-5 h-5 rounded-full bg-orange-500 text-white flex items-center justify-center text-[10px] sm:text-[11px] font-bold shadow-2xs">
                        {cell.day}
                      </span>
                      <span className="bg-orange-100/90 text-orange-600 text-[9px] font-bold px-1.5 py-0.2 rounded border border-orange-200/60 leading-normal">
                        Today
                      </span>
                    </div>

                    {/* Holiday Name (if exists in backend) */}
                    {holidayName && (
                      <div className="mt-1">
                        <div className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 text-[10px] sm:text-[11px] font-bold truncate leading-tight" title={holidayName}>
                          {holidayName}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            // Case 3: Any Holiday from Backend Database (Only real holidays)
            if (holidayName || cell.hasHoliday) {
              return (
                <div
                  key={cell.key}
                  onClick={() => setSelectedDayInfo(cell)}
                  className={`${cellHeight} p-1 sm:p-1.5 flex flex-col justify-between cursor-pointer select-none ${borderClasses} bg-blue-50/40 hover:bg-blue-50/70 transition-colors relative`}
                >
                  <div className="w-full h-full border-2 border-blue-500 rounded-md p-1 sm:p-1.5 flex flex-col justify-between bg-white/70 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] sm:text-[11px] font-bold shadow-2xs">
                        {cell.day}
                      </span>
                      <span className="bg-blue-100 text-blue-800 text-[8px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded border border-blue-200 leading-none">
                        Holiday
                      </span>
                    </div>
                    <div className="mt-1 px-1.5 py-0.5 rounded bg-blue-50/90 border border-blue-100">
                      <p className="text-[10px] sm:text-[11px] font-bold text-blue-900 truncate leading-tight" title={holidayName}>
                        {holidayName}
                      </p>
                    </div>
                  </div>
                </div>
              );
            }

            // Case 4: Regular Day (Non-holiday)
            return (
              <div
                key={cell.key}
                onClick={() => setSelectedDayInfo(cell)}
                className={`${cellHeight} p-1.5 sm:p-2 flex flex-col justify-between cursor-pointer select-none ${borderClasses} bg-white hover:bg-slate-50 transition-colors`}
              >
                <div className="text-xs font-semibold text-slate-800">
                  {cell.day}
                </div>
                <div></div>
              </div>
            );
          })}
        </div>

        {/* Card Footer Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-6 py-2.5 sm:py-3 bg-white border-t border-slate-200">
          {/* Left: Legend */}
          <div className="flex items-center gap-4 flex-wrap">
            {/* Holiday (Blue) */}
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#2563eb] inline-block shadow-2xs" />
              <span className="text-[11px] sm:text-xs text-slate-600 font-medium">
                Holiday
              </span>
            </div>

            {/* Today */}
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#f97316] inline-block shadow-2xs" />
              <span className="text-[11px] sm:text-xs text-slate-600 font-medium">
                Today
              </span>
            </div>
          </div>

          {/* Right: Total Holidays Count */}
          <div className="text-[11px] sm:text-xs font-semibold text-slate-800">
            {holidaysInCurrentMonthCount} holiday{holidaysInCurrentMonthCount === 1 ? '' : 's'}
          </div>
        </div>

      </div>

      {/* Selected Day Details Modal */}
      {selectedDayInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xs border border-slate-200/80 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <CalendarIcon size={18} className="text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-sm">
                  {selectedDayInfo.day} {monthNames[currentMonth]} {currentYear}
                </h3>
              </div>
              <button
                onClick={() => setSelectedDayInfo(null)}
                aria-label="Close holiday details"
                title="Close holiday details"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              {selectedDayInfo.isToday && (
                <div className="flex items-center gap-2 text-xs font-bold text-orange-600 bg-orange-50 p-2.5 rounded-xl border border-orange-200">
                  <span className="w-2 h-2 rounded-full bg-orange-500" />
                  <span>Today's Date</span>
                </div>
              )}

              {selectedDayInfo.holidays?.map((h, i) => (
                <div key={i} className="p-3 rounded-xl bg-blue-50 text-xs space-y-1 border border-blue-200">
                  <p className="font-bold text-blue-900 flex items-center gap-1.5">
                    <Sparkles size={14} className="text-blue-600" />
                    <span>{h.name}</span>
                  </p>
                  <p className="text-slate-600 text-[11px]">
                    {h.description || 'Official company holiday / celebration.'}
                  </p>
                </div>
              ))}

              {(!selectedDayInfo.holidays || selectedDayInfo.holidays.length === 0) && (
                <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-600">
                  Regular working day. No company holidays scheduled.
                </div>
              )}
            </div>

            <div className="pt-2">
              <button
                onClick={() => setSelectedDayInfo(null)}
                className="w-full py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
