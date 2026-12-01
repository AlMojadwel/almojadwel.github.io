// Smart Scheduler 3.2.4 — Automated Correctness, Parity & Boundary Test Suite (Node.js)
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
    console.error('FAIL:', name, '\n  ', err.message || err);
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
  const policies = ['emergency', 'balanced', 'flexible'];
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
    assert.strictEqual(wEval.objective, ev.objective_score, 'Two-period Worker vs Core objective mismatch (' + policies[pIdx] + ')');
    assert(ev.worst_possible_penalty >= ev.objective_score, 'Two-period W_max must be >= actual objective (' + policies[pIdx] + ')');
    assert(ev.global_quality_index >= 0 && ev.global_quality_index <= 100, 'Two-period GQI must be in [0, 100]');
  }
  // Verify sameDayPairPolicy rules directly
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'easy', false, 'emergency').penalty, 500);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'easy', false, 'balanced').penalty, 250);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'easy', false, 'flexible').penalty, 100);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'medium', false, 'emergency').allowed, false);
  assert.strictEqual(Core.sameDayPairPolicy('easy', 'medium', true, 'balanced').penalty, 400);
  assert.strictEqual(Core.sameDayPairPolicy('hard', 'easy', true, 'flexible').allowed, false);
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
  const policies = ['emergency', 'balanced', 'flexible'];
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

console.log('\nSummary: ' + passed + ' passed, ' + failed + ' failed.');
process.exit(failed > 0 ? 1 : 0);
