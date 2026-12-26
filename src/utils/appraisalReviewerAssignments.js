const getReferenceId = (value) => {
  const id = value && typeof value === 'object' ? value._id || value.id : value;
  return String(id || '').trim();
};

const normalizeId = (value) => getReferenceId(value).toLowerCase();

export const getAppraisalEmployeeId = (employee) =>
  getReferenceId(employee?.employeeId || employee?.id || employee?._id);

export const getReviewerAssignmentEmployeeId = (assignment) =>
  getReferenceId(assignment?.employeeId || assignment?.employee);

export const getReviewerAssignmentReviewerId = (assignment) =>
  getReferenceId(
    assignment?.reviewerId
      || assignment?.teamLeadId
      || assignment?.reviewer
      || assignment?.currentReviewer
      || assignment?.assignedReviewer
  );

export const getAppraisalReviewerId = (reviewer) =>
  getReferenceId(reviewer?.reviewerId || reviewer?.id || reviewer?._id);

export const findAppraisalAssignment = (employee, resolvedAssignments, savedAssignments) => {
  const employeeId = normalizeId(getAppraisalEmployeeId(employee));
  if (!employeeId) return undefined;

  const findMatch = (items) => items.find((assignment) =>
    normalizeId(getReviewerAssignmentEmployeeId(assignment)) === employeeId
  );
  const saved = findMatch(savedAssignments);
  const resolved = findMatch(resolvedAssignments);
  return saved || resolved ? { ...saved, ...resolved } : undefined;
};

export const findAppraisalReviewer = (reviewerId, reviewers) => {
  const normalizedReviewerId = normalizeId(reviewerId);
  if (!normalizedReviewerId) return undefined;
  return reviewers.find((reviewer) => normalizeId(getAppraisalReviewerId(reviewer)) === normalizedReviewerId);
};
