const normalize = (value) => String(value || '').trim().toLowerCase().replace(/[-_]+/g, ' ');
const SELF_ASSESSMENT_FIELDS = [
  'achievements',
  'completedTasks',
  'contributions',
  'goalsAchieved',
  'skillsLearned',
  'trainingCompleted',
  'strengths',
  'improvements',
  'challenges',
  'futureGoals',
  'comments',
];

export const isEditableSelfAssessment = (record) => {
  const status = normalize(record?.status);
  const stage = normalize(record?.currentStage || record?.stage || record?.workflowStage);
  return ['draft', 'returned'].includes(status) && stage === 'self assessment';
};

export const getSelfAssessmentRecordId = (record, selectedRecordId) =>
  String(selectedRecordId || record?.id || record?._id || '').trim();

export const getSelfAssessmentFormValues = (record) => {
  const assessment = record?.selfAssessment && typeof record.selfAssessment === 'object'
    ? record.selfAssessment
    : record?.selfAssessmentData && typeof record.selfAssessmentData === 'object'
      ? record.selfAssessmentData
      : record;
  const fields = assessment?.fields && typeof assessment.fields === 'object'
    ? assessment.fields
    : assessment;
  const ratings = assessment?.criteriaRatings
    || record?.criteriaRatings
    || {};

  return {
    fields: Object.fromEntries(
      SELF_ASSESSMENT_FIELDS.map((field) => [
        field,
        fields?.[field] == null ? '' : String(fields[field]),
      ])
    ),
    criteriaRatings: ratings,
  };
};

export const buildSelfAssessmentPayload = ({
  recordId,
  record,
  draft,
  fields,
  criteriaRatings,
  requiredCriteria,
}) => {
  if (!String(recordId || '').trim()) {
    throw new Error('Cannot save self-assessment: appraisal record ID is missing.');
  }
  if (!isEditableSelfAssessment(record)) {
    throw new Error('No editable appraisal is available for self-assessment.');
  }
  if (record.version === undefined || record.version === null) {
    throw new Error('Cannot save self-assessment: the latest appraisal version is unavailable.');
  }
  if (!draft && requiredCriteria.some((criterion) => !criteriaRatings?.[criterion])) {
    throw new Error('Rate every required criterion before submitting the assessment.');
  }

  return {
    ...fields,
    criteriaRatings,
    version: record.version,
    draft: Boolean(draft),
  };
};
