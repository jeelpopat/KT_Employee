import api from "../api/axios.js";
import {
  DEFAULT_ATTENDANCE_RULES,
  normalizeAttendanceRules,
  validateAttendanceRules,
} from "../utils/attendanceRules.js";

const extractSettings = (payload) => {
  const settings = payload?.settings ||
    payload?.data?.settings ||
    payload?.data?.data ||
    payload?.data ||
    payload;

  if (
    payload?.success === false ||
    !settings ||
    typeof settings !== "object" ||
    Array.isArray(settings)
  ) {
    throw new Error(payload?.message || "Office attendance settings have an invalid format.");
  }

  return settings;
};

export const getOfficeAttendanceSettings = async () => {
  const response = await api.get("/api/office/settings", { skipCache: true });
  return extractSettings(response.data);
};

export const getAttendanceRules = async () => {
  const { attendanceRules } = await getAttendanceRulesConfiguration();
  return attendanceRules;
};

export const getAttendanceRulesConfiguration = async () => {
  const settings = await getOfficeAttendanceSettings();
  const rules = normalizeAttendanceRules(settings);
  if (!rules) throw new Error("Attendance rules are missing from office settings.");
  const configuredDefaults = normalizeAttendanceRules(settings.defaultAttendanceRules);

  return {
    attendanceRules: rules,
    defaultAttendanceRules:
      configuredDefaults && !validateAttendanceRules(configuredDefaults)
        ? configuredDefaults
        : DEFAULT_ATTENDANCE_RULES,
  };
};

export const saveAttendanceRules = async (rules) => {
  const currentSettings = await getOfficeAttendanceSettings();
  const settingsToSave = {
    ...currentSettings,
    ...rules,
    attendanceRules: { ...rules },
    workStartTime: rules.officeStartTime,
    lateAfter: rules.presentUntil,
    halfDayAfter: rules.halfDayFrom,
    absentAfter: rules.absentFrom,
  };

  const response = await api.post("/api/office/settings", settingsToSave);
  if (response.data?.success === false) {
    throw new Error(response.data.message || "Attendance rules were not saved.");
  }

  const savedRules = await getAttendanceRules();
  const fields = Object.keys(rules);
  if (fields.some((field) => savedRules[field] !== rules[field])) {
    throw new Error("The server did not return the saved attendance rules.");
  }

  return savedRules;
};
