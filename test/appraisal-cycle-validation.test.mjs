import assert from 'node:assert/strict';
import {
  APPRAISAL_CYCLE_FIELDS,
  validateAppraisalCycle,
} from '../src/utils/appraisalCycleValidation.js';
import { getAppraisalErrorMessage } from '../src/services/appraisalService.js';

const validCycle = {
  name: 'Annual appraisal 2026',
  description: '',
  frequency: 'Yearly',
  startDate: '2026-12-01',
  endDate: '2026-12-15',
  selfAssessmentDeadline: '2026-12-22',
  teamLeadDeadline: '2026-12-23',
  hrDeadline: '2026-12-24',
  adminDeadline: '2026-12-25',
  publicationDeadline: '2026-12-26',
};

assert.deepEqual(validateAppraisalCycle(validCycle), {});
assert.deepEqual(
  APPRAISAL_CYCLE_FIELDS.filter((field) => field.required).map((field) => field.key),
  [
    'name',
    'frequency',
    'startDate',
    'endDate',
    'selfAssessmentDeadline',
    'teamLeadDeadline',
    'hrDeadline',
    'adminDeadline',
    'publicationDeadline',
  ]
);
assert.equal('description' in validateAppraisalCycle({ ...validCycle, description: '' }), false);
assert.match(
  validateAppraisalCycle({ ...validCycle, hrDeadline: '' }).hrDeadline,
  /required/i
);
assert.match(
  validateAppraisalCycle({ ...validCycle, teamLeadDeadline: '2026-12-21' }).teamLeadDeadline,
  /self-assessment deadline/i
);
const screenshotLikeCycle = validateAppraisalCycle({
  ...validCycle,
  teamLeadDeadline: '2026-12-08',
  hrDeadline: '',
  adminDeadline: '',
  publicationDeadline: '',
});
assert.match(screenshotLikeCycle.teamLeadDeadline, /self-assessment deadline/i);
assert.match(screenshotLikeCycle.hrDeadline, /required/i);
assert.match(screenshotLikeCycle.adminDeadline, /required/i);
assert.match(screenshotLikeCycle.publicationDeadline, /required/i);
assert.match(
  validateAppraisalCycle({ ...validCycle, endDate: '2026-11-30' }).endDate,
  /start date/i
);
assert.equal(
  getAppraisalErrorMessage({
    response: {
      status: 422,
      data: { message: 'Validation failed', errors: { publicationDeadline: 'Required' } },
    },
  }),
  'publicationDeadline: Required'
);

console.log('Appraisal cycle validation and backend validation details pass.');
