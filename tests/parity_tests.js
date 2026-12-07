// Smart Scheduler 3.6.7 — Automated Correctness, Parity & Boundary Test Suite (Node.js)
// Usage: node tests/parity_tests.js
'use strict';

const assert = require('assert');
const Core = require('../js/core.js');
const SolverClient = require('../js/solver_client.js');
const WorkerNode = require('../js/solver_worker_node.js');
const { generateCase } = require('../benchmarks/generator.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS:', name);
  } catch (err) {
    failed++;
    console.error('FAIL:', name, '\n  ', err.stack || err);
  }
}

// 1. Parity across 120 randomized schedules covering hard/soft/off, fairness true/false, Titanium Links, non-study holidays, manual overrides
test('Evaluation Parity across 120 randomized schedules (all modes & edge cases)', function () {
  const modes = ['hard', 'soft', 'off'];
  const fairOpts = [true, false];
  let checked = 0;
  let validChecked = 0;
  let conflictedChecked = 0;

  for (let trial = 0; trial < 20; trial++) {
    const c3Mode = modes[trial % 3];
    const fairness = fairOpts[trial % 2];
    const hasHighLoad = (trial % 5 === 0);
    const tc = generateCase({
      name: 'parity_' + trial,
      seed: 9000 + trial,
      numCourses: hasHighLoad ? 42 : 24,
      numStudents: 80,
      avgCourses: 5,
      clusters: 4,
      crossProb: 0.25,
      titaniumCount: 3,
      highLoadCounts: hasHighLoad ? [40] : [],
      holidays: ['2027-01-01'],
      nonStudyHolidays: ['2027-01-07'],
      c3Mode: c3Mode,
      fairness: fairness,
      mode: 'auto',
      extraSpanDays: 4
    });

    // Optional manual conflict removal on even trials to test same-day courses & override parity
    if (trial % 4 === 0) {
      const built = Core.buildConflicts(tc.params.registrations, tc.params.exam_required);
      if (built.pairs.length > 0) {
        tc.params.manual_overrides = [{ course_a: built.pairs[0][0], course_b: built.pairs[0][1], action: 'remove', reason: '' }];
      }
    }

    const prep = SolverClient.prepareProblemPayload(Object.assign({}, tc.params, { time_limit_seconds: 1, seed: 500 + trial }), Core);
    assert(!prep.earlyResult, 'Expected runnable problem on trial ' + trial);

    let doneMsg = null;
    WorkerNode.runOptimization(
      prep.workerPayload,
      function (msg) { if (msg.type === 'done') doneMsg = msg; },
      function () { return false; },
      true
    );
    assert(doneMsg && doneMsg.assign, 'Expected feasible solution on trial ' + trial);

    // Build 1 solver output + 5 mutated schedules per trial (= 120 schedules total) and ACTUALLY evaluate EVERY SINGLE ONE!
    const assignsToCheck = [doneMsg.assign];
    const rng = WorkerNode.mulberry32(777 + trial);
    for (let m = 0; m < 5; m++) {
      const a = doneMsg.assign.slice();
      for (let k = 0; k < 3; k++) {
        a[Math.floor(rng() * a.length)] = Math.floor(rng() * prep.meta.activeNumDays);
      }
      assignsToCheck.push(a);
    }

    for (let ai = 0; ai < assignsToCheck.length; ai++) {
      const candAssign = assignsToCheck[ai];
      const wEval = WorkerNode.evaluatePayloadAssign(prep.workerPayload, candAssign);
      const builtA = SolverClient.assignToScheduleObj(candAssign, prep.meta.groups, prep.meta.activeDates);
      const evA = Core.evaluateSchedule(
        builtA.schedule, prep.meta.registrations, prep.meta.difficulties, prep.meta.examRequired,
        prep.meta.nonStudyHolidays, prep.meta.targets, prep.meta.cTargets, prep.meta.maxCap,
        { consecutive3Mode: c3Mode, fairnessMultiConsec: fairness, manualOverrides: prep.meta.manualOverrides, titaniumLinks: prep.meta.validLinks }
      );
      if (ai === 0) {
        assert.strictEqual(doneMsg.objective, evA.objective_score, 'Solver objective mismatch on trial ' + trial);
        assert.strictEqual(doneMsg.hardC3Violations, evA.hard_c3_violations, 'Solver H3 mismatch on trial ' + trial);
        assert.strictEqual(evA.conflict_pair_count, 0, 'Same-day conflict found on solver output');
        assert.strictEqual(evA.titanium_violations.length, 0, 'Titanium link violated on solver output');
      }
      assert.strictEqual(wEval.objective, evA.objective_score, 'Worker vs Core objective mismatch on trial ' + trial + ' item ' + ai);
      assert.strictEqual(wEval.hardC3Violations, evA.hard_c3_violations, 'Worker vs Core H3 mismatch on trial ' + trial + ' item ' + ai);
      assert.strictEqual(wEval.hardConflicts > 0, evA.conflict_pair_count > 0, 'Conflict detection mismatch on trial ' + trial + ' item ' + ai);
      checked++;
      if (evA.conflict_pair_count === 0) validChecked++;
      else conflictedChecked++;
    }
  }
  assert.strictEqual(checked, 120, 'Expected exactly 120 schedules evaluated, got ' + checked);
  console.log('  [Parity detail] Evaluated ' + checked + ' schedules (' + validChecked + ' conflict-free, ' + conflictedChecked + ' conflicted mutations) — 0 mismatches.');
});

// 2. Boundary test: student enrolled in 42 courses (> 32 old dayScratch limit)
test('Boundary test: student with 42 written courses does not overflow dayScratch', function () {
  const tc = generateCase({
    name: 'boundary_42',
    seed: 1234,
    numCourses: 44,
    numStudents: 30,
    avgCourses: 4,
    highLoadCounts: [42],
    mode: 'auto',
    extraSpanDays: 4
  });
  const prep = SolverClient.prepareProblemPayload(Object.assign({}, tc.params, { time_limit_seconds: 1, seed: 42 }), Core);
  assert(!prep.earlyResult);
  let doneMsg = null;
  WorkerNode.runOptimization(prep.workerPayload, m => { if (m.type === 'done') doneMsg = m; }, () => false, true);
  assert(doneMsg && doneMsg.assign);
  const built = SolverClient.assignToScheduleObj(doneMsg.assign, prep.meta.groups, prep.meta.activeDates);
  const ev = Core.evaluateSchedule(
    built.schedule, prep.meta.registrations, prep.meta.difficulties, prep.meta.examRequired,
    prep.meta.nonStudyHolidays, prep.meta.targets, prep.meta.cTargets, prep.meta.maxCap,
    { consecutive3Mode: prep.meta.c3Mode, fairnessMultiConsec: prep.meta.fairness }
  );
  assert.strictEqual(doneMsg.objective, ev.objective_score);
  assert.strictEqual(doneMsg.hardC3Violations, ev.hard_c3_violations);
});

// 3. State Model: Proven Clique INFEASIBLE vs OPTIMAL_OBJECTIVE
test('State Model: Proven Clique returns INFEASIBLE with PROVEN_INFEASIBLE reason', function () {
  // 4 courses all taken by 1 student = clique of size 4, only 3 days available -> mathematically impossible
  const prep = SolverClient.prepareProblemPayload({
    registrations: { S1: ['A', 'B', 'C', 'D'] },
    mode: 'fixed',
    start_date: '2026-12-26',
    end_date: '2026-12-28',
    blocked_weekdays: []
  }, Core);
  assert(prep.earlyResult);
  assert.strictEqual(prep.earlyResult.status, 'INFEASIBLE');
  assert.strictEqual(prep.earlyResult.termination_reason, 'PROVEN_INFEASIBLE');
  assert.strictEqual(prep.earlyResult.proven_clique_size, 4);
});

// 4. Hard Mode strict classification: FEASIBLE_WITH_HARD_VIOLATION when h3 > 0
test('Hard Mode: 3 consecutive days on 3-day fixed range produces FEASIBLE_WITH_HARD_VIOLATION', function () {
  const prep = SolverClient.prepareProblemPayload({
    registrations: { S1: ['A', 'B', 'C'] },
    mode: 'fixed',
    start_date: '2026-12-26',
    end_date: '2026-12-28',
    blocked_weekdays: [],
    consecutive_3_mode: 'hard',
    time_limit_seconds: 1,
    seed: 99
  }, Core);
  assert(!prep.earlyResult);
  let doneMsg = null;
  WorkerNode.runOptimization(prep.workerPayload, m => { if (m.type === 'done') doneMsg = m; }, () => false, true);
  assert(doneMsg && doneMsg.assign);
  assert.strictEqual(doneMsg.status, 'FEASIBLE_WITH_HARD_VIOLATION');
  assert.strictEqual(doneMsg.hardC3Violations, 1);
});

// 5. Manual Override optional reason
test('Manual Override accepts empty reason without throwing', function () {
  const res = Core.applyManualConflictOverrides([['A', 'B']], [{ course_a: 'A', course_b: 'C', action: 'add', reason: '' }]);
  assert.strictEqual(res.finalPairs.length, 2);
  assert.strictEqual(res.audit[0].reason, '');
});


// 6. Quadratic Shortfall Fairness: (t=4 gets 3d, t=3 gets 2d) strictly beats (t=4 gets 2d, t=3 gets 3d)
test('Quadratic Shortfall Penalty strictly prefers balanced shortfall (1d+1d) over concentrated shortfall (2d+0d)', function () {
  const penBalanced = Core.pairGapPenalty(3, 4) + Core.pairGapPenalty(2, 3); // 1^2 + 1^2 = 2
  const penSkewed = Core.pairGapPenalty(2, 4) + Core.pairGapPenalty(3, 3);   // 2^2 + 0^2 = 4
  assert.strictEqual(penBalanced, 2);
  assert.strictEqual(penSkewed, 4);
  assert(penBalanced < penSkewed);
  // Also verify high custom target (target=7, gap=5 -> shortfall=2 -> 4)
  assert.strictEqual(Core.pairGapPenalty(5, 7), 4);
  assert.strictEqual(Core.pairGapPenalty(6, 7), 1);
});

// 7. Global Quality Index bounds & schedule independence of W_max
test('Global Quality Index is bounded in [0, 100] and W_max >= actual objective', function () {
  const tc = generateCase({ name: 'gqi_test', seed: 4242, numCourses: 18, numStudents: 60, avgCourses: 5, endDate: '2027-01-15' });
  const prep = SolverClient.prepareProblemPayload(Object.assign({}, tc.params, { time_limit_seconds: 1, seed: 42 }), Core);
  let doneMsg = null;
  WorkerNode.runOptimization(prep.workerPayload, m => { if (m.type === 'done') doneMsg = m; }, () => false, true);
  const built = SolverClient.assignToScheduleObj(doneMsg.assign, prep.meta.groups, prep.meta.activeDates);
  const ev = Core.evaluateSchedule(
    built.schedule, prep.meta.registrations, prep.meta.difficulties, prep.meta.examRequired,
    prep.meta.nonStudyHolidays, prep.meta.targets, prep.meta.cTargets, prep.meta.maxCap,
    { consecutive3Mode: prep.meta.c3Mode, fairnessMultiConsec: prep.meta.fairness }
  );
  assert(ev.worst_possible_penalty >= ev.objective_score, 'W_max must be >= actual objective');
  assert(ev.global_quality_index >= 0 && ev.global_quality_index <= 100, 'GQI must be in [0, 100]');
  assert(ev.prep_satisfaction_pct >= 0 && ev.prep_satisfaction_pct <= 100, 'Prep satisfaction must be in [0, 100]');
});


// 8. Two-Period Mode Parity (Easy+Easy, Easy+Medium, Hard forbidden, Combined 3d/4d prep target)
test('Two-Period Mode Parity between Worker, evaluatePayloadAssign, and Core', function () {
  const policies = ['emergency', 'balanced', 'flexible', 'realistic'];
  for (let pIdx = 0; pIdx < policies.length; pIdx++) {
    const tc = generateCase({
      name: 'twop_' + policies[pIdx],
      seed: 8100 + pIdx,
      numCourses: 18,
      numStudents: 50,
      avgCourses: 5,
      clusters: 3,
      crossProb: 0.2,
      mode: 'fixed',
      startDate: '2027-01-01',
      endDate: '2027-01-12',
      c3Mode: 'soft',
      fairness: true
    });
    const prep = SolverClient.prepareProblemPayload(Object.assign({}, tc.params, {
      time_limit_seconds: 1,
      seed: 100 + pIdx,
      two_period_mode: true,
      allow_easy_medium_same_day: (pIdx % 2 === 1),
      two_period_penalty_mode: policies[pIdx]
    }), Core);
    assert(!prep.earlyResult, 'Expected runnable two-period problem');
    let doneMsg = null;
    WorkerNode.runOptimization(prep.workerPayload, m => { if (m.type === 'done') doneMsg = m; }, () => false, true);
    assert(doneMsg && doneMsg.assign, 'Expected feasible two-period solution');

    const wEval = WorkerNode.evaluatePayloadAssign(prep.workerPayload, doneMsg.assign);
    assert.strictEqual(wEval.hardConflicts, 0, 'Two-period solution must have 0 hard conflicts');
    const built = SolverClient.assignToScheduleObj(doneMsg.assign, prep.meta.groups, prep.meta.activeSlots);
    const ev = Core.evaluateSchedule(
      built.schedule, prep.meta.registrations, prep.meta.difficulties, prep.meta.examRequired,
      prep.meta.nonStudyHolidays, prep.meta.targets, prep.meta.cTargets, prep.meta.maxCap,
      {
        consecutive3Mode: prep.meta.c3Mode,
        fairnessMultiConsec: prep.meta.fairness,
        twoPeriodMode: true,
        allowEasyMediumSameDay: prep.meta.allowEasyMediumSameDay,
        twoPeriodPenaltyMode: prep.meta.twoPeriodPenaltyMode
      }
    );
    assert.strictEqual(ev.conflict_pair_count, 0, 'Core must report 0 conflicts for feasible two-period schedule');
    assert.strictEqual(wEval.objective, ev.weighted_objective_score, 'Two-period Worker vs Core weighted objective mismatch (' + policies[pIdx] + ')');
    if (policies[pIdx] === 'realistic') assert.strictEqual(ev.objective_score, ev.internal_objective_score, 'Realistic mode must match visible objective 100%');
    else assert(ev.objective_score <= ev.internal_objective_score, 'Visible objective must not be inflated by steering penalties');
    assert(ev.worst_possible_penalty >= ev.objective_score, 'Two-period W_max must be >= actual objective (' + policies[pIdx] + ')');
    assert(ev.global_quality_index >= 0 && ev.global_quality_index <= 100, 'Two-period GQI must be in [0, 100]');
  }
  // Verify sameDayPairPolicy rules directly
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'easy', false, 'emergency').penalty, 500);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'easy', false, 'balanced').penalty, 250);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'easy', false, 'flexible').penalty, 100);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'medium', false, 'emergency').allowed, false);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'medium', true, 'balanced').penalty, 400);
  assert.strictEqual(Core.sameDayPairPolicy('hard', 'easy', 'strict_em', 'flexible').allowed, false);
  assert.strictEqual(Core.sameDayPairPolicy('hard', 'easy', 'flexible', 'emergency').allowed, true);
  assert.strictEqual(Core.sameDayPairPolicy('hard', 'hard', 'open', 'emergency').allowed, true);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'easy', 'strict_ee', 'realistic').penalty, 30);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'medium', 'strict_em', 'realistic').penalty, 45);
  const rEv = Core.evaluateSchedule({ A: '2027-01-01|1', B: '2027-01-02|1', C: '2027-01-02|2' }, { S1: ['A', 'B', 'C'] }, { A: 'easy', B: 'easy', C: 'easy' }, {}, [], null, null, null, { twoPeriodMode: true, twoPeriodCap: 'strict_ee', twoPeriodPenaltyMode: 'realistic' });
  assert.strictEqual(rEv.objective_score, rEv.internal_objective_score, 'Realistic must equal visible objective even with 0-day prep shortfall');
  const ladderPairs = [['easy','easy'],['easy','medium'],['easy','hard'],['medium','medium'],['medium','hard'],['hard','hard']];
  ['emergency','balanced','flexible','realistic'].forEach(function (pm) {
    for (let li = 1; li < ladderPairs.length; li++) {
      const prevP = Core.sameDayPairPolicy(ladderPairs[li-1][0], ladderPairs[li-1][1], 'open', pm);
      const curP = Core.sameDayPairPolicy(ladderPairs[li][0], ladderPairs[li][1], 'open', pm);
      assert(prevP.penalty < curP.penalty, 'Ladder steering violation for ' + pm);
      assert(prevP.pressure < curP.pressure, 'Ladder visible pressure violation');
    }
  });
});


// 9. Regression Test for W_max >= objective_score (Counterexample + Extended Stress Matrix)
test('W_max >= objective_score & GQI in [0, 100] (Counterexample + 1P/2P Stress Matrix)', function () {
  // Exact 9-course 2-period counterexample
  const ceDiffs = {
    C0: 'hard', C1: 'medium', C2: 'easy',
    C3: 'hard', C4: 'hard', C5: 'easy',
    C6: 'easy', C7: 'easy', C8: 'easy'
  };
  const ceSched = {
    C0: '2026-12-01|2', C1: '2026-12-03|1', C6: '2026-12-04|1',
    C2: '2026-12-02|1', C7: '2026-12-02|2', C8: '2026-12-03|2',
    C3: '2026-12-05|1', C5: '2026-12-04|2', C4: '2026-12-06|1'
  };
  const ceRegs = { S: Object.keys(ceSched) };
  const ceRes = Core.evaluateSchedule(
    ceSched, ceRegs, ceDiffs, {}, [],
    null, null, null,
    {
      twoPeriodMode: true,
      allowEasyMediumSameDay: true,
      twoPeriodPenaltyMode: 'flexible',
      consecutive3Mode: 'off',
      fairnessMultiConsec: true
    }
  );
  assert(ceRes.worst_possible_penalty >= ceRes.objective_score,
    'Counterexample failed: W_max (' + ceRes.worst_possible_penalty + ') < objective (' + ceRes.objective_score + ')');
  assert(ceRes.global_quality_index >= 0 && ceRes.global_quality_index <= 100, 'Counterexample GQI out of bounds');

  // Randomized stress matrix across 1P & 2P, policies, allowEM, custom targets, C3 modes, fairness
  const rng = WorkerNode.mulberry32(3242026);
  const diffVals = ['easy', 'medium', 'hard'];
  const policies = ['emergency', 'balanced', 'flexible', 'realistic'];
  const c3Modes = ['hard', 'soft', 'off'];
  for (let t = 0; t < 80; t++) {
    const twoP = (t % 4 !== 0);
    const allowEM = (t % 2 === 0);
    const pol = policies[t % 3];
    const c3 = c3Modes[t % 3];
    const fair = (t % 2 === 1);
    const nCourses = 4 + Math.floor(rng() * 10);
    const diffs = {};
    const cTargets = {};
    const cList = [];
    for (let c = 0; c < nCourses; c++) {
      const cn = 'X' + c;
      cList.push(cn);
      diffs[cn] = diffVals[Math.floor(rng() * 3)];
      if (t % 5 === 0 && c % 3 === 0) cTargets[cn] = 1 + Math.floor(rng() * 6);
    }
    const dTargets = (t % 3 === 0) ? { easy: 1, medium: 3, hard: 5 } : null;
    const sched = {};
    let dayOrd = Core.isoToOrdinal('2026-12-01');
    let idx = 0;
    while (idx < nCourses) {
      const iso = Core.ordinalToIso(dayOrd);
      if (twoP && idx + 1 < nCourses && rng() < 0.65) {
        const p = Core.sameDayPairPolicy(diffs[cList[idx]], diffs[cList[idx + 1]], allowEM, pol);
        if (p.allowed) {
          sched[cList[idx]] = iso + '|1';
          sched[cList[idx + 1]] = iso + '|2';
          idx += 2;
          dayOrd += (rng() < 0.8 ? 1 : 2);
          continue;
        }
      }
      sched[cList[idx]] = twoP ? (iso + '|' + (rng() < 0.5 ? '1' : '2')) : iso;
      idx += 1;
      dayOrd += (rng() < 0.8 ? 1 : 2);
    }
    const ev = Core.evaluateSchedule(
      sched, { S1: cList }, diffs, {}, [],
      dTargets, cTargets, null,
      {
        twoPeriodMode: twoP,
        allowEasyMediumSameDay: allowEM,
        twoPeriodPenaltyMode: pol,
        consecutive3Mode: c3,
        fairnessMultiConsec: fair
      }
    );
    assert(ev.worst_possible_penalty >= ev.objective_score,
      'Stress case #' + t + ' failed: W_max (' + ev.worst_possible_penalty + ') < objective (' + ev.objective_score + ')');
    assert(ev.global_quality_index >= 0 && ev.global_quality_index <= 100,
      'Stress case #' + t + ' GQI out of bounds: ' + ev.global_quality_index);
  }
});


// 10. Fairness 2.0 (Progressive) + Student Priority Weights Parity & Stress Rank Verification
test('Fairness 2.0 (Progressive), Student Priority Weights parity, W_max >= objective, and stress_rank', function () {
  const tc = generateCase({
    name: 'v330_fairness_weights',
    seed: 3302026,
    numCourses: 18,
    numStudents: 45,
    avgCourses: 5,
    spanDays: 11,
    holidays: []
  });
  const sIds = Object.keys(tc.params.registrations);
  const weights = {};
  weights[sIds[0]] = 25;
  weights[sIds[1]] = 10;
  weights[sIds[2]] = 3;
  weights[sIds[3]] = 2;

  const modes = ['standard', 'progressive'];
  for (let mi = 0; mi < modes.length; mi++) {
    const fMode = modes[mi];
    const prep = SolverClient.prepareProblemPayload(Object.assign({}, tc.params, {
      blocked_weekdays: [4],
      non_study_holidays: [],
      consecutive_3_mode: 'hard',
      fairness_multi_consec: true,
      fairness_mode: fMode,
      student_weights: weights,
      time_limit_seconds: 1,
      seed: 77
    }), Core);
    assert(!prep.earlyResult, 'v330 parity case should be feasible');
    let doneMsg = null;
    WorkerNode.runOptimization(prep.workerPayload, m => { if (m.type === 'done') doneMsg = m; }, () => false, true);
    assert(doneMsg && doneMsg.assign);
    const built = SolverClient.assignToScheduleObj(doneMsg.assign, prep.meta.groups, prep.meta.activeDates);
    const wEval = WorkerNode.evaluatePayloadAssign(prep.workerPayload, doneMsg.assign);
    const ev = Core.evaluateSchedule(
      built.schedule, prep.meta.registrations, prep.meta.difficulties, prep.meta.examRequired,
      prep.meta.nonStudyHolidays, prep.meta.targets, prep.meta.cTargets, prep.meta.maxCap,
      {
        consecutive3Mode: 'hard',
        fairnessMultiConsec: true,
        fairnessMode: fMode,
        studentWeights: weights
      }
    );
    assert.strictEqual(doneMsg.objective, ev.weighted_objective_score, 'Solver vs Core weighted objective mismatch (' + fMode + ')');
    assert.strictEqual(wEval.objective, ev.weighted_objective_score, 'Worker vs Core weighted objective mismatch (' + fMode + ')');
    assert(prep.workerPayload.worstPossiblePenalty >= doneMsg.objective, 'Weighted W_max must cover weighted worker objective (' + fMode + ')');
    assert.strictEqual(doneMsg.hardC3Violations, ev.hard_c3_violations, 'Solver vs Core H3 mismatch (' + fMode + ')');
    assert.strictEqual(wEval.hardC3Violations, ev.hard_c3_violations, 'Worker vs Core H3 mismatch (' + fMode + ')');
    assert(ev.worst_possible_penalty >= ev.objective_score, 'Unweighted W_max < unweighted objective for ' + fMode);
    assert(ev.global_quality_index >= 0 && ev.global_quality_index <= 100, 'GQI out of bounds for ' + fMode);
    // Verify stress_rank metadata
    assert(Array.isArray(ev.all_student_cases) && ev.all_student_cases.length > 0, 'student_cases missing');
    assert.strictEqual(ev.all_student_cases[0].stress_rank, 1, 'First student must have stress_rank 1');
    for (let si = 0; si < ev.all_student_cases.length; si++) {
      const scObj = ev.all_student_cases[si];
      assert(scObj.stress_rank >= 1 && scObj.stress_rank <= scObj.total_evaluated_students, 'Invalid stress_rank');
      assert(scObj.more_pressured_pct >= 0 && scObj.more_pressured_pct <= 100, 'Invalid more_pressured_pct');
    }
  }
  // 10b. Verify strict calendar date validation rejects rollover dates
  ['2027-02-31', '2027-13-01', '2027-04-31', '2027-00-10'].forEach(function (badDate) {
    let threw = false;
    try { Core.isoToOrdinal(badDate); } catch (_) { threw = true; }
    assert(threw, 'isoToOrdinal must reject invalid calendar date: ' + badDate);
  });

  // 10c. Verify defaultExamRequired keeps undated courses as written exams (only non-written keywords excluded)
  const reqCheck = Core.defaultExamRequired(['PDEn 015', 'BSCn 014', 'مشروع تخرج', 'Seminar 1'], ['PDEn 015', 'BSCn 014']);
  assert.strictEqual(reqCheck['PDEn 015'], true, 'Undated course PDEn 015 must default to written exam');
  assert.strictEqual(reqCheck['BSCn 014'], true, 'Undated course BSCn 014 must default to written exam');
  assert.strictEqual(reqCheck['مشروع تخرج'], true, 'All courses must default to written exam without hardcoded keyword exclusions');
  assert.strictEqual(reqCheck['Seminar 1'], true, 'All courses must default to written exam without hardcoded keyword exclusions');

  // 10d. Verify stress_rank consistency (different exam counts with 0 pressure get distinct ranks)
  //      and student_penalty invariance across standard vs progressive fairness modes
  const rankSched = { A: '2026-12-01', B: '2026-12-05', C: '2026-12-10', D: '2026-12-15' };
  const rankRegs = { S4: ['A', 'B', 'C', 'D'], S3: ['A', 'B', 'C'] };
  const rankEv = Core.evaluateSchedule(rankSched, rankRegs, {}, {}, [], null, null, null, { consecutive3Mode: 'hard' });
  const rS4 = rankEv.all_student_cases.find(x => x.student === 'S4');
  const rS3 = rankEv.all_student_cases.find(x => x.student === 'S3');
  assert.strictEqual(rS4.stress_rank, 1, 'S4 (4 exams) should rank #1');
  assert.strictEqual(rS3.stress_rank, 2, 'S3 (3 exams) should rank #2 (distinct from S4)');

  const invSched = { E1: '2026-12-01', E2: '2026-12-02', E3: '2026-12-05', E4: '2026-12-06' };
  const invRegs = { S1: ['E1', 'E2', 'E3', 'E4'] };
  const evStd = Core.evaluateSchedule(invSched, invRegs, {}, {}, [], null, null, null, { fairnessMultiConsec: true, fairnessMode: 'standard' });
  const evPrg = Core.evaluateSchedule(invSched, invRegs, {}, {}, [], null, null, null, { fairnessMultiConsec: true, fairnessMode: 'progressive' });
  assert.strictEqual(evStd.all_student_cases[0].student_penalty, evPrg.all_student_cases[0].student_penalty,
    'Actual student_penalty must remain invariant across standard vs progressive fairness modes');
  assert(evPrg.objective_score > evStd.objective_score, 'Progressive objective must be higher than standard for 2 consecutive pairs');
  assert.strictEqual(evStd.all_student_cases[0].student_objective_share, evStd.objective_score, 'student_objective_share must sum to objective_score in standard');
  assert.strictEqual(evPrg.all_student_cases[0].student_objective_share, evPrg.objective_score, 'student_objective_share must sum to objective_score in progressive');
});

console.log('\nSummary: ' + passed + ' passed, ' + failed + ' failed.');
process.exit(failed > 0 ? 1 : 0);
