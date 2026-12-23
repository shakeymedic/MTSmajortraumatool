// Checks the NEWS2 score in the serial observations (Royal College of Physicians, NEWS2, 2017,
// SpO2 scale 1). Every band edge is tested on the scoring function itself, then the table is
// checked in the browser.
//   RR        <=8 3 | 9-11 1 | 12-20 0 | 21-24 2 | >=25 3
//   SpO2      <=91 3 | 92-93 2 | 94-95 1 | >=96 0
//   Oxygen    yes 2
//   Systolic  <=90 3 | 91-100 2 | 101-110 1 | 111-219 0 | >=220 3
//   Pulse     <=40 3 | 41-50 1 | 51-90 0 | 91-110 1 | 111-130 2 | >=131 3
//   Conscious new confusion/V/P/U 3 (the tool uses GCS under 15)
//   Temp      <=35.0 3 | 35.1-36.0 1 | 36.1-38.0 0 | 38.1-39.0 1 | >=39.1 2
// Total 0-4 low, 5-6 medium, 7+ high; a 3 in any one parameter is "low-medium" (RCP).
// Tests marked "todo" record where this tool differs from RCP and from the Major Trauma
// documentation tool, which already has both fixes: they are reported but do not fail.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { openPage, closeBrowser, root } from './helpers.mjs';

after(closeBrowser);

// Pull calcNews2 out of script.js so it can be called directly.
function loadFunction(file, name) {
    const src = readFileSync(path.join(root, file), 'utf8');
    const start = src.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} not found in ${file}`);
    let depth = 0, i = src.indexOf('{', start);
    for (; i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}' && --depth === 0) break;
    }
    return new Function(`return (${src.slice(start, i + 1)})`)();
}
const calcNews2 = loadFunction('script.js', 'calcNews2');

const NORMAL = { rr: 16, spo2: 98, onO2: false, bp: '120/80', hr: 70, gcs: 15, temp: 37 };
const score = (change) => calcNews2({ ...NORMAL, ...change }).total;

test('a normal set of observations scores 0, low, complete', () => {
    assert.deepEqual(calcNews2(NORMAL), { total: 0, band: 'Low', colorClass: 'news2-low', partial: false });
});

test('respiratory rate bands', () => {
    for (const [rr, s] of [[8, 3], [9, 1], [11, 1], [12, 0], [20, 0], [21, 2], [24, 2], [25, 3]]) assert.equal(score({ rr }), s, `RR ${rr}`);
});

test('SpO2 scale 1 bands and supplemental oxygen', () => {
    for (const [spo2, s] of [[91, 3], [92, 2], [93, 2], [94, 1], [95, 1], [96, 0]]) assert.equal(score({ spo2 }), s, `SpO2 ${spo2}`);
    assert.equal(score({ onO2: true }), 2);
});

test('systolic blood pressure bands (from "sys/dia")', () => {
    for (const [sys, s] of [[90, 3], [91, 2], [100, 2], [101, 1], [110, 1], [111, 0], [219, 0], [220, 3]]) assert.equal(score({ bp: `${sys}/60` }), s, `SBP ${sys}`);
});

test('pulse bands', () => {
    for (const [hr, s] of [[40, 3], [41, 1], [50, 1], [51, 0], [90, 0], [91, 1], [110, 1], [111, 2], [130, 2], [131, 3]]) assert.equal(score({ hr }), s, `HR ${hr}`);
});

test('consciousness: GCS under 15 scores 3', () => {
    assert.equal(score({ gcs: 14 }), 3);
    assert.equal(score({ gcs: 15 }), 0);
});

test('temperature bands', () => {
    for (const [temp, s] of [[35.0, 3], [35.1, 1], [36.0, 1], [36.1, 0], [38.0, 0], [38.1, 1], [39.0, 1], [39.1, 2]]) assert.equal(score({ temp }), s, `temp ${temp}`);
});

test('bands: 4 low, 5 and 6 medium, 7 high, a single 3 is raised', () => {
    assert.equal(calcNews2({ ...NORMAL, rr: 22, hr: 95, temp: 38.5 }).band, 'Low'); // 2+1+1 = 4
    assert.equal(calcNews2({ ...NORMAL, rr: 22, hr: 95, temp: 38.5, spo2: 95 }).band, 'Medium'); // 5
    const seven = calcNews2({ ...NORMAL, rr: 22, hr: 115, temp: 38.5, spo2: 94, onO2: false, bp: '105/70' }); // 2+2+1+1+1 = 7
    assert.equal(seven.total, 7);
    assert.equal(seven.band, 'High');
    const single = calcNews2({ ...NORMAL, gcs: 14 });
    assert.equal(single.total, 3);
    assert.notEqual(single.band, 'Low');
});

test('a single 3 is labelled low-medium, as RCP NEWS2 does', { todo: 'tool labels it "Medium"' }, () => {
    assert.equal(calcNews2({ ...NORMAL, gcs: 14 }).band, 'Low-medium');
});

test('a blank observations row shows no score', { todo: 'tool shows "0* Low" because oxygen is counted before anything is entered' }, () => {
    assert.equal(calcNews2({ hr: '', bp: '', rr: '', spo2: '', onO2: false, temp: '', gcs: '' }), null);
});

test('missing values give a partial score marked as incomplete', () => {
    assert.equal(calcNews2({ hr: 120 }).total, 2);
    assert.equal(calcNews2({ hr: 120 }).partial, true);
});

test('in the browser: loads with no script errors and the obs table shows the score', async () => {
    const p = await openPage();
    assert.deepEqual(p.errors, []);
    await p.click('#btnAddObs');
    await p.evaluate(() => {
        window.updateObs(0, 'hr', '115');
        window.updateObs(0, 'bp', '105/70');
        window.updateObs(0, 'rr', '22');
        window.updateObs(0, 'spo2', '94');
        window.updateObs(0, 'temp', '38.5');
        window.updateObs(0, 'gcs', '15');
    });
    const badge = await p.$eval('#obsBody .news2-badge', (el) => el.textContent.trim());
    assert.equal(badge, '7 High');
});
