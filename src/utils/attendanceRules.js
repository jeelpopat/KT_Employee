const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DEFAULT_ATTENDANCE_RULES = {
  officeStartTime: "10:00",
  presentUntil: "10:10",
  lateFrom: "10:11",
  halfDayFrom: "10:30",
  absentFrom: "15:00",
  noCheckInAbsentTime: "15:01",
};

const minutesFromTime = (value) => {
  const time = String(value || "").trim();
  const match = TIME_PATTERN.exec(time);
  if (match) return Number(match[1]) * 60 + Number(match[2]);

  const twelveHourMatch = /^(\d{1,2}):([0-5]\d)\s*(AM|PM)$/i.exec(time);
  if (!twelveHourMatch) return null;

  const hour = Number(twelveHourMatch[1]);
  if (hour < 1 || hour > 12) return null;
  const normalizedHour = hour % 12 + (twelveHourMatch[3].toUpperCase() === "PM" ? 12 : 0);
  return normalizedHour * 60 + Number(twelveHourMatch[2]);
};

const timeFromMinutes = (minutes) => {
  const normalized = (minutes + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
};

export const normalizeAttendanceRules = (settings) => {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;

  const rules = settings.attendanceRules && typeof settings.attendanceRules === "object"
    ? { ...settings, ...settings.attendanceRules }
    : settings;
  const normalizedTime = (value) => {
    const minutes = minutesFromTime(value);
    return minutes === null ? "" : timeFromMinutes(minutes);
  };
  const officeStartTime = normalizedTime(rules.officeStartTime || rules.workStartTime) ||
    DEFAULT_ATTENDANCE_RULES.officeStartTime;
  const presentUntil = normalizedTime(rules.presentUntil || rules.lateAfter) ||
    DEFAULT_ATTENDANCE_RULES.presentUntil;
  const legacyLateAfter = minutesFromTime(rules.lateAfter);

  return {
    officeStartTime,
    presentUntil,
    lateFrom: normalizedTime(rules.lateFrom) ||
      (legacyLateAfter === null
        ? DEFAULT_ATTENDANCE_RULES.lateFrom
        : timeFromMinutes(legacyLateAfter + 1)),
    halfDayFrom: normalizedTime(rules.halfDayFrom || rules.halfDayAfter) ||
      DEFAULT_ATTENDANCE_RULES.halfDayFrom,
    absentFrom: normalizedTime(rules.absentFrom || rules.absentAfter) ||
      DEFAULT_ATTENDANCE_RULES.absentFrom,
    noCheckInAbsentTime: normalizedTime(
      rules.noCheckInAbsentTime || rules.absentFrom || rules.absentAfter
    ) || DEFAULT_ATTENDANCE_RULES.noCheckInAbsentTime,
  };
};

export const validateAttendanceRules = (rules) => {
  const requiredFields = [
    "officeStartTime",
    "presentUntil",
    "lateFrom",
    "halfDayFrom",
    "absentFrom",
    "noCheckInAbsentTime",
  ];

  for (const field of requiredFields) {
    if (minutesFromTime(rules?.[field]) === null) {
      return "Enter a valid time for every attendance rule.";
    }
  }

  const officeStart = minutesFromTime(rules.officeStartTime);
  const presentUntil = minutesFromTime(rules.presentUntil);
  const lateFrom = minutesFromTime(rules.lateFrom);
  const halfDayFrom = minutesFromTime(rules.halfDayFrom);
  const absentFrom = minutesFromTime(rules.absentFrom);
  const noCheckInAbsentTime = minutesFromTime(rules.noCheckInAbsentTime);

  if (
    officeStart > presentUntil ||
    presentUntil + 1 !== lateFrom ||
    lateFrom >= halfDayFrom ||
    halfDayFrom >= absentFrom ||
    absentFrom >= noCheckInAbsentTime
  ) {
    return "Set all attendance times in chronological order. Late From must be one minute after Present Until.";
  }

  return "";
};

export const classifyCheckInTime = (time, rules) => {
  const checkInMinutes = minutesFromTime(time);
  const normalizedRules = normalizeAttendanceRules(rules);
  if (checkInMinutes === null || !normalizedRules) return null;

  const presentUntil = minutesFromTime(normalizedRules.presentUntil);
  const lateFrom = minutesFromTime(normalizedRules.lateFrom);
  const halfDayFrom = minutesFromTime(normalizedRules.halfDayFrom);
  const absentFrom = minutesFromTime(normalizedRules.absentFrom);
  if ([presentUntil, lateFrom, halfDayFrom, absentFrom].some((value) => value === null)) return null;

  if (checkInMinutes <= presentUntil) return "present";
  if (checkInMinutes >= lateFrom && checkInMinutes < halfDayFrom) return "late";
  if (checkInMinutes >= halfDayFrom && checkInMinutes < absentFrom) return "half_day";
  return "absent";
};

export const classifyCheckInTimeWithDefaults = (time, rules) =>
  classifyCheckInTime(time, rules) ??
  classifyCheckInTime(time, DEFAULT_ATTENDANCE_RULES);
