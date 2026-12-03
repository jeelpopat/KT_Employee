import { useCallback, useEffect, useState } from "react";
import { getAttendanceRules } from "../services/attendanceRulesService.js";

export const useAttendanceRules = () => {
  const [attendanceRules, setAttendanceRules] = useState(null);
  const [attendanceRulesError, setAttendanceRulesError] = useState("");

  const refreshAttendanceRules = useCallback(async () => {
    try {
      const rules = await getAttendanceRules();
      setAttendanceRules(rules);
      setAttendanceRulesError("");
      return rules;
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
    attendanceRulesError,
    refreshAttendanceRules,
  };
};
