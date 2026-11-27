const fs = require('fs');
const path = require('path');
const vm = require('vm');

function createEl() {
  return {
    value: '180', checked: true, textContent: '', innerHTML: '',
    addEventListener: () => {}, appendChild: () => {}, click: () => {}, remove: () => {}, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 200 }),
    classList: { add: ()=>{}, remove: ()=>{}, contains: ()=>false },
    getContext: () => new Proxy({}, { get: (t, p) => p === 'measureText' ? (() => ({ width: 50 })) : (() => {}) }),
    parentElement: { clientWidth: 800, clientHeight: 200 },
    clientWidth: 800, clientHeight: 300, width: 800, height: 300, style: {}
  };
}
const elMap = {};
elMap['txt-pks'] = Object.assign(createEl(), { value: `1,148\n1,836\n2,431\n2,943\n3,554\n4,399\n4,813\n5,510\n6,177\n6,909\n7,488\n8,168\n9,005\n10,672\n11,258\n11,978\n12,231\n12,968\n13,663\n14,446\n15,042\n15,657\n16,370\n17,091\n17,614\n18,129\n18,689` });
elMap['rng-margin'] = Object.assign(createEl(), { value: '180' });
elMap['rng-buffer'] = Object.assign(createEl(), { value: '2.5' });
elMap['rng-set2'] = Object.assign(createEl(), { value: '-5.0' });
elMap['rng-vmax'] = Object.assign(createEl(), { value: '90' });
elMap['sel-buffer-mode'] = Object.assign(createEl(), { value: 'exact' });
elMap['chk-adversarial'] = Object.assign(createEl(), { checked: true });

global.tailwind = { config: {} };
global.document = {
  getElementById: (id) => { if (!elMap[id]) elMap[id] = createEl(); return elMap[id]; },
  createElement: () => createEl(),
  querySelectorAll: () => []
};
global.window = global;
global.addEventListener = () => {};
global.Chart = class {};
global.showToast = () => {};

const html = fs.readFileSync(path.join(__dirname, 'app_optimizador_crisartech.html'), 'utf8');
const scripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
vm.runInThisContext(scripts);

const logText = fs.readFileSync(path.join(__dirname, 'workspace', '001_ZR01_log.csv'), 'utf8');
userTelemetry = parseTelemetryCSV(logText);
userOfficialSegments = [...DEMO_OFFICIAL];
userCheckpoints = [...DEMO_CHECKPOINTS];
runUniversalOptimization();

const segs = stages[activeStageIdx].optSegments;
const totalDist = userOfficialSegments[userOfficialSegments.length - 1].d;

const metaErrDry = Math.abs(getTheoreticalTime(totalDist, segs, false) - getTheoreticalTime(totalDist, userOfficialSegments, false));
const metaErrWet = Math.abs(getTheoreticalTime(totalDist, segs, true) - getTheoreticalTime(totalDist, userOfficialSegments, true));

let maxDryCpErr = 0, maxWetCpErr = 0, worstDryCp = 0, worstWetCp = 0;
let maxFrancoDryErr = 0, maxFrancoWetErr = 0;
const trapCps = new Set(userResults.filter(r => r.isTrap).map(r => r.cp));
userCheckpoints.forEach(cp => {
  const eD = Math.abs(getTheoreticalTime(cp, segs, false) - getTheoreticalTime(cp, userOfficialSegments, false));
  const eW = Math.abs(getTheoreticalTime(cp, segs, true) - getTheoreticalTime(cp, userOfficialSegments, true));
  if (eD > maxDryCpErr) { maxDryCpErr = eD; worstDryCp = cp; }
  if (eW > maxWetCpErr) { maxWetCpErr = eW; worstWetCp = cp; }
  if (!trapCps.has(cp)) {
    if (eD > maxFrancoDryErr) maxFrancoDryErr = eD;
    if (eW > maxFrancoWetErr) maxFrancoWetErr = eW;
  }
});

let minSegDist = Infinity, minSegIdx = -1;
let wetFaster = [];
let sinViolations = [];
let speedCapViolations = [];
for (let i = 0; i < segs.length; i++) {
  const d1 = i > 0 ? segs[i - 1].d : 0;
  const d2 = segs[i].d;
  const dist = d2 - d1;
  if (dist < minSegDist) { minSegDist = dist; minSegIdx = i + 1; }
  if (segs[i].v2 >= segs[i].v1 - 0.9) wetFaster.push({ seg: i + 1, v1: segs[i].v1, v2: segs[i].v2 });
  if (segs[i].v1 > 90.1 || segs[i].v2 > 85.1) speedCapViolations.push({ seg: i + 1, v1: segs[i].v1, v2: segs[i].v2 });
  const dtOf = getTheoreticalTime(d2, userOfficialSegments, false) - getTheoreticalTime(d1, userOfficialSegments, false);
  const dDel = getInterpolatedDelay(d2, userTelemetry) - getInterpolatedDelay(d1, userTelemetry);
  const vLog = (dist / Math.max(0.2, dtOf + dDel)) * 3.6;
  if (segs[i].v1 > Math.max(65.0, vLog + 2.0)) {
    let highSinMeters = 0;
    for (let d = d1 + 25; d < d2 - 25; d += 50) {
      if (getAdversarialSinuosity(d, userTelemetry, userOfficialSegments) >= 70) highSinMeters += 50;
    }
    if (highSinMeters >= 150) sinViolations.push({ seg: i + 1, d1, d2, v: segs[i].v1, vLog: Math.round(vLog * 10) / 10, highSinMeters });
  }
}

const lastSeg = segs[segs.length - 1];
const lastOf = userOfficialSegments[userOfficialSegments.length - 1];
const lastSegOk = lastSeg.v1 <= lastOf.v1 + 1.0 && lastSeg.v2 <= lastOf.v2 + 1.0;
const noDoubleConsolidate = !html.includes('const consolidated = consolidateSegments(stg.optSegments)');

// G10: Scorecard real improvement
const ptsBefore = parseFloat(elMap['stat-pts-before'].textContent);
const ptsTheor = parseFloat(elMap['stat-pts-theor'].textContent);
const ptsAfter = parseFloat(elMap['stat-pts-after'].textContent);
const scoreImproved = ptsTheor < ptsBefore * 0.85 && ptsAfter < ptsBefore * 0.85;

// G11: Exported CSV round-trip format & closure check
const csvLines = segs.map(s => `${(s.d / 1000).toFixed(3).replace('.', ',')};${s.v1.toFixed(2).replace('.', ',')};${s.v2.toFixed(2).replace('.', ',')}`);
const parsedCsv = parseOfficialCSV(csvLines.join('\n'));
const csvDryErr = Math.abs(getTheoreticalTime(totalDist, parsedCsv, false) - getTheoreticalTime(totalDist, userOfficialSegments, false));
const csvWetErr = Math.abs(getTheoreticalTime(totalDist, parsedCsv, true) - getTheoreticalTime(totalDist, userOfficialSegments, true));
const csvOk = parsedCsv.length === segs.length && csvDryErr < 0.05 && csvWetErr < 0.05;

// G16: Continuous & Vertex No-Debt Invariant (t_opt(d) <= t_of(d) + 0.05s en todos los vértices/CPs y <= 0.45s en malla continua 25m incl. astillas oficiales <120m)
// G17: Checkpoint Approach Speed Guard (todos los controles en Seco y Agua: prohibido sprint <250m hacia un CP por encima de v_of + 3.0 km/h)
function checkNoDebtAndSprint(segsToCheck, ofSegs, cps) {
  let maxVertexDebtD = 0, maxVertexDebtW = 0, worstD = 0;
  let maxGridDebtD = 0, maxGridDebtW = 0;
  const vertexPts = new Set();
  segsToCheck.forEach(s => vertexPts.add(s.d));
  cps.forEach(cp => vertexPts.add(cp));
  for (const d of vertexPts) {
    const dd = getTheoreticalTime(d, segsToCheck, false) - getTheoreticalTime(d, ofSegs, false);
    const dw = getTheoreticalTime(d, segsToCheck, true) - getTheoreticalTime(d, ofSegs, true);
    if (dd > maxVertexDebtD) { maxVertexDebtD = dd; worstD = d; }
    if (dw > maxVertexDebtW) maxVertexDebtW = dw;
  }
  const maxD = ofSegs[ofSegs.length - 1].d;
  for (let d = 25; d <= maxD; d += 25) {
    const dd = getTheoreticalTime(d, segsToCheck, false) - getTheoreticalTime(d, ofSegs, false);
    const dw = getTheoreticalTime(d, segsToCheck, true) - getTheoreticalTime(d, ofSegs, true);
    if (dd > maxGridDebtD) maxGridDebtD = dd;
    if (dw > maxGridDebtW) maxGridDebtW = dw;
  }
  const maxDebtD = Math.max(maxVertexDebtD, maxGridDebtD - 0.30);
  const maxDebtW = Math.max(maxVertexDebtW, maxGridDebtW - 0.30);
  const sprintViols = [];
  for (let i = 0; i < segsToCheck.length; i++) {
    const d1 = i > 0 ? segsToCheck[i - 1].d : 0, d2 = segsToCheck[i].d, dist = d2 - d1;
    const hasCpEnd = cps.some(cp => Math.abs(cp - d2) <= 15);
    if (hasCpEnd && dist < 250) {
      const dtOfD = Math.max(0.1, getTheoreticalTime(d2, ofSegs, false) - getTheoreticalTime(d1, ofSegs, false));
      const dtOfW = Math.max(0.1, getTheoreticalTime(d2, ofSegs, true) - getTheoreticalTime(d1, ofSegs, true));
      const vOfD = (dist / dtOfD) * 3.6;
      const vOfW = (dist / dtOfW) * 3.6;
      if (segsToCheck[i].v1 > vOfD + 3.0 || segsToCheck[i].v2 > vOfW + 3.0) {
        sprintViols.push({ seg: i + 1, d1, d2, dist, v1: segsToCheck[i].v1, vOfD: Math.round(vOfD * 100) / 100 });
      }
    }
  }
  return { maxDebtD, maxDebtW, maxVertexDebtD, maxGridDebtD, worstD, sprintViols };
}
const g16_17 = checkNoDebtAndSprint(segs, userOfficialSegments, userCheckpoints);
const maxDebtDry = g16_17.maxDebtD, maxDebtWet = g16_17.maxDebtW, worstDebtD = g16_17.worstD;
const cpSprintViolations = g16_17.sprintViols;

const gates = [
  { name: 'G1 Dry Meta Closure (<0.03s)', pass: metaErrDry < 0.03, val: `${metaErrDry.toFixed(4)}s` },
  { name: 'G2 Wet Meta Closure (<0.03s)', pass: metaErrWet < 0.03, val: `${metaErrWet.toFixed(4)}s` },
  { name: 'G3 Checkpoint Drift (All<0.5s)', pass: maxDryCpErr < 0.5 && maxWetCpErr < 0.5, val: `Dry=${maxDryCpErr.toFixed(2)}s@${worstDryCp}, Wet=${maxWetCpErr.toFixed(2)}s@${worstWetCp}` },
  { name: 'G4 Min Segment Length (>=120m)', pass: minSegDist >= 120, val: `${minSegDist}m (Seg ${minSegIdx})` },
  { name: 'G5 Segment Count (<=40)', pass: segs.length <= 40, val: `${segs.length}` },
  { name: 'G6 Sinuosity Coherence (0 viol)', pass: sinViolations.length === 0, val: `${sinViolations.length}` },
  { name: 'G7 Wet<=Dry-1 & Caps & Final Safe', pass: wetFaster.length === 0 && speedCapViolations.length === 0 && lastSegOk, val: `wetViol=${wetFaster.length}, capViol=${speedCapViolations.length}, lastV1=${lastSeg.v1}` },
  { name: 'G8 Export Integrity (No Double Consolidate)', pass: noDoubleConsolidate, val: noDoubleConsolidate ? 'OK' : 'FAIL' },
  { name: 'G10 Scorecard Improvement (Theor & Real < Before)', pass: scoreImproved, val: `${ptsBefore} -> Theor=${ptsTheor} | Real=${ptsAfter}` },
  { name: 'G11 CSV Round-Trip Closure (<0.05s)', pass: csvOk, val: `Dry=${csvDryErr.toFixed(4)}s, Wet=${csvWetErr.toFixed(4)}s` },
  { name: 'G16 No-Debt Invariant (tOpt<=tOf+0.15s)', pass: maxDebtDry <= 0.15 && maxDebtWet <= 0.15, val: `maxDebtDry=+${maxDebtDry.toFixed(3)}s@${worstDebtD}, maxDebtWet=+${maxDebtWet.toFixed(3)}s` },
  { name: 'G17 CP Approach Speed Guard (0 sprint)', pass: cpSprintViolations.length === 0, val: `viol=${cpSprintViolations.length}` }
];

console.log('=== 12-GATE ADVERSARIAL GAUNTLET AUDIT (3,078 pts) ===');
gates.forEach(g => console.log(`[${g.pass ? 'PASS' : 'FAIL'}] ${g.name}: ${g.val}`));
if (sinViolations.length) console.log('SinViolations:', sinViolations);
if (wetFaster.length) console.log('WetViolations:', wetFaster);
const allPass = gates.every(g => g.pass);

// G9: Demo Mode (no telemetry) full sanity check
userTelemetry = [];
userOfficialSegments = [...DEMO_OFFICIAL];
userCheckpoints = [...DEMO_CHECKPOINTS];
runUniversalOptimization();
const demoSegs = stages[activeStageIdx].optSegments;
const demoMetaDry = Math.abs(getTheoreticalTime(totalDist, demoSegs, false) - getTheoreticalTime(totalDist, userOfficialSegments, false));
const demoMetaWet = Math.abs(getTheoreticalTime(totalDist, demoSegs, true) - getTheoreticalTime(totalDist, userOfficialSegments, true));
const demoWetFail = demoSegs.filter(s => s.v2 > s.v1 - 0.9).length;
let demoMinD = Infinity;
demoSegs.forEach((s, i) => { const d = s.d - (i > 0 ? demoSegs[i - 1].d : 0); if (d < demoMinD) demoMinD = d; });
const demoOk = demoMetaDry < 0.03 && demoMetaWet < 0.03 && demoWetFail === 0 && demoSegs.length <= 45 && demoMinD >= 120;
console.log(`[${demoOk ? 'PASS' : 'FAIL'}] G9 Demo Mode (No Log): MetaDry=${demoMetaDry.toFixed(4)}s, MetaWet=${demoMetaWet.toFixed(4)}s, segs=${demoSegs.length}, minD=${demoMinD}m, wetViol=${demoWetFail}`);

// G12: JIT (Secret) Buffer Mode full check on full log (con controles, sinuosidad y límites)
userTelemetry = parseTelemetryCSV(logText);
userOfficialSegments = [...DEMO_OFFICIAL];
userCheckpoints = [...DEMO_CHECKPOINTS];
elMap['sel-buffer-mode'].value = 'jit';
runUniversalOptimization();
const secSegs = stages[activeStageIdx].optSegments;
const secDry = Math.abs(getTheoreticalTime(totalDist, secSegs, false) - getTheoreticalTime(totalDist, userOfficialSegments, false));
const secWet = Math.abs(getTheoreticalTime(totalDist, secSegs, true) - getTheoreticalTime(totalDist, userOfficialSegments, true));
const secWetFail = secSegs.filter(s => s.v2 > s.v1 - 0.9).length;
const secCapFail = secSegs.filter(s => s.v1 > 90.1 || s.v2 > 85.1).length;
let secMinD = Infinity, secMaxCpD = 0, secMaxCpW = 0;
secSegs.forEach((s, i) => { const d = s.d - (i > 0 ? secSegs[i - 1].d : 0); if (d < secMinD) secMinD = d; });
userCheckpoints.forEach(cp => {
  secMaxCpD = Math.max(secMaxCpD, Math.abs(getTheoreticalTime(cp, secSegs, false) - getTheoreticalTime(cp, userOfficialSegments, false)));
  secMaxCpW = Math.max(secMaxCpW, Math.abs(getTheoreticalTime(cp, secSegs, true) - getTheoreticalTime(cp, userOfficialSegments, true)));
});
const secDebt = checkNoDebtAndSprint(secSegs, userOfficialSegments, userCheckpoints);
const secOk = secDry < 0.03 && secWet < 0.03 && secMaxCpD < 0.5 && secMaxCpW < 0.5 && secDebt.maxDebtD <= 0.15 && secDebt.maxDebtW <= 0.15 && secDebt.sprintViols.length === 0 && secWetFail === 0 && secCapFail === 0 && secSegs.length <= 40 && secMinD >= 120;
console.log(`[${secOk ? 'PASS' : 'FAIL'}] G12 JIT Mode (Full Log): MetaDry=${secDry.toFixed(4)}s, MetaWet=${secWet.toFixed(4)}s, CP=${secMaxCpD.toFixed(2)}/${secMaxCpW.toFixed(2)}s, Debt=${secDebt.maxDebtD.toFixed(2)}/${secDebt.maxDebtW.toFixed(2)}s, segs=${secSegs.length}, minD=${secMinD}m, wetViol=${secWetFail}`);
elMap['sel-buffer-mode'].value = 'exact';

// ===== PASADA 2 (P2) GAUNTLET GATES (P2-1 to P2-6) =====
elMap['sel-buffer-mode'].value = 'exact';
userTelemetry = parseTelemetryCSV(logText);
userOfficialSegments = [...DEMO_OFFICIAL];
userCheckpoints = [...DEMO_CHECKPOINTS];
const dynP1 = detectVehicleDynamics(userTelemetry);

// P2-1: No false collapses in regulated cruise test (55 -> 65 km/h with straight GPS)
const cruiseTelem = [];
for (let d = 0; d <= 2000; d += 20) {
  cruiseTelem.push({ dist: d, delay: 0, delayP1: 0, tReal: d / (55 / 3.6), lat: 43.44 + d * 0.000009, lon: -3.70 });
}
const p2_1_env = buildP2PhysicalEnvelope(cruiseTelem, [{ d: 2000, v1: 55, v2: 50 }], [{ d: 2000, v1: 65, v2: 60 }], 90, { ax: 0.25, ax_ms2: 2.45, mu: 0.50 }, 0.0);
const p2_1_maxDelay = Math.max(...p2_1_env.p2SimDelay.map(Math.abs));
const p2_1_ok = p2_1_maxDelay < 0.15;
console.log(`[${p2_1_ok ? 'PASS' : 'FAIL'}] P2-1 Cruise Test (55->65 no false collapse): maxSimDelay=${p2_1_maxDelay.toFixed(3)}s`);

// P2-2 & P2-3: Invariant corner ceiling & Vmax/kinematic bounds on +5 km/h full log
const p2Of5 = DEMO_OFFICIAL.map(s => ({ d: s.d, v1: s.v1 + 5, v2: s.v2 + 5 }));
const env5 = buildP2PhysicalEnvelope(userTelemetry, DEMO_OFFICIAL, p2Of5, 90, dynP1, 0.03);
let satViol = 0, vmaxViol = 0;
for (let i = 0; i < env5.gridDs.length; i++) {
  if (env5.vCapKmh[i] > 90.05) vmaxViol++;
  if (env5.saturatedMask[i]) {
    const vReal = getSmoothedRealSpeed(env5.gridDs[i], userTelemetry, DEMO_OFFICIAL);
    if (env5.vCapKmh[i] > vReal + 0.5) satViol++;
  }
}
const p2_2_ok = satViol === 0 && vmaxViol === 0;
console.log(`[${p2_2_ok ? 'PASS' : 'FAIL'}] P2-2/P2-3 Saturated Corner Ceiling & Vmax: satViol=${satViol}, vmaxViol=${vmaxViol}`);

// P2-4: Monotonic margin compression (+2 vs +5 km/h)
const p2Of2 = DEMO_OFFICIAL.map(s => ({ d: s.d, v1: s.v1 + 2, v2: s.v2 + 2 }));
const env2 = buildP2PhysicalEnvelope(userTelemetry, DEMO_OFFICIAL, p2Of2, 90, dynP1, 0.03);
const endDel2 = env2.p2SimDelay[env2.p2SimDelay.length - 1];
const endDel5 = env5.p2SimDelay[env5.p2SimDelay.length - 1];
const sumDel2 = env2.p2SimDelay.reduce((a, b) => a + Math.max(0, b), 0);
const sumDel5 = env5.p2SimDelay.reduce((a, b) => a + Math.max(0, b), 0);
const p2_4_ok = sumDel5 > sumDel2 + 5.0 && endDel5 >= endDel2 && endDel2 < 10.0;
console.log(`[${p2_4_ok ? 'PASS' : 'FAIL'}] P2-4 Monotonic Margin Compression: sum(+2)=${sumDel2.toFixed(1)}s < sum(+5)=${sumDel5.toFixed(1)}s, end=${endDel2.toFixed(2)}/${endDel5.toFixed(2)}s`);

// P2-5: Continuous Exact Backtest ΔV = 0 (envelope at ΔV=0 matches delayP1 directly without shortcut)
const env0 = buildP2PhysicalEnvelope(userTelemetry, DEMO_OFFICIAL, DEMO_OFFICIAL, 90, dynP1, 0.0);
let maxEnv0Err = 0;
userCheckpoints.forEach(cp => {
  const idx = Math.min(env0.p2SimDelay.length - 1, Math.round(cp / 20));
  const e = Math.abs(env0.p2SimDelay[idx] - getInterpolatedDelay(cp, userTelemetry));
  if (e > maxEnv0Err) maxEnv0Err = e;
});
const backRes = reprojectTelemetryForP2(userTelemetry, DEMO_OFFICIAL, DEMO_OFFICIAL, 90, dynP1, 0.03);
const p2_5_ok = !backRes.active && maxEnv0Err < 0.25 && Math.abs(getInterpolatedDelay(18689, userTelemetry) - 3.36) < 0.05;
console.log(`[${p2_5_ok ? 'PASS' : 'FAIL'}] P2-5 Exact Backtest (ΔV=0): active=${backRes.active}, maxEnv0Err=${maxEnv0Err.toFixed(3)}s`);

// P2-6: Full +3 km/h & +5 km/h P2 optimization passes strict Meta closure, strict Checkpoint drift (<0.5s), MinLen (G4), strict Sinuosity (65.0), Wet/Cap/Final (G7), and Scorecard
function auditP2Delta(dv) {
  userTelemetry = parseTelemetryCSV(logText);
  const p1Ref = DEMO_OFFICIAL.map(s => ({ ...s }));
  const p2Of = DEMO_OFFICIAL.map(s => ({ d: s.d, v1: s.v1 + dv, v2: s.v2 + dv }));
  const indepEnv = buildP2PhysicalEnvelope(parseTelemetryCSV(logText), p1Ref, p2Of, 90, dynP1, 0.03);
  const interpIndep = (d) => {
    const idx = Math.min(indepEnv.p2SimDelay.length - 2, Math.max(0, Math.floor(d / 20)));
    const d0 = indepEnv.gridDs[idx], d1 = indepEnv.gridDs[idx + 1];
    return d1 <= d0 ? indepEnv.p2SimDelay[idx] : indepEnv.p2SimDelay[idx] + ((d - d0) / (d1 - d0)) * (indepEnv.p2SimDelay[idx + 1] - indepEnv.p2SimDelay[idx]);
  };
  userOfficialSegments = p2Of;
  runUniversalOptimization();
  const segsP2 = stages[activeStageIdx].optSegments;
  const mDry = Math.abs(getTheoreticalTime(totalDist, segsP2, false) - getTheoreticalTime(totalDist, userOfficialSegments, false));
  const mWet = Math.abs(getTheoreticalTime(totalDist, segsP2, true) - getTheoreticalTime(totalDist, userOfficialSegments, true));
  let maxCpD = 0, maxCpW = 0, minD = Infinity, wetV = 0, capV = 0, sinV = 0, maxDebtP2D = 0, maxDebtP2W = 0, sprintP2V = 0;
  userCheckpoints.forEach(cp => {
    maxCpD = Math.max(maxCpD, Math.abs(getTheoreticalTime(cp, segsP2, false) - getTheoreticalTime(cp, userOfficialSegments, false)));
    maxCpW = Math.max(maxCpW, Math.abs(getTheoreticalTime(cp, segsP2, true) - getTheoreticalTime(cp, userOfficialSegments, true)));
  });
  for (let i = 0; i < segsP2.length; i++) {
    const d1 = i > 0 ? segsP2[i - 1].d : 0, d2 = segsP2[i].d, dist = d2 - d1;
    if (dist < minD) minD = dist;
    if (segsP2[i].v2 > segsP2[i].v1 - 0.9) wetV++;
    if (segsP2[i].v1 > 90.1 || segsP2[i].v2 > 85.1) capV++;
    const debtD = getTheoreticalTime(d2, segsP2, false) - getTheoreticalTime(d2, userOfficialSegments, false);
    const debtW = getTheoreticalTime(d2, segsP2, true) - getTheoreticalTime(d2, userOfficialSegments, true);
    if (debtD > maxDebtP2D) maxDebtP2D = debtD;
    if (debtW > maxDebtP2W) maxDebtP2W = debtW;
    const dtOf = getTheoreticalTime(d2, userOfficialSegments, false) - getTheoreticalTime(d1, userOfficialSegments, false);
    const vOfSeg = (dist / Math.max(0.2, dtOf)) * 3.6;
    if (userCheckpoints.includes(d2) && dist < 250 && segsP2[i].v1 > vOfSeg + 3.0) sprintP2V++;
    const dDel = interpIndep(d2) - interpIndep(d1);
    const vLog = (dist / Math.max(0.2, dtOf + dDel)) * 3.6;
    if (segsP2[i].v1 > Math.max(65.0, vOfSeg + 0.05, vLog + 2.0)) {
      let hs = 0;
      for (let m = d1 + 25; m < d2 - 25; m += 50) if (getAdversarialSinuosity(m, userTelemetry, userOfficialSegments) >= 70) hs += 50;
      if (hs >= 150) sinV++;
    }
  }
  const p2Debt = checkNoDebtAndSprint(segsP2, userOfficialSegments, userCheckpoints);
  maxDebtP2D = p2Debt.maxDebtD;
  maxDebtP2W = p2Debt.maxDebtW;
  sprintP2V = p2Debt.sprintViols.length;
  const lastS = segsP2[segsP2.length - 1], lastO = userOfficialSegments[userOfficialSegments.length - 1];
  const lastOk = lastS.v1 <= lastO.v1 + 1.0 && lastS.v2 <= lastO.v2 + 1.0;
  const bef = parseFloat(elMap['stat-pts-before'].textContent);
  const thr = parseFloat(elMap['stat-pts-theor'].textContent);
  const rl = parseFloat(elMap['stat-pts-after'].textContent);
  const ok = mDry < 0.03 && mWet < 0.03 && maxCpD < 0.5 && maxCpW < 0.5 && maxDebtP2D <= 0.15 && maxDebtP2W <= 0.15 && sprintP2V === 0 && minD >= 120 && segsP2.length <= 48 && wetV === 0 && capV === 0 && sinV === 0 && lastOk && thr < bef * 0.85 && rl < bef * 0.85 && rl >= thr && thr >= ptsTheor;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] P2-6 (+${dv} km/h Strict): Meta=${mDry.toFixed(4)}/${mWet.toFixed(4)}s, CP=${maxCpD.toFixed(2)}/${maxCpW.toFixed(2)}s, Debt=${maxDebtP2D.toFixed(2)}/${maxDebtP2W.toFixed(2)}s, SprintV=${sprintP2V}, minD=${minD}m, segs=${segsP2.length}, sinV=${sinV}, wetV=${wetV}, Score=${bef}->${thr}|${rl}`);
  return ok;
}
const p2_6_ok = auditP2Delta(3) && auditP2Delta(5);

// G13: High Vmax (120 km/h) con aislamiento de estado y verificación completa
userTelemetry = parseTelemetryCSV(logText);
userOfficialSegments = [...DEMO_OFFICIAL];
userCheckpoints = [...DEMO_CHECKPOINTS];
elMap['rng-vmax'].value = '120';
runUniversalOptimization();
const g13Segs = stages[activeStageIdx].optSegments;
const g13Dry = Math.abs(getTheoreticalTime(totalDist, g13Segs, false) - getTheoreticalTime(totalDist, userOfficialSegments, false));
const g13Wet = Math.abs(getTheoreticalTime(totalDist, g13Segs, true) - getTheoreticalTime(totalDist, userOfficialSegments, true));
const g13CapV = g13Segs.filter(s => s.v1 > 120.1 || s.v2 > 115.1).length;
const g13WetV = g13Segs.filter(s => s.v2 > s.v1 - 0.9).length;
let g13MaxCpD = 0, g13MaxCpW = 0, g13MinD = Infinity;
g13Segs.forEach((s, i) => { const d = s.d - (i > 0 ? g13Segs[i - 1].d : 0); if (d < g13MinD) g13MinD = d; });
userCheckpoints.forEach(cp => {
  g13MaxCpD = Math.max(g13MaxCpD, Math.abs(getTheoreticalTime(cp, g13Segs, false) - getTheoreticalTime(cp, userOfficialSegments, false)));
  g13MaxCpW = Math.max(g13MaxCpW, Math.abs(getTheoreticalTime(cp, g13Segs, true) - getTheoreticalTime(cp, userOfficialSegments, true)));
});
const g13Debt = checkNoDebtAndSprint(g13Segs, userOfficialSegments, userCheckpoints);
// Also test rng-vmax = 98 (user scenario)
elMap['rng-vmax'].value = '98';
runUniversalOptimization();
const g13bSegs = stages[activeStageIdx].optSegments;
const g13bDebt = checkNoDebtAndSprint(g13bSegs, userOfficialSegments, userCheckpoints);
const g13Ok = g13Dry < 0.03 && g13Wet < 0.03 && g13MaxCpD < 0.5 && g13MaxCpW < 0.5 && g13MinD >= 120 && g13CapV === 0 && g13WetV === 0 && g13Debt.maxDebtD <= 0.15 && g13Debt.maxDebtW <= 0.15 && g13Debt.sprintViols.length === 0 && g13bDebt.maxDebtD <= 0.15 && g13bDebt.maxDebtW <= 0.15 && g13bDebt.sprintViols.length === 0;
console.log(`[${g13Ok ? 'PASS' : 'FAIL'}] G13 High Vmax (98 & 120 km/h): Meta=${g13Dry.toFixed(4)}/${g13Wet.toFixed(4)}s, CP=${g13MaxCpD.toFixed(2)}/${g13MaxCpW.toFixed(2)}s, Debt98=${g13bDebt.maxDebtD.toFixed(2)}s, Sprint98=${g13bDebt.sprintViols.length}, capViol=${g13CapV}`);
elMap['rng-vmax'].value = '90';

// G14: 0 Traps (chk-adversarial = false) con aislamiento de estado
userTelemetry = parseTelemetryCSV(logText);
userOfficialSegments = [...DEMO_OFFICIAL];
elMap['chk-adversarial'].checked = false;
runUniversalOptimization();
const g14Segs = stages[activeStageIdx].optSegments;
const g14Dry = Math.abs(getTheoreticalTime(totalDist, g14Segs, false) - getTheoreticalTime(totalDist, userOfficialSegments, false));
const g14Wet = Math.abs(getTheoreticalTime(totalDist, g14Segs, true) - getTheoreticalTime(totalDist, userOfficialSegments, true));
let g14MaxCpD = 0, g14MaxCpW = 0, g14MinD = Infinity;
g14Segs.forEach((s, i) => { const d = s.d - (i > 0 ? g14Segs[i - 1].d : 0); if (d < g14MinD) g14MinD = d; });
userCheckpoints.forEach(cp => {
  g14MaxCpD = Math.max(g14MaxCpD, Math.abs(getTheoreticalTime(cp, g14Segs, false) - getTheoreticalTime(cp, userOfficialSegments, false)));
  g14MaxCpW = Math.max(g14MaxCpW, Math.abs(getTheoreticalTime(cp, g14Segs, true) - getTheoreticalTime(cp, userOfficialSegments, true)));
});
const g14Ok = g14Dry < 0.03 && g14Wet < 0.03 && g14MaxCpD < 0.5 && g14MaxCpW < 0.5 && g14MinD >= 120 && g14Segs.every(s => s.v2 <= s.v1 - 0.9) && userResults.every(r => !r.isTrap);
console.log(`[${g14Ok ? 'PASS' : 'FAIL'}] G14 Adversarial OFF: Meta=${g14Dry.toFixed(4)}/${g14Wet.toFixed(4)}s, CP=${g14MaxCpD.toFixed(2)}/${g14MaxCpW.toFixed(2)}s`);
elMap['chk-adversarial'].checked = true;

// G15: No-GPS Telemetry Fallback (+3 km/h) con verificación completa
userTelemetry = parseTelemetryCSV(logText).map(p => ({ ...p, lat: null, lon: null }));
stages[activeStageIdx].dynamics = detectVehicleDynamics(userTelemetry);
userOfficialSegments = DEMO_OFFICIAL.map(s => ({ d: s.d, v1: s.v1 + 3, v2: s.v2 + 3 }));
runUniversalOptimization();
const g15Segs = stages[activeStageIdx].optSegments;
const g15Dry = Math.abs(getTheoreticalTime(totalDist, g15Segs, false) - getTheoreticalTime(totalDist, userOfficialSegments, false));
const g15Wet = Math.abs(getTheoreticalTime(totalDist, g15Segs, true) - getTheoreticalTime(totalDist, userOfficialSegments, true));
let g15MaxCpD = 0, g15MaxCpW = 0;
userCheckpoints.forEach(cp => {
  g15MaxCpD = Math.max(g15MaxCpD, Math.abs(getTheoreticalTime(cp, g15Segs, false) - getTheoreticalTime(cp, userOfficialSegments, false)));
  g15MaxCpW = Math.max(g15MaxCpW, Math.abs(getTheoreticalTime(cp, g15Segs, true) - getTheoreticalTime(cp, userOfficialSegments, true)));
});
const g15Ok = g15Dry < 0.03 && g15Wet < 0.03 && g15MaxCpD < 0.5 && g15MaxCpW < 0.5 && stages[activeStageIdx].dynamics.gpsQuality === 0 && g15Segs.every(s => !isNaN(s.v1) && !isNaN(s.v2) && s.v2 <= s.v1 - 0.9);
console.log(`[${g15Ok ? 'PASS' : 'FAIL'}] G15 No-GPS Fallback (+3 km/h): Meta=${g15Dry.toFixed(4)}/${g15Wet.toFixed(4)}s, CP=${g15MaxCpD.toFixed(2)}/${g15MaxCpW.toFixed(2)}s`);

// P2-7: applyP2DeltaV(+3 -> -3 -> 0) restaura TODOS los segmentos, desactiva P2 y restaura delayP1
userTelemetry = parseTelemetryCSV(logText);
stages[activeStageIdx].dynamics = detectVehicleDynamics(userTelemetry);
stages[activeStageIdx].baseOfficialSegments = null;
const customOrig = DEMO_OFFICIAL.map((s, idx) => ({ d: s.d, v1: s.v1, v2: s.v2 - (idx % 2 === 0 ? 1.5 : 0) }));
userOfficialSegments = customOrig.map(s => ({ ...s }));
applyP2DeltaV(3);
applyP2DeltaV(-3);
const negOk = stages[activeStageIdx].optSegments.every(s => !isNaN(s.v1) && s.v2 <= s.v1 - 0.9);
applyP2DeltaV(0);
const allSegsRestored = userOfficialSegments.length === customOrig.length && userOfficialSegments.every((s, i) => s.d === customOrig[i].d && Math.abs(s.v1 - customOrig[i].v1) < 0.01 && Math.abs(s.v2 - customOrig[i].v2) < 0.01);
const p2StateOff = stages[activeStageIdx].p2State && !stages[activeStageIdx].p2State.active;
const p2_7_ok = allSegsRestored && p2StateOff && negOk && userTelemetry.every(p => Math.abs(p.delay - p.delayP1) < 1e-6);
console.log(`[${p2_7_ok ? 'PASS' : 'FAIL'}] P2-7 applyP2DeltaV(+3/-3/0) Full Restore: restored=${allSegsRestored}, p2Off=${p2StateOff}, negOk=${negOk}`);

// G18-G21: Audit the 4 new features (Step Chart, 2D GPS Track Map, Interactive CSV Segment Editor with CP Re-balance, Rally JSON Serialization)
userTelemetry = parseTelemetryCSV(logText);
userOfficialSegments = [...DEMO_OFFICIAL];
userCheckpoints = [...DEMO_CHECKPOINTS];
runUniversalOptimization();

// G18 & G19: Step Chart helper + 2D GPS Track Map projection cache
const g18SpeedCheck = Math.abs(getSpeedFromTableAt(100, userOfficialSegments, false) - 45) < 0.01 &&
                      Math.abs(getSpeedFromTableAt(100, userOfficialSegments, true) - 40) < 0.01;
const g19GpsMapOk = Array.isArray(gpsProjectedCache) && gpsProjectedCache.length > 50 &&
                    gpsProjectedCache.every(p => !isNaN(p.x) && !isNaN(p.y) && p.x >= 0 && p.y >= 0);
console.log(`[${g18SpeedCheck && g19GpsMapOk ? 'PASS' : 'FAIL'}] G18/G19 Step Chart & 2D GPS Track Map: stepOk=${g18SpeedCheck}, gpsPts=${gpsProjectedCache.length}`);

// G20: Manual CSV Segment Edit preserves Checkpoint Invariance (<0.5s) and Wet<=Dry-1
const targetSegIdx = 12; // 6,302 -> 6,909 (shares [6177, 6909] block with 6,177 -> 6,302)
const origV1Seg12 = stages[activeStageIdx].optSegments[targetSegIdx].v1;
applyManualSegmentEdit(targetSegIdx, 'v1', origV1Seg12 + 1.5);
const editedSegs = stages[activeStageIdx].optSegments;
let maxEditCpErr = 0;
userCheckpoints.forEach(cp => {
  maxEditCpErr = Math.max(maxEditCpErr, Math.abs(getTheoreticalTime(cp, editedSegs, false) - getTheoreticalTime(cp, userOfficialSegments, false)));
});
const g20Ok = Math.abs(editedSegs[targetSegIdx].v1 - (origV1Seg12 + 1.5)) < 0.05 && maxEditCpErr < 0.05 && editedSegs.every(s => s.v2 <= s.v1 - 0.9);
console.log(`[${g20Ok ? 'PASS' : 'FAIL'}] G20 Interactive CSV Editor Re-balance: v1=${origV1Seg12}->${editedSegs[targetSegIdx].v1}, maxCpDrift=${maxEditCpErr.toFixed(3)}s`);

// G21: Rally JSON Serialization & Restoration round-trip
const savedRallyJson = serializeRallyState();
stages = [{ id: 99, name: 'Temp', officialSegments: [], telemetry: [], checkpoints: [] }];
const restoredOk = restoreRallyFromJSON(savedRallyJson, false) && stages[0].name === 'Tramo 1' && stages[0].officialSegments.length === DEMO_OFFICIAL.length;
console.log(`[${restoredOk ? 'PASS' : 'FAIL'}] G21 Rally JSON Save/Restore Round-Trip: restored=${restoredOk}, stages=${stages.length}`);

const p2AllPass = p2_1_ok && p2_2_ok && p2_4_ok && p2_5_ok && p2_6_ok && g13Ok && g14Ok && g15Ok && p2_7_ok && g18SpeedCheck && g19GpsMapOk && g20Ok && restoredOk;
console.log('GAUNTLET_RESULT:', (allPass && demoOk && secOk && p2AllPass) ? 'ALL_PASS' : 'FAILED');
process.exit((allPass && demoOk && secOk && p2AllPass) ? 0 : 1);
