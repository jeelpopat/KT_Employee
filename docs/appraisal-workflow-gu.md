# Appraisal Workflow Guide (Gujarati)

આ દસ્તાવેજ હાલના frontend codeમાં શું કામ કરે છે અને appraisal workflowને end-to-end ચલાવવા માટે શું જરૂરી છે તે સમજાવે છે. Backend source આ repositoryમાં નથી, એટલે backendમાં records ક્યારે બને છે, ચોક્કસ status names શું છે અને notification logic છે કે નહીં તેની પુષ્ટિ અહીંથી કરી શકાતી નથી.

## એક નજરમાં

```text
Admin / HR cycle બનાવે
        |
        v
Draft તરીકે save થાય
        |
        v
Activate cycle  -- હાલ UIમાં Activate button જોડાયેલું નથી
        |
        v
દરેક eligible employee માટે appraisal record બને
        |
        v
Employee self-assessment
        |
        v
Team Lead review
        |
        v
HR review
        |
        v
Admin final decision
        |
        v
Publish result
        |
        v
Employee acknowledgement
```

મહત્વની વાત: **Draft cycle અને employee appraisal record બે જુદા records છે.** Draft cycle બનાવવાથી employee records આપમેળે બનતા નથી.

## હાલની appમાં શું થાય છે

### 1. Cycle બનાવવું

- Admin અથવા HR **Appraisal Cycles → Create Cycle** ખોલે છે.
- Required fields: Cycle name, Frequency, Start date, End date, Self-assessment deadline, Team Lead deadline, HR review deadline, Admin approval deadline અને Publication deadline.
- Description optional છે.
- Dates આ ક્રમમાં હોવી જોઈએ: `Start date ≤ End date ≤ Self-assessment deadline ≤ Team Lead deadline ≤ HR deadline ≤ Admin deadline ≤ Publication deadline`.
- **Save Draft** `POST /api/appraisals/cycles` call કરે છે અને status `Draft` મોકલે છે.
- Date-only inputs API માટે ISO datetimeમાં રૂપાંતરિત થાય છે. Deadline fields API payloadમાં `teamLeadReviewDeadline`, `hrReviewDeadline` અને `adminApprovalDeadline` નામે મોકલાય છે.

### 2. Draft પછી બીજાં tabs ખાલી કેમ દેખાય

- Draft cycle ફક્ત appraisal schedule/configuration છે.
- **Employee Appraisals**, **Pending Reviews**, **HR Review** અને બીજા record tabs `GET /api/appraisals/records` માંથી individual employee appraisal records લાવે છે.
- હાલ frontendમાં cycleને activate કરવા button/call જોડાયેલું નથી. API serviceમાં `POST /api/appraisals/cycles/:id/activate` method છે, પણ હાલનું cycle screen તેને ચલાવતું નથી.
- તેથી cycle Draftમાં જ રહે છે. Backend activation પર employee records બનાવતું ન હોય, અથવા કોઈ records બનાવાયા ન હોય, તો review tabsમાં કશું દેખાશે નહીં.

### 3. Record બને પછીના stages

| Stage | કોણ કરે | Frontend API call |
|---|---|---|
| Self-assessment | Employee | `POST /api/appraisals/records/:id/self-assessment` |
| Team Lead review | Team Lead | `POST /api/appraisals/records/:id/team-lead-review` |
| HR review | HR | `POST /api/appraisals/records/:id/hr-review` |
| Final decision | Admin | `POST /api/appraisals/records/:id/admin-decision` |
| Publish result | Admin | `POST /api/appraisals/records/:id/publish` |
| Acknowledge result | Employee | `POST /api/appraisals/records/:id/acknowledge` |

Action સફળ થાય પછી screen records ફરી load કરે છે. Backend recordનો stage/status બદલે અને role પ્રમાણે આગળના userને record આપે તે જરૂરી છે.

Employee self-assessment screen logged-in userના records માટે `GET /api/appraisals/records?page=1&limit=100` call કરે છે. એકથી વધુ record હોય તો employee યોગ્ય appraisal પસંદ કરી શકે છે; પસંદ કરેલા recordની latest version અને cycle/template વિગતો `GET /api/appraisals/records/:recordId`થી લોડ થાય છે. Edit માત્ર `Draft` અથવા `Returned` status અને `Self Assessment` stageમાં જ શક્ય છે. Records ન હોય તો **No appraisal available** બતાવવામાં આવે છે અને save request થતી નથી. Draft saveમાં `draft: true`, અને submissionમાં બધા required `criteriaRatings` તથા latest `version` મોકલાય છે. Save પછી record અને list ફરી load થાય છે. `401`, `403`, `404` અને `409` errors અલગથી દર્શાવાય છે.

## આ workflowને end-to-end ચલાવવા માટે જરૂરી કામ

1. **Cycle activation UI:** Draft cycle માટે Activate action આપવી અને `activateCycle(cycleId)` call કરવી.
2. **Backend activation:** Cycle validate કરીને eligible employees માટે એક-એક appraisal record બનાવવો. દરેક recordમાં cycle, employee, assigned Team Lead, initial stage અને સંબંધિત deadline હોવી જોઈએ.
3. **Duplicate prevention:** Activate ફરીથી થાય તો એ જ cycle/employee માટે duplicate records ન બનવા જોઈએ.
4. **Role-based queues:** Backend records employee, assigned Team Lead, HR અને Adminને યોગ્ય stage પર જ બતાવે.
5. **Stage transitions:** દરેક submit/review/approve/publish action પછી backend status અને next responsible person અપડેટ કરે.
6. **Notifications:** Backend/notification system stage બદલાય ત્યારે સંબંધિત userને જાણ કરે, જો આ feature જરૂરી હોય.
7. **Cycle details:** Cycle listનું View action cycle detail endpoint `GET /api/appraisals/cycles/:id` સાથે જોડવું જોઈએ. હાલનું View `getRecord` call કરે છે, જે appraisal record માટેનું endpoint છે.

## ખાલી tab હોય તો શું તપાસવું

1. Cycleનો status `Draft` છે કે active છે તે તપાસો.
2. Cycle activate થયું છે કે નહીં તપાસો.
3. Activation પછી backendએ eligible employees માટે records બનાવ્યા છે કે નહીં તપાસો.
4. Employee પાસે Team Lead mapping અને role સાચા છે કે નહીં તપાસો.
5. User સાચા roleના tabમાં છે કે નહીં તપાસો.
6. Screenનું **Refresh** દબાવો. Error દેખાય તો API response/server logs તપાસો.

**હાલની મર્યાદા:** Frontendમાં create અને કેટલાક review actions છે, પરંતુ cycle activationનો UI flow જોડાયેલો નથી. Backend implementation આ repositoryમાં ન હોવાથી activationથી records ખરેખર બને છે કે નહીં તે backend ownerએ verify કરવું પડશે.

## સંબંધિત code

- Cycle form, create flow અને record stages: `src/components/appraisal/AppraisalView.jsx`
- Appraisal API methods અને API payload mapping: `src/services/appraisalService.js`
- Cycle form validation: `src/utils/appraisalCycleValidation.js`
