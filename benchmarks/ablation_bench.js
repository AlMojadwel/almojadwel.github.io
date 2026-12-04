// Smart Scheduler 3.5.13 — Ablation Benchmark Runner (Node.js)
// Compares current-engine feature ablations: MRV-only (no Elite) vs Regret-2 only vs Elite Pool only vs Full
// Usage: node benchmarks/ablation_bench.js [--seconds 15] [--seeds 101,202,303,404,505] [--case M1_medium_realistic]
'use strict';

const Core = require('../js/core.js');
const SolverClient = require('../js/solver_client.js');
const WorkerNode = require('../js/solver_worker_node.js');
const { getBenchmarkSuite } = require('./generator.js');

function parseArgs(argv) {
  const out = { seconds: 10, seeds: [101, 202, 303, 404, 505], onlyCase: 'M1_medium_realistic' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--seconds' && argv[i + 1]) out.seconds = Math.max(1, Number(argv[++i]));
    else if (argv[i] === '--seeds' && argv[i + 1]) out.seeds = argv[++i].split(',').map(Number);
    else if (argv[i] === '--case' && argv[i + 1]) out.onlyCase = argv[++i];
  }
  return out;
}

function median(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function main() {
  const args = parseArgs(process.argv);
  const bench = getBenchmarkSuite().find(c => c.name === args.onlyCase) || getBenchmarkSuite()[1];
  const configs = [
    { name: 'ablation_mrv_only (no Elite)', repairMode: 'mrvGreedy', enableElitePool: false },
    { name: 'ablation_regret2_only (no Elite)', repairMode: 'regret2', enableElitePool: false },
    { name: 'ablation_elite_only (MRV + Elite)', repairMode: 'mrvGreedy', enableElitePool: true },
    { name: 'full_engine (Regret2+MRV + Elite)', repairMode: 'both', enableElitePool: true }
  ];

  console.log('=== Smart Scheduler 3.5.13 Ablation Benchmark ===');
  console.log('Case:', bench.name, '| Time/seed:', args.seconds + 's | Seeds:', args.seeds.join(', '));

  for (const cfg of configs) {
    const objs = [], h3s = [], moves = [], imps = [], repAvg = [], regWins = [], mrvWins = [], epDiv = [];
    for (const seed of args.seeds) {
      const params = Object.assign({}, bench.params, { time_limit_seconds: args.seconds, seed: seed });
      const prep = SolverClient.prepareProblemPayload(params, Core);
      const wp = Object.assign({}, prep.workerPayload, { repairMode: cfg.repairMode, enableElitePool: cfg.enableElitePool });
      let doneMsg = null;
      WorkerNode.runOptimization(wp, m => { if (m.type === 'done') doneMsg = m; }, () => false, true);
      if (doneMsg && doneMsg.assign) {
        objs.push(doneMsg.objective);
        h3s.push(doneMsg.hardC3Violations);
        moves.push(doneMsg.moves);
        imps.push(doneMsg.improvements);
        const rr = doneMsg.instrumentation.ruinAndRecreate;
        repAvg.push(rr.repairAvgMs || 0);
        regWins.push(rr.repairWins.regret2 || 0);
        mrvWins.push(rr.repairWins.mrvGreedy || 0);
        epDiv.push(rr.elitePoolDiversityPct || 0);
      }
    }
    console.log('\nConfig:', cfg.name);
    console.log('  Best / Median / Worst Obj:', Math.min(...objs), '/', median(objs), '/', Math.max(...objs));
    console.log('  Hard C3 Violations (per seed):', h3s.join(', '));
    console.log('  Avg Moves:', Math.round(moves.reduce((a, b) => a + b, 0) / moves.length), '| Avg Imps:', Math.round(imps.reduce((a, b) => a + b, 0) / imps.length));
    console.log('  Repair Avg ms:', (repAvg.reduce((a, b) => a + b, 0) / repAvg.length).toFixed(2), '| Regret2 wins:', regWins.reduce((a, b) => a + b, 0), '| MRV wins:', mrvWins.reduce((a, b) => a + b, 0));
    console.log('  Elite Pool Avg Diversity %:', (epDiv.reduce((a, b) => a + b, 0) / epDiv.length).toFixed(1) + '%');
  }
}

main();
