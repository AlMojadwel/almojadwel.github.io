// Smart Scheduler 3.5.13 — High-Performance Web Worker & Node.js Optimization Engine
// Exact Evaluation Parity + Strict Monotonic Deadline + Dynamic dayScratch + Hybrid studentCost
// + Differential greedyDaySwaps + Tabu with Aspiration + ALNS (Regret-2 & MRV) + Path Relinking + Cooperative Elite Sharing

let stopRequested = false;
let pendingEliteInjections = [];

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = function (ev) {
    const msg = ev.data || {};
    if (msg.type === 'stop') {
      stopRequested = true;
      return;
    }
    if (msg.type === 'inject_elite') {
      if (msg.assign && Array.isArray(msg.assign)) {
        pendingEliteInjections.push({ assign: msg.assign, obj: msg.obj, h3: msg.h3 });
        if (pendingEliteInjections.length > 6) pendingEliteInjections.shift();
      }
      return;
    }
    if (msg.type === 'start') {
      stopRequested = false;
      pendingEliteInjections = [];
      try {
        runOptimization(msg.payload, function (out) {
          self.postMessage(out);
        }, function () { return stopRequested; });
      } catch (err) {
        self.postMessage({ type: 'error', error: (err && err.message) ? err.message : String(err) });
      }
    }
  };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nowMs() {
  return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

function runOptimization(cfg, emit, isStopRequested, syncMode) {
  const tStart = nowMs();
  const numGroups = cfg.numGroups;
  const numDays = cfg.numDays;
  const groupTarget = Int32Array.from(cfg.groupTarget || []);
  const groupStudentCount = Int32Array.from(cfg.groupStudentCount || []);
  const maxCap = cfg.maxStudentsPerDay || 0;
  const fairness = cfg.fairnessMultiConsec !== false;
  const fairnessMode = (cfg.fairnessMode === 'progressive') ? 'progressive' : 'standard';
  const c3Mode = cfg.consecutive3Mode || 'hard';
  const unlimited = cfg.timeLimitSeconds === null || cfg.timeLimitSeconds === undefined || cfg.timeLimitSeconds <= 0;
  const timeLimitMs = unlimited ? Infinity : Math.max(500, cfg.timeLimitSeconds * 1000);
  const deadlineMs = unlimited ? Infinity : (tStart + timeLimitMs);
  function isExpired() {
    return isStopRequested() || nowMs() >= deadlineMs;
  }
  const plateauStopMs = (cfg.autoStopPlateauSeconds && cfg.autoStopPlateauSeconds > 0) ? (cfg.autoStopPlateauSeconds * 1000) : Infinity;
  const dayRestBonus = Int32Array.from(cfg.dayRestBonus || []);
  const gapMat = Int32Array.from(cfg.gapMat || []);
  const seedUsed = (cfg.seed !== undefined && cfg.seed !== null) ? (cfg.seed >>> 0) : 1337;
  const repairMode = cfg.repairMode || 'both'; // 'both' | 'regret2' | 'mrvGreedy'
  const enableElitePool = cfg.enableElitePool !== false;
  const seedMode = cfg.seedMode || 'standard'; // 'standard' | 'student_aware'
  const isEnW = cfg.lang === 'en';
  function trW(ar, en) { return isEnW ? en : ar; }

  // 1. Hard conflict adjacency (respects manual overrides)
  const confAdjArr = Array.from({ length: numGroups }, () => []);
  const confMatrix = new Uint8Array(numGroups * numGroups);
  const confEdges = cfg.confEdges || [];
  for (let i = 0; i < confEdges.length; i++) {
    const ga = confEdges[i][0], gb = confEdges[i][1];
    if (ga === gb) continue;
    if (!confMatrix[ga * numGroups + gb]) {
      confMatrix[ga * numGroups + gb] = 1;
      confMatrix[gb * numGroups + ga] = 1;
      confAdjArr[ga].push(gb);
      confAdjArr[gb].push(ga);
    }
  }
  const confAdjT = confAdjArr.map(a => Int32Array.from(a));
  const slotsPerDay = (cfg.slotsPerDay === 2) ? 2 : 1;
  const hardTarget = (cfg.hardTarget !== undefined && cfg.hardTarget !== null) ? Number(cfg.hardTarget) : 3;
  const groupIsEasy = (cfg.groupIsEasy && cfg.groupIsEasy.length === numGroups) ? Uint8Array.from(cfg.groupIsEasy) : null;
  function pairGapPenW(gapEff, targetDest) {
    if (gapEff === 0) return 15 + 10 * targetDest;
    const sf = targetDest - gapEff;
    return sf > 0 ? (sf * sf) : 0;
  }
  const numCalDays = (slotsPerDay === 2) ? (numDays >> 1) : numDays;
  const sameDayAdjArr = Array.from({ length: numGroups }, () => []);
  const sameDayMatrix = (slotsPerDay === 2) ? new Uint8Array(numGroups * numGroups) : null;
  if (slotsPerDay === 2) {
    const sdEdges = cfg.sameDayEdges || [];
    for (let i = 0; i < sdEdges.length; i++) {
      const ga = sdEdges[i][0], gb = sdEdges[i][1];
      if (ga === gb) continue;
      if (!sameDayMatrix[ga * numGroups + gb]) {
        sameDayMatrix[ga * numGroups + gb] = 1;
        sameDayMatrix[gb * numGroups + ga] = 1;
        sameDayAdjArr[ga].push(gb);
        sameDayAdjArr[gb].push(ga);
      }
    }
  }
  const sameDayAdjT = sameDayAdjArr.map(a => Int32Array.from(a));
  const hasAllowedMask = !!(cfg.allowedDayMask && cfg.allowedDayMask.length === numGroups * numDays);
  const allowedMask = hasAllowedMask ? Uint8Array.from(cfg.allowedDayMask) : null;
  const allowedCount = hasAllowedMask ? new Int32Array(numGroups) : null;
  if (hasAllowedMask) {
    for (let g = 0; g < numGroups; g++) {
      let c = 0;
      const off = g * numDays;
      for (let d = 0; d < numDays; d++) if (allowedMask[off + d]) c++;
      allowedCount[g] = c;
    }
  }

  // 2. Exact directional quadratic-shortfall penalty edges: [ga, gb, fwd0..fwd6, rev0..rev6] with ga < gb
  const worstPossiblePenalty = cfg.worstPossiblePenalty || 0;
  const evaluatedStudentCount = cfg.evaluatedStudentCount || 0;
  const penEdges = cfg.penEdges || [];
  const numPenEdges = penEdges.length;
  const peGa = new Int32Array(numPenEdges);
  const peGb = new Int32Array(numPenEdges);
  // Flat 7-slot stride per edge for O(1) cache-friendly lookup across gaps 0..6
  const peFwd = new Int32Array(numPenEdges * 7);
  const peRev = new Int32Array(numPenEdges * 7);
  const peSameDay = new Int32Array(numPenEdges);
  const penIncArr = Array.from({ length: numGroups }, () => []);

  for (let i = 0; i < numPenEdges; i++) {
    const e = penEdges[i];
    peGa[i] = e[0]; peGb[i] = e[1];
    const base7 = i * 7;
    for (let gGap = 0; gGap <= 6; gGap++) {
      peFwd[base7 + gGap] = e[2 + gGap] || 0;
      peRev[base7 + gGap] = e[9 + gGap] || 0;
    }
    peSameDay[i] = e[16] || 0;
    penIncArr[e[0]].push(i);
    penIncArr[e[1]].push(i);
  }
  const penIncT = penIncArr.map(a => Int32Array.from(a));

  function penEdgeCost(eIdx, da, db) {
    if (da === db) return 0;
    if (da < db) {
      const gEff = gapMat[da * numDays + db];
      if (gEff === -2) return peSameDay[eIdx];
      return (gEff >= 0 && gEff <= 6) ? peFwd[eIdx * 7 + gEff] : 0;
    } else {
      const gEff = gapMat[db * numDays + da];
      if (gEff === -2) return peSameDay[eIdx];
      return (gEff >= 0 && gEff <= 6) ? peRev[eIdx * 7 + gEff] : 0;
    }
  }

  // 3. Student patterns (unique group lists + actual written courseCount + multiplicity)
  const rawPatterns = cfg.studentPatterns || [];
  const numStudents = rawPatterns.length;
  const studentEnr = new Array(numStudents);
  const studentCourseCnt = new Int32Array(numStudents);
  const studentMult = new Int32Array(numStudents);
  const studentRawCnt = new Int32Array(numStudents);
  let maxEnrLen = 1;
  const groupToStudents = Array.from({ length: numGroups }, () => []);
  for (let s = 0; s < numStudents; s++) {
    const enr = Int32Array.from(rawPatterns[s].enr);
    studentEnr[s] = enr;
    studentCourseCnt[s] = rawPatterns[s].courseCount || enr.length;
    studentMult[s] = rawPatterns[s].mult || 1;
    studentRawCnt[s] = rawPatterns[s].rawCount || rawPatterns[s].mult || 1;
    if (enr.length > maxEnrLen) maxEnrLen = enr.length;
    for (let k = 0; k < enr.length; k++) groupToStudents[enr[k]].push(s);
  }
  const groupToStudentsT = groupToStudents.map(a => Int32Array.from(a));

  // Dynamic single-allocation scratch buffers (ZERO fixed 32-item limit!)
  const dayScratch = new Int32Array(maxEnrLen);
  const easyScratch = new Uint8Array(maxEnrLen);
  const dayPresStamp = new Int32Array(numDays);
  const dayPresCnt = new Uint8Array(numDays);
  const dayPresNonEasy = new Uint8Array(numDays);
  let dayPresCounter = 1;

  // Hybrid exact studentCost: insertion sort for small len (<=10), O(len + D) bucket scan for large len (>10)
  function studentCost(sIdx, assign, activeC3Mode) {
    const enr = studentEnr[sIdx];
    const len = enr.length;
    if (len < 3) return [0, 0];
    const mult = studentMult[sIdx];
    const rawCnt = studentRawCnt[sIdx];
    const cCount = studentCourseCnt[sIdx];
    let run = 1;
    let consecP = 0;
    let sc = 0;
    let h3 = 0;

    if (len <= 10) {
      let validLen = 0;
      for (let i = 0; i < len; i++) {
        const gId = enr[i];
        const rawD = assign[gId];
        if (rawD >= 0) {
          dayScratch[validLen] = (slotsPerDay === 2) ? (rawD & ~1) : rawD;
          if (slotsPerDay === 2) easyScratch[validLen] = groupIsEasy ? groupIsEasy[gId] : 1;
          validLen++;
        }
      }
      if (validLen < 3) return [0, 0];
      for (let i = 1; i < validLen; i++) {
        const v = dayScratch[i];
        const ev = (slotsPerDay === 2) ? easyScratch[i] : 1;
        let j = i - 1;
        while (j >= 0 && dayScratch[j] > v) {
          dayScratch[j + 1] = dayScratch[j];
          if (slotsPerDay === 2) easyScratch[j + 1] = easyScratch[j];
          j--;
        }
        dayScratch[j + 1] = v;
        if (slotsPerDay === 2) easyScratch[j + 1] = ev;
      }
      let prev = dayScratch[0];
      let prevBeforeCur = -1;
      let curCount = 1;
      let curAllEasy = (slotsPerDay === 2) ? (easyScratch[0] === 1) : true;
      for (let i = 1; i < validLen; i++) {
        const curD = dayScratch[i];
        if (curD === prev) {
          curCount++;
          if (slotsPerDay === 2 && easyScratch[i] === 0) curAllEasy = false;
          continue;
        }
        if (slotsPerDay === 2 && curCount >= 2 && prevBeforeCur !== -1) {
          const combT = curAllEasy ? hardTarget : Math.min(7, hardTarget + 1);
          sc += pairGapPenW(gapMat[prevBeforeCur * numDays + prev], combT) * mult;
        }
        if (gapMat[prev * numDays + curD] === 0) {
          consecP++;
          run++;
          if (run >= 3) {
            if (activeC3Mode === 'hard') h3 += rawCnt;
            else if (activeC3Mode === 'soft') sc += 250 * mult;
          }
        } else {
          run = 1;
        }
        prevBeforeCur = prev;
        prev = curD;
        curCount = 1;
        curAllEasy = (slotsPerDay === 2) ? (easyScratch[i] === 1) : true;
      }
      if (slotsPerDay === 2 && curCount >= 2 && prevBeforeCur !== -1) {
        const combT = curAllEasy ? hardTarget : Math.min(7, hardTarget + 1);
        sc += pairGapPenW(gapMat[prevBeforeCur * numDays + prev], combT) * mult;
      }
    } else {
      dayPresCounter++;
      if (dayPresCounter >= 2147483000) { dayPresStamp.fill(0); dayPresCounter = 1; }
      let minD = numDays, maxD = -1;
      for (let i = 0; i < len; i++) {
        const gId = enr[i];
        const rawD = assign[gId];
        if (rawD >= 0) {
          const d = (slotsPerDay === 2) ? (rawD & ~1) : rawD;
          if (dayPresStamp[d] !== dayPresCounter) {
            dayPresStamp[d] = dayPresCounter;
            dayPresCnt[d] = 1;
            dayPresNonEasy[d] = (slotsPerDay === 2 && groupIsEasy && !groupIsEasy[gId]) ? 1 : 0;
          } else {
            dayPresCnt[d]++;
            if (slotsPerDay === 2 && groupIsEasy && !groupIsEasy[gId]) dayPresNonEasy[d] = 1;
          }
          if (d < minD) minD = d;
          if (d > maxD) maxD = d;
        }
      }
      if (maxD <= minD) return [0, 0];
      let prev = minD;
      for (let d = minD + 1; d <= maxD; d++) {
        if (dayPresStamp[d] !== dayPresCounter) continue;
        const g = gapMat[prev * numDays + d];
        if (slotsPerDay === 2 && dayPresCnt[d] >= 2) {
          const combT = dayPresNonEasy[d] ? Math.min(7, hardTarget + 1) : hardTarget;
          sc += pairGapPenW(g, combT) * mult;
        }
        if (g === 0) {
          consecP++;
          run++;
          if (run >= 3) {
            if (activeC3Mode === 'hard') h3 += rawCnt;
            else if (activeC3Mode === 'soft') sc += 250 * mult;
          }
        } else {
          run = 1;
        }
        prev = d;
      }
    }

    if (fairness && cCount >= 4 && consecP >= 2) {
      const fUnit = (fairnessMode === 'progressive') ? (100 + (consecP - 2) * 300) : ((consecP - 1) * 40);
      sc += fUnit * mult;
    }
    return [sc, h3];
  }

  function evalFull(assign, activeC3Mode) {
    let score = 0;
    for (let i = 0; i < numPenEdges; i++) {
      score += penEdgeCost(i, assign[peGa[i]], assign[peGb[i]]);
    }
    let hardC3 = 0;
    for (let s = 0; s < numStudents; s++) {
      const r = studentCost(s, assign, activeC3Mode);
      score += r[0];
      hardC3 += r[1];
    }
    return [score, hardC3];
  }

  // Instrumentation
  const inst = {
    seed: seedUsed,
    seedMs: 0,
    firstFeasibleMs: null,
    operators: {
      single: { tried: 0, feasible: 0, accepted: 0, improvedGlobal: 0, totalDeltaImproved: 0 },
      swap2: { tried: 0, feasible: 0, accepted: 0, improvedGlobal: 0, totalDeltaImproved: 0 },
      kempe: { tried: 0, feasible: 0, accepted: 0, improvedGlobal: 0, totalDeltaImproved: 0 },
      daySwap: { tried: 0, feasible: 0, accepted: 0, improvedGlobal: 0, totalDeltaImproved: 0 },
      dayShift: { tried: 0, feasible: 0, accepted: 0, improvedGlobal: 0, totalDeltaImproved: 0 },
      day2Opt: { tried: 0, feasible: 0, accepted: 0, improvedGlobal: 0, totalDeltaImproved: 0 }
    },
    ruinAndRecreate: {
      attempts: 0,
      failedNullCount: 0,
      succeededCount: 0,
      improvedAfterRestart: 0,
      repairWins: { regret2: 0, mrvGreedy: 0 },
      repairTimeMs: 0,
      repairAvgMs: 0,
      elitePoolSize: 0,
      elitePoolDiversityPct: 0,
      byDestroyOp: {
        cost_based: { attempts: 0, succeeded: 0, improved: 0 },
        student_pressured: { attempts: 0, succeeded: 0, improved: 0 },
        adjacent_days: { attempts: 0, succeeded: 0, improved: 0 },
        random_controlled: { attempts: 0, succeeded: 0, improved: 0 }
      }
    },
    timeline: []
  };

  function buildFeasibleSeed(rng, noiseScale, useStudentAware) {
    const assign = new Int32Array(numGroups).fill(-1);
    const dayLoads = new Int32Array(numDays);
    const dayConf = new Int32Array(numGroups * numDays);
    const sat = new Int32Array(numGroups);
    const placed = new Uint8Array(numGroups);
    const saHardW = (activeC3Mode === 'hard') ? 450 : 0;

    for (let step = 0; step < numGroups; step++) {
      if ((step & 7) === 0 && isExpired()) return null;
      let bestG = -1;
      let bestKey = -1e18;
      for (let g = 0; g < numGroups; g++) {
        if (placed[g]) continue;
        const maskPri = hasAllowedMask ? ((numDays - allowedCount[g]) * 100000) : 0;
        const key = maskPri + sat[g] * 10000 + groupTarget[g] * 500 + confAdjT[g].length * 20 + rng() * noiseScale;
        if (key > bestKey) { bestKey = key; bestG = g; }
      }
      const g = bestG;
      const gStud = groupStudentCount[g];
      const gT = groupTarget[g];
      const pInc = penIncT[g];
      const cNbs = confAdjT[g];
      const aff = useStudentAware ? groupToStudentsT[g] : null;

      let bestD = -1;
      let bestCost = 1e18;
      for (let d = 0; d < numDays; d++) {
        if (hasAllowedMask && !allowedMask[g * numDays + d]) continue;
        if (dayConf[g * numDays + d] > 0) continue;
        if (maxCap > 0 && dayLoads[d] + gStud > maxCap) continue;
        let cost = -dayRestBonus[d] * (gT * 4 + 1) + rng() * (noiseScale * 0.5);
        for (let k = 0; k < pInc.length; k++) {
          const eIdx = pInc[k];
          const other = (peGa[eIdx] === g) ? peGb[eIdx] : peGa[eIdx];
          const dn = assign[other];
          if (dn !== -1) {
            cost += (peGa[eIdx] === g) ? penEdgeCost(eIdx, d, dn) : penEdgeCost(eIdx, dn, d);
          }
        }
        if (useStudentAware && aff && aff.length) {
          assign[g] = d;
          for (let k = 0; k < aff.length; k++) {
            const r = studentCost(aff[k], assign, activeC3Mode);
            cost += r[0] + r[1] * saHardW;
          }
          assign[g] = -1;
        }
        if (cost < bestCost) { bestCost = cost; bestD = d; }
      }
      if (bestD === -1) return null;
      assign[g] = bestD;
      placed[g] = 1;
      dayLoads[bestD] += gStud;
      for (let k = 0; k < cNbs.length; k++) {
        const nb = cNbs[k];
        if (dayConf[nb * numDays + bestD] === 0) sat[nb]++;
        dayConf[nb * numDays + bestD]++;
      }
      if (slotsPerDay === 2) {
        const sibD = bestD ^ 1;
        const sdNbs = sameDayAdjT[g];
        for (let k = 0; k < sdNbs.length; k++) {
          const nb = sdNbs[k];
          if (dayConf[nb * numDays + sibD] === 0) sat[nb]++;
          dayConf[nb * numDays + sibD]++;
        }
      }
    }
    return assign;
  }

  const rng = mulberry32(seedUsed);
  const activeC3Mode = c3Mode;
  let globalBest = null;
  let globalBestObj = Infinity;
  let globalBestH3 = Infinity;
  const elitePool = []; // [{ assign: Int32Array, obj, h3 }]
  const ELITE_MAX = 5;

  function assignSimilarity(a, b) {
    let same = 0;
    for (let i = 0; i < numGroups; i++) if (a[i] === b[i]) same++;
    return same / Math.max(1, numGroups);
  }

  function isBetterForMode(objA, h3A, objB, h3B) {
    if (activeC3Mode === 'hard') {
      return (h3A < h3B) || (h3A === h3B && objA < objB);
    }
    return objA < objB;
  }

  function recomputeEliteDiversity() {
    inst.ruinAndRecreate.elitePoolSize = elitePool.length;
    if (elitePool.length < 2) { inst.ruinAndRecreate.elitePoolDiversityPct = 0; return; }
    let sumDiv = 0, pairs = 0;
    for (let i = 0; i < elitePool.length; i++) {
      for (let j = i + 1; j < elitePool.length; j++) {
        sumDiv += (1 - assignSimilarity(elitePool[i].assign, elitePool[j].assign));
        pairs++;
      }
    }
    inst.ruinAndRecreate.elitePoolDiversityPct = pairs > 0 ? Math.round((sumDiv / pairs) * 1000) / 10 : 0;
  }

  function updateElitePool(candAssign, obj, h3) {
    if (!enableElitePool) return;
    for (let i = 0; i < elitePool.length; i++) {
      if (assignSimilarity(elitePool[i].assign, candAssign) >= 0.85) {
        if (isBetterForMode(obj, h3, elitePool[i].obj, elitePool[i].h3)) {
          elitePool[i] = { assign: new Int32Array(candAssign), obj: obj, h3: h3 };
          recomputeEliteDiversity();
        }
        return;
      }
    }
    elitePool.push({ assign: new Int32Array(candAssign), obj: obj, h3: h3 });
    elitePool.sort((x, y) => {
      if (activeC3Mode === 'hard' && x.h3 !== y.h3) return x.h3 - y.h3;
      return x.obj - y.obj;
    });
    if (elitePool.length > ELITE_MAX) elitePool.pop();
    recomputeEliteDiversity();
  }
  let initialObj = null;
  let improvements = 0;
  let lastImpTime = tStart;
  let lastDelta = null;
  let lastPostTime = 0;
  let lastTimelineSec = -1;
  let totalMoves = 0;
  let autoStopped = false;
  let lastDestroyOpName = null;
  let improvedSinceLastRestart = false;

  // Validate warm-start (full or partial) against hard conflicts & capacity, with explicit diagnostics
  let warmSeed = null;
  let warmStartAccepted = false;
  let warmStartRejectReason = null;
  let warmStartInitialObj = null;
  let warmStartInitialH3 = null;
  if (cfg.warmStartAssign && cfg.warmStartAssign.length === numGroups) {
    const ws = Int32Array.from(cfg.warmStartAssign);
    let ok = true;
    const dl = new Int32Array(numDays);
    const wConf = new Int32Array(numGroups * numDays);
    const missingGroups = [];
    for (let g = 0; g < numGroups; g++) {
      if (ws[g] === -1) { missingGroups.push(g); continue; }
      if (ws[g] < 0 || ws[g] >= numDays) { ok = false; warmStartRejectReason = trW('يوم خارج النطاق المتاح', 'day outside eligible range'); break; }
      dl[ws[g]] += groupStudentCount[g];
      if (maxCap > 0 && dl[ws[g]] > maxCap) { ok = false; warmStartRejectReason = trW('تجاوز السعة اليومية (' + dl[ws[g]] + ' > ' + maxCap + ')', 'daily capacity exceeded (' + dl[ws[g]] + ' > ' + maxCap + ')'); break; }
      const cNbs = confAdjT[g];
      for (let k = 0; k < cNbs.length; k++) wConf[cNbs[k] * numDays + ws[g]]++;
    }
    if (ok) {
      for (let i = 0; i < confEdges.length; i++) {
        const a = confEdges[i][0], b = confEdges[i][1];
        if (ws[a] !== -1 && ws[a] === ws[b]) {
          ok = false;
          warmStartRejectReason = trW('وجود تعارض في نفس اليوم داخل الجدول المرفوع', 'same-day conflict in uploaded schedule');
          break;
        }
      }
    }
    // If partial warm-start, greedily place the few missing groups without touching matched groups
    if (ok && missingGroups.length > 0) {
      for (let mi = 0; mi < missingGroups.length; mi++) {
        const g = missingGroups[mi];
        const gStud = groupStudentCount[g];
        const pInc = penIncT[g];
        let bestD = -1, bestCost = 1e18;
        for (let d = 0; d < numDays; d++) {
          if (wConf[g * numDays + d] > 0) continue;
          if (maxCap > 0 && dl[d] + gStud > maxCap) continue;
          let cost = -dayRestBonus[d] * (groupTarget[g] * 2 + 1);
          for (let k = 0; k < pInc.length; k++) {
            const eIdx = pInc[k];
            const other = (peGa[eIdx] === g) ? peGb[eIdx] : peGa[eIdx];
            if (ws[other] !== -1) cost += (peGa[eIdx] === g) ? penEdgeCost(eIdx, d, ws[other]) : penEdgeCost(eIdx, ws[other], d);
          }
          if (cost < bestCost) { bestCost = cost; bestD = d; }
        }
        if (bestD === -1) { ok = false; warmStartRejectReason = trW('تعذر تسكين المواد غير المطابقة في الجدول المبدئي', 'could not place unmatched courses from warm-start'); break; }
        ws[g] = bestD;
        dl[bestD] += gStud;
        const cNbs = confAdjT[g];
        for (let k = 0; k < cNbs.length; k++) wConf[cNbs[k] * numDays + bestD]++;
      }
    }
    if (ok) {
      warmSeed = ws;
      warmStartAccepted = true;
    }
  }

  function recordBest(candAssign, obj, h3, forcePost, opKey) {
    const isBetter = (h3 < globalBestH3) || (h3 === globalBestH3 && obj < globalBestObj);
    if (isBetter) {
      const prevObj = globalBestObj;
      if (initialObj === null) initialObj = obj;
      if (inst.firstFeasibleMs === null) inst.firstFeasibleMs = Math.round((nowMs() - tStart) * 10) / 10;
      lastDelta = prevObj < Infinity ? (prevObj - obj) : null;
      if (opKey && inst.operators[opKey]) {
        inst.operators[opKey].improvedGlobal++;
        if (lastDelta !== null && lastDelta > 0) inst.operators[opKey].totalDeltaImproved += lastDelta;
      }
      if (lastDestroyOpName && !improvedSinceLastRestart) {
        improvedSinceLastRestart = true;
        inst.ruinAndRecreate.improvedAfterRestart++;
        if (inst.ruinAndRecreate.byDestroyOp[lastDestroyOpName]) {
          inst.ruinAndRecreate.byDestroyOp[lastDestroyOpName].improved++;
        }
      }
      globalBest = new Int32Array(candAssign);
      globalBestObj = obj;
      globalBestH3 = h3;
      updateElitePool(candAssign, obj, h3);
      improvements++;
      lastImpTime = nowMs();
      postProgress(true);
      return true;
    } else if (forcePost) {
      postProgress(false);
    }
    return false;
  }

  function postProgress(includeSchedule) {
    const now = nowMs();
    const elapsedSec = Math.floor((now - tStart) / 1000);
    if (elapsedSec > lastTimelineSec && globalBest !== null) {
      lastTimelineSec = elapsedSec;
      inst.timeline.push({
        t: elapsedSec,
        bestObj: globalBestObj,
        bestH3: globalBestH3,
        temp: Math.round(temp * 100) / 100,
        restartIdx: restartIdx
      });
    }
    if (syncMode) return;
    if (!includeSchedule && now - lastPostTime < 250) return;
    lastPostTime = now;
    const elapsed = (now - tStart) / 1000;
    const sinceLast = (now - lastImpTime) / 1000;
    const pct = (initialObj && initialObj > 0 && globalBestObj < Infinity)
      ? Math.max(0, Math.round(((initialObj - globalBestObj) / initialObj) * 1000) / 10)
      : 0;
    let conv = 'starting';
    if (globalBest !== null) {
      if (sinceLast >= 20) conv = 'stable';
      else if (sinceLast >= 8) conv = 'slowing';
      else conv = 'improving';
    }
    emit({
      type: 'progress',
      progress: {
        phase: 'optimizing',
        elapsed_seconds: Math.round(elapsed * 10) / 10,
        seconds_since_last_improvement: Math.round(sinceLast * 10) / 10,
        improvements_count: improvements,
        total_improvement_pct: pct,
        live_objective: globalBestObj < Infinity ? globalBestObj : null,
        live_hard_c3: globalBestH3 < Infinity ? globalBestH3 : null,
        live_quality_index: (globalBestObj < Infinity && worstPossiblePenalty > 0)
          ? Math.max(0, Math.min(100, Math.round((1 - (globalBestObj / worstPossiblePenalty)) * 1000) / 10))
          : (globalBestObj === 0 ? 100 : null),
        live_penalty_per_student: (globalBestObj < Infinity && evaluatedStudentCount > 0)
          ? Math.round((globalBestObj / evaluatedStudentCount) * 100) / 100
          : null,
        last_delta: lastDelta,
        convergence_status: conv,
        moves_evaluated: totalMoves,
        best_assign: includeSchedule && globalBest ? Array.from(globalBest) : null
      }
    });
  }

  const tSeedStart = nowMs();
  let seed = warmSeed;
  if (!seed) {
    for (let tries = 0; tries < 80 && !seed && !isExpired(); tries++) {
      const useSA = (seedMode === 'student_aware' && tries < 3);
      seed = buildFeasibleSeed(rng, tries === 0 ? 0.01 : 40 + tries * 12, useSA);
    }
  }
  inst.seedMs = Math.round((nowMs() - tSeedStart) * 10) / 10;

  if (!seed) {
    emit({
      type: 'done',
      assign: null,
      objective: null,
      hardC3Violations: null,
      improvements: 0,
      moves: 0,
      elapsedSeconds: Math.round(((nowMs() - tStart) / 1000) * 10) / 10,
      stoppedByUser: false,
      autoStoppedPlateau: false,
      status: 'UNKNOWN',
      terminationReason: 'SEED_CONSTRUCTION_FAILED',
      seedUsed: seedUsed,
      instrumentation: inst,
      message: trW('لم يتمكن المحرك من بناء جدول ابتدائي صالح خلال المحاولات المتاحة (قد يوجد حل صالح لكن المحاولات الجشعة لم تصل إليه؛ جرّب زيادة عدد الأيام أو تغيير البذرة).', 'Could not build a feasible initial schedule within available attempts (a feasible solution may exist; try adding more days or changing the seed).')
    });
    return;
  }

  const cur = new Int32Array(numGroups);
  const dayLoads = new Int32Array(numDays);
  const dayConf = new Int32Array(numGroups * numDays);
  const sScores = new Int32Array(numStudents);
  const sH3s = new Int32Array(numStudents);
  const kempeVisited = new Int32Array(numGroups);
  const kempeQueue = new Int32Array(numGroups);
  const studStamp = new Int32Array(numStudents);
  const edgeStamp = new Int32Array(numPenEdges);
  let stampCounter = 1;
  let edgeStampCounter = 1;
  let kempeStamp = 1;

  function loadState(srcAssign) {
    cur.set(srcAssign);
    dayLoads.fill(0);
    dayConf.fill(0);
    for (let g = 0; g < numGroups; g++) {
      const d = cur[g];
      dayLoads[d] += groupStudentCount[g];
      const nbs = confAdjT[g];
      for (let k = 0; k < nbs.length; k++) dayConf[nbs[k] * numDays + d]++;
      if (slotsPerDay === 2) {
        const sib = d ^ 1;
        const sdNbs = sameDayAdjT[g];
        for (let k = 0; k < sdNbs.length; k++) dayConf[sdNbs[k] * numDays + sib]++;
      }
    }
    let obj = 0;
    for (let i = 0; i < numPenEdges; i++) {
      obj += penEdgeCost(i, cur[peGa[i]], cur[peGb[i]]);
    }
    let h3 = 0;
    for (let s = 0; s < numStudents; s++) {
      const r = studentCost(s, cur, activeC3Mode);
      sScores[s] = r[0];
      sH3s[s] = r[1];
      obj += r[0];
      h3 += r[1];
    }
    return [obj, h3];
  }

  // Differential Day-Swap evaluation for (d1, d2) — O(affected edges + affected students)
  const swapGroupBuf = new Int32Array(numGroups);
  function evalAndMaybeApplyDaySwap(d1, d2, acceptFn, opKey) {
    let swLen = 0;
    for (let g = 0; g < numGroups; g++) {
      if (cur[g] === d1 || cur[g] === d2) swapGroupBuf[swLen++] = g;
    }
    if (swLen === 0) return false;
    if (hasAllowedMask) {
      for (let i = 0; i < swLen; i++) {
        const g = swapGroupBuf[i];
        const nd = (cur[g] === d1) ? d2 : d1;
        if (!allowedMask[g * numDays + nd]) return false;
      }
    }

    edgeStampCounter++;
    if (edgeStampCounter >= 2147483000) { edgeStamp.fill(0); edgeStampCounter = 1; }
    let dObj = 0;
    for (let i = 0; i < swLen; i++) {
      const g = swapGroupBuf[i];
      const pInc = penIncT[g];
      for (let k = 0; k < pInc.length; k++) {
        const eIdx = pInc[k];
        if (edgeStamp[eIdx] === edgeStampCounter) continue;
        edgeStamp[eIdx] = edgeStampCounter;
        const ga = peGa[eIdx], gb = peGb[eIdx];
        const oa = cur[ga], ob = cur[gb];
        const na = (oa === d1) ? d2 : ((oa === d2) ? d1 : oa);
        const nb = (ob === d1) ? d2 : ((ob === d2) ? d1 : ob);
        dObj += penEdgeCost(eIdx, na, nb) - penEdgeCost(eIdx, oa, ob);
      }
    }

    for (let i = 0; i < swLen; i++) {
      const g = swapGroupBuf[i];
      cur[g] = (cur[g] === d1) ? d2 : d1;
    }

    stampCounter++;
    if (stampCounter >= 2147483000) { studStamp.fill(0); stampCounter = 1; }
    let dH3 = 0;
    for (let i = 0; i < swLen; i++) {
      const aff = groupToStudentsT[swapGroupBuf[i]];
      for (let k = 0; k < aff.length; k++) {
        const s = aff[k];
        if (studStamp[s] === stampCounter) continue;
        studStamp[s] = stampCounter;
        const r = studentCost(s, cur, activeC3Mode);
        dObj += r[0] - sScores[s];
        dH3 += r[1] - sH3s[s];
      }
    }

    if (acceptFn(dObj, dH3)) {
      const tmpLoad = dayLoads[d1];
      dayLoads[d1] = dayLoads[d2];
      dayLoads[d2] = tmpLoad;
      for (let i = 0; i < swLen; i++) {
        const g = swapGroupBuf[i];
        const newD = cur[g];
        const oldD = (newD === d1) ? d2 : d1;
        const cNbs = confAdjT[g];
        for (let k = 0; k < cNbs.length; k++) {
          const off = cNbs[k] * numDays;
          dayConf[off + oldD]--;
          dayConf[off + newD]++;
        }
      }
      stampCounter++;
      if (stampCounter >= 2147483000) { studStamp.fill(0); stampCounter = 1; }
      for (let i = 0; i < swLen; i++) {
        const aff = groupToStudentsT[swapGroupBuf[i]];
        for (let k = 0; k < aff.length; k++) {
          const s = aff[k];
          if (studStamp[s] === stampCounter) continue;
          studStamp[s] = stampCounter;
          const r = studentCost(s, cur, activeC3Mode);
          sScores[s] = r[0];
          sH3s[s] = r[1];
        }
      }
      curObj += dObj;
      curH3 += dH3;
      onCurrentImproved(opKey);
      return true;
    } else {
      for (let i = 0; i < swLen; i++) {
        const g = swapGroupBuf[i];
        cur[g] = (cur[g] === d1) ? d2 : d1;
      }
      return false;
    }
  }

  function buildCalDaySwapMap(c1, c2) {
    for (let s = 0; s < numDays; s++) permDayMap[s] = s;
    permDayMap[c1 * 2] = c2 * 2;
    permDayMap[c1 * 2 + 1] = c2 * 2 + 1;
    permDayMap[c2 * 2] = c1 * 2;
    permDayMap[c2 * 2 + 1] = c1 * 2 + 1;
  }

  function greedyDaySwaps() {
    let improved = true;
    while (improved && !isExpired()) {
      improved = false;
      if (slotsPerDay === 2) {
        for (let c1 = 0; c1 < numCalDays && !isExpired(); c1++) {
          for (let c2 = c1 + 1; c2 < numCalDays; c2++) {
            if ((c2 & 7) === 0 && isExpired()) return;
            buildCalDaySwapMap(c1, c2);
            const ok = evalAndMaybeApplyDayPerm(function (dObj, dH3) {
              return (dH3 < 0) || (dH3 === 0 && dObj < 0);
            }, 'daySwap');
            if (ok) improved = true;
          }
        }
      } else {
        for (let d1 = 0; d1 < numDays && !isExpired(); d1++) {
          for (let d2 = d1 + 1; d2 < numDays; d2++) {
            if ((d2 & 7) === 0 && isExpired()) return;
            const ok = evalAndMaybeApplyDaySwap(d1, d2, function (dObj, dH3) {
              return (dH3 < 0) || (dH3 === 0 && dObj < 0);
            }, 'daySwap');
            if (ok) improved = true;
          }
        }
      }
    }
  }

  // General day-permutation evaluator (preserves 100% of hard conflicts & daily capacities automatically!)
  const permDayMap = new Int32Array(numDays);
  const permCand = new Int32Array(numGroups);

  function evalAndMaybeApplyDayPerm(acceptFn, opKey) {
    let anyMoved = false;
    for (let g = 0; g < numGroups; g++) {
      const nd = permDayMap[cur[g]];
      if (hasAllowedMask && !allowedMask[g * numDays + nd]) return false;
      permCand[g] = nd;
      if (nd !== cur[g]) anyMoved = true;
    }
    if (!anyMoved) return false;
    const res = evalFull(permCand, activeC3Mode);
    const dObj = res[0] - curObj;
    const dH3 = res[1] - curH3;
    if (acceptFn(dObj, dH3)) {
      const loaded = loadState(permCand);
      curObj = loaded[0];
      curH3 = loaded[1];
      onCurrentImproved(opKey);
      return true;
    }
    return false;
  }

  function buildDayShiftMap(d1, d2) {
    if (slotsPerDay === 2) {
      for (let s = 0; s < numDays; s++) permDayMap[s] = s;
      permDayMap[d1 * 2] = d2 * 2;
      permDayMap[d1 * 2 + 1] = d2 * 2 + 1;
      if (d1 < d2) {
        for (let d = d1 + 1; d <= d2; d++) {
          permDayMap[d * 2] = (d - 1) * 2;
          permDayMap[d * 2 + 1] = (d - 1) * 2 + 1;
        }
      } else {
        for (let d = d2; d < d1; d++) {
          permDayMap[d * 2] = (d + 1) * 2;
          permDayMap[d * 2 + 1] = (d + 1) * 2 + 1;
        }
      }
      return;
    }
    for (let d = 0; d < numDays; d++) permDayMap[d] = d;
    permDayMap[d1] = d2;
    if (d1 < d2) {
      for (let d = d1 + 1; d <= d2; d++) permDayMap[d] = d - 1;
    } else {
      for (let d = d2; d < d1; d++) permDayMap[d] = d + 1;
    }
  }

  function buildDay2OptMap(d1, d2) {
    if (slotsPerDay === 2) {
      for (let s = 0; s < numDays; s++) permDayMap[s] = s;
      for (let d = d1; d <= d2; d++) {
        const nd = d1 + d2 - d;
        permDayMap[d * 2] = nd * 2;
        permDayMap[d * 2 + 1] = nd * 2 + 1;
      }
      return;
    }
    for (let d = 0; d < numDays; d++) permDayMap[d] = d;
    for (let d = d1; d <= d2; d++) permDayMap[d] = d1 + d2 - d;
  }

  // Full Day-Order Local Polish: Swap + Shift + 2-opt Reversal (crucial for dense graphs >50%)
  function greedyDayOrderPolish() {
    greedyDaySwaps();
    if (numCalDays < 3 || isExpired()) return;
    let improved = true;
    let passes = 0;
    while (improved && passes < 4 && !isExpired()) {
      improved = false;
      passes++;
      for (let d1 = 0; d1 < numCalDays && !isExpired(); d1++) {
        for (let d2 = 0; d2 < numCalDays; d2++) {
          if ((d2 & 3) === 0 && isExpired()) return;
          if (Math.abs(d1 - d2) < 2) continue;
          buildDayShiftMap(d1, d2);
          if (evalAndMaybeApplyDayPerm(function (dObj, dH3) { return (dH3 < 0) || (dH3 === 0 && dObj < 0); }, 'dayShift')) {
            improved = true;
          }
        }
      }
      for (let d1 = 0; d1 < numCalDays - 2 && !isExpired(); d1++) {
        for (let d2 = d1 + 2; d2 < numCalDays; d2++) {
          if ((d2 & 3) === 0 && isExpired()) return;
          buildDay2OptMap(d1, d2);
          if (evalAndMaybeApplyDayPerm(function (dObj, dH3) { return (dH3 < 0) || (dH3 === 0 && dObj < 0); }, 'day2Opt')) {
            improved = true;
          }
        }
      }
      if (improved && !isExpired()) greedyDaySwaps();
    }
  }

  // ALNS: 4 Destroy Operators + MRV Full-Objective Repair
  const destroyNames = ['cost_based', 'student_pressured', 'adjacent_days', 'random_controlled'];
  const destroyWeights = [1.0, 1.0, 1.0, 1.0];

  function selectDestroyOp() {
    let sum = 0;
    for (let i = 0; i < destroyWeights.length; i++) sum += destroyWeights[i];
    let r = rng() * sum;
    for (let i = 0; i < destroyWeights.length; i++) {
      r -= destroyWeights[i];
      if (r <= 0) return i;
    }
    return 0;
  }

  function ruinAndRecreateALNS(baseAssign, destroyIdx, ruinFrac) {
    const assign = new Int32Array(baseAssign);
    const isRuined = new Uint8Array(numGroups);
    const kRuin = Math.max(2, Math.min(numGroups - 1, Math.floor(numGroups * ruinFrac)));
    const ruined = [];

    if (destroyIdx === 0) {
      // 0: cost_based (incident penalty + student h3/fairness cost)
      const gCost = new Float64Array(numGroups);
      for (let i = 0; i < numPenEdges; i++) {
        const p = penEdgeCost(i, assign[peGa[i]], assign[peGb[i]]);
        gCost[peGa[i]] += p;
        gCost[peGb[i]] += p;
      }
      for (let s = 0; s < numStudents; s++) {
        const r = studentCost(s, assign, activeC3Mode);
        const contrib = r[0] + r[1] * 450;
        if (contrib > 0) {
          const enr = studentEnr[s];
          for (let k = 0; k < enr.length; k++) gCost[enr[k]] += contrib / enr.length;
        }
      }
      const order = Array.from({ length: numGroups }, (_, i) => i);
      order.sort((a, b) => (gCost[b] + rng() * 120) - (gCost[a] + rng() * 120));
      for (let i = 0; i < kRuin; i++) {
        ruined.push(order[i]);
        isRuined[order[i]] = 1;
      }
    } else if (destroyIdx === 1) {
      // 1: student_pressured (groups of most pressured students)
      const sOrder = [];
      for (let s = 0; s < numStudents; s++) {
        const r = studentCost(s, assign, activeC3Mode);
        const w = r[1] * 1000 + r[0];
        if (w > 0) sOrder.push([s, w + rng() * 50]);
      }
      sOrder.sort((a, b) => b[1] - a[1]);
      for (let i = 0; i < sOrder.length && ruined.length < kRuin; i++) {
        const enr = studentEnr[sOrder[i][0]];
        for (let k = 0; k < enr.length && ruined.length < kRuin; k++) {
          const g = enr[k];
          if (!isRuined[g]) { isRuined[g] = 1; ruined.push(g); }
        }
      }
      // Top up randomly if fewer pressured groups than kRuin
      while (ruined.length < kRuin) {
        const g = (rng() * numGroups) | 0;
        if (!isRuined[g]) { isRuined[g] = 1; ruined.push(g); }
      }
    } else if (destroyIdx === 2) {
      // 2: adjacent_days (all groups on 2-3 consecutive days)
      const startD = (rng() * Math.max(1, numDays - 1)) | 0;
      const span = Math.min(numDays - startD, 2 + ((rng() * 2) | 0));
      for (let g = 0; g < numGroups; g++) {
        if (assign[g] >= startD && assign[g] < startD + span) {
          isRuined[g] = 1;
          ruined.push(g);
        }
      }
      if (ruined.length < 2) {
        while (ruined.length < kRuin) {
          const g = (rng() * numGroups) | 0;
          if (!isRuined[g]) { isRuined[g] = 1; ruined.push(g); }
        }
      }
    } else {
      // 3: random_controlled
      const perm = Array.from({ length: numGroups }, (_, i) => i);
      for (let i = perm.length - 1; i > 0; i--) {
        const j = (rng() * (i + 1)) | 0;
        const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
      }
      for (let i = 0; i < kRuin; i++) {
        isRuined[perm[i]] = 1;
        ruined.push(perm[i]);
      }
    }

    for (let i = 0; i < ruined.length; i++) assign[ruined[i]] = -1;

    const rLoads = new Int32Array(numDays);
    const rConf = new Int32Array(numGroups * numDays);
    for (let g = 0; g < numGroups; g++) {
      const d = assign[g];
      if (d === -1) continue;
      rLoads[d] += groupStudentCount[g];
      const cNbs = confAdjT[g];
      for (let k = 0; k < cNbs.length; k++) rConf[cNbs[k] * numDays + d]++;
      if (slotsPerDay === 2) {
        const sib = d ^ 1;
        const sdNbs = sameDayAdjT[g];
        for (let k = 0; k < sdNbs.length; k++) rConf[sdNbs[k] * numDays + sib]++;
      }
    }

    function repairWithStrategy(useRegret2) {
      const a = new Int32Array(assign);
      const loads = new Int32Array(rLoads);
      const conf = new Int32Array(rConf);
      const rem = ruined.slice();

      while (rem.length > 0) {
        if (isExpired()) return null;
        let pickIdx = -1;
        let pickBestD = -1;
        let bestScore = -1e18;
        let minValidDays = 1e9;

        for (let idx = 0; idx < rem.length; idx++) {
          const g = rem[idx];
          const gStud = groupStudentCount[g];
          const gT = groupTarget[g];
          const pInc = penIncT[g];
          const aff = groupToStudentsT[g];
          let validDays = 0;
          let c1 = 1e18, c2 = 1e18, d1 = -1;

          for (let d = 0; d < numDays; d++) {
            if (hasAllowedMask && !allowedMask[g * numDays + d]) continue;
            if (conf[g * numDays + d] > 0) continue;
            if (maxCap > 0 && loads[d] + gStud > maxCap) continue;
            validDays++;
            let cost = -dayRestBonus[d] * (gT * 2 + 1) + rng() * 12;
            for (let k = 0; k < pInc.length; k++) {
              const eIdx = pInc[k];
              const other = (peGa[eIdx] === g) ? peGb[eIdx] : peGa[eIdx];
              const dn = a[other];
              if (dn !== -1) {
                cost += (peGa[eIdx] === g) ? penEdgeCost(eIdx, d, dn) : penEdgeCost(eIdx, dn, d);
              }
            }
            a[g] = d;
            for (let k = 0; k < aff.length; k++) {
              const r = studentCost(aff[k], a, activeC3Mode);
              cost += r[0] + r[1] * hardWeight;
            }
            a[g] = -1;
            if (cost < c1) { c2 = c1; c1 = cost; d1 = d; }
            else if (cost < c2) { c2 = cost; }
          }
          if (validDays === 0) return null;

          if (useRegret2) {
            // Regret-2: prioritize forced groups (validDays === 1), then highest (secondBest - best) regret
            const regret = (validDays === 1) ? 1e12 : (c2 - c1);
            const score = regret + confAdjT[g].length * 2 + rng() * 2;
            if (score > bestScore) { bestScore = score; pickIdx = idx; pickBestD = d1; }
          } else {
            // MRV Greedy
            const tie = confAdjT[g].length * 10 + gT * 5 + rng() * 3;
            if (validDays < minValidDays || (validDays === minValidDays && tie > bestScore)) {
              minValidDays = validDays;
              bestScore = tie;
              pickIdx = idx;
              pickBestD = d1;
            }
          }
        }
        if (pickIdx === -1 || pickBestD === -1) return null;
        const g = rem[pickIdx];
        rem[pickIdx] = rem[rem.length - 1];
        rem.pop();
        a[g] = pickBestD;
        loads[pickBestD] += groupStudentCount[g];
        const cNbs = confAdjT[g];
        for (let k = 0; k < cNbs.length; k++) conf[cNbs[k] * numDays + pickBestD]++;
        if (slotsPerDay === 2) {
          const sib = pickBestD ^ 1;
          const sdNbs = sameDayAdjT[g];
          for (let k = 0; k < sdNbs.length; k++) conf[sdNbs[k] * numDays + sib]++;
        }
      }
      return a;
    }

    const tRep0 = nowMs();
    let chosen = null;
    if (repairMode === 'regret2') {
      chosen = repairWithStrategy(true);
      if (chosen) inst.ruinAndRecreate.repairWins.regret2++;
    } else if (repairMode === 'mrvGreedy') {
      chosen = repairWithStrategy(false);
      if (chosen) inst.ruinAndRecreate.repairWins.mrvGreedy++;
    } else {
      const candRegret = repairWithStrategy(true);
      const candGreedy = repairWithStrategy(false);
      if (candRegret && candGreedy) {
        const r1 = evalFull(candRegret, activeC3Mode);
        const r2 = evalFull(candGreedy, activeC3Mode);
        const regBetter = isBetterForMode(r1[0], r1[1], r2[0], r2[1]);
        if (regBetter) { inst.ruinAndRecreate.repairWins.regret2++; chosen = candRegret; }
        else { inst.ruinAndRecreate.repairWins.mrvGreedy++; chosen = candGreedy; }
      } else if (candRegret) {
        inst.ruinAndRecreate.repairWins.regret2++; chosen = candRegret;
      } else if (candGreedy) {
        inst.ruinAndRecreate.repairWins.mrvGreedy++; chosen = candGreedy;
      }
    }
    inst.ruinAndRecreate.repairTimeMs = Math.round((inst.ruinAndRecreate.repairTimeMs + (nowMs() - tRep0)) * 10) / 10;
    if (inst.ruinAndRecreate.attempts > 0) {
      inst.ruinAndRecreate.repairAvgMs = Math.round((inst.ruinAndRecreate.repairTimeMs / inst.ruinAndRecreate.attempts) * 100) / 100;
    }
    return chosen;
  }

  let restartIdx = 0;
  let [curObj, curH3] = loadState(seed);
  let basinBestObj = curObj;
  let basinBestH3 = curH3;
  let lastBasinImp = nowMs();
  let cycleStart = nowMs();
  const cycleDurationMs = 9000;
  let tempStart = Math.max(220.0, curObj * 0.08);
  const tempEnd = 0.8;
  let temp = tempStart;
  const hardWeight = (activeC3Mode === 'hard') ? 450 : 0;
  const tabuUntil = new Int32Array(numGroups * numDays);
  const tabuTenure = Math.max(6, Math.min(25, Math.floor(numGroups * 0.25)));

  if (warmStartAccepted) {
    warmStartInitialObj = curObj;
    warmStartInitialH3 = curH3;
  }

  // Density-aware adaptive SA operator probabilities: [single, swap2, kempe, daySwap, dayShift, day2Opt]
  const maxPossibleEdges = Math.max(1, (numGroups * (numGroups - 1)) / 2);
  const graphDensity = confEdges.length / maxPossibleEdges;
  const opProbs = graphDensity > 0.45
    ? [0.34, 0.14, 0.24, 0.16, 0.04, 0.08]
    : [0.45, 0.20, 0.21, 0.08, 0.02, 0.04];
  const opCycleGain = [0, 0, 0, 0, 0, 0];

  function updateOpProbs() {
    let totalGain = 0;
    for (let i = 0; i < 6; i++) totalGain += opCycleGain[i];
    if (totalGain <= 0) return;
    const floor = 0.02;
    const rem = 1.0 - floor * 6;
    for (let i = 0; i < 6; i++) {
      const targetP = floor + rem * (opCycleGain[i] / totalGain);
      opProbs[i] = 0.75 * opProbs[i] + 0.25 * targetP;
      opCycleGain[i] = 0;
    }
    let s = 0;
    for (let i = 0; i < 6; i++) s += opProbs[i];
    for (let i = 0; i < 6; i++) opProbs[i] /= s;
  }

  function onCurrentImproved(opKey) {
    const opIdx = opKey === 'single' ? 0 : (opKey === 'swap2' ? 1 : (opKey === 'kempe' ? 2 : (opKey === 'daySwap' ? 3 : (opKey === 'dayShift' ? 4 : (opKey === 'day2Opt' ? 5 : -1)))));
    if (curH3 < basinBestH3 || (curH3 === basinBestH3 && curObj < basinBestObj)) {
      const gain = (curH3 < basinBestH3) ? 100 : Math.max(1, basinBestObj - curObj);
      if (opIdx >= 0) opCycleGain[opIdx] += gain;
      basinBestH3 = curH3;
      basinBestObj = curObj;
      lastBasinImp = nowMs();
    }
    if (curH3 < globalBestH3 || (curH3 === globalBestH3 && curObj < globalBestObj)) {
      if (opIdx >= 0) opCycleGain[opIdx] += 200;
      recordBest(cur, curObj, curH3, false, opKey);
    }
  }

  // Path Relinking between two feasible elite schedules to bridge basins and escape deep local optima
  function pathRelink(startAssign, targetAssign) {
    if (!startAssign || !targetAssign || isExpired()) return null;
    const a = new Int32Array(startAssign);
    const loads = new Int32Array(numDays);
    const conf = new Int32Array(numGroups * numDays);
    for (let g = 0; g < numGroups; g++) {
      const d = a[g];
      loads[d] += groupStudentCount[g];
      const nbs = confAdjT[g];
      for (let k = 0; k < nbs.length; k++) conf[nbs[k] * numDays + d]++;
      if (slotsPerDay === 2) {
        const sib = d ^ 1;
        const sdNbs = sameDayAdjT[g];
        for (let k = 0; k < sdNbs.length; k++) conf[sdNbs[k] * numDays + sib]++;
      }
    }
    const diff = [];
    for (let g = 0; g < numGroups; g++) {
      if (a[g] !== targetAssign[g]) diff.push(g);
    }
    if (diff.length < 3) return null;

    let bestPathAssign = null;
    let bestPathObj = Infinity;
    let bestPathH3 = Infinity;
    const maxSteps = Math.min(diff.length - 1, 24);
    for (let step = 0; step < maxSteps && !isExpired(); step++) {
      let pickIdx = -1;
      let bestCost = 1e18;
      for (let i = 0; i < diff.length; i++) {
        const g = diff[i];
        const td = targetAssign[g];
        if (hasAllowedMask && !allowedMask[g * numDays + td]) continue;
        if (conf[g * numDays + td] > 0) continue;
        if (maxCap > 0 && loads[td] + groupStudentCount[g] > maxCap) continue;
        const pInc = penIncT[g];
        let cost = 0;
        for (let k = 0; k < pInc.length; k++) {
          const eIdx = pInc[k];
          const isA = peGa[eIdx] === g;
          const dn = a[isA ? peGb[eIdx] : peGa[eIdx]];
          cost += (isA ? penEdgeCost(eIdx, td, dn) : penEdgeCost(eIdx, dn, td))
                - (isA ? penEdgeCost(eIdx, a[g], dn) : penEdgeCost(eIdx, dn, a[g]));
        }
        if (cost < bestCost) { bestCost = cost; pickIdx = i; }
      }
      if (pickIdx === -1) break;
      const g = diff[pickIdx];
      diff[pickIdx] = diff[diff.length - 1];
      diff.pop();
      const oldD = a[g];
      const newD = targetAssign[g];
      a[g] = newD;
      loads[oldD] -= groupStudentCount[g];
      loads[newD] += groupStudentCount[g];
      const nbs = confAdjT[g];
      for (let k = 0; k < nbs.length; k++) {
        const off = nbs[k] * numDays;
        conf[off + oldD]--;
        conf[off + newD]++;
      }
      if (slotsPerDay === 2) {
        const sdNbs = sameDayAdjT[g];
        const oSib = oldD ^ 1, nSib = newD ^ 1;
        for (let k = 0; k < sdNbs.length; k++) {
          const off = sdNbs[k] * numDays;
          conf[off + oSib]--;
          conf[off + nSib]++;
        }
      }
      if (step >= 1 && step < maxSteps - 1) {
        const ev = evalFull(a, activeC3Mode);
        if (isBetterForMode(ev[0], ev[1], bestPathObj, bestPathH3)) {
          bestPathObj = ev[0];
          bestPathH3 = ev[1];
          bestPathAssign = new Int32Array(a);
        }
      }
    }
    return bestPathAssign;
  }

  function drainInjectedElites() {
    while (pendingEliteInjections.length > 0 && !isExpired()) {
      const item = pendingEliteInjections.shift();
      if (!item || !item.assign || item.assign.length !== numGroups) continue;
      const arr = Int32Array.from(item.assign);
      const ev = evalFull(arr, activeC3Mode);
      updateElitePool(arr, ev[0], ev[1]);
      recordBest(arr, ev[0], ev[1], false, null);
    }
  }

  function localPolish1Move() {
    let improved = true;
    let passes = 0;
    while (improved && !isExpired() && passes < 8) {
      improved = false;
      passes++;
      for (let g = 0; g < numGroups && !isExpired(); g++) {
        const oldD = cur[g];
        const gStud = groupStudentCount[g];
        const pInc = penIncT[g];
        const cNbs = confAdjT[g];
        const aff = groupToStudentsT[g];
        const affLen = aff.length;
        let bestD = -1, bestDObj = 0, bestDH3 = 0;
        for (let newD = 0; newD < numDays; newD++) {
          if (newD === oldD || (hasAllowedMask && !allowedMask[g * numDays + newD]) || dayConf[g * numDays + newD] > 0) continue;
          if (maxCap > 0 && dayLoads[newD] + gStud > maxCap) continue;
          let dObj = 0;
          for (let k = 0; k < pInc.length; k++) {
            const eIdx = pInc[k];
            const isA = peGa[eIdx] === g;
            const dn = cur[isA ? peGb[eIdx] : peGa[eIdx]];
            dObj += (isA ? penEdgeCost(eIdx, newD, dn) : penEdgeCost(eIdx, dn, newD))
                  - (isA ? penEdgeCost(eIdx, oldD, dn) : penEdgeCost(eIdx, dn, oldD));
          }
          cur[g] = newD;
          let dH3 = 0;
          for (let k = 0; k < affLen; k++) {
            const s = aff[k];
            const r = studentCost(s, cur, activeC3Mode);
            dObj += r[0] - sScores[s];
            dH3 += r[1] - sH3s[s];
          }
          cur[g] = oldD;
          if (dH3 < bestDH3 || (dH3 === bestDH3 && dObj < bestDObj)) {
            bestD = newD; bestDObj = dObj; bestDH3 = dH3;
          }
        }
        if (bestD !== -1) {
          cur[g] = bestD;
          dayLoads[oldD] -= gStud;
          dayLoads[bestD] += gStud;
          for (let k = 0; k < cNbs.length; k++) {
            const nbOff = cNbs[k] * numDays;
            dayConf[nbOff + oldD]--;
            dayConf[nbOff + bestD]++;
          }
          if (slotsPerDay === 2) {
            const sdNbs = sameDayAdjT[g];
            const oSib = oldD ^ 1, bSib = bestD ^ 1;
            for (let k = 0; k < sdNbs.length; k++) {
              const nbOff = sdNbs[k] * numDays;
              dayConf[nbOff + oSib]--;
              dayConf[nbOff + bSib]++;
            }
          }
          for (let k = 0; k < affLen; k++) {
            const s = aff[k];
            const r = studentCost(s, cur, activeC3Mode);
            sScores[s] = r[0]; sH3s[s] = r[1];
          }
          curObj += bestDObj;
          curH3 += bestDH3;
          onCurrentImproved('single');
          improved = true;
        }
      }
    }
  }

  recordBest(cur, curObj, curH3, true, null);
  greedyDayOrderPolish();
  updateElitePool(cur, curObj, curH3);

  function finishSearch(termReason) {
    // Strictly respect deadline & user stop: only run final polish if time remains and not stopped/timed out
    if (globalBest && !isExpired() && termReason !== 'TIME_LIMIT' && termReason !== 'USER_STOP') {
      [curObj, curH3] = loadState(globalBest);
      localPolish1Move();
      greedyDayOrderPolish();
    }
    let finalStatus = 'UNKNOWN';
    if (globalBest) {
      if (activeC3Mode === 'hard' && globalBestH3 > 0) {
        finalStatus = 'FEASIBLE_WITH_HARD_VIOLATION';
      } else if (globalBestObj === 0 && globalBestH3 === 0) {
        finalStatus = 'OPTIMAL_OBJECTIVE';
      } else {
        finalStatus = 'FEASIBLE';
      }
    }
    const elapsedSec = Math.round(((nowMs() - tStart) / 1000) * 10) / 10;
    if (globalBest !== null) {
      inst.timeline.push({
        t: elapsedSec,
        bestObj: globalBestObj,
        bestH3: globalBestH3,
        temp: Math.round(temp * 100) / 100,
        restartIdx: restartIdx
      });
    }
    emit({
      type: 'done',
      assign: globalBest ? Array.from(globalBest) : null,
      objective: globalBestObj < Infinity ? globalBestObj : null,
      hardC3Violations: globalBestH3 < Infinity ? globalBestH3 : null,
      improvements: improvements,
      moves: totalMoves,
      elapsedSeconds: elapsedSec,
      stoppedByUser: isStopRequested(),
      autoStoppedPlateau: autoStopped,
      status: finalStatus,
      terminationReason: termReason,
      seedUsed: seedUsed,
      warmStartAccepted: warmStartAccepted,
      warmStartRejectReason: warmStartRejectReason,
      warmStartInitialObj: warmStartInitialObj,
      warmStartInitialH3: warmStartInitialH3,
      instrumentation: inst
    });
  }

  function stepChunk() {
    drainInjectedElites();
    const now = nowMs();
    if (isStopRequested()) { finishSearch('USER_STOP'); return false; }
    if (globalBestObj === 0 && globalBestH3 === 0) { finishSearch('ZERO_PENALTY_REACHED'); return false; }
    if (now >= deadlineMs) { finishSearch('TIME_LIMIT'); return false; }
    if (globalBest !== null && (now - lastImpTime) >= plateauStopMs) {
      autoStopped = true;
      finishSearch('PLATEAU_AUTO_STOP');
      return false;
    }

    const p0 = opProbs[0];
    const p1 = p0 + opProbs[1];
    const p2 = p1 + opProbs[2];
    const p3 = p2 + opProbs[3];
    const p4 = p3 + opProbs[4];

    for (let iter = 0; iter < 3000; iter++) {
      if ((iter & 255) === 0 && iter > 0) {
        if (isStopRequested()) { finishSearch('USER_STOP'); return false; }
        if (nowMs() >= deadlineMs) { finishSearch('TIME_LIMIT'); return false; }
      }
      totalMoves++;
      const op = rng();

      if (op < p0) {
        // Op 1: Single-Course Move (Tabu + Aspiration)
        inst.operators.single.tried++;
        const g = (rng() * numGroups) | 0;
        const oldD = cur[g];
        const newD = (rng() * numDays) | 0;
        if (newD === oldD || (hasAllowedMask && !allowedMask[g * numDays + newD]) || dayConf[g * numDays + newD] > 0) continue;
        const gStud = groupStudentCount[g];
        if (maxCap > 0 && dayLoads[newD] + gStud > maxCap) continue;
        inst.operators.single.feasible++;

        const isTabu = tabuUntil[g * numDays + newD] > totalMoves;
        const pInc = penIncT[g];
        const cNbs = confAdjT[g];
        let dObj = 0;
        for (let k = 0; k < pInc.length; k++) {
          const eIdx = pInc[k];
          const isA = peGa[eIdx] === g;
          const dn = cur[isA ? peGb[eIdx] : peGa[eIdx]];
          dObj += (isA ? penEdgeCost(eIdx, newD, dn) : penEdgeCost(eIdx, dn, newD))
                - (isA ? penEdgeCost(eIdx, oldD, dn) : penEdgeCost(eIdx, dn, oldD));
        }

        cur[g] = newD;
        let dH3 = 0;
        const aff = groupToStudentsT[g];
        const affLen = aff.length;
        for (let k = 0; k < affLen; k++) {
          const s = aff[k];
          const r = studentCost(s, cur, activeC3Mode);
          dObj += r[0] - sScores[s];
          dH3 += r[1] - sH3s[s];
        }

        const newH3 = curH3 + dH3;
        const newObj = curObj + dObj;
        const aspires = (newH3 < globalBestH3) || (newH3 === globalBestH3 && newObj < globalBestObj);
        const delta = dH3 * hardWeight + dObj;
        if (aspires || (!isTabu && (delta <= 0 || rng() < Math.exp(-delta / Math.max(0.5, temp))))) {
          inst.operators.single.accepted++;
          tabuUntil[g * numDays + oldD] = totalMoves + tabuTenure;
          dayLoads[oldD] -= gStud;
          dayLoads[newD] += gStud;
          for (let k = 0; k < cNbs.length; k++) {
            const nbOff = cNbs[k] * numDays;
            dayConf[nbOff + oldD]--;
            dayConf[nbOff + newD]++;
          }
          if (slotsPerDay === 2) {
            const sdNbs = sameDayAdjT[g];
            const oSib = oldD ^ 1, nSib = newD ^ 1;
            for (let k = 0; k < sdNbs.length; k++) {
              const nbOff = sdNbs[k] * numDays;
              dayConf[nbOff + oSib]--;
              dayConf[nbOff + nSib]++;
            }
          }
          for (let k = 0; k < affLen; k++) {
            const s = aff[k];
            const r = studentCost(s, cur, activeC3Mode);
            sScores[s] = r[0];
            sH3s[s] = r[1];
          }
          curObj = newObj;
          curH3 = newH3;
          onCurrentImproved('single');
        } else {
          cur[g] = oldD;
        }
      } else if (op < p1) {
        // Op 2: 2-Group Swap (Tabu + Aspiration)
        inst.operators.swap2.tried++;
        const g1 = (rng() * numGroups) | 0;
        const g2 = (rng() * numGroups) | 0;
        if (g1 === g2) continue;
        const d1 = cur[g1], d2 = cur[g2];
        if (d1 === d2) continue;
        if (hasAllowedMask && (!allowedMask[g1 * numDays + d2] || !allowedMask[g2 * numDays + d1])) continue;
        const isConf12 = confMatrix[g1 * numGroups + g2];
        if (dayConf[g1 * numDays + d2] !== isConf12) continue;
        if (dayConf[g2 * numDays + d1] !== isConf12) continue;
        const s1 = groupStudentCount[g1], s2 = groupStudentCount[g2];
        if (maxCap > 0) {
          if (dayLoads[d1] - s1 + s2 > maxCap) continue;
          if (dayLoads[d2] - s2 + s1 > maxCap) continue;
        }
        inst.operators.swap2.feasible++;

        const isTabu = (tabuUntil[g1 * numDays + d2] > totalMoves) && (tabuUntil[g2 * numDays + d1] > totalMoves);
        edgeStampCounter++;
        if (edgeStampCounter >= 2147483000) { edgeStamp.fill(0); edgeStampCounter = 1; }
        let dObj = 0;
        const pInc1 = penIncT[g1];
        for (let k = 0; k < pInc1.length; k++) {
          const eIdx = pInc1[k];
          edgeStamp[eIdx] = edgeStampCounter;
          const ga = peGa[eIdx], gb = peGb[eIdx];
          const oa = cur[ga], ob = cur[gb];
          const na = (ga === g1) ? d2 : ((ga === g2) ? d1 : oa);
          const nb = (gb === g1) ? d2 : ((gb === g2) ? d1 : ob);
          dObj += penEdgeCost(eIdx, na, nb) - penEdgeCost(eIdx, oa, ob);
        }
        const pInc2 = penIncT[g2];
        for (let k = 0; k < pInc2.length; k++) {
          const eIdx = pInc2[k];
          if (edgeStamp[eIdx] === edgeStampCounter) continue;
          edgeStamp[eIdx] = edgeStampCounter;
          const ga = peGa[eIdx], gb = peGb[eIdx];
          const oa = cur[ga], ob = cur[gb];
          const na = (ga === g1) ? d2 : ((ga === g2) ? d1 : oa);
          const nb = (gb === g1) ? d2 : ((gb === g2) ? d1 : ob);
          dObj += penEdgeCost(eIdx, na, nb) - penEdgeCost(eIdx, oa, ob);
        }

        cur[g1] = d2; cur[g2] = d1;
        let dH3 = 0;
        stampCounter++;
        if (stampCounter >= 2147483000) { studStamp.fill(0); stampCounter = 1; }
        const aff1 = groupToStudentsT[g1];
        const aff2 = groupToStudentsT[g2];
        for (let k = 0; k < aff1.length; k++) {
          const s = aff1[k];
          studStamp[s] = stampCounter;
          const r = studentCost(s, cur, activeC3Mode);
          dObj += r[0] - sScores[s];
          dH3 += r[1] - sH3s[s];
        }
        for (let k = 0; k < aff2.length; k++) {
          const s = aff2[k];
          if (studStamp[s] === stampCounter) continue;
          studStamp[s] = stampCounter;
          const r = studentCost(s, cur, activeC3Mode);
          dObj += r[0] - sScores[s];
          dH3 += r[1] - sH3s[s];
        }

        const newH3 = curH3 + dH3;
        const newObj = curObj + dObj;
        const aspires = (newH3 < globalBestH3) || (newH3 === globalBestH3 && newObj < globalBestObj);
        const delta = dH3 * hardWeight + dObj;
        if (aspires || (!isTabu && (delta <= 0 || rng() < Math.exp(-delta / Math.max(0.5, temp))))) {
          inst.operators.swap2.accepted++;
          tabuUntil[g1 * numDays + d1] = totalMoves + tabuTenure;
          tabuUntil[g2 * numDays + d2] = totalMoves + tabuTenure;
          dayLoads[d1] += s2 - s1;
          dayLoads[d2] += s1 - s2;
          const cNbs1 = confAdjT[g1], cNbs2 = confAdjT[g2];
          for (let k = 0; k < cNbs1.length; k++) {
            const off = cNbs1[k] * numDays;
            dayConf[off + d1]--;
            dayConf[off + d2]++;
          }
          for (let k = 0; k < cNbs2.length; k++) {
            const off = cNbs2[k] * numDays;
            dayConf[off + d2]--;
            dayConf[off + d1]++;
          }
          if (slotsPerDay === 2) {
            const sd1 = sameDayAdjT[g1], sd2 = sameDayAdjT[g2];
            const s1b = d1 ^ 1, s2b = d2 ^ 1;
            for (let k = 0; k < sd1.length; k++) {
              const off = sd1[k] * numDays;
              dayConf[off + s1b]--;
              dayConf[off + s2b]++;
            }
            for (let k = 0; k < sd2.length; k++) {
              const off = sd2[k] * numDays;
              dayConf[off + s2b]--;
              dayConf[off + s1b]++;
            }
          }
          for (let k = 0; k < aff1.length; k++) {
            const s = aff1[k];
            const r = studentCost(s, cur, activeC3Mode);
            sScores[s] = r[0]; sH3s[s] = r[1];
          }
          for (let k = 0; k < aff2.length; k++) {
            const s = aff2[k];
            const r = studentCost(s, cur, activeC3Mode);
            sScores[s] = r[0]; sH3s[s] = r[1];
          }
          curObj = newObj;
          curH3 = newH3;
          onCurrentImproved('swap2');
        } else {
          cur[g1] = d1; cur[g2] = d2;
        }
      } else if (op < p2) {
        // Op 3: Kempe-Chain Swap
        inst.operators.kempe.tried++;
        const g0 = (rng() * numGroups) | 0;
        const d1 = cur[g0];
        const d2 = (rng() * numDays) | 0;
        if (d2 === d1 || dayConf[g0 * numDays + d2] === 0) continue;

        kempeStamp++;
        if (kempeStamp >= 2147483000) { kempeVisited.fill(0); kempeStamp = 1; }
        let qHead = 0, qTail = 0;
        kempeVisited[g0] = kempeStamp;
        kempeQueue[qTail++] = g0;
        let loadDeltaD1 = 0, loadDeltaD2 = 0;
        while (qHead < qTail) {
          const u = kempeQueue[qHead++];
          const du = cur[u];
          const otherD = (du === d1) ? d2 : d1;
          if (du === d1) { loadDeltaD1 -= groupStudentCount[u]; loadDeltaD2 += groupStudentCount[u]; }
          else { loadDeltaD2 -= groupStudentCount[u]; loadDeltaD1 += groupStudentCount[u]; }
          const nbs = confAdjT[u];
          for (let k = 0; k < nbs.length; k++) {
            const v = nbs[k];
            if (cur[v] === otherD && kempeVisited[v] !== kempeStamp) {
              kempeVisited[v] = kempeStamp;
              kempeQueue[qTail++] = v;
            }
          }
        }
        if (qTail <= 1 || qTail === numGroups) continue;
        if (slotsPerDay === 2) {
          let sdBad = false;
          for (let i = 0; i < qTail && !sdBad; i++) {
            const u = kempeQueue[i];
            const targetS = (cur[u] === d1) ? d2 : d1;
            const targetSib = targetS ^ 1;
            const sdNbs = sameDayAdjT[u];
            for (let k = 0; k < sdNbs.length; k++) {
              const v = sdNbs[k];
              const vAfter = (kempeVisited[v] === kempeStamp) ? ((cur[v] === d1) ? d2 : d1) : cur[v];
              if (vAfter === targetSib) { sdBad = true; break; }
            }
          }
          if (sdBad) continue;
        }
        if (hasAllowedMask) {
          let kempeBad = false;
          for (let i = 0; i < qTail; i++) {
            const u = kempeQueue[i];
            const nd = (cur[u] === d1) ? d2 : d1;
            if (!allowedMask[u * numDays + nd]) { kempeBad = true; break; }
          }
          if (kempeBad) continue;
        }
        if (maxCap > 0 && (dayLoads[d1] + loadDeltaD1 > maxCap || dayLoads[d2] + loadDeltaD2 > maxCap)) continue;
        inst.operators.kempe.feasible++;

        edgeStampCounter++;
        if (edgeStampCounter >= 2147483000) { edgeStamp.fill(0); edgeStampCounter = 1; }
        let dObj = 0;
        for (let i = 0; i < qTail; i++) {
          const u = kempeQueue[i];
          const pInc = penIncT[u];
          for (let k = 0; k < pInc.length; k++) {
            const eIdx = pInc[k];
            if (edgeStamp[eIdx] === edgeStampCounter) continue;
            edgeStamp[eIdx] = edgeStampCounter;
            const ga = peGa[eIdx], gb = peGb[eIdx];
            const oa = cur[ga], ob = cur[gb];
            const na = (kempeVisited[ga] === kempeStamp) ? ((oa === d1) ? d2 : d1) : oa;
            const nb = (kempeVisited[gb] === kempeStamp) ? ((ob === d1) ? d2 : d1) : ob;
            dObj += penEdgeCost(eIdx, na, nb) - penEdgeCost(eIdx, oa, ob);
          }
        }

        for (let i = 0; i < qTail; i++) {
          const u = kempeQueue[i];
          cur[u] = (cur[u] === d1) ? d2 : d1;
        }
        let dH3 = 0;
        stampCounter++;
        if (stampCounter >= 2147483000) { studStamp.fill(0); stampCounter = 1; }
        for (let i = 0; i < qTail; i++) {
          const aff = groupToStudentsT[kempeQueue[i]];
          for (let k = 0; k < aff.length; k++) {
            const s = aff[k];
            if (studStamp[s] === stampCounter) continue;
            studStamp[s] = stampCounter;
            const r = studentCost(s, cur, activeC3Mode);
            dObj += r[0] - sScores[s];
            dH3 += r[1] - sH3s[s];
          }
        }

        const delta = dH3 * hardWeight + dObj;
        if (delta <= 0 || rng() < Math.exp(-delta / Math.max(0.5, temp))) {
          inst.operators.kempe.accepted++;
          dayLoads[d1] += loadDeltaD1;
          dayLoads[d2] += loadDeltaD2;
          for (let i = 0; i < qTail; i++) {
            const u = kempeQueue[i];
            const newDu = cur[u];
            const oldDu = (newDu === d1) ? d2 : d1;
            const nbs = confAdjT[u];
            for (let k = 0; k < nbs.length; k++) {
              const off = nbs[k] * numDays;
              dayConf[off + oldDu]--;
              dayConf[off + newDu]++;
            }
            if (slotsPerDay === 2) {
              const sdNbs = sameDayAdjT[u];
              const oSib = oldDu ^ 1, nSib = newDu ^ 1;
              for (let k = 0; k < sdNbs.length; k++) {
                const off = sdNbs[k] * numDays;
                dayConf[off + oSib]--;
                dayConf[off + nSib]++;
              }
            }
          }
          for (let i = 0; i < qTail; i++) {
            const aff = groupToStudentsT[kempeQueue[i]];
            for (let k = 0; k < aff.length; k++) {
              const s = aff[k];
              const r = studentCost(s, cur, activeC3Mode);
              sScores[s] = r[0]; sH3s[s] = r[1];
            }
          }
          curObj += dObj;
          curH3 += dH3;
          onCurrentImproved('kempe');
        } else {
          for (let i = 0; i < qTail; i++) {
            const u = kempeQueue[i];
            cur[u] = (cur[u] === d1) ? d2 : d1;
          }
        }
      } else if (op < p3) {
        // Op 4: Differential Full-Day Swap
        inst.operators.daySwap.tried++;
        const d1 = (rng() * numCalDays) | 0;
        const d2 = (rng() * numCalDays) | 0;
        if (d1 === d2) continue;
        inst.operators.daySwap.feasible++;
        let accepted = false;
        if (slotsPerDay === 2) {
          buildCalDaySwapMap(d1, d2);
          accepted = evalAndMaybeApplyDayPerm(function (dObj, dH3) {
            const delta = dH3 * hardWeight + dObj;
            return delta <= 0 || rng() < Math.exp(-delta / Math.max(0.5, temp));
          }, 'daySwap');
        } else {
          accepted = evalAndMaybeApplyDaySwap(d1, d2, function (dObj, dH3) {
            const delta = dH3 * hardWeight + dObj;
            return delta <= 0 || rng() < Math.exp(-delta / Math.max(0.5, temp));
          }, 'daySwap');
        }
        if (accepted) inst.operators.daySwap.accepted++;
      } else if (op < p4) {
        // Op 5: Day-Insert / Shift (move day d1 to position d2)
        inst.operators.dayShift.tried++;
        if (numCalDays < 3) continue;
        const d1 = (rng() * numCalDays) | 0;
        const d2 = (rng() * numCalDays) | 0;
        if (Math.abs(d1 - d2) < 2) continue;
        inst.operators.dayShift.feasible++;
        buildDayShiftMap(d1, d2);
        const accepted = evalAndMaybeApplyDayPerm(function (dObj, dH3) {
          const delta = dH3 * hardWeight + dObj;
          return delta <= 0 || rng() < Math.exp(-delta / Math.max(0.5, temp));
        }, 'dayShift');
        if (accepted) inst.operators.dayShift.accepted++;
      } else {
        // Op 6: 2-Opt Day Segment Reversal (reverse order of days d1..d2)
        inst.operators.day2Opt.tried++;
        if (numCalDays < 3) continue;
        let d1 = (rng() * numCalDays) | 0;
        let d2 = (rng() * numCalDays) | 0;
        if (d1 > d2) { const tmp = d1; d1 = d2; d2 = tmp; }
        if (d2 - d1 < 2) continue;
        inst.operators.day2Opt.feasible++;
        buildDay2OptMap(d1, d2);
        const accepted = evalAndMaybeApplyDayPerm(function (dObj, dH3) {
          const delta = dH3 * hardWeight + dObj;
          return delta <= 0 || rng() < Math.exp(-delta / Math.max(0.5, temp));
        }, 'day2Opt');
        if (accepted) inst.operators.day2Opt.accepted++;
      }
    }

    // Smooth time-based exponential cooling across the cycle
    const cycleFrac = Math.min(1.0, (nowMs() - cycleStart) / cycleDurationMs);
    temp = tempStart * Math.pow(tempEnd / Math.max(1.0, tempStart), cycleFrac);

    postProgress(false);

    if (nowMs() - cycleStart >= cycleDurationMs && nowMs() - lastBasinImp > 2200) {
      localPolish1Move();
      greedyDayOrderPolish();
      updateOpProbs();
      restartIdx++;
      tabuUntil.fill(0);

      // Update previous ALNS destroy operator weight
      if (lastDestroyOpName !== null) {
        const prevIdx = destroyNames.indexOf(lastDestroyOpName);
        if (prevIdx >= 0) {
          destroyWeights[prevIdx] = Math.max(0.25, Math.min(6.0, destroyWeights[prevIdx] * (improvedSinceLastRestart ? 1.35 : 0.88)));
        }
      }

      let nextSeed = null;
      improvedSinceLastRestart = false;
      updateElitePool(cur, curObj, curH3);
      if (!isExpired() && enableElitePool && elitePool.length >= 2 && restartIdx % 3 === 0) {
        const prTarget = elitePool[1 + ((rng() * (elitePool.length - 1)) | 0)].assign;
        nextSeed = pathRelink(globalBest || cur, prTarget);
        if (nextSeed) lastDestroyOpName = null;
      }
      if (!nextSeed && !isExpired() && restartIdx % 5 !== 0 && (elitePool.length > 0 || globalBest)) {
        const dIdx = selectDestroyOp();
        lastDestroyOpName = destroyNames[dIdx];
        const frac = (restartIdx % 3 === 1) ? 0.25 : ((restartIdx % 3 === 2) ? 0.40 : 0.55);
        // Alternate between globalBest and diverse Elite Pool members to escape single-basin lock-in
        const baseElite = (enableElitePool && elitePool.length > 1 && restartIdx % 2 === 0)
          ? elitePool[1 + ((rng() * (elitePool.length - 1)) | 0)].assign
          : (globalBest || (elitePool.length ? elitePool[0].assign : cur));
        inst.ruinAndRecreate.attempts++;
        inst.ruinAndRecreate.byDestroyOp[lastDestroyOpName].attempts++;
        nextSeed = ruinAndRecreateALNS(baseElite, dIdx, frac);
        if (nextSeed) {
          inst.ruinAndRecreate.succeededCount++;
          inst.ruinAndRecreate.byDestroyOp[lastDestroyOpName].succeeded++;
        } else {
          inst.ruinAndRecreate.failedNullCount++;
        }
      } else {
        lastDestroyOpName = null;
      }

      if (!nextSeed && !isExpired()) {
        for (let tries = 0; tries < 40 && !nextSeed && !isExpired(); tries++) {
          nextSeed = buildFeasibleSeed(rng, 50 + tries * 20, false);
        }
      }
      if (nextSeed) {
        [curObj, curH3] = loadState(nextSeed);
        greedyDayOrderPolish();
        basinBestObj = curObj;
        basinBestH3 = curH3;
      }
      cycleStart = nowMs();
      tempStart = Math.max(220.0, curObj * 0.08);
      temp = tempStart;
      lastBasinImp = cycleStart;
    }

    if (isStopRequested()) { finishSearch('USER_STOP'); return false; }
    if (nowMs() >= deadlineMs) { finishSearch('TIME_LIMIT'); return false; }
    if (!syncMode) {
      setTimeout(stepChunk, 0);
    }
    return true;
  }

  if (syncMode) {
    while (stepChunk()) {}
  } else {
    setTimeout(stepChunk, 0);
  }
}

function evaluatePayloadAssign(cfg, assignArr) {
  const numDays = cfg.numDays;
  const slotsPerDay = (cfg.slotsPerDay === 2) ? 2 : 1;
  const hardTarget = (cfg.hardTarget !== undefined && cfg.hardTarget !== null) ? Number(cfg.hardTarget) : 3;
  const groupIsEasy = cfg.groupIsEasy || null;
  const fairness = cfg.fairnessMultiConsec !== false;
  const fairnessMode = (cfg.fairnessMode === 'progressive') ? 'progressive' : 'standard';
  const c3Mode = cfg.consecutive3Mode || 'hard';
  const gapMat = cfg.gapMat || [];
  const penEdges = cfg.penEdges || [];
  const confEdges = cfg.confEdges || [];
  const sameDayEdges = cfg.sameDayEdges || [];
  const rawPatterns = cfg.studentPatterns || [];

  function pairGapPenEpa(gapEff, targetDest) {
    if (gapEff === 0) return 15 + 10 * targetDest;
    const sf = targetDest - gapEff;
    return sf > 0 ? (sf * sf) : 0;
  }

  let hardConflicts = 0;
  for (let i = 0; i < confEdges.length; i++) {
    if (assignArr[confEdges[i][0]] === assignArr[confEdges[i][1]]) hardConflicts++;
  }
  if (slotsPerDay === 2) {
    for (let i = 0; i < sameDayEdges.length; i++) {
      const a = assignArr[sameDayEdges[i][0]], b = assignArr[sameDayEdges[i][1]];
      if (a >= 0 && b >= 0 && (a ^ 1) === b) hardConflicts++;
    }
  }

  let score = 0;
  for (let i = 0; i < penEdges.length; i++) {
    const e = penEdges[i];
    const da = assignArr[e[0]], db = assignArr[e[1]];
    if (da === db) continue;
    if (da < db) {
      const gEff = gapMat[da * numDays + db];
      if (gEff === -2) score += (e[16] || 0);
      else if (gEff >= 0 && gEff <= 6) score += (e[2 + gEff] || 0);
    } else {
      const gEff = gapMat[db * numDays + da];
      if (gEff === -2) score += (e[16] || 0);
      else if (gEff >= 0 && gEff <= 6) score += (e[9 + gEff] || 0);
    }
  }

  let hardC3 = 0;
  for (let s = 0; s < rawPatterns.length; s++) {
    const enr = rawPatterns[s].enr;
    const mult = rawPatterns[s].mult || 1;
    const rawCnt = rawPatterns[s].rawCount || mult;
    const cCount = rawPatterns[s].courseCount || enr.length;
    const items = [];
    for (let i = 0; i < enr.length; i++) {
      const gId = enr[i];
      const rawD = assignArr[gId];
      if (rawD >= 0) {
        items.push({
          d: (slotsPerDay === 2) ? (rawD & ~1) : rawD,
          easy: (slotsPerDay === 2 && groupIsEasy) ? (groupIsEasy[gId] === 1) : true
        });
      }
    }
    if (items.length < 3) continue;
    items.sort((a, b) => a.d - b.d);
    let run = 1, consecP = 0, prev = items[0].d, prevBeforeCur = -1, curCount = 1, curAllEasy = items[0].easy;
    for (let i = 1; i < items.length; i++) {
      const curD = items[i].d;
      if (curD === prev) {
        curCount++;
        if (!items[i].easy) curAllEasy = false;
        continue;
      }
      if (slotsPerDay === 2 && curCount >= 2 && prevBeforeCur !== -1) {
        const combT = curAllEasy ? hardTarget : Math.min(7, hardTarget + 1);
        score += pairGapPenEpa(gapMat[prevBeforeCur * numDays + prev], combT) * mult;
      }
      if (gapMat[prev * numDays + curD] === 0) {
        consecP++;
        run++;
        if (run >= 3) {
          if (c3Mode === 'hard') hardC3 += rawCnt;
          else if (c3Mode === 'soft') score += 250 * mult;
        }
      } else {
        run = 1;
      }
      prevBeforeCur = prev;
      prev = curD;
      curCount = 1;
      curAllEasy = items[i].easy;
    }
    if (slotsPerDay === 2 && curCount >= 2 && prevBeforeCur !== -1) {
      const combT = curAllEasy ? hardTarget : Math.min(7, hardTarget + 1);
      score += pairGapPenEpa(gapMat[prevBeforeCur * numDays + prev], combT) * mult;
    }
    if (fairness && cCount >= 4 && consecP >= 2) {
      const fUnit = (fairnessMode === 'progressive') ? (100 + (consecP - 2) * 300) : ((consecP - 1) * 40);
      score += fUnit * mult;
    }
  }
  return { objective: score, hardC3Violations: hardC3, hardConflicts: hardConflicts };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { runOptimization: runOptimization, mulberry32: mulberry32, evaluatePayloadAssign: evaluatePayloadAssign };
}
