document.addEventListener('DOMContentLoaded', () => {
    // Safe storage: falls back to in-memory when localStorage is unavailable (sandboxed/file:// contexts)
    const _storage = (() => {
        const mem = {};
        try { localStorage.setItem('__t','1'); localStorage.removeItem('__t'); return localStorage; }
        catch(e) { return { unsaved:true, getItem:k=>mem[k]??null, setItem:(k,v)=>{mem[k]=String(v);}, removeItem:k=>{delete mem[k];} }; }
    })();
    const STORAGE_KEY = 'wmebem_trauma_data';


    // Every piece of user-entered text is escaped before it goes into innerHTML, so that text such as
    // "<L side" is documented verbatim rather than being swallowed as an HTML tag.
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    // A copy of the record that is safe to write into the note
    const escapedCopy = (v) => typeof v === 'string' ? esc(v).replace(/\n/g, '<br>')
        : Array.isArray(v) ? v.map(escapedCopy)
        : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, escapedCopy(x)])) : v;
    // Unexamined findings are never documented as normal: they are printed as "Not assessed".
    // Values that were simply not entered are printed as "Not recorded".
    const NA = 'Not assessed';
    const NR = 'Not recorded';
    // Findings typed without the matching Yes/Performed being selected
    const UNCONFIRMED = 'not confirmed as done';

    // --- DATA STORE ---
    const DATA_VERSION = '3.7';
    let patientData = {
        _version: DATA_VERSION,
        _savedAt: '',
        _manualEdits: { initial: null, secondary: null },
        topbar: { codeRed: '', merit: '', ctc: '', edConsultant: '', mtsFellow: '', teamLeader: '' },
        zero: { self: false, leader: false, roles: false, brief: false, env: false, ppe: false, notes: '' },
        arrival: { time: '', specialties: [], consultantTime: '' },
        atmist: { paramedicHandover: '', age: '', ageEst: false, time: '', mech: '', inj: '', signs: '', phTreatments: [], phTreatmentsFree: '', phDrugs: [], phDrugsFree: '', safeguarding: 'No Concern', pregnancy: 'Not Applicable',
            atScene: { entrapment: '', entrapmentTime: '', extrication: '', extricationTime: '' },
            // For these and the other Yes/No questions: '' = not answered, so it is never shown as "No" or "None"
            txaBolusDose: '', txaBolusTime: '', txaInfusion: '', txaInfusionTime: ''
        },
        prehosp: { notes: '', history: {a:'', m:'', p:'', l:'', e:''} },
        airway: { status: '', rsi: false, rsiData: {size:'', length:'', grade:'', etco2:'', drugs:'', time:'', preGcs:''}, adjuncts: [], collar: false, blocks: false, traumaMat: false, notes: '', treatmentGiven: [], treatmentGivenFree: '', phIntubation: '', phIntubationGcs: '' },
        breathing: { rr: '', sats: '', o2: '', fio2: '', findings: [], notes: '', treatmentGiven: [], treatmentGivenFree: '' },
        circulation: { hr: '', bp: '', crt: '', lines: [], bodyFindings: [], txa: '', txaTime: '', binder: false, binderTime: '', ktd: false, ktdTime: '', tourniquet: false, tourniquetTime: '', notes: '', treatmentGiven: [], treatmentGivenFree: '' },
        mhp: { activated: false, time: '', crystalloid: '', units: { rbc: [], ffp: [], plt: [], cryo: [] } },
        disability: { avpu: '', headInjury: false, gcsE: '', gcsV: '', gcsM: '', pupilL: '', pupilR: '', glucose: '', ma4l: false, treatmentGiven: [], treatmentGivenFree: '' },
        exposure: { temp: '', notes: '', treatmentGiven: [], treatmentGivenFree: '' },
        ecg: { done: false, time: '', findings: '' },
        obs: [], // Serial Observations
        investigations: { 
            gasType: 'VBG', vbg: {ph:'', pco2:'', po2:'', hco3:'', be:'', lac:'', ca:'', abgFio2:''}, 
            secGasType: 'VBG', vbgSec: {ph:'', pco2:'', po2:'', hco3:'', be:'', lac:'', ca:''},
            efast: { ruq: '', luq: '', pelvis: '', pericardial: '', lung: '' },
            efastCompleted: '', efastTime: '',
            rotem: '', rotemTime: '', rotemResults: '',
            ctTrauma: '', ctTraumaTime: '',
            ctHotReport: '', ctHotReportTime: '', ctHotReportFindings: '',
            edIntubation: '', edIntubationTime: '',
            chestDrain: '', chestDrainTime: '', chestDrainSide: '',
            otherImaging: '', treatmentFluids: '', treatmentSplintage: '',
            imaging: '' 
        },
        secondary: { visualAcuity: { left: '', right: '' }, logroll: { done: false, findings: '' }, pr: { done: false, findings: '' } },
        checkpoints: {
            primary: { name: '', agreed: '', time: '' },
            secondary: { name: '', agreed: '', time: '' }
        },
        neuroExam: { pul: '', sul: '', pur: '', sur: '', pll: '', sll: '', plr: '', slr: '' },
        definitive: { furtherImaging: false, furtherImagingDetails: '', tetanus: false, meds: [], disposition: '', plan: '', mtsAdmission: '' },
        problemList: '',
        signoff: { name: '', signedBy: '', date: '' }
    };

    const SS_AREAS = [
        { id: 'head', label: 'Head', normal: 'Normocephalic, atraumatic. No boggy masses.', tags: ['Laceration', 'Haematoma', 'Bony Tenderness', 'Depressed Fracture', 'Base of Skull Signs'] },
        { id: 'face', label: 'Face', normal: 'No bony tenderness, deformity or asymmetry.', tags: ['Laceration', 'Bony Tenderness', 'Le Fort instability', 'Nasal Deformity', 'Septal Haematoma'] },
        { id: 'eyes', label: 'Eyes', normal: 'PERLA. Extra-ocular movements intact. No injury.', tags: ['Racoon Eyes', 'Subconj. Haem', 'Hyphaema', 'Globe Rupture Suspected', 'Entrapment'] },
        { id: 'neck', label: 'Neck', normal: 'Trachea central. No step deformity or tenderness. Soft tissues normal.', tags: ['C-Spine Tenderness', 'Step Deformity', 'Tracheal Deviation', 'Subcut Emphysema', 'Haematoma'] },
        { id: 'chest', label: 'Chest', normal: 'Chest expansion equal. Resonant. Vesicular breath sounds. No tenderness.', tags: ['Crepitus', 'Bruising', 'Rib Tenderness', 'Reduced Expansion', 'Surgical Emphysema'] },
        { id: 'abdo', label: 'Abdomen', normal: 'Soft, non-tender, non-distended. No guarding.', tags: ['Distended', 'Seatbelt Sign', 'Guarding', 'Rigidity', 'Tenderness', 'Evisceration'] },
        { id: 'pelvis', label: 'Pelvis', normal: 'Stable. No tenderness on palpation.', tags: ['Unstable', 'Tenderness', 'Bruising', 'Blood at Meatus'] },
        { id: 'back', label: 'Back', normal: 'No spinal tenderness. No steps. No bruising.', tags: ['Step deformity', 'Spinal Tenderness', 'Paraspinal Tenderness', 'Bruising'] },
        { id: 'limbs', label: 'Limbs', normal: 'No gross deformity. Soft compartments. Neurovascularly intact.', tags: ['Deformity', 'Open Fracture', 'Compartment Tightness', 'Neuro Deficit', 'Vascular Deficit'] },
        { id: 'hands', label: 'Hands', normal: 'Full range of movement. Neurovascularly intact. No tendon injury.', tags: ['Laceration', 'Tendon Injury Suspected', 'Nerve Deficit', 'Swelling', 'Amputation'] }
    ];

    const BREATHING_OPTS = ['Chest Wall Injury', 'Sucking Chest Wound', 'Flail Segment', 'Surgical Emphysema', 'Crepitus', 'Bruising', 'Deformity', 'Reduced Expansion'];
    const BODY_REGION_OPTS = ['Scalp', 'Face', 'Chest', 'Abdomen', 'Pelvis', 'Back', 'Arms', 'Legs', 'Open Wounds'];
    const CANNED_CIRC = 'No external bleeding, abdomen SNT, pelvis symmetrical and appears stable, no long bone deformity.';
    const CANNULA_SIZES = ['14G (Orange)', '16G (Grey)', '18G (Green)', '20G (Pink)', '22G (Blue)'];

    // --- NEWS2 (National Early Warning Score 2) ---
    // Scored on Scale 1 (standard SpO2 targets, no hypercapnic respiratory failure risk assumed).
    // Consciousness is approximated from GCS: GCS 15 = Alert (0), GCS <15 = new altered consciousness (3) —
    // a common ED trauma-flowsheet proxy for full ACVPU, since this tool records GCS rather than AVPU in the obs table.
    function calcNews2(o) {
        const rr = parseFloat(o.rr), spo2 = parseFloat(o.spo2), hr = parseFloat(o.hr), temp = parseFloat(o.temp);
        // Same reading of the box as parseBp(): "120/80", or a systolic alone
        const bpM = String(o.bp || '').match(/^\s*(\d+)\s*(?:\/\s*(\d+))?/);
        const sys = bpM ? Number(bpM[1]) : NaN;
        const gcs = parseFloat(o.gcs);
        const parts = {};

        // Values that cannot be real (a mistyped entry) give no score at all, rather than a normal-looking one
        const invalid = [];
        if (hr < 0) invalid.push('HR');
        if (bpM && (bpM[1].length > 3 || Number(bpM[2]) > sys)) invalid.push('BP');
        if (rr < 0) invalid.push('RR');
        if (spo2 < 0 || spo2 > 100) invalid.push('SpO2');
        if (temp < 0) invalid.push('Temp');
        if (gcs < 3 || gcs > 15 || gcs % 1) invalid.push('GCS');
        if (invalid.length) return { invalid };

        if (!isNaN(rr)) {
            if (rr <= 8) parts.rr = 3;
            else if (rr <= 11) parts.rr = 1;
            else if (rr <= 20) parts.rr = 0;
            else if (rr <= 24) parts.rr = 2;
            else parts.rr = 3;
        }
        if (!isNaN(spo2)) {
            if (spo2 <= 91) parts.spo2 = 3;
            else if (spo2 <= 93) parts.spo2 = 2;
            else if (spo2 <= 95) parts.spo2 = 1;
            else parts.spo2 = 0;
        }
        if (!isNaN(sys)) {
            if (sys <= 90) parts.bp = 3;
            else if (sys <= 100) parts.bp = 2;
            else if (sys <= 110) parts.bp = 1;
            else if (sys <= 219) parts.bp = 0;
            else parts.bp = 3;
        }
        if (!isNaN(hr)) {
            if (hr <= 40) parts.hr = 3;
            else if (hr <= 50) parts.hr = 1;
            else if (hr <= 90) parts.hr = 0;
            else if (hr <= 110) parts.hr = 1;
            else if (hr <= 130) parts.hr = 2;
            else parts.hr = 3;
        }
        if (!isNaN(gcs)) parts.consciousness = gcs < 15 ? 3 : 0;
        if (!isNaN(temp)) {
            if (temp <= 35.0) parts.temp = 3;
            else if (temp <= 36.0) parts.temp = 1;
            else if (temp <= 38.0) parts.temp = 0;
            else if (temp <= 39.0) parts.temp = 1;
            else parts.temp = 2;
        }

        if (Object.keys(parts).length === 0 && o.onO2 !== true) return null; // nothing that scores entered yet for this row
        if (o.onO2 === true) parts.o2 = 2;
        else if (o.onO2 === false) parts.o2 = 0; // anything else = not recorded, so the score stays partial
        const scoredKeys = Object.keys(parts);
        const total = scoredKeys.reduce((sum, k) => sum + parts[k], 0);
        const anyThree = scoredKeys.some(k => parts[k] === 3);
        let band, colorClass;
        if (total >= 7) { band = 'High'; colorClass = 'news2-high'; }
        else if (total >= 5) { band = 'Medium'; colorClass = 'news2-medium'; }
        else if (anyThree) { band = 'Low-medium'; colorClass = 'news2-medium'; } // RCP: a 3 in any single parameter
        else { band = 'Low'; colorClass = 'news2-low'; }
        const complete = ['rr','spo2','o2','bp','hr','consciousness','temp'].every(k => k in parts);
        return { total, band, colorClass, partial: !complete };
    }

    // "120/80", or a systolic alone ("70", "70/-"). valid = false for something that cannot be a BP, such as "12080"
    function parseBp(bp) {
        const m = String(bp || '').match(/^\s*(\d+)\s*(?:\/\s*(\d+))?/);
        const sys = m ? Number(m[1]) : NaN, dia = m && m[2] ? Number(m[2]) : NaN;
        const valid = !m || (m[1].length <= 3 && !(dia > sys));
        return valid ? { sys, dia, valid } : { sys: NaN, dia: NaN, valid };
    }

    // RCP: NEWS should not be used in children (under 16) or in pregnancy. The adult HR/BP/RR alert
    // thresholds do not apply to children either.
    function isUnder16() {
        const age = parseFloat(patientData.atmist.age);
        return !isNaN(age) && age < 16;
    }
    function news2Exclusion() {
        if (isUnder16()) return 'under 16';
        if (patientData.atmist.pregnancy === 'Pregnant') return 'pregnant';
        return '';
    }

    const getEl = (id) => document.getElementById(id);
    const getTime = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    // --- UNDO TOAST (safety net for accidental removals) ---
    let undoTimer = null;
    function showUndoToast(message, undoFn) {
        const toast = getEl('undo-toast');
        const msgEl = getEl('undo-toast-msg');
        const btn = getEl('undo-toast-btn');
        if(!toast || !msgEl || !btn) return;
        msgEl.textContent = message;
        clearTimeout(undoTimer);
        btn.onclick = () => {
            undoFn();
            toast.classList.add('hidden');
            clearTimeout(undoTimer);
        };
        toast.classList.remove('hidden');
        undoTimer = setTimeout(() => toast.classList.add('hidden'), 6000);
    }

    // --- COLLAPSIBLE QUICK-OPTION ROWS ---
    document.querySelectorAll('.quick-toggle-btn').forEach(btn => btn.addEventListener('click', () => {
        const target = getEl(btn.dataset.target);
        if(!target) return;
        const willShow = target.classList.contains('hidden');
        target.classList.toggle('hidden');
        btn.textContent = willShow ? '− Hide quick options' : '+ Quick options';
    }));

    // Times are HH:MM only, so differences are taken as the nearest interpretation across midnight
    // (within +/- 12 hours): arrival 23:50 and an event at 00:10 is +20min, not -1420min.
    function minutesBetween(t1, t2) {
        if(!t1 || !t2) return null;
        const [h1,m1] = t1.split(':').map(Number);
        const [h2,m2] = t2.split(':').map(Number);
        if(isNaN(h1)||isNaN(m1)||isNaN(h2)||isNaN(m2)) return null;
        let diff = (h2*60+m2) - (h1*60+m1);
        if(diff < -720) diff += 1440;
        else if(diff > 720) diff -= 1440;
        return diff;
    }
    // Minutes from a past HH:MM until now. The incident is always in the past, so a clock time later than now
    // was yesterday; unless it is only a little later (within 12 hours), when it may equally be a typing slip (unsure).
    function minutesSince(t) {
        const near = minutesBetween(t, getTime());
        if(near === null) return null;
        return { mins: near < 0 ? near + 1440 : near, unsure: near < 0 && t > getTime() };
    }
    function elapsedStr(arrival, event) {
        const mins = minutesBetween(arrival, event);
        if(mins === null) return '';
        return mins < 0 ? ` (${Math.abs(mins)}min before arrival)` : ` (+${mins}min)`;
    }

    // --- LOCAL STORAGE & RESTORE ---
    let suppressSave = false; // set while clearing the record so nothing is written back before reload
    let holdSave = true; // set until the page has loaded and any "saved record found" question is answered, so opening a record never re-dates it
    let lastStored = null; // the stored record as this tab last read or wrote it
    let staleTab = false; // another tab has changed the record: this one must not write over it
    const changedElsewhere = () => _storage.getItem(STORAGE_KEY) !== lastStored;
    function saveState() {
        if(suppressSave) return;
        if(holdSave) { showSaveStatus(!_storage.unsaved); return; }
        try {
            if(staleTab || changedElsewhere()) { markStaleTab(); return; }
            patientData._savedAt = new Date().toISOString();
            const json = JSON.stringify(patientData);
            _storage.setItem(STORAGE_KEY, json);
            lastStored = json;
            showSaveStatus(!_storage.unsaved);
        } catch(e) { showSaveStatus(false); }
    }
    function markStaleTab() {
        staleTab = true;
        getEl('other-tab-banner').classList.remove('hidden');
        showSaveStatus(false);
    }
    // Never claim to be saving when the browser is refusing to store the record
    function showSaveStatus(ok) {
        getEl('saveStatus').classList.toggle('hidden', !ok);
        getEl('saveFailed').classList.toggle('hidden', ok);
    }
    function clearRecordAndReload() {
        suppressSave = true;
        // Never delete a newer record from another tab: reloading asks what to do with it instead
        if(!changedElsewhere()) _storage.removeItem(STORAGE_KEY);
        location.reload();
    }

    function deepMerge(target, source) {
        for (const key in source) {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                if (!target[key] || typeof target[key] !== 'object') target[key] = {};
                deepMerge(target[key], source[key]);
            } else {
                target[key] = source[key];
            }
        }
        return target;
    }

    function loadState() {
        const saved = _storage.getItem(STORAGE_KEY);
        lastStored = saved;
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                patientData = deepMerge(patientData, parsed);
                // Migration guards
                if(!patientData.secondary) patientData.secondary = { visualAcuity: {left:'', right:''} };
                if(!patientData.secondary.visualAcuity) patientData.secondary.visualAcuity = {left:'', right:''};
                if(!patientData.secondary.logroll) patientData.secondary.logroll = {done: false, findings: ''};
                if(!patientData.secondary.pr) patientData.secondary.pr = {done: false, findings: ''};
                if(!patientData.atmist.phDrugs) patientData.atmist.phDrugs = [];
                if(!patientData.atmist.phDrugsFree) patientData.atmist.phDrugsFree = '';
                if(!patientData.atmist.phTreatmentsFree) patientData.atmist.phTreatmentsFree = patientData.atmist.phNotes || '';
                if(!patientData.atmist.paramedicHandover) patientData.atmist.paramedicHandover = '';
                if(!patientData.obs) patientData.obs = [];
                if(!patientData.investigations.efast) patientData.investigations.efast = {ruq:'', luq:'', pelvis:'', pericardial:'', lung:''};
                if(patientData.investigations.efast.lung === undefined) patientData.investigations.efast.lung = '';
                if(patientData.disability.ma4l === undefined) patientData.disability.ma4l = false;
                if(!patientData.neuroExam) patientData.neuroExam = { pul: '', sul: '', pur: '', sur: '', pll: '', sll: '', plr: '', slr: '' };
                if(!patientData.checkpoints) patientData.checkpoints = { primary:{name:'', agreed:'', time:''}, secondary:{name:'', agreed:'', time:''} };
                if(!patientData.definitive) patientData.definitive = { furtherImaging:false, furtherImagingDetails:'', tetanus:false, meds:[], disposition:'', plan:'', mtsAdmission:'' };
                if(!patientData.definitive.meds) patientData.definitive.meds = [];
                if(patientData.definitive.mtsAdmission === undefined) patientData.definitive.mtsAdmission = '';
                // --- v3.0 MTS migration guards ---
                if(!patientData.topbar) patientData.topbar = { codeRed:'', merit:'', ctc:'', edConsultant:'', mtsFellow:'', teamLeader:'' };
                if(patientData.arrival.consultantTime === undefined) patientData.arrival.consultantTime = '';
                if(!patientData.atmist.atScene) patientData.atmist.atScene = { entrapment:'', entrapmentTime:'', extrication:'', extricationTime:'' };
                // v3.1: remove legacy at-scene fields now duplicated in Pre-Hospital Interventions
                delete patientData.atmist.atScene.scoop;
                delete patientData.atmist.atScene.oxygen;
                delete patientData.atmist.atScene.collar;
                delete patientData.atmist.atScene.pelvicBinder;
                // --- v3.1 migration guards ---
                if(patientData.airway.traumaMat === undefined) patientData.airway.traumaMat = false;
                // Migrate A/B/E Treatment Given from the old plain-string shape to the timestamped array + free-text shape
                ['airway', 'breathing', 'exposure'].forEach(sec => {
                    if(!Array.isArray(patientData[sec].treatmentGiven)) {
                        const oldVal = typeof patientData[sec].treatmentGiven === 'string' ? patientData[sec].treatmentGiven : '';
                        patientData[sec].treatmentGiven = [];
                        patientData[sec].treatmentGivenFree = oldVal;
                    }
                    if(patientData[sec].treatmentGivenFree === undefined) patientData[sec].treatmentGivenFree = '';
                });
                if(!Array.isArray(patientData.circulation.treatmentGiven)) patientData.circulation.treatmentGiven = [];
                if(patientData.circulation.treatmentGivenFree === undefined) patientData.circulation.treatmentGivenFree = '';
                // NOTE: deepMerge() above back-fills bodyFindings from the default template even when the saved data
                // predates it, so this migration must detect the legacy fields directly — checking whether the new
                // field is merely "missing" would never fire once the default has been merged in.
                if(patientData.circulation.bleeding !== undefined || patientData.circulation.regionFindings !== undefined) {
                    // One-time best-effort migration from the older separate External Bleeding Sites / Occult Bleeding Screen fields
                    const legacyBleeding = Array.isArray(patientData.circulation.bleeding) ? patientData.circulation.bleeding : [];
                    const legacyRegion = Array.isArray(patientData.circulation.regionFindings) ? patientData.circulation.regionFindings : [];
                    const merged = Array.isArray(patientData.circulation.bodyFindings) ? patientData.circulation.bodyFindings.slice() : [];
                    const siteMap = { 'L Arm': {f:'Arms', s:'L'}, 'R Arm': {f:'Arms', s:'R'}, 'L Leg': {f:'Legs', s:'L'}, 'R Leg': {f:'Legs', s:'R'} };
                    // Left and right of the same region become Both, so neither side is lost
                    const addSide = (f, s) => {
                        const found = merged.find(m => m.f === f);
                        if(!found) merged.push({ f, s });
                        else if(found.s !== s) found.s = found.s === 'None' ? s : 'Both';
                    };
                    legacyBleeding.forEach(site => {
                        if(site === 'None Noted') return;
                        if(siteMap[site]) addSide(siteMap[site].f, siteMap[site].s);
                        else if(BODY_REGION_OPTS.includes(site) && !merged.some(m => m.f === site)) merged.push({ f: site, s: 'Both' });
                    });
                    legacyRegion.forEach(rf => {
                        const f = rf.f === 'Long Bones' ? 'Legs' : rf.f;
                        if(BODY_REGION_OPTS.includes(f) && rf.s !== 'None') addSide(f, rf.s);
                    });
                    patientData.circulation.bodyFindings = merged;
                    delete patientData.circulation.bleeding;
                    delete patientData.circulation.regionFindings;
                }
                if(!Array.isArray(patientData.circulation.bodyFindings)) patientData.circulation.bodyFindings = [];
                if(!Array.isArray(patientData.disability.treatmentGiven)) patientData.disability.treatmentGiven = [];
                if(patientData.disability.treatmentGivenFree === undefined) patientData.disability.treatmentGivenFree = '';
                if(patientData.atmist.txaBolusDose === undefined) patientData.atmist.txaBolusDose = '';
                if(patientData.atmist.txaBolusTime === undefined) patientData.atmist.txaBolusTime = '';
                if(patientData.atmist.txaInfusion === undefined) patientData.atmist.txaInfusion = '';
                if(patientData.atmist.txaInfusionTime === undefined) patientData.atmist.txaInfusionTime = '';
                if(!patientData.airway.rsiData) patientData.airway.rsiData = { size:'', length:'', grade:'', etco2:'', drugs:'', time:'', preGcs:'' };
                if(patientData.airway.rsiData.time === undefined) patientData.airway.rsiData.time = '';
                if(patientData.airway.rsiData.preGcs === undefined) patientData.airway.rsiData.preGcs = '';
                if(patientData.airway.phIntubation === undefined) patientData.airway.phIntubation = '';
                if(patientData.airway.phIntubationGcs === undefined) patientData.airway.phIntubationGcs = '';
                if(!patientData.mhp.units) patientData.mhp.units = { rbc: [], ffp: [], plt: [], cryo: [] };
                ['rbc','ffp','plt','cryo'].forEach(k => { if(!Array.isArray(patientData.mhp.units[k])) patientData.mhp.units[k] = []; });
                if(patientData.investigations.efastCompleted === undefined) patientData.investigations.efastCompleted = '';
                if(patientData.investigations.efastTime === undefined) patientData.investigations.efastTime = '';
                if(patientData.investigations.rotem === undefined) patientData.investigations.rotem = '';
                if(patientData.investigations.rotemTime === undefined) patientData.investigations.rotemTime = '';
                if(patientData.investigations.rotemResults === undefined) patientData.investigations.rotemResults = '';
                if(patientData.investigations.ctTrauma === undefined) patientData.investigations.ctTrauma = '';
                if(patientData.investigations.ctTraumaTime === undefined) patientData.investigations.ctTraumaTime = '';
                if(patientData.investigations.ctHotReport === undefined) patientData.investigations.ctHotReport = '';
                if(patientData.investigations.ctHotReportTime === undefined) patientData.investigations.ctHotReportTime = '';
                if(patientData.investigations.ctHotReportFindings === undefined) patientData.investigations.ctHotReportFindings = '';
                if(patientData.investigations.edIntubation === undefined) patientData.investigations.edIntubation = '';
                if(patientData.investigations.edIntubationTime === undefined) patientData.investigations.edIntubationTime = '';
                if(patientData.investigations.chestDrain === undefined) patientData.investigations.chestDrain = '';
                if(patientData.investigations.chestDrainTime === undefined) patientData.investigations.chestDrainTime = '';
                if(patientData.investigations.chestDrainSide === undefined) patientData.investigations.chestDrainSide = '';
                if(patientData.investigations.otherImaging === undefined) patientData.investigations.otherImaging = '';
                if(patientData.investigations.treatmentFluids === undefined) patientData.investigations.treatmentFluids = '';
                if(patientData.investigations.treatmentSplintage === undefined) patientData.investigations.treatmentSplintage = '';
                if(!patientData.signoff) patientData.signoff = { name:'', signedBy:'', date:'' };
                // Migrate specialties: add consultantName field if missing (v3.0)
                if(patientData.arrival.specialties) {
                    patientData.arrival.specialties.forEach(s => { if(s.consultantName === undefined) s.consultantName = ''; });
                }
                // Migrate old string lines to object arrays if needed
                if (patientData.circulation.lines && patientData.circulation.lines.length > 0) {
                    if (typeof patientData.circulation.lines[0] === 'string') {
                        patientData.circulation.lines = patientData.circulation.lines.map(str => ({ type: str, location: 'Unknown' }));
                    }
                    // Ensure size/locationDetail exist on every line (v2.8)
                    patientData.circulation.lines.forEach(l => {
                        if (l.size === undefined) l.size = '';
                        if (l.locationDetail === undefined) l.locationDetail = '';
                    });
                }
                if(!patientData.ecg) patientData.ecg = { done: false, time: '', findings: '' };
                // Migrate old string-array phDrugs to {name,time} objects (v2.8)
                if (patientData.atmist.phDrugs && patientData.atmist.phDrugs.length > 0 && typeof patientData.atmist.phDrugs[0] === 'string') {
                    patientData.atmist.phDrugs = patientData.atmist.phDrugs.map(name => ({ name, time: '' }));
                }
                // Ensure obs rows have temp/onO2 fields (v2.8)
                if (patientData.obs) {
                    patientData.obs.forEach(o => {
                        if (o.temp === undefined) o.temp = '';
                        if (o.onO2 === undefined) o.onO2 = '';
                    });
                }
                // Up to v3.5 the form started with normal findings already filled in, so an untouched normal value in an
                // older record cannot be told apart from an examined one. Treat it as not assessed.
                const savedVersion = parseFloat(parsed._version) || 0;
                if(savedVersion < 3.6) {
                    const a = patientData.airway, b = patientData.breathing, d = patientData.disability, ne = patientData.neuroExam;
                    if(a.status === 'Patent' && !a.adjuncts.length) a.status = '';
                    if(b.o2 === 'Air') b.o2 = '';
                    if(d.avpu === 'Alert' && d.gcsE === 4 && d.gcsV === 5 && d.gcsM === 6 && !d.pupilL && !d.pupilR) { d.avpu = ''; d.gcsE = d.gcsV = d.gcsM = ''; }
                    if(Object.keys(ne).every(k => ne[k] === (k.startsWith('p') ? '5/5' : 'Intact'))) Object.keys(ne).forEach(k => { ne[k] = ''; });
                    patientData.obs.forEach(o => { if(o.onO2 === false) o.onO2 = ''; });
                    const renamed = { 'Hyphema': 'Hyphaema', 'Global Rupture Suspected': 'Globe Rupture Suspected' };
                    patientData.secondary.eyes.tags = patientData.secondary.eyes.tags.map(t => renamed[t] || t);
                }
                // Up to v3.6 an unanswered question was stored as "No"/"None", so those cannot be told apart
                // from a real negative answer. Treat them as not answered.
                if(savedVersion < 3.7) {
                    const at = patientData.atmist, inv = patientData.investigations;
                    if(at.txaBolusDose === 'None') at.txaBolusDose = '';
                    if(patientData.circulation.txa === 'None') patientData.circulation.txa = '';
                    if(at.txaInfusion === false) at.txaInfusion = '';
                    if(patientData.airway.phIntubation === false) patientData.airway.phIntubation = '';
                    ['efastCompleted','rotem','ctTrauma','ctHotReport','edIntubation','chestDrain'].forEach(k => { if(inv[k] === false) inv[k] = ''; });
                }
                patientData._version = DATA_VERSION;
                restoreUI();
            } catch (e) { console.error("Error loading save data", e); }
        }
    }

    function restoreUI() {
        const p = patientData;
        const setVal = (id, val) => { const el = getEl(id); if(el) el.value = val || ''; };
        const setCheck = (id, val) => { const el = getEl(id); if(el) el.checked = !!val; };

        setVal('topbar_ctc', p.topbar.ctc);
        setVal('topbar_edConsultant', p.topbar.edConsultant);
        setVal('topbar_mtsFellow', p.topbar.mtsFellow);
        setVal('topbar_teamLeader', p.topbar.teamLeader);
        if(p.topbar.codeRed) { const r = document.querySelector(`input[name="codeRed"][value="${p.topbar.codeRed}"]`); if(r) r.checked = true; }
        if(p.topbar.merit) { const r = document.querySelector(`input[name="merit"][value="${p.topbar.merit}"]`); if(r) r.checked = true; }

        setCheck('zps_self', p.zero.self);
        setCheck('zps_leader', p.zero.leader);
        setCheck('zps_roles', p.zero.roles);
        setCheck('zps_brief', p.zero.brief);
        setCheck('zps_env', p.zero.env);
        setCheck('zps_ppe', p.zero.ppe);
        setVal('zps_notes', p.zero.notes);

        if(p.arrival.time) {
            setVal('arrival_time', p.arrival.time);
            showArrivalTimeBox();
        }

        renderSpecialties();
        updateConsultantPresenceStr();

        setVal('paramedicHandover', p.atmist.paramedicHandover);
        setVal('age', p.atmist.age);
        setCheck('ageEstimated', p.atmist.ageEst);
        setVal('timeOfIncident', p.atmist.time);
        setVal('mechanism', p.atmist.mech);
        setVal('injuries', p.atmist.inj);
        setVal('signs', p.atmist.signs);
        p.atmist.phTreatments.forEach(t => { const btn = document.querySelector(`.ph-btn[data-t="${t}"]`); if(btn) btn.classList.add('active'); });
        p.atmist.phDrugs.forEach(d => { const btn = document.querySelector(`.drug-btn[data-d="${d.name}"]`); if(btn) btn.classList.add('active'); });
        renderPhDrugs();
        setVal('ph_treatments_free', p.atmist.phTreatmentsFree);
        setVal('ph_drugs_free', p.atmist.phDrugsFree);
        setVal('safeguarding', p.atmist.safeguarding);
        setVal('pregnancy', p.atmist.pregnancy);

        // At Scene confirmation panel (Scoop/Oxygen/Collar/Pelvic Binder now live only in Pre-Hospital Interventions)
        const as = p.atmist.atScene;
        if(as.entrapment) { const r = document.querySelector(`input[name="atScene_entrapment"][value="${as.entrapment}"]`); if(r) r.checked = true; }
        if(as.extrication) { const r = document.querySelector(`input[name="atScene_extrication"][value="${as.extrication}"]`); if(r) r.checked = true; }
        updateTimeBtn('Entrapment', !!as.entrapmentTime, as.entrapmentTime);
        updateTimeBtn('Extrication', !!as.extricationTime, as.extricationTime);

        // TXA Bolus / Infusion (pre-hospital)
        if(p.atmist.txaBolusDose) { const r = document.querySelector(`input[name="txaBolusDose"][value="${p.atmist.txaBolusDose}"]`); if(r) r.checked = true; }
        updateTimeBtn('TxaBolus', !!p.atmist.txaBolusTime, p.atmist.txaBolusTime);
        setCheck2Radio('txaInfusion', p.atmist.txaInfusion);
        updateTimeBtn('TxaInfusion', !!p.atmist.txaInfusionTime, p.atmist.txaInfusionTime);
        
        setVal('preHospitalOther', p.prehosp.notes);
        ['a','m','p','l','e'].forEach(k => setVal(`history_${k}`, p.prehosp.history[k]));
        
        setCheck('preHospitalRSI', p.airway.rsi);
        if(p.airway.rsi) getEl('rsiDetails').classList.remove('hidden');
        ['size','length','grade','etco2','drugs'].forEach(k => setVal(`rsi_${k}`, p.airway.rsiData[k]));
        setVal('rsi_preGcs', p.airway.rsiData.preGcs);
        updateTimeBtn('RSI', !!p.airway.rsiData.time, p.airway.rsiData.time);
        setCheck2Radio('phIntubation', p.airway.phIntubation);
        setVal('phIntubationGcs', p.airway.phIntubationGcs);
        if(p.airway.status) { const r = document.querySelector(`input[name="airwayStatus"][value="${p.airway.status}"]`); if(r) r.checked = true; }
        p.airway.adjuncts.forEach(a => { const btn = document.querySelector(`.std-btn[data-adj="${a}"]`); if(btn) btn.classList.add('active'); });
        setCheck('cspine_collar', p.airway.collar);
        setCheck('cspine_blocks', p.airway.blocks);
        setCheck('cspine_traumaMat', p.airway.traumaMat);
        setVal('airway_notes', p.airway.notes);
        setVal('airway_treatmentGivenFree', p.airway.treatmentGivenFree);

        setVal('breathing_rr', p.breathing.rr);
        setVal('breathing_sats', p.breathing.sats);
        if(p.breathing.o2) {
            const r = document.querySelector(`input[name="breathing_o2"][value="${p.breathing.o2}"]`);
            if(r) r.checked = true;
            if(p.breathing.o2 === 'O2') getEl('fio2_container').classList.remove('hidden');
        }
        setVal('breathing_fio2', p.breathing.fio2);
        setVal('breathing_notes', p.breathing.notes);
        setVal('breathing_treatmentGivenFree', p.breathing.treatmentGivenFree);
        
        setVal('circ_hr', p.circulation.hr);
        setVal('circ_bp', p.circulation.bp);
        setVal('circ_capRefill', p.circulation.crt);
        setVal('circ_notes', p.circulation.notes);
        setVal('circ_treatmentGivenFree', p.circulation.treatmentGivenFree);
        renderTreatmentList('circ_treatment_list');
        if(p.circulation.txa) { const r = document.querySelector(`input[name="txaGiven"][value="${p.circulation.txa}"]`); if(r) r.checked = true; }
        
        renderLines();
        
        if(p.circulation.binder) toggleAccessBtn('Binder', true);
        if(p.circulation.ktd) toggleAccessBtn('KTD', true);
        if(p.circulation.tourniquet) toggleAccessBtn('Tourniquet', true);
        
        updateTimeBtn('Binder', p.circulation.binder, p.circulation.binderTime);
        updateTimeBtn('KTD', p.circulation.ktd, p.circulation.ktdTime);
        updateTimeBtn('Tourniquet', p.circulation.tourniquet, p.circulation.tourniquetTime);
        if(p.circulation.txaTime) {
            const tb = getEl('btn-txa-now');
            tb.classList.add('recorded');
            tb.innerText = p.circulation.txaTime;
        }

        setCheck('mhp_activated', p.mhp.activated);
        if(p.mhp.activated) {
            getEl('mhpDetails').classList.remove('hidden');
            getEl('mhp_time').classList.remove('hidden');
        }
        setVal('mhp_time', p.mhp.time);
        setVal('mhp_crystalloid', p.mhp.crystalloid);
        renderBloodProducts();

        setCheck('headInjury', p.disability.headInjury);
        if(p.disability.avpu) { const r = document.querySelector(`input[name="disability_avpu"][value="${p.disability.avpu}"]`); if(r) r.checked = true; }
        setVal('disability_pupil_left', p.disability.pupilL);
        setVal('disability_pupil_right', p.disability.pupilR);
        setVal('disability_glucose', p.disability.glucose);
        setCheck('disability_ma4l', p.disability.ma4l);
        setVal('disability_treatmentGivenFree', p.disability.treatmentGivenFree);
        renderTreatmentList('disability_treatment_list');
        patientData.circulation.treatmentGiven.forEach(t => { const btn = document.querySelector(`#circ_treatment_btns .treat-btn[data-tx="${t.name}"]`); if(btn) btn.classList.add('active'); });
        patientData.disability.treatmentGiven.forEach(t => { const btn = document.querySelector(`#disability_treatment_btns .treat-btn[data-tx="${t.name}"]`); if(btn) btn.classList.add('active'); });
        patientData.airway.treatmentGiven.forEach(t => { const btn = document.querySelector(`#airway_treatment_btns .treat-btn[data-tx="${t.name}"]`); if(btn) btn.classList.add('active'); });
        patientData.breathing.treatmentGiven.forEach(t => { const btn = document.querySelector(`#breathing_treatment_btns .treat-btn[data-tx="${t.name}"]`); if(btn) btn.classList.add('active'); });
        patientData.exposure.treatmentGiven.forEach(t => { const btn = document.querySelector(`#exposure_treatment_btns .treat-btn[data-tx="${t.name}"]`); if(btn) btn.classList.add('active'); });
        renderTreatmentList('airway_treatment_list');
        renderTreatmentList('breathing_treatment_list');
        renderTreatmentList('exposure_treatment_list');
        // Restore GCS dropdown values from saved data
        { const r = document.querySelector(`input[name="disability_gcsE"][value="${p.disability.gcsE}"]`); if(r) r.checked = true; }
        { const r = document.querySelector(`input[name="disability_gcsV"][value="${p.disability.gcsV}"]`); if(r) r.checked = true; }
        { const r = document.querySelector(`input[name="disability_gcsM"][value="${p.disability.gcsM}"]`); if(r) r.checked = true; }
        setVal('exposure_temp', p.exposure.temp);
        setVal('exposure_notes', p.exposure.notes);
        setVal('exposure_treatmentGivenFree', p.exposure.treatmentGivenFree);

        setCheck('ecg_done', p.ecg.done);
        setVal('ecg_findings', p.ecg.findings);
        if(p.ecg.time) { const btn = getEl('btn-ecg-now'); btn.classList.add('recorded'); btn.innerText = p.ecg.time; }
        SS_AREAS.forEach(area => updateSsNormalBtn(area.id));
        // Restore neuro exam selects from saved data
        ['pul','sul','pur','sur','pll','sll','plr','slr'].forEach(k => {
            const el = getEl(`neuro_${k}`); if(el) el.value = p.neuroExam[k];
        });
        // Restore breathing L/R finding button states
        p.breathing.findings.forEach(obj => {
            const btn = document.querySelector(`.lr-btn[data-f="${obj.f}"][data-s="${obj.s}"]`);
            if(btn) btn.classList.add('active');
        });
        // Restore circulation body findings (injury/bleeding screen) button states
        p.circulation.bodyFindings.forEach(obj => {
            const btn = document.querySelector(`#circ_body_findings .lr-btn[data-f="${obj.f}"][data-s="${obj.s}"]`);
            if(btn) btn.classList.add('active');
        });
        // Restore secondary survey area tags and text
        SS_AREAS.forEach(area => {
            if(patientData.secondary[area.id]) {
                patientData.secondary[area.id].tags.forEach(tag => {
                    const chk = document.querySelector(`.tag-checkbox[data-area="${area.id}"][value="${tag}"]`);
                    if(chk) { chk.checked = true; chk.nextElementSibling && chk.nextElementSibling.classList && chk.nextElementSibling.classList.add('tag-active'); }
                });
                const txt = getEl(`ss_${area.id}`);
                if(txt) txt.value = patientData.secondary[area.id].text;
            }
        });

        renderObs();

        const rGas = document.querySelector(`input[name="gasType"][value="${p.investigations.gasType}"]`);
        if(rGas) rGas.checked = true;
        if(p.investigations.gasType === 'ABG') getEl('gasFio2Container').classList.remove('hidden');
        const rSecGas = document.querySelector(`input[name="secGasType"][value="${p.investigations.secGasType}"]`);
        if(rSecGas) rSecGas.checked = true;

        // Fix: abgFio2 uses element id 'gasFio2', not 'vbgInitial_abgFio2'
        setVal('gasFio2', p.investigations.vbg.abgFio2);
        ['ph','pco2','po2','hco3','be','lac','ca'].forEach(k => { const map = {lac:'lactate', ca:'ionisedCa'}; setVal(`vbgInitial_${map[k]||k}`, p.investigations.vbg[k]); });
        ['ph','pco2','po2','hco3','be','lac','ca'].forEach(k => { const map = {lac:'lactate', ca:'ionisedCa'}; setVal(`vbgSec_${map[k]||k}`, p.investigations.vbgSec[k]); });
        
        ['ruq', 'luq', 'pelvis', 'pericardial', 'lung'].forEach(k => setVal(`efast_${k}`, p.investigations.efast[k]));
        setCheck2Radio('efastCompleted', p.investigations.efastCompleted);
        updateTimeBtn('EfastCompleted', !!p.investigations.efastTime, p.investigations.efastTime);
        setCheck2Radio('rotem', p.investigations.rotem);
        updateTimeBtn('Rotem', !!p.investigations.rotemTime, p.investigations.rotemTime);
        setVal('rotemResults', p.investigations.rotemResults);
        setCheck2Radio('ctTrauma', p.investigations.ctTrauma);
        updateTimeBtn('CtTrauma', !!p.investigations.ctTraumaTime, p.investigations.ctTraumaTime);
        setCheck2Radio('ctHotReport', p.investigations.ctHotReport);
        updateTimeBtn('CtHotReport', !!p.investigations.ctHotReportTime, p.investigations.ctHotReportTime);
        setVal('ctHotReportFindings', p.investigations.ctHotReportFindings);
        setCheck2Radio('edIntubation', p.investigations.edIntubation);
        updateTimeBtn('EdIntubation', !!p.investigations.edIntubationTime, p.investigations.edIntubationTime);
        setCheck2Radio('chestDrain', p.investigations.chestDrain);
        updateTimeBtn('ChestDrain', !!p.investigations.chestDrainTime, p.investigations.chestDrainTime);
        if(p.investigations.chestDrainSide) { const r = document.querySelector(`input[name="chestDrainSide"][value="${p.investigations.chestDrainSide}"]`); if(r) r.checked = true; }
        setVal('otherImaging', p.investigations.otherImaging);
        setVal('treatmentFluids', p.investigations.treatmentFluids);
        setVal('treatmentSplintage', p.investigations.treatmentSplintage);
        setVal('imagingDecisions', p.investigations.imaging);
        
        setVal('va_left', p.secondary.visualAcuity.left);
        setVal('va_right', p.secondary.visualAcuity.right);

        setCheck('logroll_done', p.secondary.logroll.done);
        setVal('logroll_findings', p.secondary.logroll.findings);
        setCheck('pr_done', p.secondary.pr.done);
        setVal('pr_findings', p.secondary.pr.findings);

        setVal('cp_primary_name', p.checkpoints.primary.name);
        if(p.checkpoints.primary.agreed) { const r = document.querySelector(`input[name="cp_primary_agreed"][value="${p.checkpoints.primary.agreed}"]`); if(r) r.checked = true; }
        if(p.checkpoints.primary.time) { const btn = document.querySelector('button[data-checkpoint="primary"]'); btn.classList.add('recorded'); btn.innerText = p.checkpoints.primary.time; }
        setVal('cp_secondary_name', p.checkpoints.secondary.name);
        if(p.checkpoints.secondary.agreed) { const r = document.querySelector(`input[name="cp_secondary_agreed"][value="${p.checkpoints.secondary.agreed}"]`); if(r) r.checked = true; }
        if(p.checkpoints.secondary.time) { const btn = document.querySelector('button[data-checkpoint="secondary"]'); btn.classList.add('recorded'); btn.innerText = p.checkpoints.secondary.time; }

        setCheck('furtherImaging', p.definitive.furtherImaging);
        if(p.definitive.furtherImaging) getEl('furtherImagingDetails').classList.remove('hidden');
        setVal('furtherImagingDetails', p.definitive.furtherImagingDetails);
        setCheck('tetanus', p.definitive.tetanus);
        p.definitive.meds.forEach(m => { const chk = document.querySelector(`.med-check[value="${m}"]`); if(chk) chk.checked = true; });
        if(p.definitive.disposition) { const btn = document.querySelector(`.disp-btn[data-val="${p.definitive.disposition}"]`); if(btn) btn.classList.add('active'); }
        setVal('definitivePlan', p.definitive.plan);
        if(p.definitive.mtsAdmission) {
            const btn = document.querySelector(`.mts-admission-btn[data-val="${p.definitive.mtsAdmission}"]`);
            if(btn) btn.classList.add('active');
        }
        setVal('problemList', p.problemList);

        setVal('signoff_name', p.signoff.name);
        setVal('signoff_signedBy', p.signoff.signedBy);
        setVal('signoff_date', p.signoff.date);

        ['initial', 'secondary'].forEach(panel => {
            const html = p._manualEdits && p._manualEdits[panel];
            if(html) { getEl(`${panel}NoteOutput`).innerHTML = html; setEditedBanner(panel, true); }
        });
    }

    // A TXA dose has been chosen ('' = not answered, 'None' = explicitly not given)
    const txaDosed = (dose) => !!dose && dose !== 'None';

    // The time is edited beside the button, never inside it: a click to correct it must not reset it to now
    function showArrivalTimeBox() {
        getEl('arrival-time-box').classList.remove('hidden');
        getEl('arrival-now-label').textContent = 'CHANGE ARRIVAL TIME TO NOW';
    }

    // Helper: restore a boolean value onto a Y/N radio-pair by name. An unanswered question stays blank.
    function setCheck2Radio(name, boolVal) {
        if(typeof boolVal !== 'boolean') return;
        const r = document.querySelector(`input[name="${name}"][value="${boolVal ? 'Y' : 'N'}"]`);
        if(r) r.checked = true;
    }

    function setEditedBanner(panel, show) {
        const el = getEl(`${panel}NoteEditedBanner`);
        if(el) el.classList.toggle('hidden', !show);
    }

    function updateSsNormalBtn(areaId) {
        const btn = document.querySelector(`.ss-normal-btn[data-area="${areaId}"]`);
        if(btn) btn.classList.toggle('active', !!(patientData.secondary[areaId] && patientData.secondary[areaId].normal));
    }

    function toggleAccessBtn(txtPart, active) {
        const btn = document.querySelector(`[data-text*="${txtPart}"]`);
        if(btn) {
            if(active) btn.classList.add('active');
            else btn.classList.remove('active');
        }
    }

    function updateTimeBtn(type, active, timeVal) {
        const btn = document.querySelector(`.time-btn[data-for="${type}"]`);
        if(!btn) return;
        if(active && timeVal) { btn.classList.add('recorded'); btn.innerText = timeVal; } 
        else { btn.classList.remove('recorded'); btn.innerText = '🕒 Now'; }
    }

    // --- SPECIALTY MANAGEMENT ---
    function renderSpecialties() {
        const container = getEl('activeSpecialtiesList');
        container.innerHTML = '';
        document.querySelectorAll('[data-spec]').forEach(b => b.classList.remove('active'));

        if (patientData.arrival.specialties.length === 0) {
            container.innerHTML = '<span class="text-xs text-slate-400 italic self-center">No specialties recorded yet.</span>';
            return;
        }

        patientData.arrival.specialties.forEach((spec, index) => {
            if (spec.isPreset) { const btn = document.querySelector(`[data-spec="${spec.name}"]`); if(btn) btn.classList.add('active'); }
            const div = document.createElement('div');
            div.className = 'spec-chip';
            div.innerHTML = `${esc(spec.name)}<span class="time">@ ${spec.time}</span> <input type="text" class="spec-consultant-edit" placeholder="Consultant name" value="${esc(spec.consultantName)}" onchange="updateSpecialtyConsultant(${index}, this.value)">`;
            const remBtn = document.createElement('button');
            remBtn.innerHTML = '&times;';
            remBtn.onclick = () => removeSpecialtyWithUndo(index);
            div.appendChild(remBtn);
            container.appendChild(div);
        });
    }

    function addSpecialty(name, isPreset = false) {
        if(!name) return;
        if (isPreset) {
            const existsIdx = patientData.arrival.specialties.findIndex(s => s.name === name && s.isPreset);
            if (existsIdx > -1) { removeSpecialty(existsIdx); return; }
        }
        patientData.arrival.specialties.push({ name: name, time: getTime(), isPreset: isPreset, consultantName: '' });
        renderSpecialties();
        updateNotes();
    }

    function removeSpecialty(index) {
        patientData.arrival.specialties.splice(index, 1);
        renderSpecialties();
        updateNotes();
    }

    function removeSpecialtyWithUndo(index) {
        const removed = patientData.arrival.specialties[index];
        removeSpecialty(index);
        showUndoToast(`Removed ${removed.name}`, () => {
            patientData.arrival.specialties.splice(index, 0, removed);
            renderSpecialties();
            updateNotes();
        });
    }

    window.updateSpecialtyConsultant = function(index, value) {
        if(patientData.arrival.specialties[index]) {
            patientData.arrival.specialties[index].consultantName = value;
            updateNotes();
        }
    };

    // --- CONSULTANT PRESENCE (auto-calculated elapsed time) ---
    function updateConsultantPresenceStr() {
        const el = getEl('consultantPresenceStr');
        if(!el) return;
        const t = patientData.arrival.consultantTime;
        if(!t) { el.textContent = ''; return; }
        const mins = minutesBetween(patientData.arrival.time, t);
        if(mins === null) { el.textContent = `Consultant present @ ${t}`; return; }
        const label = mins === 0 ? '0 min after arrival' : `${mins > 0 ? '+' : ''}${mins} min after arrival`;
        el.textContent = `Consultant present: ${label} (@ ${t})`;
    }
    
    // --- LINES & ACCESS MANAGEMENT ---
    function renderLines() {
        const container = getEl('linesContainer');
        container.innerHTML = '';
        patientData.circulation.lines.forEach((line, i) => {
            container.innerHTML += `
                <div class="flex flex-wrap gap-2">
                    <select class="w-full sm:w-1/4 px-2 py-1 text-sm border border-slate-300 rounded bg-white" onchange="updateLine(${i}, 'type', this.value)">
                        <option value="">Select Type...</option>
                        <option value="IV" ${line.type==='IV'?'selected':''}>IV</option>
                        <option value="Arterial Line" ${line.type==='Arterial Line'?'selected':''}>Arterial Line</option>
                        <option value="IO" ${line.type==='IO'?'selected':''}>IO</option>
                        <option value="CVC" ${line.type==='CVC'?'selected':''}>CVC</option>
                        <option value="RIC" ${line.type==='RIC'?'selected':''}>RIC</option>
                    </select>
                    <select class="w-full sm:w-1/5 px-2 py-1 text-sm border border-slate-300 rounded bg-white" onchange="updateLine(${i}, 'size', this.value)">
                        <option value="">Size...</option>
                        ${CANNULA_SIZES.map(s => `<option value="${s}" ${line.size===s?'selected':''}>${s}</option>`).join('')}
                    </select>
                    <select class="flex-1 min-w-[8rem] px-2 py-1 text-sm border border-slate-300 rounded bg-white" onchange="updateLine(${i}, 'location', this.value)">
                        <option value="">Select Location...</option>
                        <option value="Left Arm" ${line.location==='Left Arm'?'selected':''}>Left Arm</option>
                        <option value="Right Arm" ${line.location==='Right Arm'?'selected':''}>Right Arm</option>
                        <option value="Left Leg" ${line.location==='Left Leg'?'selected':''}>Left Leg</option>
                        <option value="Right Leg" ${line.location==='Right Leg'?'selected':''}>Right Leg</option>
                        <option value="Left EJ / IJ" ${line.location==='Left EJ / IJ'?'selected':''}>Left EJ / IJ</option>
                        <option value="Right EJ / IJ" ${line.location==='Right EJ / IJ'?'selected':''}>Right EJ / IJ</option>
                        <option value="Subclavian" ${line.location==='Subclavian'?'selected':''}>Subclavian</option>
                        <option value="Femoral" ${line.location==='Femoral'?'selected':''}>Femoral</option>
                    </select>
                    <input type="text" class="flex-1 min-w-[8rem] px-2 py-1 text-sm border border-slate-300 rounded bg-white" placeholder="Exact site e.g. ACF, hand, forearm..." value="${esc(line.locationDetail)}" onchange="updateLine(${i}, 'locationDetail', this.value)">
                    <button type="button" class="px-2 bg-red-100 text-red-600 font-bold rounded hover:bg-red-200 transition" onclick="removeLine(${i})">&times;</button>
                </div>
            `;
        });
    }

    window.updateLine = function(index, field, value) {
        patientData.circulation.lines[index][field] = value;
        updateNotes();
    };
    
    window.removeLine = function(index) {
        const removed = patientData.circulation.lines[index];
        patientData.circulation.lines.splice(index, 1);
        renderLines();
        updateNotes();
        showUndoToast('Removed line/access entry', () => {
            patientData.circulation.lines.splice(index, 0, removed);
            renderLines();
            updateNotes();
        });
    };

    getEl('btnAddLine').addEventListener('click', () => {
        patientData.circulation.lines.push({ type: '', location: '', size: '', locationDetail: '' });
        renderLines();
        updateNotes();
    });

    // --- SERIAL OBSERVATIONS ---
    function news2Html(o) {
        const excluded = news2Exclusion();
        if(excluded) return `<span class="text-xs font-bold text-slate-600">Not used: ${excluded}</span>`;
        const news = calcNews2(o);
        if(news && news.invalid) return `<span class="news2-badge news2-medium">Check ${news.invalid.join(', ')}</span>`;
        return news ? `<span class="news2-badge ${news.colorClass}">${news.total}${news.partial ? ' (partial)' : ''} ${news.band}</span>` : `<span class="text-slate-300 text-xs">\u2014</span>`;
    }
    // Age and pregnancy decide whether NEWS2 may be used, so every row is refreshed on every change
    function refreshNews2Cells() {
        patientData.obs.forEach((o, i) => { const cell = getEl(`news2_cell_${i}`); if(cell) cell.innerHTML = news2Html(o); });
    }
    function renderObs() {
        const tbody = getEl('obsBody');
        tbody.innerHTML = '';
        patientData.obs.forEach((o, i) => {
            const tr = document.createElement('tr');
            tr.className = `border-b border-slate-200 ${o.copiedFrom ? 'bg-yellow-50' : 'bg-white'}`;
            tr.innerHTML = `
                <td class="p-2"><input type="time" class="w-full px-2 py-1 text-sm border border-slate-300 rounded" value="${esc(o.time)}" aria-label="Time, observation ${i + 1}" onchange="updateObs(${i}, 'time', this.value)"></td>
                <td class="p-2"><input type="number" class="w-full px-2 py-1 text-sm border border-slate-300 rounded" value="${esc(o.hr)}" aria-label="HR, observation ${i + 1}" onchange="updateObs(${i}, 'hr', this.value)"></td>
                <td class="p-2"><input type="text" class="w-full px-2 py-1 text-sm border border-slate-300 rounded" value="${esc(o.bp)}" aria-label="BP, observation ${i + 1}" onchange="updateObs(${i}, 'bp', this.value)"></td>
                <td class="p-2"><input type="number" class="w-full px-2 py-1 text-sm border border-slate-300 rounded" value="${esc(o.rr)}" aria-label="RR, observation ${i + 1}" onchange="updateObs(${i}, 'rr', this.value)"></td>
                <td class="p-2"><input type="number" class="w-full px-2 py-1 text-sm border border-slate-300 rounded" value="${esc(o.spo2)}" aria-label="SpO2, observation ${i + 1}" onchange="updateObs(${i}, 'spo2', this.value)"></td>
                <td class="p-2"><select aria-label="Oxygen, observation ${i + 1}" class="min-w-[4rem] px-1 py-1 text-sm border border-slate-300 rounded bg-white" onchange="updateObs(${i}, 'onO2', this.value === '' ? '' : this.value === 'O2')"><option value="">?</option><option value="Air" ${o.onO2===false?'selected':''}>Air</option><option value="O2" ${o.onO2===true?'selected':''}>O2</option></select></td>
                <td class="p-2"><input type="number" step="0.1" class="w-full px-2 py-1 text-sm border border-slate-300 rounded" value="${esc(o.temp||'')}" aria-label="Temperature, observation ${i + 1}" onchange="updateObs(${i}, 'temp', this.value)"></td>
                <td class="p-2"><input type="number" class="w-full px-2 py-1 text-sm border border-slate-300 rounded" value="${esc(o.gcs)}" aria-label="GCS, observation ${i + 1}" onchange="updateObs(${i}, 'gcs', this.value)"></td>
                <td class="p-2"><input type="text" class="w-full px-2 py-1 text-sm border border-slate-300 rounded" placeholder="L/R" value="${esc(o.pupils||'')}" aria-label="Pupils left/right, observation ${i + 1}" onchange="updateObs(${i}, 'pupils', this.value)"></td>
                <td class="p-2 text-center"><span id="news2_cell_${i}">${news2Html(o)}</span>${o.copiedFrom ? `<button type="button" class="confirm-obs-btn" onclick="confirmObs(${i})">Copied from ${esc(o.copiedFrom)}. Tap once checked</button>` : ''}</td>
                <td class="p-2 text-center"><button type="button" aria-label="Remove observation ${i + 1}" class="text-red-500 hover:text-red-700 font-bold" onclick="removeObs(${i})">&times;</button></td>
            `;
            tbody.appendChild(tr);
        });
    }

    window.updateObs = function(index, field, value) {
        patientData.obs[index][field] = value;
        updateNotes();
    };
    window.confirmObs = function(index) {
        delete patientData.obs[index].copiedFrom;
        renderObs();
        updateNotes();
    };
    window.removeObs = function(index) {
        const removed = patientData.obs[index];
        patientData.obs.splice(index, 1);
        renderObs();
        updateNotes();
        showUndoToast(`Removed observation @ ${removed.time || ''}`, () => {
            patientData.obs.splice(index, 0, removed);
            renderObs();
            updateNotes();
        });
    };
    // Quick win: build the first observation row from primary survey vitals already recorded,
    // so nothing has to be re-typed. Only used when there are no obs rows yet — never overwrites real data.
    function firstObsFromPrimarySurvey() {
        const p = patientData;
        const gcsTot = gcsTotal(p.disability) ?? '';
        const pupils = (p.disability.pupilL || p.disability.pupilR) ? `${p.disability.pupilL || '?'}/${p.disability.pupilR || '?'}` : '';
        const row = {
            time: getTime(),
            hr: p.circulation.hr || '',
            bp: p.circulation.bp || '',
            rr: p.breathing.rr || '',
            spo2: p.breathing.sats || '',
            onO2: p.breathing.o2 === '' ? '' : p.breathing.o2 === 'O2',
            temp: p.exposure.temp || '',
            gcs: gcsTot,
            pupils: pupils
        };
        // These were measured earlier than the time on the row, so it is marked as copied until checked
        if([row.hr, row.bp, row.rr, row.spo2, row.onO2, row.temp, row.gcs, row.pupils].some(v => v !== '')) row.copiedFrom = 'primary survey';
        return row;
    }
    getEl('btnAddObs').addEventListener('click', () => {
        if(patientData.obs.length === 0) {
            patientData.obs.push(firstObsFromPrimarySurvey());
        } else {
            patientData.obs.push({ time: getTime(), hr: '', bp: '', rr: '', spo2: '', onO2: '', temp: '', gcs: '', pupils: '' });
        }
        renderObs();
        updateNotes();
    });

    const btnCopyLastObs = getEl('btnCopyLastObs');
    if(btnCopyLastObs) btnCopyLastObs.addEventListener('click', () => {
        if(patientData.obs.length === 0) {
            patientData.obs.push(firstObsFromPrimarySurvey());
        } else {
            const last = patientData.obs[patientData.obs.length - 1];
            patientData.obs.push({ ...last, time: getTime(), copiedFrom: last.time || 'earlier row' });
        }
        renderObs();
        updateNotes();
    });

    // --- BUILD UI COMPONENTS ---
    const bContainer = getEl('breathing_findings');
    BREATHING_OPTS.forEach(opt => {
        bContainer.innerHTML += `
            <div class="flex items-center justify-between bg-slate-50 border border-slate-300 rounded-lg p-2 gap-2">
                <span class="text-sm font-bold text-slate-700 flex-1">${opt}</span>
                <div class="flex gap-1">
                    <button class="lr-btn w-9 h-9 rounded-md border-2 border-slate-300 bg-white font-black text-slate-600 hover:bg-slate-100 text-xs" data-f="${opt}" data-s="L">L</button>
                    <button class="lr-btn w-9 h-9 rounded-md border-2 border-slate-300 bg-white font-black text-slate-600 hover:bg-slate-100 text-xs" data-f="${opt}" data-s="R">R</button>
                    <button class="lr-btn w-9 h-9 rounded-md border-2 border-slate-300 bg-white font-black text-slate-600 hover:bg-slate-100 text-[10px]" data-f="${opt}" data-s="Both">B/L</button>
                    <button class="lr-btn w-9 h-9 rounded-md border-2 border-slate-300 bg-white font-black text-slate-600 hover:bg-slate-100 text-[10px]" data-f="${opt}" data-s="None">None</button>
                </div>
            </div>`;
    });

    const circBodyContainer = getEl('circ_body_findings');
    BODY_REGION_OPTS.forEach(opt => {
        circBodyContainer.innerHTML += `
            <div class="flex items-center justify-between bg-slate-50 border border-slate-300 rounded-lg p-2 gap-2">
                <span class="text-sm font-bold text-slate-700 flex-1">${opt}</span>
                <div class="flex gap-1">
                    <button class="lr-btn w-9 h-9 rounded-md border-2 border-slate-300 bg-white font-black text-slate-600 hover:bg-slate-100 text-xs" data-f="${opt}" data-s="L">L</button>
                    <button class="lr-btn w-9 h-9 rounded-md border-2 border-slate-300 bg-white font-black text-slate-600 hover:bg-slate-100 text-xs" data-f="${opt}" data-s="R">R</button>
                    <button class="lr-btn w-9 h-9 rounded-md border-2 border-slate-300 bg-white font-black text-slate-600 hover:bg-slate-100 text-[10px]" data-f="${opt}" data-s="Both">B/L</button>
                    <button class="lr-btn w-9 h-9 rounded-md border-2 border-slate-300 bg-white font-black text-slate-600 hover:bg-slate-100 text-[10px]" data-f="${opt}" data-s="None">None</button>
                </div>
            </div>`;
    });

    const secContainer = getEl('secondary_container');
    SS_AREAS.forEach(area => {
        const div = document.createElement('div');
        div.className = "mb-4 pb-4 border-b border-slate-300 last:border-0";
        let tagsHtml = `<div class="flex flex-wrap gap-2 mb-2">`;
        area.tags.forEach(tag => {
            tagsHtml += `<label class="cursor-pointer relative"><input type="checkbox" class="tag-checkbox" data-area="${area.id}" value="${tag}"><span class="px-2 py-1 text-xs border-2 border-slate-300 rounded hover:bg-slate-50 transition select-none font-bold text-slate-600">${tag}</span></label>`;
        });
        tagsHtml += `</div>`;
        
        div.innerHTML = `<div class="flex items-center justify-between mb-1"><label class="block text-xs font-black text-slate-600 uppercase">${area.label}</label><button type="button" class="ss-normal-btn" data-area="${area.id}" data-label="${area.label}" title="${area.normal}">Normal</button></div>${tagsHtml}<textarea id="ss_${area.id}" rows="1" class="w-full px-3 py-2 border border-slate-400 rounded text-sm font-medium overflow-hidden" style="resize:none;" placeholder="Additional details for ${area.label}..."></textarea>`;
        secContainer.appendChild(div);
        // Auto-expand textarea as user types
        const ssTextarea = getEl(`ss_${area.id}`);
        if(ssTextarea) ssTextarea.addEventListener('input', function() { this.style.height = 'auto'; this.style.height = this.scrollHeight + 'px'; });
        if(!patientData.secondary[area.id]) patientData.secondary[area.id] = { tags: [], text: '', normal: false };
    });

    const powerOpts = ['5/5', '4/5', '3/5', '2/5', '1/5', '0/5'];
    const sensOpts = ['Intact', 'Reduced', 'Absent', 'Paraesthesia'];
    document.querySelectorAll('.neuro-select').forEach(sel => {
        const isPower = sel.id.includes('neuro_p');
        const opts = isPower ? powerOpts : sensOpts;
        sel.add(new Option(isPower ? 'Power: not assessed' : 'Sensation: not assessed', ''));
        opts.forEach(o => sel.add(new Option(isPower ? `Power ${o}` : o, o)));
        sel.value = '';
        sel.addEventListener('change', e => {
           patientData.neuroExam[sel.id.replace('neuro_', '')] = e.target.value;
           updateNotes();
        });
    });
    const gcsValue = v => v === 'NT' ? 'NT' : parseInt(v); // NT = not testable (e.g. intubated, eyes swollen shut)
    document.querySelectorAll('input[name="disability_gcsE"]').forEach(r => r.addEventListener('change', e => { patientData.disability.gcsE = gcsValue(e.target.value); updateNotes(); }));
    document.querySelectorAll('input[name="disability_gcsV"]').forEach(r => r.addEventListener('change', e => { patientData.disability.gcsV = gcsValue(e.target.value); updateNotes(); }));
    document.querySelectorAll('input[name="disability_gcsM"]').forEach(r => r.addEventListener('change', e => { patientData.disability.gcsM = gcsValue(e.target.value); updateNotes(); }));

    // --- QUICK-PHRASE CHIPS (Airway/Breathing/Exposure Treatment Given free text) ---
    function initPhraseButtons(containerId, inputId) {
        const container = getEl(containerId);
        const input = getEl(inputId);
        if(!container || !input) return;
        container.querySelectorAll('.phrase-btn').forEach(btn => btn.addEventListener('click', () => {
            const phrase = btn.dataset.phrase;
            if(phrase === 'None') {
                input.value = 'None';
            } else {
                const current = input.value.trim();
                const parts = current.split(',').map(s => s.trim()).filter(s => s && s !== 'None');
                if(!parts.includes(phrase)) parts.push(phrase);
                input.value = parts.join(', ');
            }
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }));
    }

    // --- QUICK-TAP PRESETS (Pupils) ---
    // A size replaces a size and a reaction replaces a reaction, so "5mm" then "Fixed" keeps both.
    // Anything else in the box (typed text, "Equal & reactive") is replaced.
    function initPresetButtons(containerId, inputId) {
        const container = getEl(containerId);
        const input = getEl(inputId);
        if(!container || !input) return;
        container.querySelectorAll('.preset-btn').forEach(btn => btn.addEventListener('click', () => {
            const isSize = v => /^\d+mm$/.test(v), presets = [...container.querySelectorAll('.preset-btn')].map(b => b.dataset.val);
            const kept = input.value.split(',').map(v => v.trim()).filter(v => presets.includes(v) && isSize(v) !== isSize(btn.dataset.val));
            input.value = [...kept, btn.dataset.val].sort((a, b) => isSize(b) - isSize(a)).join(', ');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }));
    }
    initPresetButtons('pupil_left_presets', 'disability_pupil_left');
    initPresetButtons('pupil_right_presets', 'disability_pupil_right');

    function updateDeptClock() {
        const el = getEl('dept-clock-value');
        if(!el) return;
        if(!patientData.arrival.time) { el.textContent = '--:--'; return; }
        let mins = minutesBetween(patientData.arrival.time, getTime());
        if(mins === null) { el.textContent = '--:--'; return; }
        if(mins < 0) mins += 1440;
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        el.textContent = h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
    }
    // The TXA time limit passes without anyone touching the form, so it is re-checked with the clock and on returning to the page
    const onClockTick = () => { updateDeptClock(); updateTxaNotice(); };
    setInterval(onClockTick, 15000);
    document.addEventListener('visibilitychange', () => { if(!document.hidden) onClockTick(); });

    // Shows how the latest observation has moved from the primary survey, with its value so the direction is plain
    function setTrendArrow(elId, primaryVal, latestVal) {
        const el = getEl(elId);
        if(!el) return;
        const was = parseFloat(primaryVal), now = parseFloat(latestVal);
        if(isNaN(was) || isNaN(now)) { el.textContent = ''; el.title = ''; el.style.color = ''; return; }
        const [arrow, colour] = now > was ? ['↑', '#0369a1'] : now < was ? ['↓', '#b45309'] : ['→', '#64748b'];
        el.textContent = `${arrow} now ${now}`;
        el.title = `Latest observation ${now}, primary survey ${was}`;
        el.style.color = colour;
    }

    function updateTrendArrows() {
        const p = patientData;
        // GCS total display always updates, regardless of obs history
        const gcsTotalEl = getEl('gcs_total');
        const gcsTot = gcsTotal(p.disability);
        if(gcsTotalEl) {
            gcsTotalEl.textContent = gcsTot === null ? '—' : gcsTot;
            gcsTotalEl.style.color = gcsTot === null ? '#94a3b8' : (gcsTot <= 8 ? '#b91c1c' : (gcsTot <= 13 ? '#b45309' : '#1e293b'));
        }
        // Copied rows are not new measurements until they have been checked
        const lastObs = p.obs.filter(o => !o.copiedFrom).pop();
        if(!lastObs) {
            ['hr_trend', 'bp_trend', 'rr_trend', 'sats_trend', 'temp_trend', 'gcs_trend'].forEach(id => { const el = getEl(id); if(el) { el.textContent = ''; el.title = ''; } });
            return;
        }
        setTrendArrow('hr_trend', p.circulation.hr, lastObs.hr);
        setTrendArrow('rr_trend', p.breathing.rr, lastObs.rr);
        setTrendArrow('sats_trend', p.breathing.sats, lastObs.spo2);
        setTrendArrow('temp_trend', p.exposure.temp, lastObs.temp);
        setTrendArrow('gcs_trend', gcsTot === null ? '' : gcsTot, lastObs.gcs);
        setTrendArrow('bp_trend', parseBp(p.circulation.bp).sys, parseBp(lastObs.bp).sys);
    }

    // GCS total, or null unless all three components have been assessed
    function gcsTotal(d) {
        const parts = [d.gcsE, d.gcsV, d.gcsM].map(v => parseInt(v));
        return parts.some(isNaN) ? null : parts[0] + parts[1] + parts[2];
    }
    // On-screen alerts beside the vital signs, always derived from the current record
    function updateAlerts() {
        const p = patientData;
        const RED = '#b91c1c', AMBER = '#b45309';
        const child = isUnder16();
        const show = (id, hit) => {
            const el = getEl(id);
            el.classList.toggle('hidden', !hit);
            el.textContent = hit ? hit[0] : '';
            if(hit) el.style.color = hit[1];
        };
        const hr = parseFloat(p.circulation.hr), { sys, valid: bpValid } = parseBp(p.circulation.bp);
        const rr = parseFloat(p.breathing.rr), sats = parseFloat(p.breathing.sats);
        const temp = parseFloat(p.exposure.temp), glucose = parseFloat(p.disability.glucose);
        // A comparison with NaN is false, so an empty field never raises an alert
        show('hr_alert', child ? null : hr < 40 ? ['⚠️ Bradycardia', RED] : hr > 150 ? ['⚠️ Tachycardia', RED] : hr > 100 ? ['↑ Tachycardia', AMBER] : null);
        show('bp_alert', !bpValid ? ['Check BP: enter as 120/80', AMBER] : child ? null : sys < 90 ? ['⚠️ Hypotension', RED] : sys > 200 ? ['⚠️ Hypertension', RED] : null);
        show('rr_alert', child ? null : rr < 8 ? ['⚠️ Severe Bradypnoea', RED] : rr <= 11 ? ['↓ Bradypnoea', AMBER] : rr > 24 ? ['⚠️ Severe Tachypnoea', RED] : rr >= 21 ? ['↑ Tachypnoea', AMBER] : null);
        show('sats_alert', sats < 0 || sats > 100 ? ['Check sats: must be 0 to 100%', AMBER] : sats < 90 ? ['⚠️ Severe Hypoxia', RED] : sats <= 93 ? ['↓ Hypoxia', AMBER] : null);
        show('temp_alert', temp < 35 ? ['⚠️ Hypothermia', RED] : temp < 36 ? ['↓ Below 36°C', AMBER] : temp >= 39 ? ['⚠️ High Fever', RED] : temp >= 38 ? ['↑ Fever', AMBER] : null);
        show('glucose_alert', glucose < 4.0 ? ['⚠️ Hypoglycaemia', RED] : null);
        document.querySelectorAll('.child-notice').forEach(el => el.classList.toggle('hidden', !child));
    }

    // Two things to know before giving tranexamic acid: it may have been given already, and it may be too late
    function updateTxaNotice() {
        const p = patientData;
        const msgs = [];
        const ph = p.atmist.phDrugs.find(d => d.name === 'TXA');
        const structured = txaDosed(p.atmist.txaBolusDose) || !!p.atmist.txaBolusTime;
        const infusion = p.atmist.txaInfusion === true || !!p.atmist.txaInfusionTime;
        if(structured) msgs.push(`TXA already recorded pre-hospital${p.atmist.txaBolusTime ? ` @ ${p.atmist.txaBolusTime}` : ' (time not recorded)'}. Check the dose given before giving more.`);
        else if(ph) msgs.push(`TXA already recorded pre-hospital${ph.time ? ` @ ${ph.time}` : ' (time not recorded)'}. Check the dose given before giving more.`);
        if(infusion) msgs.push(`TXA infusion already recorded pre-hospital${p.atmist.txaInfusionTime ? ` @ ${p.atmist.txaInfusionTime}` : ' (time not recorded)'}. Check the dose given before giving more.`);
        const edGiven = txaDosed(p.circulation.txa) || !!p.circulation.txaTime;
        const since = minutesSince(p.atmist.time);
        if(!ph && !structured && !infusion && !edGiven && since && since.mins > 180) msgs.push(`${since.unsure
            ? `The recorded time of incident (${p.atmist.time}) is later than the time now, so check it. If it was yesterday, it was more than 3 hours ago.`
            : `More than 3 hours since the recorded time of incident (${p.atmist.time}).`} NICE NG39: do not give TXA after 3 hours unless there is evidence of hyperfibrinolysis.`);
        const el = getEl('txa_notice');
        el.textContent = msgs.join(' ');
        el.classList.toggle('hidden', !msgs.length);
    }

    // --- NOTE GENERATION (RICH TEXT) ---
    function updateNotes() {
        dropContradictedNormals();
        const p = escapedCopy(patientData);
        updateConsultantPresenceStr();
        refreshNews2Cells();
        updateAlerts();
        updateTxaNotice();
        updateDeptClock();
        updateTrendArrows();

        let calcHtml = "";
        const calcDisplay = getEl('calc_results');
        let calcShown = false;
        const hr = parseInt(p.circulation.hr);
        const { sys, dia } = parseBp(patientData.circulation.bp);
        if(sys > 0) {
            const plain = [], shown = [];
            if(!isNaN(dia)) {
                const map = Math.round((sys + (2*dia))/3);
                plain.push(`MAP ${map}`); shown.push(`MAP: ${map} mmHg`);
            }
            if(!isNaN(hr)) {
                const ratio = hr/sys, si = ratio.toFixed(2); // rounded for display only
                // The colour thresholds are for adults
                const siColour = isUnder16() ? '' : ratio >= 1.0 ? 'color:#dc2626;font-weight:bold;' : ratio >= 0.7 ? 'color:#b45309;font-weight:bold;' : '';
                plain.push(`SI: ${si}`); shown.push(`<span style="${siColour}">SI: ${si}</span>`);
            }
            if(shown.length) {
                calcHtml = ` (${plain.join(' | ')})`;
                calcDisplay.innerHTML = shown.join(' | ');
                calcDisplay.classList.remove('hidden');
                calcShown = true;
            }
        }
        if(!calcShown) { calcDisplay.innerHTML = ''; calcDisplay.classList.add('hidden'); }

        // --- PRIMARY SURVEY HTML ---
        const noteTime = getTime();
        const orNR = (v, suffix = '') => (v !== '' && v !== null && v !== undefined) ? `${v}${suffix}` : NR;
        const gasLine = (v) => [['pH','ph',''],['pCO2','pco2',' kPa'],['pO2','po2',' kPa'],['HCO3','hco3',' mmol/L'],['BE','be',' mmol/L'],['Lac','lac',' mmol/L'],['Ca','ca',' mmol/L']]
            .filter(([, k]) => v[k] !== '' && v[k] !== undefined).map(([l, k, unit]) => `${l} ${v[k]}${unit}`).join(' | ');
        // L/R/Both = positive, None = explicitly negative, absent = not assessed
        const findingsHtml = (findings, opts, label) => {
            const positive = findings.filter(f => f.s !== 'None'), negative = findings.filter(f => f.s === 'None');
            const unassessed = opts.filter(o => !findings.some(f => f.f === o));
            if(unassessed.length === opts.length) return `   ${label}: ${NA}.<br>`;
            let out = '';
            if(positive.length) out += `   <b style="font-weight: bold;">${label}:</b> ${positive.map(f => `${f.f} (${f.s})`).join(', ')}.<br>`;
            if(negative.length) out += `   <em>${label} — Negative:</em> No ${negative.map(f => f.f.toLowerCase()).join(', ')}.<br>`;
            if(unassessed.length) out += `   <em>${label} — Not assessed:</em> ${unassessed.join(', ').toLowerCase()}.<br>`;
            return out;
        };
        let h = `<b style="font-weight: bold;">Major Trauma Assessment</b> <span style="font-size:0.85em;color:#64748b;">(Note generated: ${noteTime})</span><br>`;
        const tb = p.topbar;
        let tbParts = [];
        if(tb.codeRed) tbParts.push(`Code RED: ${tb.codeRed}`);
        if(tb.merit) tbParts.push(`MERIT: ${tb.merit}`);
        if(tb.ctc) tbParts.push(`CTC: ${tb.ctc}`);
        if(tb.edConsultant) tbParts.push(`ED Consultant: ${tb.edConsultant}`);
        if(tb.mtsFellow) tbParts.push(`MTS Fellow: ${tb.mtsFellow}`);
        if(tb.teamLeader) tbParts.push(`Team Leader: ${tb.teamLeader}`);
        if(tbParts.length) h += `${tbParts.join(' | ')}<br>`;
        const zpsDone = [];
        if(p.zero.self) zpsDone.push('Self check');
        if(p.zero.leader) zpsDone.push('Leader identified');
        if(p.zero.roles) zpsDone.push('Roles allocated');
        if(p.zero.brief) zpsDone.push('Briefing complete');
        if(p.zero.env) zpsDone.push('Environment ready');
        if(p.zero.ppe) zpsDone.push('PPE donned');
        if(zpsDone.length > 0) h += `Zero Point Survey: ${zpsDone.join(', ')}.<br>`;
        if(p.zero.notes) h += `Pre-arrival notes: ${p.zero.notes}<br>`;
        if(p.arrival.time) h += `Patient Arrival Time: <b style="font-weight: bold;">${p.arrival.time}</b><br>`;
        
        let specs = p.arrival.specialties.map(s => `${s.name} (@ ${s.time}${s.consultantName ? `, ${s.consultantName}` : ''})`);
        if(specs.length) h += `Specialties Present: ${specs.join(', ')}<br>`;

        if(p.arrival.consultantTime) {
            const mins = minutesBetween(p.arrival.time, p.arrival.consultantTime);
            const label = mins === null ? '' : (mins === 0 ? '0 min after arrival' : `${mins > 0 ? '+' : ''}${mins} min after arrival`);
            h += `Consultant present: ${label} (@ ${p.arrival.consultantTime})<br>`;
        }
        
        h += `<br><b style="font-weight: bold;">ATMIST</b><br>`;
        if (p.atmist.paramedicHandover) h += `Handover / History: ${p.atmist.paramedicHandover}<br>`;
        h += `Age: ${p.atmist.age ? `${p.atmist.age} years${p.atmist.ageEst ? ' (Est)' : ''}` : NR} | Time of Incident: ${orNR(p.atmist.time)}<br>`;
        h += `Mechanism: ${orNR(p.atmist.mech)}<br>Injuries Suspected: ${orNR(p.atmist.inj)}<br>Signs: ${orNR(p.atmist.signs)}<br>`;
        
        let phInterventions = [...p.atmist.phTreatments];
        if(p.atmist.phTreatmentsFree) phInterventions.push(p.atmist.phTreatmentsFree);
        if(phInterventions.length > 0) h += `Pre-Hosp Interventions: ${phInterventions.join(', ')}<br>`;

        let phDrugsList = p.atmist.phDrugs.map(d => `${d.name}${d.time ? ` (@ ${d.time})` : ''}`);
        if(p.atmist.phDrugsFree) phDrugsList.push(p.atmist.phDrugsFree);
        if(phDrugsList.length > 0) h += `Pre-Hosp Medications: ${phDrugsList.join(', ')}<br>`;

        if(p.atmist.safeguarding !== 'No Concern') h += `<b style="font-weight: bold;">⚠️ ${p.atmist.safeguarding}</b><br>`;
        if(p.atmist.pregnancy !== 'Not Applicable') h += `Pregnancy Status: ${p.atmist.pregnancy}<br>`;

        const as = p.atmist.atScene;
        let atSceneParts = [];
        if(as.entrapment) atSceneParts.push(`Entrapment: ${as.entrapment}${as.entrapmentTime ? ` (@ ${as.entrapmentTime})` : ''}`);
        if(as.extrication) atSceneParts.push(`Extrication: ${as.extrication}${as.extricationTime ? ` (@ ${as.extricationTime})` : ''}`);
        if(atSceneParts.length) h += `At Scene: ${atSceneParts.join(', ')}<br>`;

        if(txaDosed(p.atmist.txaBolusDose) || p.atmist.txaBolusTime) h += `TXA Bolus (Pre-Hosp): ${txaDosed(p.atmist.txaBolusDose) ? p.atmist.txaBolusDose : 'dose not recorded'}${p.atmist.txaBolusTime ? ` (@ ${p.atmist.txaBolusTime})` : ''}<br>`;
        if(p.atmist.txaInfusion || p.atmist.txaInfusionTime) h += `TXA Infusion (Pre-Hosp): ${p.atmist.txaInfusion ? 'Yes' : UNCONFIRMED}${p.atmist.txaInfusionTime ? ` (@ ${p.atmist.txaInfusionTime})` : ''}<br>`;

        if(p.prehosp.notes) h+= `Pre-Hospital Notes: ${p.prehosp.notes}<br>`;
        const hx = p.prehosp.history;
        const allergyStyle = (hx.a && !/^\s*(nkda|nil|none|no known.*)\s*$/i.test(hx.a)) ? 'color:#dc2626;font-weight:bold;' : '';
        h += `AMPLE: <span style="${allergyStyle}">A: ${orNR(hx.a)}</span> | M: ${orNR(hx.m)} | P: ${orNR(hx.p)} | L: ${orNR(hx.l)} | E: ${orNR(hx.e)}<br>`;

        h += `<br><b style="font-weight: bold;">PRIMARY SURVEY</b><br>`;
        
        h += `<b style="font-weight: bold;">Airway:</b> ${p.airway.status || NA}`;
        const realAdjuncts = p.airway.adjuncts.filter(a => a !== 'None');
        if(p.airway.status === 'Patent' && realAdjuncts.length > 0) h += " (Maintained with adjuncts)";
        h += ". ";
        if(realAdjuncts.length) h += `Adjuncts: ${realAdjuncts.join(', ')}. `;
        else if(p.airway.adjuncts.includes('None')) h += `No adjuncts. `;
        if (p.airway.rsi) {
            const r = p.airway.rsiData;
            const rsiParts = [r.size && `Size ${r.size}`, r.length && `Length ${r.length}cm`, r.grade && `Grade ${r.grade}`, r.etco2 && `ETCO2 ${r.etco2}`].filter(Boolean);
            h += `<b style="font-weight: bold;">Pre-Hosp RSI:</b> ${rsiParts.length ? rsiParts.join(', ') : 'details not recorded'}.${r.drugs ? ` Drugs: ${r.drugs}.` : ''}${r.preGcs ? ` Pre-RSI GCS: ${r.preGcs}.` : ''}${r.time ? ` (@ ${r.time})` : ''} `;
        }
        if(p.airway.phIntubation) h += `<b style="font-weight: bold;">Pre-Hosp Intubation (no RSI):</b> Yes.${p.airway.phIntubationGcs ? ` Pre-Intubation GCS: ${p.airway.phIntubationGcs}.` : ''} `;
        if(p.airway.collar || p.airway.blocks) h += `C-Spine: ${p.airway.collar?'Collar ':''}${p.airway.blocks?'Blocks':''}. `;
        if(p.airway.traumaMat) h += `Immobilised in trauma mat (ED). `;
        if(p.airway.notes) h += ` ${p.airway.notes}`;
        h += "<br>";
        let airwayTx = p.airway.treatmentGiven.map(t => `${t.name}${t.time ? ` (@ ${t.time})` : ''}`);
        if(p.airway.treatmentGivenFree) airwayTx.push(p.airway.treatmentGivenFree);
        if(airwayTx.length) h += `   <b style="font-weight: bold;">Treatment Given:</b> ${airwayTx.join(', ')}.<br>`;
        
        const o2 = p.breathing.o2 === 'Air' ? 'Air' : p.breathing.o2 === 'O2' ? `Oxygen${p.breathing.fio2 ? ' ' + p.breathing.fio2 : ''}` : 'O2 status not recorded';
        h += `<b style="font-weight: bold;">Breathing:</b> RR ${orNR(p.breathing.rr)} | Sats ${orNR(p.breathing.sats, '%')} (${o2}).<br>`;
        h += findingsHtml(p.breathing.findings, BREATHING_OPTS, 'Chest Findings');
        if(p.breathing.notes) h += `   ${p.breathing.notes}<br>`;
        let breathingTx = p.breathing.treatmentGiven.map(t => `${t.name}${t.time ? ` (@ ${t.time})` : ''}`);
        if(p.breathing.treatmentGivenFree) breathingTx.push(p.breathing.treatmentGivenFree);
        if(breathingTx.length) h += `   <b style="font-weight: bold;">Treatment Given:</b> ${breathingTx.join(', ')}.<br>`;
        
        h += `<b style="font-weight: bold;">Circulation:</b> HR ${orNR(p.circulation.hr)} | BP ${orNR(p.circulation.bp)}${calcHtml} | CRT ${orNR(p.circulation.crt, 's')}.<br>`;
        if(txaDosed(p.circulation.txa) || p.circulation.txaTime) h += `   <b style="font-weight: bold;">TXA Given:</b> ${txaDosed(p.circulation.txa) ? p.circulation.txa : 'dose not recorded'} ${p.circulation.txaTime ? `(@ ${p.circulation.txaTime}${elapsedStr(p.arrival.time, p.circulation.txaTime)})` : ''}.<br>`;
        
        let validLines = p.circulation.lines.filter(l => l.type || l.location || l.locationDetail || l.size).map(l => {
            const siteDetail = l.locationDetail ? `${l.location ? l.location + ' - ' : ''}${l.locationDetail}` : (l.location || '');
            return `${l.type || 'Line (type not recorded)'}${l.size ? ' ' + l.size : ''}${siteDetail ? ` (${siteDetail})` : ''}`;
        });
        if(validLines.length) h += `   Access: ${validLines.join(', ')}.<br>`;
        
        h += findingsHtml(p.circulation.bodyFindings, BODY_REGION_OPTS, 'Injury/Bleeding Screen');

        let interventions = [];
        if(p.circulation.binder) interventions.push(`Pelvic Binder ${p.circulation.binderTime ? `(@ ${p.circulation.binderTime}${elapsedStr(p.arrival.time, p.circulation.binderTime)})` : ''}`);
        if(p.circulation.ktd) interventions.push(`KTD Splint ${p.circulation.ktdTime ? `(@ ${p.circulation.ktdTime}${elapsedStr(p.arrival.time, p.circulation.ktdTime)})` : ''}`);
        if(p.circulation.tourniquet) interventions.push(`Tourniquet ${p.circulation.tourniquetTime ? `(@ ${p.circulation.tourniquetTime}${elapsedStr(p.arrival.time, p.circulation.tourniquetTime)})` : ''}`);
        if(interventions.length) h += `   <b style="font-weight: bold;">Interventions:</b> ${interventions.join(', ')}.<br>`;
        if(p.circulation.notes) h += `   ${p.circulation.notes}<br>`;
        let circTx = p.circulation.treatmentGiven.map(t => `${t.name}${t.time ? ` (@ ${t.time})` : ''}`);
        if(p.circulation.treatmentGivenFree) circTx.push(p.circulation.treatmentGivenFree);
        if(circTx.length) h += `   <b style="font-weight: bold;">Treatment Given:</b> ${circTx.join(', ')}.<br>`;

        if(p.mhp.activated) h += `   <b style="font-weight: bold;">⚠️ MHP ACTIVATED</b> (${p.mhp.time || 'Time Not Set'}${elapsedStr(p.arrival.time, p.mhp.time)})<br>`;
        // Outside the MHP check on purpose: unticking ACTIVATED must not drop units already recorded
        if(p.mhp.crystalloid) h += `   Crystalloid: ${p.mhp.crystalloid}ml.<br>`;
        const bpParts = [];
        Object.keys(BLOOD_LABELS).forEach(k => {
            const arr = p.mhp.units[k] || [];
            if(arr.length) bpParts.push(`${BLOOD_LABELS[k]} x${arr.length} (@ ${arr.map(u=>u.time).join(', ')})`);
        });
        if(bpParts.length) h += `   <b style="font-weight: bold;">Blood Products:</b> ${bpParts.join(', ')}.<br>`;

        const d = p.disability;
        const gcsTot = gcsTotal(d);
        const gcsParts = [d.gcsE, d.gcsV, d.gcsM];
        const gcsText = `E${d.gcsE || '-'} V${d.gcsV || '-'} M${d.gcsM || '-'}`;
        const gcsStr = gcsTot !== null ? `${gcsTot} (${gcsText})`
            : gcsParts.every(v => v) ? `${gcsText} (NT = not testable, so no total)`
            : gcsParts.some(v => v) ? `incomplete (${gcsText})` : NA;
        h += `<b style="font-weight: bold;">Disability:</b> AVPU ${d.avpu || NA} | GCS ${gcsStr}.<br>`;
        const glucoseVal = parseFloat(p.disability.glucose);
        const glucoseStr = p.disability.glucose ? `${p.disability.glucose} mmol/L${(!isNaN(glucoseVal) && glucoseVal < 4.0) ? ' <b style="color:#dc2626">⚠️ HYPOGLYCAEMIA</b>' : ''}` : 'Not recorded';
        h += `   Pupils: L ${p.disability.pupilL || NA} | R ${p.disability.pupilR || NA}. Blood Glucose: ${glucoseStr}.<br>`;
        if(p.disability.ma4l) h += `   Gross Motor: Moving all 4 limbs.<br>`;
        if(p.disability.headInjury) h += `   <b style="font-weight: bold;">⚠️ Head Injury Suspected</b><br>`;
        let disTx = p.disability.treatmentGiven.map(t => `${t.name}${t.time ? ` (@ ${t.time})` : ''}`);
        if(p.disability.treatmentGivenFree) disTx.push(p.disability.treatmentGivenFree);
        if(disTx.length) h += `   <b style="font-weight: bold;">Treatment Given:</b> ${disTx.join(', ')}.<br>`;
        
        h += `<b style="font-weight: bold;">Exposure:</b> Temp ${orNR(p.exposure.temp, '°C')}. ${p.exposure.notes || `Examination: ${NA}.`}<br>`;
        let exposureTx = p.exposure.treatmentGiven.map(t => `${t.name}${t.time ? ` (@ ${t.time})` : ''}`);
        if(p.exposure.treatmentGivenFree) exposureTx.push(p.exposure.treatmentGivenFree);
        if(exposureTx.length) h += `   <b style="font-weight: bold;">Treatment Given:</b> ${exposureTx.join(', ')}.<br>`;
        
        if (p.obs.length > 0) {
            h += `<br><b style="font-weight: bold;">Serial Observations:</b><br>`;
            if(news2Exclusion()) h += `NEWS2 not calculated (${news2Exclusion()}).<br>`;
            p.obs.forEach(o => {
                let obsLine = `[${o.time || '-'}] HR ${o.hr || '-'} | BP ${o.bp || '-'} | RR ${o.rr || '-'} | SpO2 ${o.spo2 ? o.spo2 + '%' : '-'} (${o.onO2 === true ? 'O2' : o.onO2 === false ? 'Air' : 'O2 status not recorded'}) | Temp ${o.temp ? o.temp + '\u00b0C' : '-'} | GCS ${o.gcs || '-'}`;
                if(o.pupils) obsLine += ` | Pupils ${o.pupils}`;
                const news = news2Exclusion() ? null : calcNews2(o);
                if(news && news.invalid) obsLine += ` | <b style="font-weight:bold;">NEWS2 not calculated (check ${news.invalid.join(', ')})</b>`;
                else if(news) obsLine += ` | <b style="font-weight:bold;">NEWS2: ${news.total}${news.partial ? ' (partial)' : ''} - ${news.band}</b>`;
                if(o.copiedFrom) obsLine += ` | <b style="font-weight:bold;">Copied from ${o.copiedFrom}, not confirmed as re-measured</b>`;
                h += obsLine + `<br>`;
            });
        }

        const v = p.investigations.vbg;
        h += `<br><b style="font-weight: bold;">Investigations & Plan:</b><br>`;
        const gas1 = gasLine(v);
        if(gas1) h += `${p.investigations.gasType}: ${gas1}${p.investigations.gasType === 'ABG' && v.abgFio2 ? ` (FiO2: ${v.abgFio2}%)` : ''}<br>`;

        let efastTxt = [];
        if(p.investigations.efast.ruq) efastTxt.push(`RUQ ${p.investigations.efast.ruq}`);
        if(p.investigations.efast.luq) efastTxt.push(`LUQ ${p.investigations.efast.luq}`);
        if(p.investigations.efast.pelvis) efastTxt.push(`Pelvis ${p.investigations.efast.pelvis}`);
        if(p.investigations.efast.lung) efastTxt.push(`Lung ${p.investigations.efast.lung}`);
        if(p.investigations.efast.pericardial) efastTxt.push(`Pericardial ${p.investigations.efast.pericardial}`);
        if(efastTxt.length > 0) h += `eFAST: ${efastTxt.join(', ')}.<br>`;
        if(p.investigations.efastCompleted) h += `eFAST Proforma Completed: Yes${p.investigations.efastTime ? ` (@ ${p.investigations.efastTime})` : ''}<br>`;

        if(p.ecg.done || p.ecg.findings) h += `<b style="font-weight: bold;">ECG:</b> ${p.ecg.time ? `Done @ ${p.ecg.time}${elapsedStr(p.arrival.time, p.ecg.time)}. ` : (p.ecg.done ? 'Done. ' : '')}${p.ecg.findings || ''}<br>`;

        const inv = p.investigations;
        if(inv.rotem) h += `ROTEM: Yes${inv.rotemTime ? ` (@ ${inv.rotemTime})` : ''}.${inv.rotemResults ? ` Results: ${inv.rotemResults}` : ''}<br>`;
        else if(inv.rotemResults) h += `ROTEM: ${UNCONFIRMED}. Results: ${inv.rotemResults}<br>`;
        if(inv.ctTrauma) h += `CT Trauma: Yes${inv.ctTraumaTime ? ` (@ ${inv.ctTraumaTime})` : ''}<br>`;
        if(inv.ctHotReport) h += `<b style="font-weight: bold;">CT Hot Report:</b> Yes${inv.ctHotReportTime ? ` (@ ${inv.ctHotReportTime})` : ''}.${inv.ctHotReportFindings ? ` Salient findings: ${inv.ctHotReportFindings}` : ''}<br>`;
        else if(inv.ctHotReportFindings) h += `<b style="font-weight: bold;">CT Hot Report:</b> ${UNCONFIRMED}. Salient findings: ${inv.ctHotReportFindings}<br>`;
        if(inv.edIntubation) h += `ED Intubation: Yes${inv.edIntubationTime ? ` (@ ${inv.edIntubationTime})` : ''}<br>`;
        if(inv.chestDrain) h += `Chest Drain: Yes${inv.chestDrainSide ? ` (${inv.chestDrainSide})` : ''}${inv.chestDrainTime ? ` (@ ${inv.chestDrainTime})` : ''}<br>`;
        if(inv.otherImaging) h += `Other Imaging: ${inv.otherImaging}<br>`;
        if(inv.treatmentFluids) h += `Treatment — Fluids/Medications: ${inv.treatmentFluids}<br>`;
        if(inv.treatmentSplintage) h += `Treatment — Splintage/Other: ${inv.treatmentSplintage}<br>`;

        if(p.investigations.imaging) h += `<b style="font-weight: bold;">Plan/Imaging:</b> ${p.investigations.imaging}<br>`;
        
        if (p.checkpoints.primary.name || p.checkpoints.primary.agreed || p.checkpoints.primary.time) {
            h += `<br><b style="font-weight: bold;">Consultant/Reg Review (Primary):</b> Discussed with ${orNR(p.checkpoints.primary.name)}. Plan Agreed: ${orNR(p.checkpoints.primary.agreed)}. Signed: ${orNR(p.checkpoints.primary.time)}${elapsedStr(p.arrival.time, p.checkpoints.primary.time)}<br>`;
        }
        if(!patientData._manualEdits.initial) getEl('initialNoteOutput').innerHTML = h;

        // --- SECONDARY SURVEY HTML ---
        let s = `<b style="font-weight: bold;">Secondary Survey</b> <span style="font-size:0.85em;color:#64748b;">(Note generated: ${noteTime})</span><br>`;
        s += `<br>`;
        const vSec = p.investigations.vbgSec;
        const gas2 = gasLine(vSec);
        if(gas2) s += `<b style="font-weight: bold;">Repeat ${p.investigations.secGasType}:</b> ${gas2}<br><br>`;

        if(p.secondary.visualAcuity.left || p.secondary.visualAcuity.right) {
            s += `<b style="font-weight: bold;">Visual Acuity:</b> Left: ${p.secondary.visualAcuity.left || 'Not tested'}, Right: ${p.secondary.visualAcuity.right || 'Not tested'}.<br><br>`;
        }

        if(p.secondary.logroll.done || p.secondary.pr.done || p.secondary.logroll.findings || p.secondary.pr.findings) {
            s += `<b style="font-weight: bold;">Log Roll & Pelvic Check:</b><br>`;
            if(p.secondary.logroll.done) s += `Log roll performed. Findings: ${p.secondary.logroll.findings || 'not recorded'}.<br>`;
            else if(p.secondary.logroll.findings) s += `Log roll: ${UNCONFIRMED}. Findings: ${p.secondary.logroll.findings}.<br>`;
            if(p.secondary.pr.done) s += `PR exam performed. Findings: ${p.secondary.pr.findings || 'not recorded'}.<br>`;
            else if(p.secondary.pr.findings) s += `PR exam: ${UNCONFIRMED}. Findings: ${p.secondary.pr.findings}.<br>`;
            s += `<br>`;
        }

        SS_AREAS.forEach(area => {
            const data = p.secondary[area.id];
            if(data) {
                const hasTags = data.tags.length > 0;
                const hasText = data.text.length > 0;
                
                s += `<b style="font-weight: bold;">${area.label}:</b> `;
                
                if (hasTags) s += `${data.tags.join(', ')}. `;
                else if (data.normal) s += `${area.normal} `;
                if (hasText) s += data.text;
                if (!hasTags && !hasText && !data.normal) s += `${NA}.`;
                s += `<br>`;
            }
        });

        const ne = p.neuroExam;
        if(Object.values(ne).every(v => !v)) {
            s += `<br><b style="font-weight: bold;">Neurological Examination:</b> ${NA}.<br>`;
        } else {
            const nv = (k) => ne[k] || 'not assessed';
            s += `<br><b style="font-weight: bold;">Neurological Examination:</b><br>`;
            s += `Upper Limbs: L (Pow ${nv('pul')}, Sen ${nv('sul')}) | R (Pow ${nv('pur')}, Sen ${nv('sur')})<br>`;
            s += `Lower Limbs: L (Pow ${nv('pll')}, Sen ${nv('sll')}) | R (Pow ${nv('plr')}, Sen ${nv('slr')})<br>`;
        }

        if (p.checkpoints.secondary.name || p.checkpoints.secondary.agreed || p.checkpoints.secondary.time) {
            s += `<br><b style="font-weight: bold;">Consultant/Reg Review (Secondary):</b> Discussed with ${orNR(p.checkpoints.secondary.name)}. Plan Agreed: ${orNR(p.checkpoints.secondary.agreed)}. Signed: ${orNR(p.checkpoints.secondary.time)}${elapsedStr(p.arrival.time, p.checkpoints.secondary.time)}<br>`;
        }

        s += `<br><b style="font-weight: bold;">Definitive Care Plan</b><br>`;
        if(p.definitive.furtherImaging) s+= `Further Imaging Required: ${p.definitive.furtherImagingDetails}<br>`;
        if(p.definitive.tetanus) s+= `Tetanus immunisation up-to-date or given.<br>`;
        if(p.definitive.meds.length) s += `Time Critical Meds Prescribed: ${p.definitive.meds.join(', ')}<br>`;
        if(p.definitive.disposition) s += `Disposition: <b style="font-weight: bold;">${p.definitive.disposition}</b><br>`;
        s += `${p.definitive.plan}<br>`;
        if(p.definitive.mtsAdmission) s += `<b style="font-weight: bold;">Admission under Major Trauma Service:</b> ${p.definitive.mtsAdmission}<br>`;
        
        s += `<br><b style="font-weight: bold;">Problem List</b><br>${p.problemList.replace(/\n/g, '<br>')}`;
        if(!patientData._manualEdits.secondary) getEl('secondaryNoteOutput').innerHTML = s;
        
        saveState();
    }

    // --- COPY FUNCTION ---
    // Pre-built Unicode bold map (built once, not per-call)
    const BOLD_MAP = (() => {
        const m = {};
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((c,i) => m[c] = String.fromCodePoint(0x1D400+i));
        'abcdefghijklmnopqrstuvwxyz'.split('').forEach((c,i) => m[c] = String.fromCodePoint(0x1D41A+i));
        '0123456789'.split('').forEach((c,i) => m[c] = String.fromCodePoint(0x1D7CE+i));
        return m;
    })();

    function boldify(str) {
        return str.split('').map(c => BOLD_MAP[c] || c).join('');
    }

    // Walk the live DOM to extract plain text — the browser handles all entity
    // decoding and tag stripping automatically, with no regex fragility.
    function domToPlainBold(el) {
        let out = '';
        function walk(node, inBold) {
            if (node.nodeType === Node.TEXT_NODE) {
                out += inBold ? boldify(node.textContent) : node.textContent;
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                const tag = node.tagName;
                const nowBold = inBold || tag === 'B' || tag === 'STRONG';
                if (tag === 'BR') { out += '\n'; return; }
                // Pressing Enter in the note makes a new block, not a BR: it needs its own line here too
                const block = ['DIV', 'P', 'LI', 'UL', 'OL', 'TR', 'TABLE'].includes(tag) || /^H[1-6]$/.test(tag);
                if (block && out && !out.endsWith('\n')) out += '\n';
                node.childNodes.forEach(child => walk(child, nowBold));
                if (block && !out.endsWith('\n')) out += '\n';
            }
        }
        el.childNodes.forEach(child => walk(child, false));
        // Collapse excessive blank lines (>2 in a row)
        return out.replace(/\n{3,}/g, '\n\n').trim();
    }

    async function copyRichText(id, btn) {
        const el = getEl(id);
        const showSuccess = () => {
            const orig = btn.textContent;
            btn.textContent = '✅ Copied!';
            btn.classList.add('bg-green-600', 'hover:bg-green-700');
            btn.classList.remove('bg-blue-600', 'hover:bg-blue-700');
            setTimeout(() => {
                btn.textContent = orig;
                btn.classList.add('bg-blue-600', 'hover:bg-blue-700');
                btn.classList.remove('bg-green-600', 'hover:bg-green-700');
            }, 2000);
        };
        const plainText = domToPlainBold(el);
        try {
            const htmlBlob = new Blob([el.innerHTML], { type: 'text/html' });
            const textBlob = new Blob([plainText], { type: 'text/plain' });
            await navigator.clipboard.write([
                new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob })
            ]);
            showSuccess();
        } catch (err) {
            // Fallback 1: writeText with Unicode bold
            try {
                await navigator.clipboard.writeText(plainText);
                showSuccess();
            } catch(e2) {
                // Fallback 2: execCommand
                try {
                    const ta = document.createElement('textarea');
                    ta.value = plainText;
                    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
                    document.body.appendChild(ta);
                    ta.select();
                    const copied = document.execCommand('copy');
                    document.body.removeChild(ta);
                    if(!copied) throw new Error('copy refused');
                    showSuccess();
                } catch(e3) { alert('Copy failed — please select and copy the text manually.'); }
            }
        }
    }

    getEl('copyInitial').addEventListener('click', e => copyRichText('initialNoteOutput', e.currentTarget));
    getEl('copySecondary').addEventListener('click', e => copyRichText('secondaryNoteOutput', e.currentTarget));

    // --- LISTENERS ---
    const bind = (id, obj, key) => { const el = getEl(id); if(el) el.addEventListener('input', e => { obj[key] = e.target.value; updateNotes(); }); };
    const bindSel = (id, obj, key) => { const el = getEl(id); if(el) el.addEventListener('change', e => { obj[key] = e.target.value; updateNotes(); }); };
    const bindCheck = (id, obj, key) => { const el = getEl(id); if(el) el.addEventListener('change', e => { obj[key] = e.target.checked; updateNotes(); }); };

    bind('arrival_time', patientData.arrival, 'time');
    getEl('btn-arrival-now').addEventListener('click', () => {
        const t = getTime(), recorded = patientData.arrival.time;
        if(recorded && recorded !== t && !confirm(`Replace the recorded arrival time (${recorded}) with the time now (${t})?`)) return;
        patientData.arrival.time = t;
        getEl('arrival_time').value = t;
        showArrivalTimeBox();
        updateNotes();
    });

    const specInput = getEl('customSpecInput');
    const specBtn = getEl('btnAddSpec');
    const handleAddSpec = () => { const val = specInput.value.trim(); if(val) { addSpecialty(val, false); specInput.value = ''; }};
    specBtn.addEventListener('click', handleAddSpec);
    specInput.addEventListener('keypress', e => { if(e.key === 'Enter') handleAddSpec(); });

    document.querySelectorAll('input[name="airwayStatus"]').forEach(r => r.addEventListener('change', e => { patientData.airway.status = e.target.value; updateNotes(); }));
    document.querySelectorAll('input[name="breathing_o2"]').forEach(r => r.addEventListener('change', e => { 
        patientData.breathing.o2 = e.target.value; 
        getEl('fio2_container').classList.toggle('hidden', e.target.value === 'Air');
        if(e.target.value === 'Air') { patientData.breathing.fio2 = ''; getEl('breathing_fio2').value = ''; }
        updateNotes(); 
    }));

    document.querySelectorAll('.time-btn').forEach(btn => btn.addEventListener('click', e => {
        const type = e.target.dataset.for;
        let stamp = getTime();
        // A stray second tap must never overwrite the time something was done: offer to correct it instead
        if(e.target.classList.contains('recorded')) {
            const typed = (prompt('Time already recorded. To correct it, type the time as HH:MM.', e.target.innerText.trim()) || '').trim();
            if(!/^([01]?\d|2[0-3]):[0-5]\d$/.test(typed)) return;
            stamp = typed.padStart(5, '0');
        }
        const checkpoint = e.target.dataset.checkpoint;
        if (checkpoint) {
            const time = stamp;
            patientData.checkpoints[checkpoint].time = time;
            e.target.innerText = time;
            e.target.classList.add('recorded');
            updateNotes();
            return;
        }
        if(type === 'Binder' || type === 'KTD' || type === 'Tourniquet') {
            const prop = type.toLowerCase();
            const current = patientData.circulation[prop];
            if(!current) { patientData.circulation[prop] = true; patientData.circulation[`${prop}Time`] = stamp; } 
            else { patientData.circulation[`${prop}Time`] = stamp; }
            toggleAccessBtn(type, true);
            updateTimeBtn(type, true, patientData.circulation[`${prop}Time`]);
        } else if (e.target.id === 'btn-txa-now') {
            const t = stamp;
            patientData.circulation.txaTime = t;
            if(patientData.circulation.txa === 'None') { // a timed dose was given, so "None" no longer stands
                patientData.circulation.txa = '';
                document.querySelector('input[name="txaGiven"][value="None"]').checked = false;
            }
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (e.target.id === 'btn-ecg-now') {
            const t = stamp;
            patientData.ecg.time = t;
            patientData.ecg.done = true;
            getEl('ecg_done').checked = true;
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'Entrapment') {
            const t = stamp;
            patientData.atmist.atScene.entrapmentTime = t;
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'Extrication') {
            const t = stamp;
            patientData.atmist.atScene.extricationTime = t;
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'RSI') {
            const t = stamp;
            patientData.airway.rsiData.time = t;
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'TxaBolus') {
            const t = stamp;
            patientData.atmist.txaBolusTime = t;
            if(patientData.atmist.txaBolusDose === 'None') {
                patientData.atmist.txaBolusDose = '';
                document.querySelector('input[name="txaBolusDose"][value="None"]').checked = false;
            }
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'TxaInfusion') {
            const t = stamp;
            patientData.atmist.txaInfusionTime = t;
            patientData.atmist.txaInfusion = true;
            setCheck2Radio('txaInfusion', true);
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'EfastCompleted') {
            const t = stamp;
            patientData.investigations.efastTime = t;
            patientData.investigations.efastCompleted = true;
            setCheck2Radio('efastCompleted', true);
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'Rotem') {
            const t = stamp;
            patientData.investigations.rotemTime = t;
            patientData.investigations.rotem = true;
            setCheck2Radio('rotem', true);
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'CtTrauma') {
            const t = stamp;
            patientData.investigations.ctTraumaTime = t;
            patientData.investigations.ctTrauma = true;
            setCheck2Radio('ctTrauma', true);
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'CtHotReport') {
            const t = stamp;
            patientData.investigations.ctHotReportTime = t;
            patientData.investigations.ctHotReport = true;
            setCheck2Radio('ctHotReport', true);
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'EdIntubation') {
            const t = stamp;
            patientData.investigations.edIntubationTime = t;
            patientData.investigations.edIntubation = true;
            setCheck2Radio('edIntubation', true);
            e.target.classList.add('recorded');
            e.target.innerText = t;
        } else if (type === 'ChestDrain') {
            const t = stamp;
            patientData.investigations.chestDrainTime = t;
            patientData.investigations.chestDrain = true;
            setCheck2Radio('chestDrain', true);
            e.target.classList.add('recorded');
            e.target.innerText = t;
        }
        updateNotes();
    }));

    document.querySelectorAll('.std-btn').forEach(btn => btn.addEventListener('click', e => {
        if(e.target.dataset.spec) addSpecialty(e.target.dataset.spec, true);
        if(e.target.dataset.adj) {
            e.target.classList.toggle('active');
            const adj = e.target.dataset.adj;
            if(adj === 'None') patientData.airway.adjuncts = e.target.classList.contains('active') ? ['None'] : [];
            else {
                patientData.airway.adjuncts = patientData.airway.adjuncts.filter(x => x !== 'None');
                if(patientData.airway.adjuncts.includes(adj)) patientData.airway.adjuncts = patientData.airway.adjuncts.filter(x => x !== adj);
                else patientData.airway.adjuncts.push(adj);
            }
            if(adj === 'None') document.querySelectorAll('[data-adj]').forEach(b => { if(b.dataset.adj !== 'None') b.classList.remove('active') });
            else document.querySelector('[data-adj="None"]').classList.remove('active');
            updateNotes();
        }
    }));

    bContainer.addEventListener('click', e => {
        if(e.target.classList.contains('lr-btn')) {
            e.preventDefault();
            const { f, s } = e.target.dataset;
            const existingIdx = patientData.breathing.findings.findIndex(x => x.f === f);
            const wasThisActive = existingIdx > -1 && patientData.breathing.findings[existingIdx].s === s;
            // Each finding row is mutually exclusive: None / L / R / Both
            document.querySelectorAll(`.lr-btn[data-f="${f}"]`).forEach(b => b.classList.remove('active'));
            if(existingIdx > -1) patientData.breathing.findings.splice(existingIdx, 1);
            if(!wasThisActive) {
                patientData.breathing.findings.push({f, s});
                e.target.classList.add('active');
            }
            updateNotes();
        }
    });

    circBodyContainer.addEventListener('click', e => {
        if(e.target.classList.contains('lr-btn')) {
            e.preventDefault();
            const { f, s } = e.target.dataset;
            const existingIdx = patientData.circulation.bodyFindings.findIndex(x => x.f === f);
            const wasThisActive = existingIdx > -1 && patientData.circulation.bodyFindings[existingIdx].s === s;
            document.querySelectorAll(`#circ_body_findings .lr-btn[data-f="${f}"]`).forEach(b => b.classList.remove('active'));
            if(existingIdx > -1) patientData.circulation.bodyFindings.splice(existingIdx, 1);
            if(!wasThisActive) {
                patientData.circulation.bodyFindings.push({f, s});
                e.target.classList.add('active');
                // "Set Normal" text must not sit in the note beside an injury found afterwards
                if(s !== 'None' && patientData.circulation.notes.includes(CANNED_CIRC)) {
                    patientData.circulation.notes = patientData.circulation.notes.replace(CANNED_CIRC, '').trim();
                    getEl('circ_notes').value = patientData.circulation.notes;
                }
            }
            updateNotes();
        }
    });

    getEl('btnNoInjurySites').addEventListener('click', () => {
        const hasExisting = patientData.circulation.bodyFindings.some(f => f.s && f.s !== 'None');
        if(hasExisting && !confirm('This will clear the positive injury/bleeding findings already recorded. Continue?')) return;
        patientData.circulation.bodyFindings = BODY_REGION_OPTS.map(opt => ({ f: opt, s: 'None' }));
        document.querySelectorAll('#circ_body_findings .lr-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('#circ_body_findings .lr-btn[data-s="None"]').forEach(b => b.classList.add('active'));
        updateNotes();
    });

    // --- PRE-HOSPITAL MEDICATIONS (timestamped) ---
    function renderPhDrugs() {
        const container = getEl('activePhDrugsList');
        if(!container) return;
        container.innerHTML = '';
        if(patientData.atmist.phDrugs.length === 0) {
            container.innerHTML = '<span class="text-xs text-slate-400 italic self-center">No pre-hospital medications recorded yet.</span>';
            return;
        }
        patientData.atmist.phDrugs.forEach((d, i) => {
            const div = document.createElement('div');
            div.className = 'spec-chip';
            div.innerHTML = `${d.name} <input type="time" class="ph-drug-time-edit" value="${d.time||''}" onchange="updatePhDrugTime(${i}, this.value)">`;
            const remBtn = document.createElement('button');
            remBtn.innerHTML = '&times;';
            remBtn.onclick = () => removePhDrug(i);
            div.appendChild(remBtn);
            container.appendChild(div);
        });
    }

    window.updatePhDrugTime = function(index, value) {
        patientData.atmist.phDrugs[index].time = value;
        updateNotes();
    };

    function removePhDrug(index) {
        const removed = patientData.atmist.phDrugs[index];
        patientData.atmist.phDrugs.splice(index, 1);
        const btn = document.querySelector(`.drug-btn[data-d="${removed.name}"]`);
        if(btn) btn.classList.remove('active');
        renderPhDrugs();
        updateNotes();
        showUndoToast(`Removed ${removed.name}`, () => {
            patientData.atmist.phDrugs.splice(index, 0, removed);
            const btn2 = document.querySelector(`.drug-btn[data-d="${removed.name}"]`);
            if(btn2) btn2.classList.add('active');
            renderPhDrugs();
            updateNotes();
        });
    }

    // --- GENERIC TIMESTAMPED TREATMENT LISTS (Circulation / Disability "Treatment Given") ---
    // dataArrayGetter() returns the live array (patientData.circulation.treatmentGiven etc.)
    const TREATMENT_LISTS = {}; // registry: listContainerId -> { getArray, btnSelector }

    function renderTreatmentList(listContainerId) {
        const reg = TREATMENT_LISTS[listContainerId];
        const container = getEl(listContainerId);
        if(!container || !reg) return;
        const arr = reg.getArray();
        container.innerHTML = '';
        if(arr.length === 0) {
            container.innerHTML = `<span class="text-xs text-slate-400 italic self-center">${reg.emptyText}</span>`;
            return;
        }
        arr.forEach((d, i) => {
            const div = document.createElement('div');
            div.className = 'treat-chip';
            div.innerHTML = `${d.name} <input type="time" class="ph-drug-time-edit" value="${d.time||''}" onchange="window._updateTreatmentTime('${listContainerId}', ${i}, this.value)">`;
            const remBtn = document.createElement('button');
            remBtn.innerHTML = '&times;';
            remBtn.onclick = () => {
                const removedItem = arr[i];
                const removedIndex = i;
                arr.splice(i, 1);
                const btn = document.querySelector(`${reg.btnSelector}[data-tx="${removedItem.name}"]`);
                if(btn) btn.classList.remove('active');
                renderTreatmentList(listContainerId);
                updateNotes();
                showUndoToast(`Removed ${removedItem.name}`, () => {
                    arr.splice(removedIndex, 0, removedItem);
                    const btn2 = document.querySelector(`${reg.btnSelector}[data-tx="${removedItem.name}"]`);
                    if(btn2) btn2.classList.add('active');
                    renderTreatmentList(listContainerId);
                    updateNotes();
                });
            };
            div.appendChild(remBtn);
            container.appendChild(div);
        });
    }

    window._updateTreatmentTime = function(listContainerId, index, value) {
        const reg = TREATMENT_LISTS[listContainerId];
        if(!reg) return;
        reg.getArray()[index].time = value;
        updateNotes();
    };

    function initTreatmentList(btnsContainerId, listContainerId, getArray, emptyText, freeTextId) {
        const btnSelector = `#${btnsContainerId} .treat-btn`;
        TREATMENT_LISTS[listContainerId] = { getArray, btnSelector, emptyText };
        const btnsContainer = getEl(btnsContainerId);
        if(!btnsContainer) return;
        const noneBtn = btnsContainer.querySelector('.treat-btn-none');
        if(noneBtn) {
            noneBtn.addEventListener('click', () => {
                const removed = getArray().slice();
                const typedEl = freeTextId && getEl(freeTextId);
                const typed = typedEl && typedEl.value.trim() !== 'None' ? typedEl.value : '';
                if(typed.trim() && !confirm(`Replace the treatment already typed ("${typed}") with None?`)) return;
                const count = removed.length + (typed.trim() ? 1 : 0);
                if(count) showUndoToast(`Cleared ${count} treatment${count === 1 ? '' : 's'}`, () => {
                    getArray().push(...removed);
                    removed.forEach(t => { const b = btnsContainer.querySelector(`.treat-btn[data-tx="${t.name}"]`); if(b) b.classList.add('active'); });
                    const fEl = freeTextId && getEl(freeTextId);
                    if(fEl && fEl.value === 'None') { fEl.value = typed; fEl.dispatchEvent(new Event('input', { bubbles: true })); }
                    renderTreatmentList(listContainerId);
                    updateNotes();
                });
                btnsContainer.querySelectorAll('.treat-btn').forEach(b => b.classList.remove('active'));
                getArray().length = 0;
                if(freeTextId) {
                    const fEl = getEl(freeTextId);
                    if(fEl) { fEl.value = 'None'; fEl.dispatchEvent(new Event('input', { bubbles: true })); }
                }
                renderTreatmentList(listContainerId);
                updateNotes();
            });
        }
        btnsContainer.querySelectorAll('.treat-btn').forEach(btn => btn.addEventListener('click', e => {
            e.target.classList.toggle('active');
            const name = e.target.dataset.tx;
            const arr = getArray();
            const isActive = e.target.classList.contains('active');
            if(isActive) {
                arr.push({ name, time: getTime() });
                if(freeTextId) {
                    const fEl = getEl(freeTextId);
                    if(fEl && fEl.value.trim() === 'None') { fEl.value = ''; fEl.dispatchEvent(new Event('input', { bubbles: true })); }
                }
            }
            else { const idx = arr.findIndex(x => x.name === name); if(idx > -1) arr.splice(idx, 1); }
            renderTreatmentList(listContainerId);
            updateNotes();
        }));
        renderTreatmentList(listContainerId);
    }

    initPhraseButtons('mechanism_btns', 'mechanism');

    initTreatmentList('circ_treatment_btns', 'circ_treatment_list', () => patientData.circulation.treatmentGiven, 'No circulation treatment recorded yet.', 'circ_treatmentGivenFree');
    initTreatmentList('disability_treatment_btns', 'disability_treatment_list', () => patientData.disability.treatmentGiven, 'No disability treatment recorded yet.', 'disability_treatmentGivenFree');
    initTreatmentList('airway_treatment_btns', 'airway_treatment_list', () => patientData.airway.treatmentGiven, 'No airway treatment recorded yet.', 'airway_treatmentGivenFree');
    initTreatmentList('breathing_treatment_btns', 'breathing_treatment_list', () => patientData.breathing.treatmentGiven, 'No breathing treatment recorded yet.', 'breathing_treatmentGivenFree');
    initTreatmentList('exposure_treatment_btns', 'exposure_treatment_list', () => patientData.exposure.treatmentGiven, 'No exposure treatment recorded yet.', 'exposure_treatmentGivenFree');

    // --- BLOOD PRODUCTS (MHP running list, tally & Calcium reminder) ---
    const BLOOD_LABELS = { rbc: 'RBC', ffp: 'FFP', plt: 'Platelets', cryo: 'Cryo' };
    function renderBloodProducts() {
        const tallyEl = getEl('bloodTally');
        const listEl = getEl('bloodProductsList');
        if(!tallyEl || !listEl) return;
        const units = patientData.mhp.units;
        let total = 0;
        tallyEl.innerHTML = '';
        Object.keys(BLOOD_LABELS).forEach(k => {
            const count = (units[k] || []).length;
            total += count;
            const div = document.createElement('div');
            div.className = 'bg-white border border-red-300 rounded p-2';
            div.textContent = `${BLOOD_LABELS[k]}: ${count} unit${count === 1 ? '' : 's'}`;
            tallyEl.appendChild(div);
        });

        listEl.innerHTML = '';
        Object.keys(BLOOD_LABELS).forEach(k => {
            (units[k] || []).forEach((u, i) => {
                const chip = document.createElement('div');
                chip.className = 'blood-chip';
                chip.innerHTML = `${BLOOD_LABELS[k]}<span class="time">@ ${u.time}</span>`;
                const remBtn = document.createElement('button');
                remBtn.innerHTML = '&times;';
                remBtn.onclick = () => removeBloodUnit(k, i);
                chip.appendChild(remBtn);
                listEl.appendChild(chip);
            });
        });

        const reminder = getEl('calciumReminder');
        if(reminder) reminder.classList.toggle('hidden', total === 0 || total % 2 !== 0);
    }

    function removeBloodUnit(product, index) {
        const removed = patientData.mhp.units[product][index];
        patientData.mhp.units[product].splice(index, 1);
        renderBloodProducts();
        updateNotes();
        showUndoToast(`Removed ${BLOOD_LABELS[product] || product} unit`, () => {
            patientData.mhp.units[product].splice(index, 0, removed);
            renderBloodProducts();
            updateNotes();
        });
    }

    document.querySelectorAll('.access-btn').forEach(btn => btn.addEventListener('click', e => {
        e.target.classList.toggle('active');
        const txt = e.target.dataset.text;
        const isActive = e.target.classList.contains('active');
        if(txt.includes('Binder')) {
            patientData.circulation.binder = isActive;
            if(isActive && !patientData.circulation.binderTime) patientData.circulation.binderTime = getTime();
            if(!isActive) patientData.circulation.binderTime = '';
        }
        if(txt.includes('KTD')) {
            patientData.circulation.ktd = isActive;
            if(isActive && !patientData.circulation.ktdTime) patientData.circulation.ktdTime = getTime();
            if(!isActive) patientData.circulation.ktdTime = '';
        }
        if(txt.includes('Tourniquet')) {
            patientData.circulation.tourniquet = isActive;
            if(isActive && !patientData.circulation.tourniquetTime) patientData.circulation.tourniquetTime = getTime();
            if(!isActive) patientData.circulation.tourniquetTime = '';
        }
        ['Binder', 'KTD', 'Tourniquet'].forEach(t => updateTimeBtn(t, patientData.circulation[t.toLowerCase()], patientData.circulation[`${t.toLowerCase()}Time`]));
        updateNotes();
    }));

    document.querySelectorAll('.ph-btn').forEach(btn => btn.addEventListener('click', e => {
        e.target.classList.toggle('active');
        const t = e.target.dataset.t;
        if(patientData.atmist.phTreatments.includes(t)) patientData.atmist.phTreatments = patientData.atmist.phTreatments.filter(x => x !== t);
        else patientData.atmist.phTreatments.push(t);
        updateNotes();
    }));

    document.querySelectorAll('.drug-btn').forEach(btn => btn.addEventListener('click', e => {
        e.target.classList.toggle('active');
        const d = e.target.dataset.d;
        const isActive = e.target.classList.contains('active');
        // Given before arrival, so the time now would be wrong: the time stays blank until it is typed in
        if(isActive) patientData.atmist.phDrugs.push({ name: d, time: '' });
        else patientData.atmist.phDrugs = patientData.atmist.phDrugs.filter(x => x.name !== d);
        renderPhDrugs();
        updateNotes();
    }));
    
    bindCheck('zps_self', patientData.zero, 'self');
    bindCheck('zps_leader', patientData.zero, 'leader');
    bindCheck('zps_roles', patientData.zero, 'roles');
    bindCheck('zps_brief', patientData.zero, 'brief');
    bindCheck('zps_env', patientData.zero, 'env');
    bindCheck('zps_ppe', patientData.zero, 'ppe');
    bind('zps_notes', patientData.zero, 'notes');

    getEl('btnZpsCompleteAll').addEventListener('click', () => {
        ['self','leader','roles','brief','env','ppe'].forEach(key => { patientData.zero[key] = true; });
        ['zps_self','zps_leader','zps_roles','zps_brief','zps_env','zps_ppe'].forEach(id => { getEl(id).checked = true; });
        updateNotes();
    });

    bind('paramedicHandover', patientData.atmist, 'paramedicHandover');
    bind('age', patientData.atmist, 'age');
    bindCheck('ageEstimated', patientData.atmist, 'ageEst');
    bind('timeOfIncident', patientData.atmist, 'time');
    bind('mechanism', patientData.atmist, 'mech');
    bind('injuries', patientData.atmist, 'inj');
    bind('signs', patientData.atmist, 'signs');
    bind('ph_treatments_free', patientData.atmist, 'phTreatmentsFree');
    bind('ph_drugs_free', patientData.atmist, 'phDrugsFree');
    bindSel('safeguarding', patientData.atmist, 'safeguarding');
    bindSel('pregnancy', patientData.atmist, 'pregnancy');
    
    bind('preHospitalOther', patientData.prehosp, 'notes');
    ['a','m','p','l','e'].forEach(k => bind(`history_${k}`, patientData.prehosp.history, k));
    
    // Single listener handles data + UI (no double-fire)
    getEl('preHospitalRSI').addEventListener('change', e => {
        patientData.airway.rsi = e.target.checked;
        getEl('rsiDetails').classList.toggle('hidden', !e.target.checked);
        updateNotes();
    });
    ['size','length','grade','etco2','drugs'].forEach(k => bind(`rsi_${k}`, patientData.airway.rsiData, k));
    
    bindCheck('cspine_collar', patientData.airway, 'collar');
    bindCheck('cspine_blocks', patientData.airway, 'blocks');
    bindCheck('cspine_traumaMat', patientData.airway, 'traumaMat');
    bind('airway_notes', patientData.airway, 'notes');
    bind('airway_treatmentGivenFree', patientData.airway, 'treatmentGivenFree');
    
    bind('breathing_rr', patientData.breathing, 'rr');
    bind('breathing_sats', patientData.breathing, 'sats');
    bind('breathing_fio2', patientData.breathing, 'fio2');
    bind('breathing_notes', patientData.breathing, 'notes');
    bind('breathing_treatmentGivenFree', patientData.breathing, 'treatmentGivenFree');
    
    bind('circ_hr', patientData.circulation, 'hr');
    bind('circ_bp', patientData.circulation, 'bp');
    bind('circ_capRefill', patientData.circulation, 'crt');
    bind('circ_notes', patientData.circulation, 'notes');
    bind('circ_treatmentGivenFree', patientData.circulation, 'treatmentGivenFree');
    document.querySelectorAll('input[name="txaGiven"]').forEach(r => r.addEventListener('change', e => { 
        patientData.circulation.txa = e.target.value; 
        if(e.target.value === 'None') { // a cancelled dose must not lend its time to a later one
            patientData.circulation.txaTime = '';
            getEl('btn-txa-now').classList.remove('recorded');
            getEl('btn-txa-now').innerText = '🕒 Now';
        }
        if(e.target.value !== 'None' && !patientData.circulation.txaTime) {
            const t = getTime();
            patientData.circulation.txaTime = t;
            const tb = getEl('btn-txa-now');
            tb.classList.add('recorded');
            tb.innerText = t;
        }
        updateNotes(); 
    }));

    // Single listener handles data + UI (no double-fire)
    getEl('mhp_activated').addEventListener('change', e => {
            patientData.mhp.activated = e.target.checked;
            getEl('mhpDetails').classList.toggle('hidden', !e.target.checked);
            getEl('mhp_time').classList.toggle('hidden', !e.target.checked);
            if(e.target.checked && !patientData.mhp.time) {
                patientData.mhp.time = getTime();
                getEl('mhp_time').value = patientData.mhp.time;
            }
            updateNotes();
    });
    bind('mhp_time', patientData.mhp, 'time');
    bind('mhp_crystalloid', patientData.mhp, 'crystalloid');

    bindCheck('headInjury', patientData.disability, 'headInjury');
    document.querySelectorAll('input[name="disability_avpu"]').forEach(r => r.addEventListener('change', e => { patientData.disability.avpu = e.target.value; updateNotes(); }));
    bind('disability_pupil_left', patientData.disability, 'pupilL');
    bind('disability_pupil_right', patientData.disability, 'pupilR');
    bind('disability_glucose', patientData.disability, 'glucose');
    bindCheck('disability_ma4l', patientData.disability, 'ma4l');
    bind('disability_treatmentGivenFree', patientData.disability, 'treatmentGivenFree');
    
    bind('exposure_temp', patientData.exposure, 'temp');
    bind('exposure_notes', patientData.exposure, 'notes');
    bind('exposure_treatmentGivenFree', patientData.exposure, 'treatmentGivenFree');
    
    document.querySelectorAll('input[name="gasType"]').forEach(r => r.addEventListener('change', e => {
        patientData.investigations.gasType = e.target.value;
        getEl('gasFio2Container').classList.toggle('hidden', e.target.value !== 'ABG');
        updateNotes();
    }));
    getEl('gasFio2').addEventListener('input', e => { patientData.investigations.vbg.abgFio2 = e.target.value; updateNotes(); });
    document.querySelectorAll('input[name="secGasType"]').forEach(r => r.addEventListener('change', e => { patientData.investigations.secGasType = e.target.value; updateNotes(); }));

    ['ph','pco2','po2','hco3','be','lactate','ionisedCa'].forEach(k => {
        const map = {lactate:'lac', ionisedCa:'ca'};
        bind(`vbgInitial_${k}`, patientData.investigations.vbg, map[k]||k);
        bind(`vbgSec_${k}`, patientData.investigations.vbgSec, map[k]||k);
    });

    ['ruq', 'luq', 'pelvis', 'pericardial', 'lung'].forEach(k => bindSel(`efast_${k}`, patientData.investigations.efast, k));
    bind('imagingDecisions', patientData.investigations, 'imaging');

    getEl('ecg_done').addEventListener('change', e => {
        patientData.ecg.done = e.target.checked;
        if(e.target.checked && !patientData.ecg.time) {
            const t = getTime();
            patientData.ecg.time = t;
            const btn = getEl('btn-ecg-now');
            btn.classList.add('recorded');
            btn.innerText = t;
        }
        if(!e.target.checked) { // not done, so no time either
            patientData.ecg.time = '';
            getEl('btn-ecg-now').classList.remove('recorded');
            getEl('btn-ecg-now').innerText = '🕒 Now';
        }
        updateNotes();
    });
    bind('ecg_findings', patientData.ecg, 'findings');

    bind('va_left', patientData.secondary.visualAcuity, 'left');
    bind('va_right', patientData.secondary.visualAcuity, 'right');

    bindCheck('logroll_done', patientData.secondary.logroll, 'done');
    bind('logroll_findings', patientData.secondary.logroll, 'findings');
    bindCheck('pr_done', patientData.secondary.pr, 'done');
    bind('pr_findings', patientData.secondary.pr, 'findings');
    
    bind('cp_primary_name', patientData.checkpoints.primary, 'name');
    document.querySelectorAll('input[name="cp_primary_agreed"]').forEach(r => r.addEventListener('change', e => { patientData.checkpoints.primary.agreed = e.target.value; updateNotes(); }));
    
    bind('cp_secondary_name', patientData.checkpoints.secondary, 'name');
    document.querySelectorAll('input[name="cp_secondary_agreed"]').forEach(r => r.addEventListener('change', e => { patientData.checkpoints.secondary.agreed = e.target.value; updateNotes(); }));

    bind('furtherImagingDetails', patientData.definitive, 'furtherImagingDetails');
    getEl('furtherImaging').addEventListener('change', e => {
        patientData.definitive.furtherImaging = e.target.checked;
        getEl('furtherImagingDetails').classList.toggle('hidden', !e.target.checked);
        updateNotes();
    });
    bindCheck('tetanus', patientData.definitive, 'tetanus');
    
    document.querySelectorAll('.med-check').forEach(chk => chk.addEventListener('change', e => {
        if(e.target.checked) patientData.definitive.meds.push(e.target.value);
        else patientData.definitive.meds = patientData.definitive.meds.filter(x => x !== e.target.value);
        updateNotes();
    }));

    document.querySelectorAll('.disp-btn').forEach(btn => btn.addEventListener('click', e => {
        document.querySelectorAll('.disp-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        patientData.definitive.disposition = e.target.dataset.val;
        updateNotes();
    }));
    bind('definitivePlan', patientData.definitive, 'plan');
    bind('problemList', patientData, 'problemList');

    // --- MTS v3.0 BINDINGS ---
    bind('topbar_ctc', patientData.topbar, 'ctc');
    bind('topbar_edConsultant', patientData.topbar, 'edConsultant');
    bind('topbar_mtsFellow', patientData.topbar, 'mtsFellow');
    bind('topbar_teamLeader', patientData.topbar, 'teamLeader');
    document.querySelectorAll('input[name="codeRed"]').forEach(r => r.addEventListener('change', e => { patientData.topbar.codeRed = e.target.value; updateNotes(); }));
    document.querySelectorAll('input[name="merit"]').forEach(r => r.addEventListener('change', e => { patientData.topbar.merit = e.target.value; updateNotes(); }));

    getEl('btnConsultantArrival').addEventListener('click', () => {
        patientData.arrival.consultantTime = getTime();
        updateConsultantPresenceStr();
        updateNotes();
    });

    // At Scene confirmation panel (Scoop/Oxygen/Collar/Pelvic Binder live only in Pre-Hospital Interventions now)
    document.querySelectorAll('input[name="atScene_entrapment"]').forEach(r => r.addEventListener('change', e => { patientData.atmist.atScene.entrapment = e.target.value; updateNotes(); }));
    document.querySelectorAll('input[name="atScene_extrication"]').forEach(r => r.addEventListener('change', e => { patientData.atmist.atScene.extrication = e.target.value; updateNotes(); }));

    // TXA Bolus / Infusion (pre-hospital structured box)
    document.querySelectorAll('input[name="txaBolusDose"]').forEach(r => r.addEventListener('change', e => {
        patientData.atmist.txaBolusDose = e.target.value;
        // Given before arrival, so choosing a dose does not stamp the time now
        if(e.target.value === 'None') { patientData.atmist.txaBolusTime = ''; updateTimeBtn('TxaBolus', false); }
        updateNotes();
    }));
    document.querySelectorAll('input[name="txaInfusion"]').forEach(r => r.addEventListener('change', e => {
        patientData.atmist.txaInfusion = (e.target.value === 'Y');
        if(!patientData.atmist.txaInfusion) { patientData.atmist.txaInfusionTime = ''; updateTimeBtn('TxaInfusion', false); }
        updateNotes();
    }));

    // RSI extensions + Pre-Hospital Intubation (no RSI)
    bind('rsi_preGcs', patientData.airway.rsiData, 'preGcs');
    document.querySelectorAll('input[name="phIntubation"]').forEach(r => r.addEventListener('change', e => { patientData.airway.phIntubation = (e.target.value === 'Y'); updateNotes(); }));
    bind('phIntubationGcs', patientData.airway, 'phIntubationGcs');

    // Investigations & Treatment additions
    document.querySelectorAll('input[name="efastCompleted"]').forEach(r => r.addEventListener('change', e => { patientData.investigations.efastCompleted = (e.target.value === 'Y'); updateNotes(); }));
    document.querySelectorAll('input[name="rotem"]').forEach(r => r.addEventListener('change', e => { patientData.investigations.rotem = (e.target.value === 'Y'); updateNotes(); }));
    bind('rotemResults', patientData.investigations, 'rotemResults');
    document.querySelectorAll('input[name="ctTrauma"]').forEach(r => r.addEventListener('change', e => { patientData.investigations.ctTrauma = (e.target.value === 'Y'); updateNotes(); }));
    document.querySelectorAll('input[name="ctHotReport"]').forEach(r => r.addEventListener('change', e => { patientData.investigations.ctHotReport = (e.target.value === 'Y'); updateNotes(); }));
    bind('ctHotReportFindings', patientData.investigations, 'ctHotReportFindings');
    document.querySelectorAll('input[name="edIntubation"]').forEach(r => r.addEventListener('change', e => { patientData.investigations.edIntubation = (e.target.value === 'Y'); updateNotes(); }));
    document.querySelectorAll('input[name="chestDrain"]').forEach(r => r.addEventListener('change', e => { patientData.investigations.chestDrain = (e.target.value === 'Y'); updateNotes(); }));
    document.querySelectorAll('input[name="chestDrainSide"]').forEach(r => r.addEventListener('change', e => { patientData.investigations.chestDrainSide = e.target.value; updateNotes(); }));
    bind('otherImaging', patientData.investigations, 'otherImaging');
    bind('treatmentFluids', patientData.investigations, 'treatmentFluids');
    bind('treatmentSplintage', patientData.investigations, 'treatmentSplintage');

    // Blood products (running list + tally + calcium reminder)
    document.querySelectorAll('.blood-btn').forEach(btn => btn.addEventListener('click', e => {
        const product = e.currentTarget.dataset.product;
        patientData.mhp.units[product].push({ time: getTime() });
        renderBloodProducts();
        updateNotes();
    }));

    // Final Admission Decision (Yes/No, unselected by default)
    document.querySelectorAll('.mts-admission-btn').forEach(btn => btn.addEventListener('click', e => {
        document.querySelectorAll('.mts-admission-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
        patientData.definitive.mtsAdmission = e.currentTarget.dataset.val;
        updateNotes();
    }));

    // Sign-off box (not part of rich text notes, but persisted)
    bind('signoff_name', patientData.signoff, 'name');
    bind('signoff_signedBy', patientData.signoff, 'signedBy');
    bind('signoff_date', patientData.signoff, 'date');

    secContainer.addEventListener('input', (e) => {
        const areaId = e.target.dataset.area || e.target.id.replace('ss_', '');
        if (e.target.tagName === 'TEXTAREA') {
            patientData.secondary[areaId].text = e.target.value;
            // Typed details may contradict "Normal", so it has to be tapped again if it still applies
            if(e.target.value.trim() && patientData.secondary[areaId].normal) { patientData.secondary[areaId].normal = false; updateSsNormalBtn(areaId); }
            updateNotes();
        }
    });
    secContainer.addEventListener('change', (e) => {
            const areaId = e.target.dataset.area;
            if (e.target.classList.contains('tag-checkbox') && areaId) {
            const tag = e.target.value;
            if (e.target.checked) {
                patientData.secondary[areaId].tags.push(tag);
                patientData.secondary[areaId].normal = false; // an abnormal finding replaces "Normal"
                updateSsNormalBtn(areaId);
            }
            else patientData.secondary[areaId].tags = patientData.secondary[areaId].tags.filter(t => t !== tag);
            updateNotes();
            }
    });

    // Tapping the selected option again clears it, so a mis-tap can go back to "not assessed"
    const CLEARABLE = {
        airwayStatus: [() => patientData.airway, 'status'], breathing_o2: [() => patientData.breathing, 'o2'],
        disability_avpu: [() => patientData.disability, 'avpu'], disability_gcsE: [() => patientData.disability, 'gcsE'],
        disability_gcsV: [() => patientData.disability, 'gcsV'], disability_gcsM: [() => patientData.disability, 'gcsM'],
        cp_primary_agreed: [() => patientData.checkpoints.primary, 'agreed'], cp_secondary_agreed: [() => patientData.checkpoints.secondary, 'agreed']
    };
    Object.entries(CLEARABLE).forEach(([name, [obj, key]]) => document.querySelectorAll(`input[name="${name}"]`).forEach(radio => {
        // The record still holds the old value when a click lands on the option that was already selected;
        // "change" only fires (and updates the record) for a different option, and it fires after "click"
        radio.addEventListener('click', () => {
            if(String(obj()[key]) !== radio.value) return;
            radio.checked = false;
            obj()[key] = '';
            if(name === 'breathing_o2') getEl('fio2_container').classList.add('hidden');
            updateNotes();
        });
    }));

    getEl('resetData').addEventListener('click', () => {
        if(confirm('Reset form? All data will be lost.')) {
            clearRecordAndReload();
        }
    });

    // Quick Action Listeners
    // "Set Normal" only records normal examination findings. It never removes treatments, interventions,
    // oxygen, C-spine immobilisation or measured values, and asks before overwriting any abnormal finding.
    getEl('btnNormalAirway').addEventListener('click', () => {
        const a = patientData.airway;
        const hasExisting = (a.status && a.status !== 'Patent') || a.adjuncts.some(x => x !== 'None');
        if(hasExisting && !confirm('This will set the airway to Patent with no adjuncts, replacing the current airway status/adjuncts. Continue?')) return;
        a.status = 'Patent';
        a.adjuncts = ['None'];
        document.querySelector('input[name="airwayStatus"][value="Patent"]').checked = true;
        document.querySelectorAll('[data-adj]').forEach(b => b.classList.toggle('active', b.dataset.adj === 'None'));
        updateNotes();
    });

    getEl('btnNormalBreathing').addEventListener('click', () => {
        const hasExisting = patientData.breathing.findings.some(f => f.s && f.s !== 'None');
        if(hasExisting && !confirm('This will clear the positive chest findings already recorded. Continue?')) return;
        patientData.breathing.findings = BREATHING_OPTS.map(opt => ({ f: opt, s: 'None' }));
        document.querySelectorAll('#breathing_findings .lr-btn').forEach(b => b.classList.toggle('active', b.dataset.s === 'None'));
        updateNotes();
    });

    // Appends a canned normal statement to a notes field rather than overwriting what is already there
    function appendCanned(obj, key, elId, canned) {
        const cur = (obj[key] || '').trim();
        if(cur.includes(canned)) return;
        obj[key] = cur ? `${cur}\n${canned}` : canned;
        getEl(elId).value = obj[key];
    }

    getEl('btnNormalCirc').addEventListener('click', () => {
        const hasExisting = patientData.circulation.bodyFindings.some(f => f.s && f.s !== 'None');
        if(hasExisting && !confirm('This will clear the positive injury/bleeding findings already recorded. Continue?')) return;
        patientData.circulation.bodyFindings = BODY_REGION_OPTS.map(opt => ({ f: opt, s: 'None' }));
        document.querySelectorAll('#circ_body_findings .lr-btn').forEach(b => b.classList.toggle('active', b.dataset.s === 'None'));
        appendCanned(patientData.circulation, 'notes', 'circ_notes', CANNED_CIRC);
        updateNotes();
    });

    getEl('btnNormalDisability').addEventListener('click', () => {
        const d = patientData.disability;
        const NORMAL_PUPIL = 'Equal & reactive';
        const hasExisting = (d.avpu && d.avpu !== 'Alert') ||
            (d.gcsE !== '' && d.gcsE !== 4) || (d.gcsV !== '' && d.gcsV !== 5) || (d.gcsM !== '' && d.gcsM !== 6) ||
            (d.pupilL && d.pupilL !== NORMAL_PUPIL) || (d.pupilR && d.pupilR !== NORMAL_PUPIL);
        if(hasExisting && !confirm('This will replace the AVPU/GCS/pupil findings already recorded with normal values. Continue?')) return;
        d.avpu = 'Alert';
        d.gcsE = 4; d.gcsV = 5; d.gcsM = 6;
        d.pupilL = NORMAL_PUPIL;
        d.pupilR = NORMAL_PUPIL;
        d.ma4l = true;
        const avpuR = document.querySelector('input[name="disability_avpu"][value="Alert"]');
        if(avpuR) avpuR.checked = true;
        { const r = document.querySelector('input[name="disability_gcsE"][value="4"]'); if(r) r.checked = true; }
        { const r = document.querySelector('input[name="disability_gcsV"][value="5"]'); if(r) r.checked = true; }
        { const r = document.querySelector('input[name="disability_gcsM"][value="6"]'); if(r) r.checked = true; }
        getEl('disability_pupil_left').value = NORMAL_PUPIL;
        getEl('disability_pupil_right').value = NORMAL_PUPIL;
        getEl('disability_ma4l').checked = true;
        updateNotes();
    });

    getEl('btnNormalExposure').addEventListener('click', () => {
        appendCanned(patientData.exposure, 'notes', 'exposure_notes', 'Fully exposed. No rashes, skin wounds or bruising not already documented. Skin warm and dry.');
        updateNotes();
    });

    getEl('btnNKDA').addEventListener('click', () => {
        const el = getEl('history_a');
        if(el.value.trim() && !/^\s*nkda\s*$/i.test(el.value) && !confirm(`Replace the recorded allergies ("${el.value}") with NKDA?`)) return;
        el.value = 'NKDA';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });

    getEl('btnNeuroNormal').addEventListener('click', () => {
        const ne = patientData.neuroExam;
        const abnormal = Object.keys(ne).some(k => ne[k] && ne[k] !== '5/5' && ne[k] !== 'Intact');
        if(abnormal && !confirm('This will replace the abnormal neurological findings already recorded. Continue?')) return;
        Object.keys(ne).forEach(k => {
            ne[k] = k.startsWith('p') ? '5/5' : 'Intact';
            const el = getEl(`neuro_${k}`); if(el) el.value = ne[k];
        });
        updateNotes();
    });

    // --- SECONDARY SURVEY: explicit per-area Normal ---
    secContainer.addEventListener('click', e => {
        const btn = e.target.closest('.ss-normal-btn');
        if(!btn) return;
        const areaId = btn.dataset.area;
        const data = patientData.secondary[areaId];
        if(!data.normal && data.tags.length) {
            if(!confirm(`Clear the abnormal findings ticked for ${btn.dataset.label} and mark it Normal?`)) return;
            data.tags = [];
            document.querySelectorAll(`.tag-checkbox[data-area="${areaId}"]`).forEach(c => { c.checked = false; });
        }
        if(!data.normal) {
            if(data.text.trim() && !confirm(`Details are typed for ${btn.dataset.label}. Add the Normal statement beside them?`)) return;
            if(areasInjuredElsewhere().has(areaId) && !confirm(`An abnormal finding affecting ${btn.dataset.label} is already recorded. Mark it Normal anyway?`)) return;
        }
        data.normal = !data.normal;
        updateSsNormalBtn(areaId);
        updateNotes();
    });

    // Areas of the secondary survey with an abnormal finding recorded in the primary survey or the limb neurology
    function areasInjuredElsewhere() {
        const map = { Scalp: ['head'], Face: ['face'], Chest: ['chest'], Abdomen: ['abdo'], Pelvis: ['pelvis'], Back: ['back'], Arms: ['limbs', 'hands'], Legs: ['limbs'] };
        const areas = new Set();
        patientData.circulation.bodyFindings.filter(f => f.s !== 'None').forEach(f => (map[f.f] || []).forEach(a => areas.add(a)));
        if(patientData.breathing.findings.some(f => f.s !== 'None')) areas.add('chest');
        const d = patientData.disability;
        if([d.pupilL, d.pupilR].some(v => /fixed|sluggish|unreactive|blown/i.test(v)) || (d.pupilL && d.pupilR && d.pupilL !== d.pupilR)) areas.add('eyes');
        const ne = patientData.neuroExam;
        const deficit = keys => keys.some(k => ne[k] && ne[k] !== '5/5' && ne[k] !== 'Intact');
        if(deficit(Object.keys(ne))) areas.add('limbs');
        if(deficit(['pul', 'sul', 'pur', 'sur'])) areas.add('hands');
        return areas;
    }

    // An abnormal finding recorded after an area was marked Normal takes the Normal statement back out of the note.
    // Only newly recorded findings count, so an area can still be marked Normal on purpose beside an older one.
    let knownInjured = null;
    function dropContradictedNormals() {
        const active = document.activeElement;
        if(active && active.id.startsWith('disability_pupil_')) return; // wait until the pupil has been fully typed
        const injured = areasInjuredElsewhere();
        const dropped = knownInjured ? SS_AREAS.filter(a => injured.has(a.id) && !knownInjured.has(a.id) && patientData.secondary[a.id].normal) : [];
        knownInjured = injured;
        if(!dropped.length) return;
        const setNormal = v => dropped.forEach(a => { patientData.secondary[a.id].normal = v; updateSsNormalBtn(a.id); });
        setNormal(false);
        showUndoToast(`${dropped.map(a => a.label).join(', ')} no longer marked Normal: an abnormal finding was recorded`, () => { setNormal(true); updateNotes(); });
    }
    ['disability_pupil_left', 'disability_pupil_right'].forEach(id => getEl(id).addEventListener('change', () => setTimeout(updateNotes)));

    getEl('btnSsRemainingNormal').addEventListener('click', () => {
        const unassessed = SS_AREAS.filter(a => { const d = patientData.secondary[a.id]; return !d.normal && !d.tags.length && !d.text; });
        const injured = areasInjuredElsewhere();
        const remaining = unassessed.filter(a => !injured.has(a.id));
        const skipped = unassessed.filter(a => injured.has(a.id)).map(a => a.label).join(', ');
        if(remaining.length === 0) {
            if(skipped) alert(`Not marked Normal, because an abnormal finding is already recorded: ${skipped}`);
            return;
        }
        if(!confirm(`Mark these unassessed areas as Normal?\n${remaining.map(a => a.label).join(', ')}${skipped ? `\n\nLeft out, because an abnormal finding is already recorded: ${skipped}` : ''}`)) return;
        remaining.forEach(a => { patientData.secondary[a.id].normal = true; updateSsNormalBtn(a.id); });
        updateNotes();
    });

    // --- MANUAL EDITS TO THE NOTE PANELS ---
    // Once a note panel is edited by hand it is locked: form changes no longer overwrite it until the
    // clinician explicitly discards the edits.
    ['initial', 'secondary'].forEach(panel => {
        const out = getEl(`${panel}NoteOutput`);
        out.addEventListener('input', () => {
            patientData._manualEdits[panel] = out.innerHTML;
            setEditedBanner(panel, true);
            saveState();
        });
    });
    document.querySelectorAll('.regen-btn').forEach(btn => btn.addEventListener('click', () => {
        if(!confirm('Discard your manual edits to this note and regenerate it from the form?')) return;
        patientData._manualEdits[btn.dataset.panel] = null;
        setEditedBanner(btn.dataset.panel, false);
        updateNotes();
    }));

    // --- RESUME / NEW PATIENT PROMPT ---
    const stripMeta = (obj) => { const { _savedAt, _manualEdits, _version, ...rest } = obj; return JSON.stringify(rest); };
    const PRISTINE = stripMeta(patientData);

    // While the question is open nothing behind it can be reached, by mouse or by keyboard
    function showResumeModal(open) {
        const modal = getEl('resume-modal');
        modal.classList.toggle('hidden', !open);
        [...document.body.children].forEach(el => { if(el !== modal) el.inert = open; });
    }
    getEl('btnResumeContinue').addEventListener('click', () => { showResumeModal(false); holdSave = false; });
    getEl('btnResumeNew').addEventListener('click', () => {
        if(!confirm('This permanently deletes the saved record. Start a new patient?')) return;
        clearRecordAndReload();
    });

    function maybeShowResumePrompt() {
        const noteEdited = !!(patientData._manualEdits.initial || patientData._manualEdits.secondary);
        if(stripMeta(patientData) === PRISTINE && !noteEdited) { holdSave = false; return; }
        const savedAt = patientData._savedAt ? new Date(patientData._savedAt) : null;
        getEl('resume-saved-at').textContent = savedAt && !isNaN(savedAt)
            ? `Last saved ${savedAt.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}.`
            : 'Last saved time unknown.';
        const bits = [];
        if(patientData.arrival.time) bits.push(`Arrival ${patientData.arrival.time}`);
        if(patientData.atmist.age) bits.push(`Age ${patientData.atmist.age}`);
        if(patientData.atmist.mech) bits.push(patientData.atmist.mech);
        if(noteEdited) bits.push('Note edited by hand');
        getEl('resume-summary').textContent = bits.length ? bits.join(' · ') : '';
        const old = !savedAt || isNaN(savedAt) || (Date.now() - savedAt.getTime()) > 12 * 3600 * 1000;
        getEl('resume-old-warning').classList.toggle('hidden', !old);
        // The likely choice comes first and in blue: carry on with a recent record, start afresh after an old one
        const PRIMARY = ['bg-blue-600', 'text-white', 'font-black', 'hover:bg-blue-700'];
        const SECONDARY = ['bg-slate-100', 'text-slate-800', 'font-bold', 'border', 'border-slate-300', 'hover:bg-slate-200'];
        const [likely, other] = old ? ['btnResumeNew', 'btnResumeContinue'] : ['btnResumeContinue', 'btnResumeNew'];
        getEl(likely).classList.remove(...SECONDARY); getEl(likely).classList.add(...PRIMARY);
        getEl(other).classList.remove(...PRIMARY); getEl(other).classList.add(...SECONDARY);
        getEl(likely).parentElement.prepend(getEl(likely));
        showResumeModal(true);
        // An old record's likely choice deletes it, so Enter must not trigger it straight away
        getEl(old ? 'resume-title' : likely).focus();
    }

    window.addEventListener('storage', e => {
        if((e.key === STORAGE_KEY || e.key === null) && changedElsewhere()) markStaleTab();
    });
    getEl('btnOtherTabReload').addEventListener('click', () => { suppressSave = true; location.reload(); });

    renderBloodProducts();
    loadState();
    updateNotes(); // before the prompt, while saving is still held
    maybeShowResumePrompt();
});
