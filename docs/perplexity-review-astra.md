# EM Evidence | MTS Major Trauma Admission Tool review

| Type | Critical | High | Medium | Low | Total |
|---|---:|---:|---:|---:|---:|
| clinical | 0 | 6 | 4 | 0 | 10 |
| bug | 0 | 15 | 9 | 1 | 25 |
| Total | 0 | 21 | 13 | 1 | 35 |

26 December 2026 · v3.6 · revision `70f27b5` · **26/26 existing tests passed**. The first priorities are to prevent one patient's record being used for another, keep abnormal findings intact, and correct the TXA and NEWS2 prompts. Passing tests did not rule out these failures.

## Scope and evidence

I reviewed the static form, calculations, generated notes, storage and service worker. I ran `node --test tests/*.test.mjs` (the package test command) and additional in-memory Chromium checks with synthetic records, controlled clocks, two tabs, keyboard navigation, the accessibility tree and intercepted clipboard payloads. The repository tests load files with network access and service workers blocked. I separately installed the worker on loopback with external resources blocked, tested offline and HTTP 503 reloads, and exercised cache deletion with a simulated cache store.

Severity reflects plausible consequences if the educational prompt or copied note is relied on, not observed patient harm. High means a materially misleading clinical decision, record or blocked core interaction; medium means a significant but more limited or recoverable error; low means a minor boundary defect. Confidence is high where directly reproduced or clearly specified, medium where interpretation depends on clinical context. Source locations refer to the reviewed revision. These are proposed fixes, not changes to the application.

## Clinical findings

### C01. The TXA prompt does not distinguish bleeding from head injury

clinical | high severity | high confidence | `index.html:526–540, 591–601, 647`; `script.js:1062–1074`

“GIVE TRANEXAMIC ACID” is visible even with the major haemorrhage protocol (MHP) off. It stays visible after treatment. The three-hour rule and hyperfibrinolysis exception belong to major trauma with active or suspected active bleeding ([NICE NG39](https://www.nice.org.uk/guidance/NG39/chapter/Recommendations), 1.5.4–5). For head injury with GCS ≤12 and no suspected active extracranial bleeding, [NICE NG232](https://www.nice.org.uk/guidance/ng232/chapter/Recommendations), 1.3.17–18, says **consider** IV TXA as soon as possible within two hours, before imaging. At 2 h 30 min the static prompt can therefore suggest the wrong window.

**Suggested fix:** Replace the standing instruction with an indication check, previous-dose check and separate time windows. State the IV route. Do not infer bleeding from an MHP tick or recommend treatment from the head-injury tick alone.

### C02. The structured TXA record cannot represent a usual child dose

clinical | high severity | high confidence | `index.html:305–325, 591–601`; `script.js:1180–1181, 1219`

A five-year-old still gets only None, 1 g or 2 g. These are recording shortcuts, not a calculated prescription, but they sit beside a treatment instruction. For a 20 kg child requiring transfusion after trauma, the loading dose is 300–400 mg (15–20 mg/kg, maximum 1 g IV over 10 minutes), then 2 mg/kg/hour (maximum 1 g) for at least eight hours or until bleeding stops ([RCUK 2025 paediatric life support](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/paediatric-basic-life-support-guidelines), “Haemorrhagic shock”). Neither button records the loading dose. The separate head-injury regimen is 15–30 mg/kg up to 2 g under 16, or 2 g at 16 and over ([NICE NG232](https://www.nice.org.uk/guidance/ng232/chapter/Recommendations), 1.3.17).

**Suggested fix:** Provide an actual-dose field with explicit units, route, indication, bolus versus infusion and time. Hide adult presets for children; allow an unknown dose without recording “None”. Keep general free text as a fallback, not the only exact record.

### C03. Calcium is prompted regardless of transfusion or calcium status

clinical | high severity | high confidence | `index.html:537–543, 797, 1039`; `script.js:1804–1814, 1834–1835`

The unconditional instruction includes calcium before any products are logged. A second reminder counts every pair of components equally: in a child with entered ionised calcium 1.20 mmol/L, one cryoprecipitate and one platelet entry triggered it; a third component hid it. Neither the measured value nor previous calcium is used. The [British Society for Haematology guideline](https://acrjournals.onlinelibrary.wiley.com/doi/full/10.1111/bjh.18275), section D, advises monitoring and supplementing as appropriate; [Association of Anaesthetists, haemostatic resuscitation](https://efsa.onlinelibrary.wiley.com/doi/full/10.1111/anae.16542) advises correcting hypocalcaemia, aiming for ionised calcium above 1.0 mmol/L. Neither establishes a universal two-component rule.

**Suggested fix:** Prompt to check ionised calcium and follow the approved adult or paediatric MHP. Only implement an empirical schedule if the local protocol specifies the relevant components, volumes and exceptions. Do not equate a reminder with a dose being due.

### C04. NEWS2 silently assumes oxygen saturation Scale 1

clinical | high severity | high confidence | `script.js:87–110, 135–147, 796–800, 1055, 1277–1278`; `index.html:805–825`

With other parameters normal, SpO₂ 98% on oxygen produced **2 Low**. For a patient prescribed Scale 2 this should be **5 Medium** (3 for saturation plus 2 for oxygen). At 89% on air it produced 3 rather than 0 and the primary alert says “Severe Hypoxia”. See [RCP NEWS2 Chart 1](https://www.rcp.ac.uk/media/alxev00t/news2-chart-1_the-news-scoring-system_0_0.pdf), [RCP Chart 2](https://www.rcp.ac.uk/media/2acdezkd/news2-chart-2_news-thresholds-and-triggers_0.pdf) and [RCP additional guidance](https://www.rcp.ac.uk/media/umzn4ntq/news2_additional-guidance-002-_0.pdf), p. 5. A lower oxygen target and eligibility for Scale 2 are separate decisions ([RCUK ABCDE](https://www.resus.org.uk/library/abcde-approach), Breathing).

**Suggested fix:** Record the target and explicit clinician choice. Use Scale 2 only for documented blood-gas-confirmed hypercapnic respiratory failure with a prescribed 88–92% target, not COPD alone. Print the scale and make alerts target-aware. Until implemented, visibly limit scoring to Scale 1.

### C05. Serial NEWS2 treats every GCS below 15 as a new change

clinical | high severity | high confidence | `script.js:88–90, 126, 816, 852–862`; `index.html:651–654, 819`

GCS 14 with otherwise normal observations always scored 3. An acute fall can warrant this, but the tool cannot distinguish an alert patient with confirmed unchanged chronic confusion from new confusion or delirium, or record those independently of GCS. The latter can also be missed at 15. [RCP additional guidance](https://www.rcp.ac.uk/media/umzn4ntq/news2_additional-guidance-002-_0.pdf), p. 2, says assume new if uncertain, then revert to normal scoring if confirmed no worse than usual; see also [NICE NG232](https://www.nice.org.uk/guidance/ng232/chapter/Recommendations), 1.3.5, and [RCP NEWS2 Chart 1](https://www.rcp.ac.uk/media/alxev00t/news2-chart-1_the-news-scoring-system_0_0.pdf).

**Suggested fix:** Capture ACVPU per observation and baseline information separately. Keep GCS for neurological assessment. Do not suppress a genuinely reduced response simply because a baseline is known.

### C06. Incomplete observations can look reassuring or lose the oxygen score

clinical | medium severity | high confidence | `script.js:135–147, 796–800, 1275–1279`

HR 90 alone produced “0* Low” with no visible key, and the note still labelled it Low, albeit partial. Selecting O₂ alone produced a dash and no score because the empty check runs before oxygen is counted. Oxygen contributes 2 ([RCP NEWS2 Chart 1](https://www.rcp.ac.uk/media/alxev00t/news2-chart-1_the-news-scoring-system_0_0.pdf)). [RCP additional guidance](https://www.rcp.ac.uk/media/umzn4ntq/news2_additional-guidance-002-_0.pdf), p. 7, advises documenting incomplete results and retaining triggers; a measurement unobtainable despite equipment warrants immediate response.

**Suggested fix:** Include oxygen before the empty check. Show “Incomplete: at least N”, missing fields and any triggers already present, not an unqualified low-risk badge. Distinguish not yet entered from unable to measure.

### C07. Preverbal children have only adult GCS choices

clinical | high severity | high confidence | `index.html:659–695`; `script.js:2221–2241`

Selecting a young child leaves “Orientated”, “Words” and “Obeys” unchanged. Set Normal assigns E4 V5 M6 without a developmentally appropriate assessment. [NICE NG232](https://www.nice.org.uk/guidance/ng232/chapter/Recommendations), 1.3.4, specifies a paediatric scale with a grimace alternative for preverbal children; see also [RCUK 2025 paediatric life support](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/paediatric-basic-life-support-guidelines), assessment of disability.

**Suggested fix:** Offer a validated paediatric assessment with developmental descriptors and a preverbal alternative, or disable this shortcut and direct users to a paediatric chart. Preserve NT for genuinely untestable components.

### C08. Serial head-injury records lose GCS components and pupil detail

clinical | medium severity | high confidence | `index.html:702–723, 819–820`; `script.js:815–817, 849–863, 973–983, 1250–1259, 1275–1276`

The initial note includes E/V/M but the serial row retains only the sum. NT loses the assessable components there. Selecting 5 mm then Fixed leaves only “Fixed”. [NICE NG232](https://www.nice.org.uk/guidance/ng232/chapter/Recommendations), 1.3.1–3, requires components with the total out of 15; 1.9.10 requires pupil size and reactivity for admitted head-injury observation. M3 “Flexion” also fails to distinguish abnormal from normal flexion ([Glasgow Coma Scale assessment aid](https://www.glasgowcomascale.org/downloads/GCS-Assessment-Aid-English.pdf)).

**Suggested fix:** Keep E/V/M, including NT, for each row and render valid totals as n/15. Label M3 abnormal flexion and M4 normal flexion/withdrawal. Store size and reaction separately per eye. Do not present this table as a complete head-injury observation chart.

### C09. The pain prompt presents three drugs as equivalent initial options

clinical | medium severity | high confidence | `index.html:636–641`

“Consider IV Morphine, Ketamine, or Fentanyl now” gives no order or reassessment step. [NICE NG39](https://www.nice.org.uk/guidance/NG39/chapter/Recommendations), 1.7.2–6, recommends regular assessment, titrated IV morphine first line, analgesic-dose ketamine second line and consideration of intranasal diamorphine or ketamine without IV access. Fentanyl is not listed there as a co-equal first choice; this is not a claim that it is contraindicated.

**Suggested fix:** Prompt for pain score, previous analgesia, reassessment and the NICE sequence. Identify alternative choices as patient-specific or local-protocol decisions, not a universal list.

### C10. The adult glucose alert becomes a definitive paediatric diagnosis

clinical | medium severity | medium confidence | `script.js:1050–1058, 1257–1259`; `index.html:725`

At age 5, glucose 3.9 mmol/L automatically wrote “HYPOGLYCAEMIA” into the note without diabetes or symptom context. Below 4 is appropriate in the adult diabetes pathway ([JBDS 01, pp. 8–9, 20–22](https://abcd.care/sites/default/files/site_uploads/JBDS_Guidelines_Current/JBDS_01_Hypo_Guideline_with_QR_code_January_2023.pdf)) and in [paediatric diabetes guidance](https://www.gloshospitals.nhs.uk/media/documents/M3_Hypoglycaemia.pdf). It is not a universal diagnostic definition for children without diabetes ([South Yorkshire paediatric guideline, definition](https://sybhealthiertogether.nhs.uk/application/files/1917/2846/5802/Hypoglycaemia_Guideline_Final_2024.pdf)). [RCUK 2025 paediatric life support](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/paediatric-basic-life-support-guidelines), “Other metabolic derangements”, gives treatment thresholds of <3.9 with symptoms or <3.0 mmol/L without; those are not universal diagnostic cut-offs either.

**Suggested fix:** Retain a sensitive check alert and the measured value, but avoid inserting a diagnosis automatically. Direct users to the appropriate paediatric or diabetes pathway and record the clinical assessment.

## Reproduced bugs

### B01. A manual-only record bypasses the new-patient decision

bug | high severity | high confidence | `script.js:628–631, 1315, 1374, 2310–2316, 2326–2338`

Type only in the initial note, reload, then enter age 50. The old text reappeared without the resume prompt and remained locked while the new age was saved. The pristine comparison explicitly excludes manual edits.

**Suggested fix:** Count either manually edited note as patient content. Require an explicit record choice before enabling entry, and clear both note locks on starting afresh.

### B02. Opening an old record makes it appear recent without consent

bug | high severity | high confidence | `script.js:212–218, 1376, 2331–2358, 2366–2369`

A synthetic 24-hour-old record first warned and focused Start new patient. Reloading without choosing anything removed the warning and focused Continue. Initial rendering saves a new timestamp. On the first opening the focused destructive action also bypasses confirmation for an old record.

**Suggested fix:** Do not save during hydration or while awaiting a decision. Update last-edited time only on real changes. Confirm deletion regardless of age and avoid focusing an immediately destructive action.

### B03. A stale tab can overwrite the newer patient record

bug | high severity | high confidence | `script.js:212–218, 225–228, 2361–2369`

With the same record in two local tabs, changing age from 28 to 67 in B raised the warning in A. Entering HR 137 in A then saved age 28 again. The banner does not stop whole-record writes.

**Suggested fix:** Give each record an identity and revision. Block stale writes, including after a reset in another tab, and require reload or explicit reconciliation before saving.

### B04. A normal secondary survey can contradict recorded abnormalities

bug | high severity | high confidence | `script.js:78, 1335–1347, 2136–2154, 2267–2304`

After marking Abdomen normal, entering “Rigid, guarding” produced “No guarding. Rigid, guarding”. Separately, 0/5 left leg power followed by Mark remaining Normal generated “Neurovascularly intact” beside 0/5. The bulk exclusion checks selected primary findings, not the detailed neurological examination.

**Suggested fix:** Invalidate generated normal statements when conflicting details are added. Exclude regions with relevant deficits from bulk normalisation and recheck when either section changes. Ask for confirmation where free text is ambiguous.

### B05. Entered investigation and examination findings disappear from notes

bug | high severity | high confidence | `index.html:912, 947, 1054, 1057`; `script.js:1301–1305, 1328–1333, 2021–2024, 2102–2107`

Typing a CT hot report, ROTEM result, log-roll finding or PR finding without separately selecting Yes or Performed left all four texts out of the notes. The fields are available to type into and the data are saved.

**Suggested fix:** Render non-empty findings with status “not confirmed” or require reconciliation before copy/print. Do not infer that a procedure occurred, or silently discard the text.

### B06. Reload turns unanswered questions into negative answers

bug | high severity | high confidence | `script.js:32–54, 442–455, 482, 576–588, 635–637, 1219, 1945–1959`

After reload, untouched TXA bolus and ED dose showed None. Infusion, pre-hospital intubation, eFAST completion, ROTEM, CT, hot report, ED intubation and drain showed N. With an ED TXA timestamp only, the form showed None while the note said “TXA Given: dose not recorded”; tapping already-selected None did not clear it.

**Suggested fix:** Represent unknown, explicit no and yes separately. Restore only confirmed choices. Store “given, dose unknown” independently of “not given”, with an explicit correction action.

### B07. One tap replaces injuries or treatment details with negatives

bug | high severity | high confidence | `index.html:450–459, 567`; `script.js:1651–1656, 1753–1773, 1796–1800`

None Noted replaced positive leg findings with a negative screen without confirmation or undo. None Given overwrote typed airway treatment with “None”. With free text alone there was no undo; with suction also selected, undo restored suction but not the text.

**Suggested fix:** Confirm before overwriting positive findings or treatment. Snapshot and restore both structured choices and free text as one action, including when the only entry is text.

### B08. Entry time is reported as the pre-hospital drug or observation time

bug | high severity | high confidence | `script.js:849–882, 1167–1181, 1274–1280, 1881–1888, 2073–2093`

With arrival at 17:02, selecting pre-hospital morphine and TXA at 17:22 documented both as given at 17:22. Adding the first row ten minutes after entering HR stamped the old value 17:32 without the copied-row warning. Later copied rows do have that warning.

**Suggested fix:** Separate event time from entry time. Allow unknown pre-hospital times; require confirmation before using now. Label the first imported row as copied from the primary survey until its measurement time and values are confirmed.

### B09. TXA warnings miss elapsed time and a recorded infusion

bug | high severity | high confidence | `script.js:192–203, 985–996, 1062–1074, 1078–1083, 1180–1181`

For injury 14:00, advancing the test clock from 16:59 to 17:02 produced no late warning until another edit. At 17:02 an injury at 04:00 produced none: nearest-midnight arithmetic treats 13 hours ago as in the future. An infusion marked Yes alone was documented but did not trigger the prior-treatment check. The same ±12-hour assumption can reverse other event intervals. The bleeding rule is [NICE NG39](https://www.nice.org.uk/guidance/NG39/chapter/Recommendations), 1.5.4–5.

**Suggested fix:** Store dated event times or ask for the day when ambiguous. Recalculate on clock ticks, resume and treatment entry without autosaving. Check bolus, infusion, timed unknown doses and ED records together; separate initiation from continuation.

### B10. Editing arrival can reset it to now and leave conflicting intervals

bug | high severity | high confidence | `index.html:165–174`; `script.js:409–417, 724–732, 1152–1156, 1463–1472, 2063–2067`

The time input is nested inside the Now button. Clicking a corrected 07:45 input at 08:00 replaced it with 08:00. Before that click, the consultant panel still said 0 minutes while the note correctly said +15.

**Suggested fix:** Put the editor and Now button side by side. Confirm replacements and refresh all dependent intervals from one stored time.

### B11. Changing age or pregnancy leaves live adult NEWS2 badges

bug | high severity | high confidence | `script.js:152–160, 796–830, 1078–1083, 1271–1280, 1906–1915`

After two rows scored 0 Low and 9 High, changing age to 7 left both badges in the table while the note correctly suppressed them. Changing pregnancy to Pregnant also left the previous badge. The existing exclusion test checks the note, not the table. See [RCP recommendation 2](https://www.rcp.ac.uk/media/ctulqqbn/news2-executive-summary_0.pdf).

**Suggested fix:** Refresh every score cell on eligibility changes, including the reverse transition. Test table and output together; avoid showing an apparently eligible score while age is unknown.

### B12. Impossible vital signs generate a complete low score

bug | high severity | high confidence | `index.html:470–471, 517–519`; `script.js:91–147, 809–817, 1048–1056, 1088–1101`

HR 90, BP 120/80, RR 16, air, 37 °C, SpO₂ 101% and GCS 16 produced “NEWS2: 0 - Low”, not an invalid result. Typing 12080 as BP with HR 90 produced shock index 0.01 and a hypertension alert. Loose number parsing and HTML hints do not validate calculated inputs.

**Suggested fix:** Validate complete numeric tokens, units and bounds before scoring. Accept a valid systolic-only reading. Flag suspect values for confirmation without discarding genuine extremes; withhold misleading totals and derived results.

### B13. Trend arrows point opposite to serial deterioration

bug | high severity | high confidence | `script.js:998–1029, 1083`

Primary and first row: BP 120/80, HR 90, RR 16. Second row: 70/30, 140, 30. The arrows beside the primary figures pointed up for BP and down for HR and RR. They compare the old primary values against the last row as if primary were newer.

**Suggested fix:** Show trends beside the later observation, comparing the most recent confirmed measurements in time order. Hide or explicitly label comparisons if timing is uncertain.

### B14. Plain-text copying joins numbers across manual line breaks

bug | high severity | high confidence | `script.js:1395–1409, 1426–1447`; `index.html:1213, 1222`

Typing “Time 12”, Enter, “34 units” made a new div in Chromium. The captured text/plain payload joined the digits as “Time 1234 units” in mathematical bold characters. The walker recognises br but not block boundaries. This test intercepted the payload, not a live record system.

**Suggested fix:** Preserve rendered line breaks, including block elements, and use ordinary characters for plain text. Keep styling in HTML. Test both formats with edited multiline doses and times.

### B15. Copy success can be false or appear on the other note

bug | medium severity | high confidence | `script.js:1412–1425, 1430–1450, 1455–1456`

A successful simulated initial copy changed the secondary button: “initialNoteOutput” does not contain capitalised “Initial”. With clipboard APIs unavailable and the legacy copy call returning false, the app still reported success.

**Suggested fix:** Pass the clicked button directly, check the fallback return value and show a manual-copy instruction on failure. Announce which note was copied.

### B16. Oxygen details visible on screen are absent from the note

bug | medium severity | high confidence | `script.js:1210–1211, 1481–1486, 1934–1937`; `index.html:475–480`

Enter oxygen and 15 L, switch to Air, then back to oxygen. The input still displayed 15 L but the note said only “Oxygen”. The Air handler clears stored detail but not the visible field.

**Suggested fix:** Clear both together or keep a clearly marked draft and reconfirm it on switching back. Test save, reload and output after toggling.

### B17. Clearing a control can leave an assertion in the note

bug | medium severity | high confidence | `script.js:1191–1195, 1298, 1596–1610, 2005–2016`

With ECG findings entered, ticking and unticking Done left “ECG: Done” and its timestamp in the note. Tapping airway adjunct None twice removed its highlight but still documented “No adjuncts”.

**Suggested fix:** Derive each display and output from the same explicit status. Reconcile timestamps and findings when undoing Done; a second tap on None should restore unknown or remain visibly selected.

### B18. Legacy migration drops the other side of a bilateral injury

bug | medium severity | high confidence | `script.js:292–309, 2366–2369`

Loading a synthetic old record with both “L Leg” and “R Leg” in the supported bleeding array produced only “Legs (L)” and deleted the old fields on save. The duplicate check compares the region, not laterality.

**Suggested fix:** Merge left and right into Both, retain uncertain legacy details for review and verify the migrated record before overwriting it. Add fixtures for both orders and both arms.

### B19. All 49 secondary-survey tags are skipped by keyboard

bug | high severity | high confidence | `script.js:917–927`; `styles.css:109–114, 312–313`

Checkboxes use display:none; their visible spans are not focusable. Tab moved from the Head normal button straight to its free-text box, skipping all abnormal findings. Pointer selection is not an equivalent keyboard route.

**Suggested fix:** Use focusable native checkboxes, visually hidden only if needed, with visible focus styling on their labels. Verify Tab, Space and exposed checked state.

### B20. Serial inputs and delete buttons lack useful accessible names

bug | medium severity | high confidence | `script.js:809–819`; `index.html:725, 805–825`

The Chromium accessibility tree exposed anonymous HR, BP, RR, saturation, temperature and GCS controls. The delete action was named only “×”, and the primary glucose input only “mmol/L”. Column headings do not name these controls during form navigation.

**Suggested fix:** Associate real labels or aria-labelledby with the column and row time. Give each delete action a row-specific name and connect the glucose label to its input.

### B21. The resume dialog does not keep focus inside the record decision

bug | medium severity | high confidence | `index.html:39–50`; `script.js:2329–2359`

With the saved-record dialog still open, two Tab presses moved focus to the underlying Zero navigation link. The aria-modal attribute alone does not block interaction with the previous record.

**Suggested fix:** Use a native modal dialog or make the background inert, cycle focus within the open dialog and restore focus after the decision.

### B22. A missing layout script makes the whole page scroll sideways offline

bug | medium severity | high confidence | `index.html:7, 39, 807–826`; `styles.css:307–316`; `sw.js:12–20, 36–38`

When the external layout script was blocked during installation, the five core files cached and the saved record reopened offline. Adding one row made the document 1,666 CSS px wide in both 320 and 360 px desktop-layout tests. The 344 px wrapper at 360 px had overflow-x:visible. The touch/mobile run also measured a 1,666 px document. The intended table-only scrolling depends on the unavailable utility class.

**Suggested fix:** Bundle the needed styles locally, including the modal and sticky navigation. Give the table wrapper explicit overflow-x:auto and constrain parent widths. Test blocked-CDN installation separately from warm offline use.

### B23. Server errors bypass the cached application

bug | medium severity | high confidence | `sw.js:33–51`

A local installed copy reloaded successfully with the network offline. With the same cache present, a local HTTP 503 replaced the application with the error body. Fetch resolves on a 503, so the catch fallback never runs.

**Suggested fix:** For known application-shell requests, fall back to a verified cached copy on transient server failures and show a stale/offline indicator. Test rejected requests and HTTP errors separately.

### B24. Activation deletes unrelated caches on the same origin

bug | medium severity | high confidence | `sw.js:24–30`

Running the activation handler against a simulated cache list removed both trauma-tool-v3.5 and other-tool-v1. This affects other tools only if they share the origin; no production cache was inspected.

**Suggested fix:** Delete only obsolete caches owned by this application, using a unique prefix or explicit allow-list. Include a sibling cache in the worker tests.

### B25. Shock-index rounding changes the alert category

bug | low severity | high confidence | `script.js:1097–1101`

HR 90 and systolic BP 129 give 0.6977. The display correctly rounds to 0.70 but the code then compares the rounded string with its own 0.7 threshold and turns amber. This is a boundary issue, not a claim that 0.7 is a national alert rule.

**Suggested fix:** Compare the unrounded ratio, round for display only and show sufficient precision at the boundary.

## Other checks and evidence limits

- **NEWS2 arithmetic (high confidence):** The Scale 1 respiratory rate, saturation, supplemental oxygen in otherwise populated rows, systolic pressure, pulse and temperature bands matched [RCP NEWS2 Chart 1](https://www.rcp.ac.uk/media/alxev00t/news2-chart-1_the-news-scoring-system_0_0.pdf). The aggregate bands 0–4, 5–6 and ≥7 and single-parameter 3 trigger matched [RCP Chart 2](https://www.rcp.ac.uk/media/2acdezkd/news2-chart-2_news-thresholds-and-triggers_0.pdf). I separately exercised totals 5 and 6. Exclusion of known under-16s and pregnancy in generated notes matched [RCP recommendation 2](https://www.rcp.ac.uk/media/ctulqqbn/news2-executive-summary_0.pdf); B11 concerns the table.
- **GCS and AVPU (high confidence):** Adult eye 1–4, verbal 1–5 and motor 1–6 values, addition and withholding the primary total when NT were consistent with the [Glasgow Coma Scale assessment aid](https://www.glasgowcomascale.org/downloads/GCS-Assessment-Aid-English.pdf) and [official NT advice](https://www.glasgowcomascale.org/faq/). The A/V/P/U choices match [RCUK 2025 paediatric life support](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/paediatric-basic-life-support-guidelines), neurological assessment. The ≤8 red boundary matches severe injury, but the amber display through 13 is not the moderate injury category (9–12) in [NICE NG232](https://www.nice.org.uk/guidance/ng232/chapter/Recommendations), “Terms used”. The tool does not label that colour as a severity class, so I did not count it as a classification error.
- **Adult TXA and analgesia (high confidence):** The 1 g bolus is consistent with the trauma regimen of 1 g IV over ten minutes followed by 1 g over eight hours in the [British Society for Haematology guideline](https://acrjournals.onlinelibrary.wiley.com/doi/full/10.1111/bjh.18275), trauma recommendations. The 2 g option has a distinct indication in [NICE NG232](https://www.nice.org.uk/guidance/ng232/chapter/Recommendations), 1.3.17. Neither preset is a dosing algorithm. The [MHRA safety communication](https://assets.publishing.service.gov.uk/media/6a15a9bc9819be865f421d3c/Tranexamic_acid_intravenous_formulations___Serious_including_fatal_adverse_reactions_due_to_inadvertent_intrathecal_administration.pdf) reinforces clear IV route labelling. I also checked [RCEM adult ED pain guidance](https://rcem.ac.uk/wp-content/uploads/2024/10/Management_of_Acute_Pain_in_Adults_2024_v1.pdf); the more specific comparison in C09 is with major-trauma guidance.
- **Derived values (high confidence in arithmetic, limited confidence in colour thresholds):** BP 120/80 gave estimated MAP 93 mmHg by [RCEMLearning’s formula](https://www.rcemlearning.co.uk/reference/diagnosis-of-shock/). HR 90 at that pressure gave shock index 0.75 by [HR divided by systolic BP](https://www.rcemlearning.co.uk/foamed/medical-assessment-of-the-pregnant-patient-in-the-emergency-department/). [RCEMLearning’s 0.7 example](https://www.rcemlearning.co.uk/foamed/silver-trauma/comment-page-3/) concerns older trauma patients. I could not verify universal adult amber/red limits of 0.7/1.0. [NICE NG39](https://www.nice.org.uk/guidance/NG39/chapter/Recommendations), 1.5.13–14, cautions against relying on a single risk tool for MHP activation.
- **Primary alerts (high confidence in observed behaviour; national status uncertain):** These are not the NEWS2 bands. At HR 40 and systolic BP 90 the primary alerts were blank; RR 8 was amber. All three score 3 individually on [RCP NEWS2 Chart 1](https://www.rcp.ac.uk/media/alxev00t/news2-chart-1_the-news-scoring-system_0_0.pdf). The adult RR normal range 12–20, usual saturation target 94–98% and reservoir-mask example of 15 L/min are supported by [RCUK ABCDE](https://www.resus.org.uk/library/abcde-approach). Systolic BP <90 is an example of hypotension in [RCUK adult ALS, shock](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/adult-advanced-life-support-guidelines), not a stand-alone diagnosis. HR >100 agrees with [NHS tachycardia terminology](https://www.gatesheadhealth.nhs.uk/resources/inappropriate-sinus-tachycardia/). I found no single UK trauma standard validating the exact HR <40/>150, systolic >200, RR <8/>24, SpO₂ <90/≤93 severity colours. I did not substitute outpatient hypertension criteria.
- **Temperature and glucose (high confidence within scope):** The <35 °C hypothermia and ≥38 °C adult fever labels agree with [NHS hypothermia](https://www.nhs.uk/conditions/hypothermia/) and [NHS fever](https://www.nhs.uk/symptoms/fever-in-adults/). I found no universal trauma colour rule for <36 or ≥39 °C in [RCUK special circumstances](https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/special-circumstances-guidelines) or [NICE NG39](https://www.nice.org.uk/guidance/NG39/chapter/Recommendations), 1.6.1. The adult glucose check is consistent with [RCUK ABCDE](https://www.resus.org.uk/library/abcde-approach) and [JBDS 01, pp. 8–9, 20–22](https://abcd.care/sites/default/files/site_uploads/JBDS_Guidelines_Current/JBDS_01_Hypo_Guideline_with_QR_code_January_2023.pdf) in their respective settings.
- **Checklists (moderate confidence):** The pre-arrival Self, Team and Environment prompts match the pre-alert portion of [RCEMLearning’s zero-point survey](https://www.rcemlearning.co.uk/modules/handover-skills-to-enhancing-the-phem-em-interface/lessons/zero-point-survey/topic/zero-point-survey/). Senior discussion and contemporaneous recording fit the team approach in [NICE NG39](https://www.nice.org.uk/guidance/NG39/chapter/Recommendations), 1.8.5–9. The time-critical medicines list is a prescription check, not a direction to administer all items; [RCEM’s QIP](https://rcem.ac.uk/wp-content/uploads/2026/01/TCM-QIP-2026-Information-Pack-Year-3-1.pdf) specifically covers levodopa and insulin. The treatment chips, tetanus status, blood products, cannula sizes, pupil diameters and visual-acuity examples record events or measurements. I found no further numerical drug doses in them.

## Areas not checked

- **Local clinical sign-off:** I did not have an approved local MHP, paediatric pathway, alert specification, formulary or senior-review policy. I could not confirm the intended local thresholds, empirical calcium schedule or alternative analgesia protocol. The HTML entry limits for HR, glucose and temperature were not validated as clinical cut-offs.
- **Restricted evidence:** Direct [BNF](https://bnf.nice.org.uk/drugs/tranexamic-acid/) and [BNFc](https://bnfc.nice.org.uk/drugs/tranexamic-acid/) pages returned UK-access restrictions. I could not independently verify their current monographs, a relevant public CKS trauma dosing pathway or restricted TOXBASE content. I found no poisoning regimen in this tool. The comparisons are not a complete formulary sign-off.
- **Devices and integrations:** No physical Android handset, TalkBack, full screen-reader or WCAG audit, live-CDN layout, installed Android home-screen lifecycle, real electronic patient record paste, physical printing, production service or real patient record was tested. Local narrow-screen results describe the missing-layout-script condition, not every online phone.
- **Coverage limits:** I did not exhaustively test every free-text combination, historic schema, storage quota failure, interrupted upgrade, date change or time-zone transition. No clinical outcomes were assessed.
