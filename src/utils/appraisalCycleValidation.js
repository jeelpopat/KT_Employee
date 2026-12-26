export const APPRAISAL_CYCLE_FIELDS = [
  { key: 'name', label: 'Cycle name', type: 'text', required: true },
  { key: 'description', label: 'Description', type: 'text', required: false },
  { key: 'frequency', label: 'Frequency', type: 'select', required: true },
  { key: 'startDate', label: 'Start date', type: 'date', required: true },
  { key: 'endDate', label: 'End date', type: 'date', required: true },
  { key: 'selfAssessmentDeadline', label: 'Self-assessment deadline', type: 'date', required: true },
  { key: 'teamLeadDeadline', label: 'Team Lead deadline', type: 'date', required: true },
  { key: 'hrDeadline', label: 'HR review deadline', type: 'date', required: true },
  { key: 'adminDeadline', label: 'Admin approval deadline', type: 'date', required: true },
  { key: 'publicationDeadline', label: 'Publication deadline', type: 'date', required: true },
];

const isValidDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const isAppraisalDeadlineExpired = (value, now = new Date()) => {
  const dateOnly = String(value || '').slice(0, 10);
  if (!isValidDate(dateOnly)) return false;
  const deadline = new Date(`${dateOnly}T00:00:00`);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return deadline < today;
};

export const validateAppraisalCycle = (form) => {
  const errors = {};

  for (const field of APPRAISAL_CYCLE_FIELDS) {
    const value = form?.[field.key];
    if (field.required && !String(value || '').trim()) {
      errors[field.key] = `${field.label} is required.`;
    } else if (field.type === 'date' && value && !isValidDate(value)) {
      errors[field.key] = `Enter a valid ${field.label.toLowerCase()}.`;
    }
  }

  if (
    isValidDate(form?.startDate) &&
    isValidDate(form?.endDate) &&
    form.endDate <= form.startDate
  ) {
    errors.endDate = 'End date must be after the start date.';
  }

  if (
    isValidDate(form?.endDate) &&
    isValidDate(form?.selfAssessmentDeadline) &&
    form.selfAssessmentDeadline < form.endDate
  ) {
    errors.selfAssessmentDeadline = 'Must be on or after the cycle end date.';
  }

  const deadlines = [
    ['selfAssessmentDeadline', 'Self-assessment deadline'],
    ['teamLeadDeadline', 'Self-assessment deadline'],
    ['hrDeadline', 'Team Lead deadline'],
    ['adminDeadline', 'HR review deadline'],
    ['publicationDeadline', 'Admin approval deadline'],
  ];

  for (let index = 1; index < deadlines.length; index += 1) {
    const [field, previousLabel] = deadlines[index];
    const previousField = deadlines[index - 1][0];
    if (
      isValidDate(form?.[field]) &&
      isValidDate(form?.[previousField]) &&
      form[field] < form[previousField]
    ) {
      errors[field] = `Must be on or after the ${previousLabel.toLowerCase()}.`;
    }
  }

  return errors;
};
