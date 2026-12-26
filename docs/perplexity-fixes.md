# Fixes made from the Perplexity review

26 December 2026. Source: `docs/perplexity-review-astra.md` (35 findings, on v3.6). There is no `perplexity-security-*.md` file in `docs/`, so no security findings were worked through.

| Outcome | Findings |
|---|---|
| Fixed | 22: B01–B07, B10–B13, B15–B22, B24, B25, and B08 |
| Partly fixed, with the rest for the owner | 5: B09, B14, B23, C06, C08 |
| Needs owner decision, nothing changed | 8: C01, C02, C03, C04, C05, C07, C09, C10 |
| Not real | 0 |

No doses, thresholds, NEWS2 bands, scoring rules or guideline wording were changed. There are no database security rules in this repository, so nothing needs publishing separately.

**Final results**

- Tests: 57 of 57 pass (26 existing, 31 new), run after the last change
- Build: there is no build step (static HTML, CSS and JavaScript). `node --check` on `script.js` and `sw.js` passed.
- All 31 new tests were also run against the original v3.6 code, and all 31 failed there.

Nothing has been committed, pushed or deployed.

## Findings fixed

Every fault below was confirmed in the code first. All tests are in `tests/review-fixes.test.mjs`, and each title starts with the finding id. "Sure" is how sure I am that the fault was real and is now fixed.

| Id | Severity | What changed | Files | Sure |
|---|---|---|---|---|
| B01 | High | A record holding only a hand-edited note now brings up the saved-record question. | `script.js` | High |
| B02 | High | Opening a record no longer saves or re-dates it. Deleting always asks for confirmation. Enter no longer lands on "Start new patient" for an old record. | `script.js`, `index.html` | High |
| B03 | High | A tab checks the stored record before every save. If another tab has changed it, this tab stops saving, says so, and cannot delete the newer record. | `script.js`, `index.html` | High |
| B04 | High | Typing details in an area marked Normal removes the Normal statement. A new abnormal finding elsewhere (primary survey or limb neurology) does the same, with an undo. "Mark remaining Normal" skips limbs or hands with a deficit. | `script.js` | High |
| B05 | High | CT hot report, ROTEM, log roll and PR text now reaches the note without Yes/Performed, as "not confirmed as done". | `script.js` | High |
| B06 | High | Unanswered, No and Yes are stored separately. Timing a TXA dose withdraws "None". | `script.js` | High |
| B07 | High | "None Noted" and "None Given" ask before replacing findings or typed treatment. Undo restores the typed text too. | `script.js` | High |
| B08 | High | Pre-hospital drugs, TXA bolus and TXA infusion no longer get the time now; the time stays blank until entered. The first observation row is marked "Copied from primary survey" until checked. | `script.js` | High |
| B10 | High | The arrival time is edited beside the button, not inside it. Replacing it asks first, and the consultant interval updates. | `index.html`, `script.js`, `styles.css` | High |
| B11 | High | NEWS2 badges in the table refresh when age or pregnancy changes, both ways. | `script.js` | High |
| B12 | High | Impossible values give "Check SpO2, GCS" instead of a score, and no shock index, MAP or BP alert. See the limits used below. | `script.js` | High |
| B13 | High | Trends now show the change from the primary survey to the latest checked row, with the value, for example "↓ now 70". | `script.js` | High |
| B15 | Medium | "Copied" appears on the button pressed, and only if the copy worked. | `script.js` | High |
| B16 | Medium | Switching to Air clears the oxygen box as well as the note. | `script.js` | High |
| B17 | Medium | Unticking ECG Done clears its time. A second tap on adjunct None clears "No adjuncts". | `script.js` | High |
| B18 | Medium | Left and right injuries in old records are merged as Both. | `script.js` | High |
| B19 | High | All secondary survey tags can be reached and ticked by keyboard, with a visible outline. | `script.js`, `styles.css` | High |
| B20 | Medium | Observation boxes, delete buttons and glucose have proper names. | `script.js`, `index.html` | High that the names are present; not tried with a real screen reader |
| B21 | Medium | Nothing behind the saved-record question can be reached until it is answered. | `script.js`, `index.html` | High |
| B22 | Medium | Without the layout script, the page no longer scrolls sideways at 320 or 360 px, and the record question and warnings stay in view. | `styles.css`, `index.html` | High for those widths |
| B24 | Medium | Updating deletes only caches starting `trauma-tool-`, and only this version's cache is read. | `sw.js` | High; tested with stand-in caches, not an installed copy |
| B25 | Low | The shock index colour uses the unrounded value. The 0.7 and 1.0 limits are unchanged. | `script.js` | High |

## Findings partly fixed

| Id | Severity | Fixed | Left for the owner | Sure |
|---|---|---|---|---|
| B09 | High | The 3-hour warning is re-checked every 15 seconds and on returning to the page. It is right beyond 12 hours and across midnight. A time later than now asks for a check. A TXA infusion alone counts as already given. | Times still have no date, so other intervals over 12 hours can read the wrong way round. | High |
| B14 | High | Lines added by hand stay on separate lines in plain text. | Plain text still uses special bold characters, which was a deliberate feature. | High |
| B23 | Medium | A server error (500 and above) now opens the saved copy. | There is no "you are seeing a saved copy" message. | High; tested with stand-in caches |
| C06 | Medium | Oxygen alone now scores its existing 2 points. The table says "(partial)" instead of an unexplained asterisk. | Whether a partial score should show a band at all. | High |
| C08 | Medium | Pupil size and reaction buttons no longer overwrite each other. | E/V/M parts and NT in each observation row, and the M3 "Flexion" wording. | High |

## Decisions for the owner

These are clinical content or product choices. I confirmed that the tool behaves as described, but did not independently check the guidance the review cites.

1. **C01 (high):** should the standing TXA prompt separate bleeding from isolated head injury, with their different time windows?
2. **C02 (high):** should TXA have an exact dose field, and should the 1 g and 2 g buttons be hidden for children?
3. **C03 (high):** when should calcium be prompted? At present it is always shown, and again at every second blood product.
4. **C04 (high):** should SpO2 Scale 2 be offered? Until then, should the score be labelled "Scale 1 only"?
5. **C05 (high):** should confusion be recorded separately from GCS, so that long-standing confusion does not score 3?
6. **C07 (high):** should young children have a paediatric GCS, or should the adult shortcut be switched off for them?
7. **C09 (medium):** should the pain prompt give an order of drugs and a reassessment step?
8. **C10 (medium):** should a glucose under 4 in a child still write "HYPOGLYCAEMIA" in the note?
9. **B09:** should event times carry a date?
10. **B12:** what upper limits should count as impossible for HR, RR, BP and temperature?
11. **B14:** should plain-text copies use ordinary letters and numbers instead of the special bold ones?
12. **B23:** do you want a message when a saved copy is being shown?
13. **C06:** should a partial NEWS2 show a band such as "Low"?
14. **C08:** should each observation row hold E, V and M separately, and should M3 read "Abnormal flexion"?

## Things to know before release

- **Version:** the page, saved records and offline cache are now v3.7. The saved-record version had to change for B06.
- **Older saved records:** a stored "No" or "None" from v3.6 or earlier becomes unanswered, because the old version could not tell them apart. Other v3.6 findings are kept.
- **Going back to v3.6:** v3.6 would treat a v3.7 record as an old one and clear some normal findings. Finish or clear open records before any rollback.
- **Limits used for B12:** SpO2 outside 0–100%, GCS outside 3–15 or not a whole number, a systolic of more than three digits, a diastolic above the systolic, and negative numbers. A systolic alone, such as "70" or "70/-", still works.
- **Existing test changed:** the copied-row test in `tests/note.test.mjs` now expects the first row to be marked as copied too (B08).

## Seen but not changed

- With the normal layout, the page is 18 px too wide on a 360 px phone. This was already so in v3.6 and is not in the review.
- The VBG/ABG choice also appears to be unreachable by keyboard, from reading the code. The review does not list it.
- I did not test on a real phone, with a screen reader, on the live site, or by pasting into a patient record system.
