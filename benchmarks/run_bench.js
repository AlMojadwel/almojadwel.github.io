// Smart Scheduler 3.6.7 — Reproducible Local Benchmark Runner (Node.js)
// Usage: node benchmarks/run_bench.js [--seconds 10] [--seeds 101,202,303,404,505] [--case M1_medium_realistic]
'use strict';

const fs = require('fs');
const path = require('path');
const Core = require('../js/core.js');
const SolverClient = require('../js/solver_client.js');
const WorkerNode = require('../js/solver_worker_node.js');
const { getBenchmarkSuite } = require('./generator.js');

function parseArgs(argv) {
  const out = { seconds: 10, seeds: [101, 202, 303, 404, 505], onlyCase: null, outFile: null };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--seconds' && argv[i + 1]) out.seconds = Math.max(1, Number(argv[++i]));
    else if (argv[i] === '--seeds' && argv[i + 1]) out.seeds = argv[++i].split(',').map(Number);
    else if (argv[i] === '--case' && argv[i + 1]) out.onlyCase = argv[++i];
    else if (argv[i] === '--out' && argv[i + 1]) out.outFile = argv[++i];
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  let suite = getBenchmarkSuite();
  if (args.onlyCase) suite = suite.filter(c => c.name === args.onlyCase);

  const results = [];
  console.log('=== Smart Scheduler 3.6.7 Benchmark Suite ===');
  console.log('Time limit per seed:', args.seconds + 's | Seeds:', args.seeds.join(', '));

  for (const bench of suite) {
    console.log('\n--- Case:', bench.name, '---');
    const caseSchedules = [];
    for (const seed of args.seeds) {
      const params = Object.assign({}, bench.params, { time_limit_seconds: args.seconds, seed: seed });
      const prep = SolverClient.prepareProblemPayload(params, Core);
      if (prep.earlyResult) {
        console.log('  seed', seed, '-> early:', prep.earlyResult.status, prep.earlyResult.termination_reason);
        results.push({ case: bench.name, seed: seed, status: prep.earlyResult.status, early: true });
        continue;
      }

      let doneMsg = null;
      const memBefore = process.memoryUsage().heapUsed;
      WorkerNode.runOptimization(
        prep.workerPayload,
        function (msg) { if (msg.type === 'done') doneMsg = msg; },
        function () { return false; },
        true // synchronous mode for clean Node.js benchmarking
      );
      const memAfter = process.memoryUsage().heapUsed;

      let coreObj = null, coreH3 = null, parityDiff = null, valid = false;
      if (doneMsg && doneMsg.assign) {
        const built = SolverClient.assignToScheduleObj(doneMsg.assign, prep.meta.groups, prep.meta.activeDates);
        caseSchedules.push(built.schedule);
        const ev = Core.evaluateSchedule(
          built.schedule, prep.meta.registrations, prep.meta.difficulties, prep.meta.examRequired,
          prep.meta.nonStudyHolidays, prep.meta.targets, prep.meta.cTargets, prep.meta.maxCap,
          { consecutive3Mode: prep.meta.c3Mode, fairnessMultiConsec: prep.meta.fairness, manualOverrides: prep.meta.manualOverrides, titaniumLinks: prep.meta.validLinks }
        );
        coreObj = (ev.weighted_objective_score !== undefined) ? ev.weighted_objective_score : ev.objective_score;
        coreH3 = ev.hard_c3_violations;
        parityDiff = Math.abs((doneMsg.objective || 0) - coreObj) + Math.abs((doneMsg.hardC3Violations || 0) - coreH3);
        valid = ev.valid;
      }

      const movesPerSec = doneMsg && doneMsg.elapsedSeconds > 0 ? Math.round(doneMsg.moves / doneMsg.elapsedSeconds) : 0;
      const row = {
        case: bench.name,
        seed: seed,
        status: doneMsg ? doneMsg.status : 'ERROR',
        span_status: prep.meta.spanStatus,
        termination_reason: doneMsg ? doneMsg.terminationReason : 'ERROR',
        seed_ms: doneMsg && doneMsg.instrumentation ? doneMsg.instrumentation.seedMs : null,
        first_feasible_ms: doneMsg && doneMsg.instrumentation ? doneMsg.instrumentation.firstFeasibleMs : null,
        elapsed_s: doneMsg ? doneMsg.elapsedSeconds : null,
        moves: doneMsg ? doneMsg.moves : 0,
        moves_per_sec: movesPerSec,
        worker_obj: doneMsg ? doneMsg.objective : null,
        core_obj: coreObj,
        worker_h3: doneMsg ? doneMsg.hardC3Violations : null,
        core_h3: coreH3,
        parity_diff: parityDiff,
        valid: valid,
        heap_mb: Math.round((memAfter / (1024 * 1024)) * 10) / 10,
        heap_delta_mb: Math.round(((memAfter - memBefore) / (1024 * 1024)) * 10) / 10,
        instrumentation: doneMsg ? doneMsg.instrumentation : null
      };
      results.push(row);
      console.log(
        '  seed', seed,
        '| status:', row.status,
        '| obj:', row.core_obj,
        '| h3:', row.core_h3,
        '| parityDiff:', row.parity_diff,
        '| moves/s:', row.moves_per_sec,
        '| heap:', row.heap_mb + 'MB'
      );
    }

    // Count distinct schedules across seeds (similarity <= 0.95)
    const distinct = [];
    for (const s of caseSchedules) {
      if (!distinct.some(d => Core.scheduleSimilarity(s, d) > 0.95)) distinct.push(s);
    }
    console.log('  Distinct schedules found across seeds:', distinct.length + '/' + caseSchedules.length);
  }

  if (args.outFile) {
    fs.writeFileSync(path.resolve(args.outFile), JSON.stringify(results, null, 2), 'utf8');
    console.log('\nSaved benchmark report to:', args.outFile);
  }
}

main();
