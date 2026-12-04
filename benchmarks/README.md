# Smart Scheduler 3.5.13 — Tests & Benchmarks

## Running Automated Correctness & Parity Tests (Node.js)
```bash
node tests/parity_tests.js
```
This runs:
- **120 randomized schedules** verifying 100% mathematical parity (`workerObj === coreObj` and `workerH3 === coreH3`) across `hard`/`soft`/`off`, `fairnessMultiConsec` `true`/`false`, mixed `Titanium Links`, manual conflict overrides, and non-study holidays.
- **Boundary test** for a student enrolled in **42 written courses** (verifying no fixed 32-item `dayScratch` limit).
- **State Model tests** (`INFEASIBLE` on proven clique, `FEASIBLE_WITH_HARD_VIOLATION` on unresolvable Hard 3-consecutive-days).
- **Manual override** optional reason test.

## Running the Reproducible Benchmark Suite (Node.js)
```bash
# Default: 10s per seed across 5 fixed seeds (101, 202, 303, 404, 505) on all 8 scenarios
node benchmarks/run_bench.js

# Custom time limit (30s or 60s) and JSON output
node benchmarks/run_bench.js --seconds 30 --out benchmarks/results_v3513_30s.json

# Run a single scenario
node benchmarks/run_bench.js --case M1_medium_realistic --seconds 60
```

## Benchmark Scenarios (`benchmarks/generator.js`)
1. `S1_small_sparse` — 20 courses, 100 students, low density.
2. `M1_medium_realistic` — 53 courses, 250 students, realistic college density.
3. `M2_high_load_student` — 53 courses with students taking 35 and 45 courses.
4. `M3_titanium_mixed` — 53 courses with 4 mixed-difficulty `Titanium Links`.
5. `M4_tight_cap_holidays` — 45 courses with daily hall capacity limit + study & non-study holidays.
6. `M5_hard_c3_tight` — 50 courses on a tight fixed window in `hard` mode.
7. `L1_large_dense` — 100 courses, 1200 students, dense conflicts.
8. `XL1_xlarge` — 200 courses, 3000 students.
