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

export const normalizeCriteriaRatings = (ratings, criteria = []) => {
  if (!Array.isArray(ratings)) return ratings && typeof ratings === 'object' ? ratings : {};
  return Object.fromEntries(ratings.map((item) => {
    const criterion = criteria.find((candidate) =>
      candidate.key === item.key || candidate.name === item.key
    );
    return [criterion?.name || item.key, item.rating];
  }));
};

const serializeCriteriaRatings = (ratings, criteria) => criteria
  .filter((criterion) => ratings?.[criterion.name] !== undefined && ratings?.[criterion.name] !== '')
  .map((criterion) => ({
    key: criterion.key || criterion.name,
    rating: Number(ratings[criterion.name]),
  }));

export const isEditableSelfAssessment = (record) => {
  const status = normalize(record?.status);
  const stage = normalize(record?.currentStage || record?.stage || record?.workflowStage);
  return ['draft', 'returned'].includes(status) && stage === 'self assessment';
};

export const getSelfAssessmentRecordId = (record, selectedRecordId) =>
  String(selectedRecordId || record?.id || record?._id || '').trim();

export const getSelfAssessmentFormValues = (record, criteria = []) => {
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
  const evidenceReferences = assessment?.evidenceReferences || [];

  return {
    fields: {
      ...Object.fromEntries(
        SELF_ASSESSMENT_FIELDS.map((field) => [
          field,
          fields?.[field] == null ? '' : String(fields[field]),
        ])
      ),
      supportingEvidence: fields?.supportingEvidence == null
        ? Array.isArray(evidenceReferences) ? evidenceReferences.join('\n') : ''
        : String(fields.supportingEvidence),
    },
    criteriaRatings: normalizeCriteriaRatings(ratings, criteria),
  };
};

export const buildSelfAssessmentPayload = ({
  recordId,
  record,
  draft,
  fields,
  criteriaRatings,
  criteria = [],
  requiredCriteria,
  ratingRange = { min: 1, max: 5 },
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
  if (!draft && requiredCriteria.some((criterion) => {
    const rating = Number(criteriaRatings?.[criterion]);
    return !Number.isFinite(rating) || rating < ratingRange.min || rating > ratingRange.max;
  })) {
    throw new Error(`Ratings must be between ${ratingRange.min} and ${ratingRange.max}.`);
  }

  const ratingCriteria = criteria.length
    ? criteria
    : requiredCriteria.map((name) => ({ name, key: name }));
  const { supportingEvidence = '', ...assessmentFields } = fields;
  const evidenceReferences = supportingEvidence
    .split(/\r?\n/)
    .map((reference) => reference.trim())
    .filter(Boolean);
  return {
    ...assessmentFields,
    evidenceReferences,
    criteriaRatings: serializeCriteriaRatings(criteriaRatings, ratingCriteria),
    version: record.version,
    draft: Boolean(draft),
  };
};
