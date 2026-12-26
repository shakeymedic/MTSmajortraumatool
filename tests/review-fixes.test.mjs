// One test for each fault fixed from docs/perplexity-review-astra.md. The finding id starts each title.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { openPage, closeBrowser, set, text, root } from './helpers.mjs';

after(closeBrowser);
const KEY = 'wmebem_trauma_data';
const initial = (p) => p.$eval('#initialNoteOutput', (el) => el.innerText);
const secondary = (p) => p.$eval('#secondaryNoteOutput', (el) => el.innerText);
const stored = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const store = (p, data) => p.evaluate(([k, d]) => localStorage.setItem(k, JSON.stringify(d)), [KEY, data]);
const checked = (p, name) => p.$$eval(`input[name="${name}"]`, (els) => els.filter((e) => e.checked).map((e) => e.value));
// Answer every dialog box the same way and keep what it said
const dialogs = (p, accept = true) => { const seen = []; p.on('dialog', (d) => { seen.push(d.message()); return accept ? d.accept() : d.dismiss(); }); return seen; };
const obs = (p, i, row) => p.evaluate(([n, r]) => Object.entries(r).forEach(([k, v]) => window.updateObs(n, k, v)), [i, row]);
const NORMAL = { hr: '70', bp: '120/80', rr: '16', spo2: '98', onO2: false, temp: '37', gcs: '15' };
// Load the page with its clock set to a given time today
async function openAt(time) {
    const p = await openPage();
    await p.clock.install({ time: new Date(`2026-12-26T${time}:00`) });
    await p.reload();
    return p;
}

// --- Saved records ---
test('B01: a record holding only a hand-edited note still asks whether to continue', async () => {
    const p = await openPage(); dialogs(p);
    await p.click('#secondaryNoteOutput'); await p.keyboard.type('OLDPATIENT');
    await p.reload();
    assert.equal(await p.isVisible('#resume-modal'), true);
    await Promise.all([p.waitForNavigation(), p.click('#btnResumeNew')]);
    assert.doesNotMatch(await secondary(p), /OLDPATIENT/);
    assert.equal(await p.isVisible('#secondaryNoteEditedBanner'), false);
});

test('B02: opening an old record does not re-date it, and deleting it is always confirmed', async () => {
    const p = await openPage(); const seen = dialogs(p, false);
    await set(p, '#age', '44');
    const old = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    await store(p, { ...(await stored(p)), _savedAt: old });
    for (let i = 0; i < 2; i++) {
        await p.reload();
        assert.equal(await p.isVisible('#resume-old-warning'), true, `warning on opening ${i + 1}`);
        assert.equal((await stored(p))._savedAt, old);
    }
    assert.notEqual(await p.evaluate(() => document.activeElement.id), 'btnResumeNew');
    await p.click('#btnResumeNew');
    assert.equal(seen.length, 1);
    assert.equal((await stored(p)).atmist.age, '44');
    await p.click('#btnResumeContinue'); await set(p, '#age', '45');
    assert.notEqual((await stored(p))._savedAt, old);
});

test('B03: a stale tab cannot overwrite or delete the newer record', async () => {
    const a = await openPage(); dialogs(a);
    await set(a, '#age', '28');
    const b = await a.context().newPage();
    await b.goto(a.url()); await b.click('#btnResumeContinue');
    await set(b, '#age', '67');
    await set(a, '#circ_hr', '137');
    assert.equal((await stored(b)).atmist.age, '67');
    assert.equal((await stored(b)).circulation.hr, '');
    assert.equal(await a.isVisible('#other-tab-banner'), true);
    assert.equal(await a.isVisible('#saveFailed'), true);
    await Promise.all([a.waitForNavigation(), a.click('#resetData')]);
    assert.equal((await stored(b)).atmist.age, '67');
    assert.equal(await a.inputValue('#age'), '67');
});

test('B06: unanswered questions stay unanswered after a reload, and real answers are kept', async () => {
    const names = ['txaBolusDose', 'txaGiven', 'txaInfusion', 'phIntubation', 'efastCompleted', 'rotem', 'ctTrauma', 'ctHotReport', 'edIntubation', 'chestDrain'];
    const p = await openPage();
    await set(p, '#age', '44'); await set(p, 'input[name="rotem"][value="N"]'); await set(p, 'input[name="ctTrauma"][value="Y"]');
    await p.click('#btn-txa-now');
    await p.reload(); await p.click('#btnResumeContinue');
    for (const n of names) assert.deepEqual(await checked(p, n), n === 'rotem' ? ['N'] : n === 'ctTrauma' ? ['Y'] : [], n);
    assert.match(await initial(p), /TXA Given: dose not recorded/);
    await p.click('input[name="txaGiven"][value="None"]');
    assert.doesNotMatch(await initial(p), /TXA Given/);
    await p.click('#btn-txa-now'); // timing a dose withdraws "None"
    assert.deepEqual(await checked(p, 'txaGiven'), []);
});

test('B06: a v3.6 record keeps its real findings, but its stored "No" and "None" become unanswered', async () => {
    const p = await openPage();
    await store(p, { _version: '3.6', airway: { status: 'Patent', adjuncts: [], phIntubation: false }, breathing: { o2: 'Air', rr: '18' },
        atmist: { txaBolusDose: 'None', txaInfusion: false, txaInfusionTime: '16:10' }, circulation: { txa: 'None' }, investigations: { rotem: false, ctTrauma: true } });
    await p.reload(); await p.click('#btnResumeContinue');
    assert.match(await initial(p), /Airway: Patent/); assert.match(await initial(p), /\(Air\)/);
    for (const n of ['txaBolusDose', 'txaGiven', 'txaInfusion', 'phIntubation', 'rotem']) assert.deepEqual(await checked(p, n), [], n);
    assert.deepEqual(await checked(p, 'ctTrauma'), ['Y']);
    assert.match(await initial(p), /TXA Infusion \(Pre-Hosp\): not confirmed as done \(@ 16:10\)/); // a time alone is not a Yes
});

test('B18: moving an old record forward keeps both sides of a bilateral injury', async () => {
    for (const bleeding of [['L Leg', 'R Leg', 'L Arm', 'R Arm'], ['R Arm', 'L Arm', 'R Leg', 'L Leg']]) {
        const p = await openPage();
        await store(p, { _version: '3.0', circulation: { bleeding, regionFindings: [] } });
        await p.reload();
        assert.match(await initial(p), /Legs \(Both\)/); assert.match(await initial(p), /Arms \(Both\)/);
    }
    const p = await openPage();
    await store(p, { _version: '3.0', circulation: { bleeding: ['L Leg'], regionFindings: [{ f: 'Long Bones', s: 'R' }, { f: 'Chest', s: 'R' }] } });
    await p.reload();
    assert.match(await initial(p), /Legs \(Both\)/); assert.match(await initial(p), /Chest \(R\)/);
});

test('B21: nothing behind the saved-record question can be reached until it is answered', async () => {
    const p = await openPage();
    await set(p, '#age', '44'); await p.reload();
    for (let i = 0; i < 5; i++) {
        await p.keyboard.press('Tab');
        assert.equal(await p.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#resume-modal')), true, `Tab ${i + 1}`);
    }
    await p.click('#btnResumeContinue');
    await p.click('#age');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'age');
});

// --- Findings in the notes ---
test('B04: typed details and later limb deficits take the Normal statement out of the note', async () => {
    const p = await openPage(); dialogs(p);
    await p.click('.ss-normal-btn[data-area="abdo"]');
    await p.fill('#ss_abdo', 'Rigid, guarding');
    assert.match(await secondary(p), /Abdomen: Rigid, guarding/);
    assert.doesNotMatch(await secondary(p), /No guarding/);
    await set(p, '#neuro_pll', '0/5');
    await p.click('#btnSsRemainingNormal');
    assert.match(await secondary(p), /Limbs: Not assessed/);
    assert.match(await secondary(p), /Hands: Full range/);
    await set(p, '#neuro_sul', 'Absent'); // found after Hands was marked Normal
    assert.match(await secondary(p), /Hands: Not assessed/);
    await p.click('#undo-toast-btn');
    assert.match(await secondary(p), /Hands: Full range/);
});

test('B05: findings typed without Yes or Performed reach the note, marked as not confirmed', async () => {
    const p = await openPage();
    await p.fill('#ctHotReportFindings', 'splenic lac'); await p.fill('#rotemResults', 'low FIBTEM');
    await p.fill('#logroll_findings', 'T7 step'); await p.fill('#pr_findings', 'reduced tone');
    assert.match(await initial(p), /CT Hot Report: not confirmed as done\. Salient findings: splenic lac/);
    assert.match(await initial(p), /ROTEM: not confirmed as done\. Results: low FIBTEM/);
    assert.match(await secondary(p), /Log roll: not confirmed as done\. Findings: T7 step/);
    assert.match(await secondary(p), /PR exam: not confirmed as done\. Findings: reduced tone/);
});

test('B07: None Noted and None Given ask first, and undo brings typed treatment back', async () => {
    const p = await openPage(); let accept = false; let asked = 0;
    p.on('dialog', (d) => { asked++; return accept ? d.accept() : d.dismiss(); });
    await p.click('#circ_body_findings .lr-btn[data-f="Legs"][data-s="L"]');
    await p.click('#btnNoInjurySites');
    assert.equal(asked, 1); assert.match(await initial(p), /Legs \(L\)/);
    await p.click('[data-target="airway_treatment_btns"]');
    await p.click('#airway_treatment_btns [data-tx="Suction performed"]');
    await p.fill('#airway_treatmentGivenFree', 'Manual clearance');
    await p.click('#airway_treatment_btns .treat-btn-none');
    assert.equal(asked, 2); assert.match(await initial(p), /Manual clearance/);
    accept = true;
    await p.click('#airway_treatment_btns .treat-btn-none');
    assert.match(await initial(p), /Treatment Given: None/);
    await p.click('#undo-toast-btn');
    assert.match(await initial(p), /Suction performed \(@ \d\d:\d\d\), Manual clearance/);
});

test('B16: switching to Air clears the oxygen box as well as the note', async () => {
    const p = await openPage();
    await set(p, 'input[name="breathing_o2"][value="O2"]'); await p.fill('#breathing_fio2', '15 L');
    await set(p, 'input[name="breathing_o2"][value="Air"]'); await set(p, 'input[name="breathing_o2"][value="O2"]');
    assert.equal(await p.inputValue('#breathing_fio2'), '');
    assert.match(await initial(p), /\(Oxygen\)/);
});

test('B17: undoing ECG Done or adjunct None leaves nothing behind in the note', async () => {
    const p = await openPage();
    await p.fill('#ecg_findings', 'Sinus tachycardia');
    await p.click('#ecg_done'); await p.click('#ecg_done');
    assert.match(await initial(p), /ECG: Sinus tachycardia/);
    assert.doesNotMatch(await initial(p), /ECG: Done/);
    assert.match(await p.textContent('#btn-ecg-now'), /Now/);
    await p.click('[data-adj="None"]'); assert.match(await initial(p), /No adjuncts/);
    await p.click('[data-adj="None"]'); assert.doesNotMatch(await initial(p), /No adjuncts/);
});

test('C08 (pupils): a pupil size and reaction are both kept', async () => {
    const p = await openPage();
    const tap = (v) => p.click(`#pupil_left_presets [data-val="${v}"]`);
    await tap('5mm'); await tap('Fixed');
    assert.match(await initial(p), /Pupils: L 5mm, Fixed/);
    await tap('4mm'); await tap('Sluggish');
    assert.equal(await p.inputValue('#disability_pupil_left'), '4mm, Sluggish');
    await p.fill('#disability_pupil_left', 'Equal & reactive'); await tap('Fixed');
    assert.equal(await p.inputValue('#disability_pupil_left'), 'Fixed');
});

// --- Times ---
test('B08: pre-hospital treatments are not stamped with the time now', async () => {
    const p = await openAt('17:22');
    await p.click('.drug-btn[data-d="Morphine"]');
    await set(p, 'input[name="txaBolusDose"][value="1g"]'); await set(p, 'input[name="txaInfusion"][value="Y"]');
    const n = (await initial(p)).replace(/Note generated: 17:22/, '');
    assert.match(n, /Morphine/); assert.match(n, /TXA Bolus \(Pre-Hosp\): 1g/); assert.match(n, /TXA Infusion \(Pre-Hosp\): Yes/);
    assert.doesNotMatch(n, /17:22/);
    await p.click('.time-btn[data-for="TxaBolus"]');
    assert.match(await initial(p), /1g \(@ 17:22\)/);
});

test('B08: the first observation row is marked as copied from the primary survey', async () => {
    const p = await openPage();
    await set(p, '#circ_hr', '90'); await p.click('#btnAddObs');
    assert.match(await initial(p), /HR 90 .*Copied from primary survey, not confirmed as re-measured/);
});

test('B09: the TXA 3-hour warning appears as time passes, without an edit', async () => {
    const p = await openAt('16:59');
    await set(p, '#timeOfIncident', '14:00');
    assert.equal(await p.isVisible('#txa_notice'), false);
    const before = await stored(p);
    await p.clock.fastForward('03:00');
    assert.match(await text(p, '#txa_notice'), /More than 3 hours since the recorded time of incident \(14:00\)/);
    assert.deepEqual(await stored(p), before);
});

test('B09: the TXA warning is right 13 hours on, across midnight, and for a time later than now', async () => {
    const p = await openAt('17:02');
    await set(p, '#timeOfIncident', '04:00');
    assert.match(await text(p, '#txa_notice'), /More than 3 hours since/);
    await set(p, '#timeOfIncident', '17:10');
    assert.match(await text(p, '#txa_notice'), /later than the time now, so check it/);
    await set(p, '#timeOfIncident', '16:00');
    assert.equal(await p.isVisible('#txa_notice'), false);
    const q = await openAt('00:20');
    await set(q, '#timeOfIncident', '23:30');
    assert.equal(await q.isVisible('#txa_notice'), false);
    await set(q, '#timeOfIncident', '20:00');
    assert.match(await text(q, '#txa_notice'), /More than 3 hours since/);
});

test('B09: a pre-hospital TXA infusion alone counts as TXA already given', async () => {
    const p = await openPage();
    await set(p, 'input[name="txaInfusion"][value="Y"]');
    assert.match(await text(p, '#txa_notice'), /TXA infusion already recorded pre-hospital/);
});

test('B10: correcting the arrival time does not reset it, and the consultant interval follows', async () => {
    const p = await openAt('08:00'); const seen = dialogs(p, false);
    await p.click('#btn-arrival-now'); await p.click('#btnConsultantArrival');
    await p.fill('.arrival-time-edit', '07:45'); await p.click('.arrival-time-edit');
    assert.equal(await p.inputValue('.arrival-time-edit'), '07:45');
    assert.match(await text(p, '#consultantPresenceStr'), /\+15 min after arrival/);
    assert.match(await initial(p), /Patient Arrival Time: 07:45/);
    await p.click('#btn-arrival-now'); // asks, and the answer is no
    assert.equal(seen.length, 1);
    assert.match(await initial(p), /Patient Arrival Time: 07:45/);
    await p.reload(); await p.click('#btnResumeContinue');
    assert.equal(await p.inputValue('.arrival-time-edit'), '07:45');
});

// --- Scores and derived values ---
test('B11: NEWS2 badges in the table follow age and pregnancy, both ways', async () => {
    const p = await openPage();
    await p.click('#btnAddObs'); await obs(p, 0, NORMAL);
    const cell = () => text(p, '#news2_cell_0');
    assert.equal(await cell(), '0 Low');
    await set(p, '#age', '7'); assert.equal(await cell(), 'Not used: under 16');
    await set(p, '#age', '30'); assert.equal(await cell(), '0 Low');
    await set(p, '#pregnancy', 'Pregnant'); assert.equal(await cell(), 'Not used: pregnant');
});

test('B12: impossible values give no NEWS2 score, shock index or alert', async () => {
    const p = await openPage();
    await p.click('#btnAddObs'); await obs(p, 0, { ...NORMAL, hr: '90', spo2: '101', gcs: '16' });
    assert.equal(await text(p, '#news2_cell_0'), 'Check SpO2, GCS');
    assert.match(await initial(p), /NEWS2 not calculated \(check SpO2, GCS\)/);
    await obs(p, 0, { spo2: '98', gcs: '15', bp: '12080' });
    assert.equal(await text(p, '#news2_cell_0'), 'Check BP');
    await set(p, '#circ_hr', '90'); await set(p, '#circ_bp', '12080');
    assert.equal(await p.isVisible('#calc_results'), false);
    assert.match(await text(p, '#bp_alert'), /Check BP/);
    // a systolic alone is still read, however it is written
    for (const bp of ['70', '70/-', '70/?']) {
        await set(p, '#circ_bp', bp); assert.match(await text(p, '#bp_alert'), /Hypotension/, bp);
        await obs(p, 0, { bp }); assert.equal(await text(p, '#news2_cell_0'), '3 Low-medium', bp);
    }
});

test('C06 (oxygen): oxygen on its own scores 2, and an incomplete score says so', async () => {
    const p = await openPage();
    await p.click('#btnAddObs'); await obs(p, 0, { onO2: true });
    assert.equal(await text(p, '#news2_cell_0'), '2 (partial) Low');
});

test('B13: trends show how the latest checked observation has moved', async () => {
    const p = await openPage();
    await set(p, '#circ_bp', '120/80'); await set(p, '#circ_hr', '90'); await set(p, '#breathing_rr', '16');
    await p.click('#btnAddObs'); await p.click('#btnAddObs');
    await obs(p, 1, { bp: '70/30', hr: '140', rr: '30' });
    assert.equal(await text(p, '#bp_trend'), '↓ now 70');
    assert.equal(await text(p, '#hr_trend'), '↑ now 140');
    assert.equal(await text(p, '#rr_trend'), '↑ now 30');
    await p.click('#btnCopyLastObs'); await p.evaluate(() => window.updateObs(2, 'hr', '60'));
    assert.equal(await text(p, '#hr_trend'), '↑ now 140'); // a copied row waits until it is checked
});

test('B25: the shock index colour uses the unrounded value', async () => {
    const p = await openPage();
    await set(p, '#circ_hr', '90'); await set(p, '#circ_bp', '129/80');
    const style = () => p.$eval('#calc_results span', (e) => e.getAttribute('style'));
    assert.match(await text(p, '#calc_results'), /SI: 0\.70/);
    assert.equal(await style(), '');
    await set(p, '#circ_bp', '128/80');
    assert.match(await style(), /#b45309/);
});

// --- Copying ---
const fakeClipboard = (p) => p.evaluate(() => {
    window.copied = {};
    navigator.clipboard.write = async ([item]) => { for (const t of item.types) window.copied[t] = await (await item.getType(t)).text(); };
});
test('B14: lines added by hand stay separate when copied as plain text', async () => {
    const p = await openPage(); await fakeClipboard(p);
    await p.evaluate(() => {
        const n = document.querySelector('#initialNoteOutput');
        n.innerHTML = 'Time 12<div>34 units</div><div><br></div><div>end</div>';
        n.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.click('#copyInitial');
    await p.waitForFunction(() => window.copied && window.copied['text/plain'] !== undefined, null, { timeout: 3000 });
    assert.equal(await p.evaluate(() => window.copied['text/plain']), 'Time 12\n34 units\n\nend');
});

test('B15: copying reports on the button pressed, and never claims success when refused', async () => {
    const p = await openPage(); await fakeClipboard(p); const seen = dialogs(p);
    await p.click('#copyInitial');
    await p.waitForFunction(() => /Copied/.test(document.querySelector('#copyInitial').textContent), null, { timeout: 3000 });
    assert.doesNotMatch(await p.textContent('#copySecondary'), /Copied/);
    await p.evaluate(() => { navigator.clipboard.write = navigator.clipboard.writeText = () => Promise.reject(new Error('no')); document.execCommand = () => false; });
    await p.click('#copySecondary');
    await p.waitForTimeout(200);
    assert.match(seen.join(), /Copy failed/);
    assert.doesNotMatch(await p.textContent('#copySecondary'), /Copied/);
});

// --- Keyboard, names and narrow screens ---
test('B19: every secondary survey tag can be reached and ticked from the keyboard', async () => {
    const p = await openPage();
    await p.focus('.ss-normal-btn[data-area="head"]');
    const reached = [];
    for (let i = 0; i < 5; i++) { await p.keyboard.press('Tab'); reached.push(await p.evaluate(() => document.activeElement.value)); }
    assert.deepEqual(reached, ['Laceration', 'Haematoma', 'Bony Tenderness', 'Depressed Fracture', 'Base of Skull Signs']);
    assert.notEqual(await p.evaluate(() => getComputedStyle(document.activeElement.nextElementSibling).outlineStyle), 'none');
    await p.keyboard.press('Space');
    assert.match(await secondary(p), /Head: Base of Skull Signs/);
});

test('B20: observation boxes, delete buttons and glucose have names that say what they are', async () => {
    const p = await openPage();
    await p.click('#btnAddObs'); await p.click('#btnAddObs');
    for (const n of ['Time', 'HR', 'BP', 'RR', 'SpO2', 'Oxygen', 'Temperature', 'GCS', 'Pupils left/right'])
        assert.equal(await p.getByLabel(`${n}, observation 2`, { exact: true }).count(), 1, n);
    assert.equal(await p.getByRole('button', { name: 'Remove observation 2' }).count(), 1);
    assert.equal(await p.getByLabel('Glucose (mmol/L)').getAttribute('id'), 'disability_glucose');
});

test('B22: without the layout script a phone page does not scroll sideways', async () => {
    for (const width of [320, 360]) {
        const p = await openPage('index.html', { width, height: 700 });
        await p.click('#btnAddObs');
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `page wider than ${width}`);
        assert.ok(await p.$eval('#obsTable', (t) => t.parentElement.scrollWidth > t.parentElement.clientWidth), 'the table scrolls in its own box');
        await p.reload();
        await p.evaluate((k) => localStorage.setItem(k, JSON.stringify({ atmist: { age: '44' } })), KEY); await p.reload();
        assert.equal(await p.$eval('#resume-modal', (m) => getComputedStyle(m).position), 'fixed');
    }
});

// --- Service worker, run on its own with stand-in caches ---
function loadWorker(names, fetchImpl) {
    const stores = new Map(names.map((n) => [n, new Map()]));
    const key = (r) => new URL(typeof r === 'string' ? r : r.url, 'https://tool.test/').href;
    const open = async (n) => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n); return { match: async (r) => m.get(key(r)), put: async (r, v) => { m.set(key(r), v); } }; };
    const caches = { open, keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n),
        match: async (r) => { for (const m of stores.values()) if (m.has(key(r))) return m.get(key(r)); } };
    const on = {};
    const self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim() {} } };
    const ctx = vm.createContext({ self, caches, fetch: fetchImpl, location: { origin: 'https://tool.test' }, URL, Request, Response, Promise });
    const name = vm.runInContext(readFileSync(path.join(root, 'sw.js'), 'utf8') + ';CACHE_NAME', ctx);
    const get = async (url, mode = 'navigate') => { let r; on.fetch({ request: { url, mode, method: 'GET' }, respondWith: (x) => { r = x; } }); return (await r).text(); };
    const activate = async () => { let w; on.activate({ waitUntil: (x) => { w = x; } }); await w; return [...stores.keys()]; };
    return { name, open, get, activate };
}

test('B23: a server error falls back to the saved copy; a missing page does not', async () => {
    let status = 503;
    const w = loadWorker(['other-tool-v1'], async () => new Response('server error', { status }));
    await (await w.open('other-tool-v1')).put('./index.html', new Response('another tool'));
    await (await w.open(w.name)).put('./index.html', new Response('the tool'));
    assert.equal(await w.get('https://tool.test/index.html'), 'the tool');
    assert.equal(await w.get('https://tool.test/unknown.js', 'no-cors'), 'server error');
    status = 404;
    assert.equal(await w.get('https://tool.test/index.html'), 'server error');
});

test('B24: updating removes only this tool\'s old caches', async () => {
    const w = loadWorker(['trauma-tool-v3.5', 'other-tool-v1'], async () => new Response(''));
    await w.open(w.name);
    assert.deepEqual((await w.activate()).sort(), ['other-tool-v1', w.name].sort());
});
