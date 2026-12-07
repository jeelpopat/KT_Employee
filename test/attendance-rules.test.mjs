import assert from "node:assert/strict";
import api from "../src/api/axios.js";
import {
  classifyCheckInTime,
  classifyCheckInTimeWithDefaults,
  DEFAULT_ATTENDANCE_RULES,
  normalizeAttendanceRules,
  validateAttendanceRules,
} from "../src/utils/attendanceRules.js";
import { getAttendanceRulesConfiguration } from "../src/services/attendanceRulesService.js";
import { deriveAttendanceStatus } from "../src/utils/timelineUtils.js";

const legacySettings = {
  workStartTime: "09:30",
  lateAfter: "10:10",
  halfDayAfter: "11:00",
  absentAfter: "12:00",
};
const rules = normalizeAttendanceRules(legacySettings);

assert.deepEqual(normalizeAttendanceRules({}), DEFAULT_ATTENDANCE_RULES);
assert.equal(validateAttendanceRules(DEFAULT_ATTENDANCE_RULES), "");
assert.notEqual(
  validateAttendanceRules({ ...DEFAULT_ATTENDANCE_RULES, noCheckInAbsentTime: "15:00" }),
  "",
  "No Check-in Absent Time must be later than Absent From."
);
api.defaults.adapter = async (config) => ({
  data: {
    settings: {
      attendanceRules: DEFAULT_ATTENDANCE_RULES,
      defaultAttendanceRules: {
        ...DEFAULT_ATTENDANCE_RULES,
        noCheckInAbsentTime: "15:00",
      },
    },
  },
  status: 200,
  statusText: "OK",
  headers: {},
  config,
});
const configuration = await getAttendanceRulesConfiguration();
assert.deepEqual(
  configuration.defaultAttendanceRules,
  DEFAULT_ATTENDANCE_RULES,
  "Invalid server defaults fall back to valid application defaults."
);
assert.deepEqual(
  normalizeAttendanceRules({ workStartTime: "09:30" }),
  {
    ...DEFAULT_ATTENDANCE_RULES,
    officeStartTime: "09:30",
  },
  "Missing server fields are filled with defaults while saved values are retained."
);

assert.deepEqual(rules, {
  officeStartTime: "09:30",
  presentUntil: "10:10",
  lateFrom: "10:11",
  halfDayFrom: "11:00",
  absentFrom: "12:00",
  noCheckInAbsentTime: "12:00",
});
assert.equal(classifyCheckInTime("10:10", rules), "present");
assert.equal(classifyCheckInTime("10:11 AM", rules), "late");
assert.equal(classifyCheckInTime("11:00", rules), "half_day");
assert.equal(classifyCheckInTime("12:00", rules), "absent");
assert.equal(classifyCheckInTimeWithDefaults("10:10 AM", null), "present");
assert.equal(classifyCheckInTimeWithDefaults("10:11 AM", null), "late");
assert.equal(classifyCheckInTimeWithDefaults("10:30 AM", null), "half_day");
assert.equal(
  classifyCheckInTimeWithDefaults("10:32 AM", rules),
  "late",
  "Saved cutoffs take precedence over default cutoffs."
);
assert.equal(
  validateAttendanceRules({ ...rules, lateFrom: "10:12" }).length > 0,
  true,
  "Late From must directly follow Present Until."
);
assert.equal(
  deriveAttendanceStatus({ checkInTime: "10:11 AM", attendanceRules: rules }).status,
  "late",
  "The ongoing attendance classification uses the configured late cutoff."
);

console.log("Attendance status classification follows saved timing rules.");
