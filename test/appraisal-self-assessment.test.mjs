import assert from 'node:assert/strict';
import api from '../src/api/axios.js';
import { appraisalApi } from '../src/services/appraisalService.js';
import {
  buildSelfAssessmentPayload,
  getSelfAssessmentRecordId,
  getSelfAssessmentFormValues,
  isEditableSelfAssessment,
  normalizeCriteriaRatings,
} from '../src/utils/appraisalSelfAssessment.js';

const record = {
  id: 'appraisal-123',
  status: 'Returned',
  currentStage: 'Self Assessment',
  version: 7,
};
const requiredCriteria = ['Work Quality', 'Teamwork'];
const criteriaRatings = { 'Work Quality': 4, Teamwork: 3 };
const criteria = [
  { key: 'work_quality', name: 'Work Quality' },
  { key: 'teamwork', name: 'Teamwork' },
];

const detailRecordWithoutId = {
  status: 'Returned',
  currentStage: 'Self Assessment',
  version: 7,
};
assert.equal(getSelfAssessmentRecordId(detailRecordWithoutId, record.id), record.id);
assert.equal(getSelfAssessmentRecordId(record), record.id);

const savedFormValues = getSelfAssessmentFormValues({
  selfAssessment: {
    fields: {
      achievements: 'Completed the rollout',
      futureGoals: 'Mentor a teammate',
    },
    criteriaRatings: { 'Work Quality': 5 },
  },
});
assert.equal(savedFormValues.fields.achievements, 'Completed the rollout');
assert.equal(savedFormValues.fields.futureGoals, 'Mentor a teammate');
assert.equal(savedFormValues.fields.supportingEvidence, '');
assert.equal(savedFormValues.fields.completedTasks, '');
assert.deepEqual(savedFormValues.criteriaRatings, { 'Work Quality': 5 });
assert.deepEqual(normalizeCriteriaRatings([
  { key: 'work_quality', rating: 5 },
  { key: 'teamwork', rating: 4 },
], criteria), { 'Work Quality': 5, Teamwork: 4 });
assert.equal(getSelfAssessmentFormValues({
  selfAssessment: { evidenceReferences: ['Evidence note'] },
}).fields.supportingEvidence, 'Evidence note');
assert.equal(
  getSelfAssessmentFormValues({ achievements: 'Saved at record level' }).fields.achievements,
  'Saved at record level'
);

assert.throws(
  () => buildSelfAssessmentPayload({
    recordId: '',
    record,
    draft: false,
    fields: {},
    criteriaRatings,
    requiredCriteria,
  }),
  /record ID is missing/i
);
assert.equal(isEditableSelfAssessment({
  status: 'Draft',
  currentStage: 'Team Lead Review',
}), false);
assert.throws(
  () => buildSelfAssessmentPayload({
    recordId: record.id,
    record: { ...record, currentStage: 'Team Lead Review' },
    draft: false,
    fields: {},
    criteriaRatings,
    requiredCriteria,
  }),
  /No editable appraisal/i
);
assert.throws(
  () => buildSelfAssessmentPayload({
    recordId: record.id,
    record,
    draft: false,
    fields: {},
    criteriaRatings: { 'Work Quality': 4 },
    requiredCriteria,
  }),
  /every required criterion/i
);
assert.throws(
  () => buildSelfAssessmentPayload({
    recordId: record.id,
    record,
    draft: false,
    fields: {},
    criteriaRatings: { 'Work Quality': 6, Teamwork: 3 },
    requiredCriteria,
    ratingRange: { min: 1, max: 5 },
  }),
  /between 1 and 5/i
);

let saveRequest;
api.defaults.adapter = async (config) => {
  saveRequest = config;
  return {
    data: { success: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
};

assert.throws(
  () => appraisalApi.saveSelfAssessment('', {}),
  /record ID is missing/i
);
const submission = buildSelfAssessmentPayload({
  recordId: record.id,
  record,
  draft: false,
  fields: { achievements: 'Delivered project', supportingEvidence: 'Project notes' },
  criteria,
  criteriaRatings,
  requiredCriteria,
});
await appraisalApi.saveSelfAssessment(record.id, submission);
const savedBody = typeof saveRequest.data === 'string'
  ? JSON.parse(saveRequest.data)
  : saveRequest.data;
assert.equal(saveRequest.url, '/api/appraisals/records/appraisal-123/self-assessment');
assert.equal(savedBody.version, 7);
assert.equal(savedBody.draft, false);
assert.deepEqual(savedBody.criteriaRatings, [
  { key: 'work_quality', rating: 4 },
  { key: 'teamwork', rating: 3 },
]);
assert.deepEqual(savedBody.evidenceReferences, ['Project notes']);
assert.equal('supportingEvidence' in savedBody, false);

const selectedRecordId = getSelfAssessmentRecordId(detailRecordWithoutId, record.id);
const payloadFromDetailWithoutId = buildSelfAssessmentPayload({
  recordId: selectedRecordId,
  record: detailRecordWithoutId,
  draft: false,
  fields: {},
  criteriaRatings,
  requiredCriteria,
});
await appraisalApi.saveSelfAssessment(selectedRecordId, payloadFromDetailWithoutId);
assert.equal(saveRequest.url, '/api/appraisals/records/appraisal-123/self-assessment');

const draft = buildSelfAssessmentPayload({
  recordId: record.id,
  record,
  draft: true,
  fields: {},
  criteriaRatings: {},
  criteria,
  requiredCriteria,
});
assert.equal(draft.draft, true);
assert.deepEqual(draft.criteriaRatings, []);

console.log('Appraisal self-assessment ID, editability, version, ratings, and save contract pass.');
