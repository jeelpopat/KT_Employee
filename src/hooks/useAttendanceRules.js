import { useCallback, useEffect, useState } from "react";
import { getAttendanceRulesConfiguration } from "../services/attendanceRulesService.js";
import { DEFAULT_ATTENDANCE_RULES } from "../utils/attendanceRules.js";

export const useAttendanceRules = () => {
  const [attendanceRules, setAttendanceRules] = useState(null);
  const [defaultAttendanceRules, setDefaultAttendanceRules] = useState(DEFAULT_ATTENDANCE_RULES);
  const [attendanceRulesError, setAttendanceRulesError] = useState("");

  const refreshAttendanceRules = useCallback(async () => {
    try {
      const configuration = await getAttendanceRulesConfiguration();
      setAttendanceRules(configuration.attendanceRules);
      setDefaultAttendanceRules(configuration.defaultAttendanceRules);
      setAttendanceRulesError("");
      return configuration.attendanceRules;
    } catch (error) {
      console.error("Failed to load attendance rules:", error);
      setAttendanceRulesError(error.message || "Could not load attendance rules.");
      return null;
    }
  }, []);

  useEffect(() => {
    const handleRulesUpdated = () => {
      refreshAttendanceRules();
    };

    refreshAttendanceRules();
    window.addEventListener("attendance-rules-updated", handleRulesUpdated);
    return () => window.removeEventListener("attendance-rules-updated", handleRulesUpdated);
  }, [refreshAttendanceRules]);

  return {
    attendanceRules,
    defaultAttendanceRules,
    attendanceRulesError,
    refreshAttendanceRules,
  };
};
