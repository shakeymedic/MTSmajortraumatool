// Checks that the generated notes say only what was entered: nothing unexamined is written as normal,
// nothing recorded is lost, and times and doses are not silently changed.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, closeBrowser, set } from './helpers.mjs';

after(closeBrowser);
const initial = (p) => p.$eval('#initialNoteOutput', (el) => el.innerText);
const secondary = (p) => p.$eval('#secondaryNoteOutput', (el) => el.innerText);
// Accept confirm boxes; answer the "correct this time" box with `time` (null = cancel)
const dialogs = (p, time = null) => p.on('dialog', (d) => (d.type() === 'prompt' && time === null ? d.dismiss() : d.accept(time ?? undefined)));

test('an untouched form documents nothing as normal', async () => {
    const p = await openPage();
    const all = (await initial(p)) + (await secondary(p));
    for (const bad of ['NKDA', 'Patent', '(Air)', 'Alert', 'GCS 15', 'Air entry equal', 'No concerning', 'Normocephalic', 'PERLA', '5/5', 'Intact', 'non-tender', 'undefined', 'NaN'])
        assert.ok(!all.includes(bad), `untouched form says "${bad}"`);
    assert.match(all, /Airway: Not assessed/);
    assert.match(all, /AVPU Not assessed \| GCS Not assessed/);
    assert.match(all, /A: Not recorded/);
    assert.match(all, /Neurological Examination: Not assessed/);
    assert.equal(await p.textContent('#gcs_total'), '—');
    assert.deepEqual(p.errors, []);
});

test('log roll and PR ticked without findings say "not recorded"', async () => {
    const p = await openPage();
    await set(p, '#logroll_done'); await set(p, '#pr_done');
    const s = await secondary(p);
    assert.match(s, /Log roll performed\. Findings: not recorded/);
    assert.match(s, /PR exam performed\. Findings: not recorded/);
});

test('records from older versions lose the pre-filled normals but keep real findings', async () => {
    const p = await openPage();
    await p.evaluate(() => {
        localStorage.setItem('wmebem_trauma_data', JSON.stringify({
            _version: '3.2', airway: { status: 'Patent', adjuncts: [] }, breathing: { o2: 'Air', rr: '18' },
            disability: { avpu: 'Voice', gcsE: 3, gcsV: 5, gcsM: 6 },
            neuroExam: { pul: '5/5', sul: 'Intact', pur: '5/5', sur: 'Intact', pll: '3/5', sll: 'Intact', plr: '5/5', slr: 'Intact' }
        }));
        window.stop();
    });
    await p.reload();
    const n = await initial(p);
    assert.match(n, /Airway: Not assessed/);
    assert.match(n, /RR 18/);
    assert.match(n, /AVPU Voice \| GCS 14 \(E3 V5 M6\)/);
    assert.match(await secondary(p), /Lower Limbs: L \(Pow 3\/5/);
    assert.deepEqual(p.errors, []);
});

test('Set Normal keeps treatments, interventions and measured values', async () => {
    const p = await openPage(); dialogs(p);
    await p.click('[data-text*="Tourniquet"]'); await p.click('[data-text*="Binder"]');
    await set(p, 'input[name="txaGiven"][value="1g"]');
    await set(p, '#cspine_collar'); await set(p, '#disability_glucose', '3.8'); await set(p, '#headInjury');
    await set(p, 'input[name="breathing_o2"][value="O2"]');
    for (const s of ['Airway', 'Breathing', 'Circ', 'Disability', 'Exposure']) await p.click(`#btnNormal${s}`);
    const n = await initial(p);
    for (const keep of ['Tourniquet', 'Pelvic Binder', 'TXA Given: 1g', 'Collar', '3.8 mmol/L', 'HYPOGLYCAEMIA', 'Head Injury Suspected', '(Oxygen)', 'Airway: Patent', 'GCS 15 (E4 V5 M6)']) assert.ok(n.includes(keep), `lost "${keep}"`);
    // the canned normal text goes when an injury is then recorded
    assert.match(n, /no long bone deformity/);
    await p.click('#circ_body_findings .lr-btn[data-f="Legs"][data-s="L"]');
    assert.doesNotMatch(await initial(p), /no long bone deformity/);
});

test('secondary survey: Normal is explicit, and skips areas injured in the primary survey', async () => {
    const p = await openPage(); dialogs(p);
    await p.click('.ss-normal-btn[data-area="head"]');
    let s = await secondary(p);
    assert.match(s, /Head: Normocephalic/); assert.match(s, /Abdomen: Not assessed/);
    await p.click('#circ_body_findings .lr-btn[data-f="Abdomen"][data-s="Both"]');
    await p.click('#btnSsRemainingNormal');
    s = await secondary(p);
    assert.match(s, /Abdomen: Not assessed/); assert.match(s, /Pelvis: Stable/);
    await p.click('#btnNeuroNormal');
    assert.match(await secondary(p), /Pow 5\/5, Sen Intact/);
});

test('a second tap on a recorded time does not overwrite it, but can correct it', async () => {
    const p = await openPage();
    let answer = null;
    p.on('dialog', (d) => (answer === null ? d.dismiss() : d.accept(answer)));
    const btn = '.time-btn[data-for="Tourniquet"]';
    await p.click(btn);
    const first = await p.textContent(btn);
    assert.match(first, /^\d\d:\d\d$/);
    await p.click(btn);
    assert.equal(await p.textContent(btn), first);
    answer = '3:05';
    await p.click(btn);
    assert.match(await initial(p), /Tourniquet \(@ 03:05/);
});

test('TXA timed without a dose is documented, and None clears the time', async () => {
    const p = await openPage(); dialogs(p);
    await p.click('#btn-txa-now');
    assert.match(await initial(p), /TXA Given: dose not recorded \(@ \d\d:\d\d/);
    await set(p, 'input[name="txaGiven"][value="None"]');
    assert.doesNotMatch(await initial(p), /TXA Given/);
    await p.click('.time-btn[data-for="TxaBolus"]');
    assert.match(await initial(p), /TXA Bolus \(Pre-Hosp\): dose not recorded/);
    assert.match(await p.innerText('#txa_notice'), /already recorded pre-hospital/);
});

test('a systolic-only blood pressure raises the alert, and clearing it clears MAP', async () => {
    const p = await openPage();
    await set(p, '#circ_bp', '70'); await set(p, '#circ_hr', '130');
    assert.match(await p.innerText('#bp_alert'), /Hypotension/);
    assert.match(await p.innerText('#calc_results'), /SI: 1\.86/);
    await set(p, '#circ_bp', '');
    assert.equal(await p.isVisible('#calc_results'), false);
    await set(p, '#disability_glucose', '3.8');
    assert.equal(await p.isVisible('#glucose_alert'), true);
});

test('adult alerts and NEWS2 are off under 16, and NEWS2 is off in pregnancy', async () => {
    const p = await openPage();
    await set(p, '#circ_hr', '130'); await p.click('#btnAddObs');
    assert.match(await initial(p), /NEWS2: 2 \(partial\)/);
    await set(p, '#age', '5');
    assert.equal(await p.isVisible('#hr_alert'), false);
    assert.match(await initial(p), /NEWS2 not calculated \(under 16\)/);
    await set(p, '#age', '30'); await set(p, '#pregnancy', 'Pregnant');
    assert.match(await initial(p), /NEWS2 not calculated \(pregnant\)/);
});

test('blood products stay in the note if MHP is unticked', async () => {
    const p = await openPage();
    await set(p, '#mhp_activated'); await p.click('.blood-btn[data-product="rbc"]');
    await set(p, '#mhp_activated', false);
    assert.match(await initial(p), /RBC x1/);
});

test('observations: oxygen starts unknown and copied rows are marked until confirmed', async () => {
    const p = await openPage();
    await set(p, '#circ_hr', '90'); await p.click('#btnAddObs');
    assert.match(await initial(p), /O2 status not recorded/);
    assert.match(await initial(p), /Copied from primary survey, not confirmed as re-measured/);
    await p.click('.confirm-obs-btn');
    assert.doesNotMatch(await initial(p), /not confirmed as re-measured/);
    await p.click('#btnCopyLastObs');
    assert.match(await initial(p), /not confirmed as re-measured/);
    await p.click('.confirm-obs-btn');
    assert.doesNotMatch(await initial(p), /not confirmed as re-measured/);
    await p.click('#obsBody td:nth-child(2) input');
    assert.equal(await p.inputValue('#obsBody td:nth-child(2) input'), '90');
});

test('GCS not testable gives no total, and tapping a choice again clears it', async () => {
    const p = await openPage();
    await set(p, 'input[name="disability_gcsE"][value="1"]'); await set(p, 'input[name="disability_gcsV"][value="NT"]'); await set(p, 'input[name="disability_gcsM"][value="1"]');
    assert.match(await initial(p), /GCS E1 VNT M1 \(NT = not testable, so no total\)/);
    await p.click('label:has(input[name="airwayStatus"][value="Patent"])');
    assert.match(await initial(p), /Airway: Patent/);
    await p.click('label:has(input[name="airwayStatus"][value="Patent"])');
    assert.match(await initial(p), /Airway: Not assessed/);
});

test('typed text is shown exactly, and times cross midnight', async () => {
    const p = await openPage();
    await set(p, '#injuries', '<L side & "hip"');
    await p.fill('#problemList', '1. a<b\n2. c');
    assert.ok((await initial(p)).includes('<L side & "hip"'));
    assert.ok((await secondary(p)).includes('1. a<b\n2. c'));
    await p.fill('#customSpecInput', '<img src=x onerror=alert(1)>'); await p.click('#btnAddSpec');
    assert.equal(await p.$$eval('#activeSpecialtiesList img', (e) => e.length), 0);
    await p.evaluate(() => {
        const d = JSON.parse(localStorage.getItem('wmebem_trauma_data'));
        d.arrival.time = '23:50'; d.circulation.txa = '1g'; d.circulation.txaTime = '00:10'; d.circulation.binder = true; d.circulation.binderTime = '23:30';
        localStorage.setItem('wmebem_trauma_data', JSON.stringify(d));
    });
    await p.reload();
    assert.match(await initial(p), /00:10 \(\+20min\)/);
    assert.match(await initial(p), /23:30 \(20min before arrival\)/);
});

test('a saved record asks: continue keeps it, new patient clears it; edits to a note are kept', async () => {
    const p = await openPage(); dialogs(p);
    assert.equal(await p.isVisible('#resume-modal'), false);
    await set(p, '#age', '44');
    await p.click('#initialNoteOutput'); await p.keyboard.type('MYEDIT');
    await set(p, '#age', '45');
    assert.match(await initial(p), /MYEDIT/);
    await p.reload();
    await p.click('#btnResumeContinue');
    assert.match(await initial(p), /MYEDIT/);
    assert.equal(await p.inputValue('#age'), '45');
    await p.reload();
    await Promise.all([p.waitForNavigation(), p.click('#btnResumeNew')]);
    assert.equal(await p.inputValue('#age'), '');
    assert.equal(await p.isVisible('#resume-modal'), false);
});
