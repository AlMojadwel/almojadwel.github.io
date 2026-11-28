# Changelog — Smart Scheduler (المُجدول)

## [2.3.5] — 2026-11-28

### Bug Fix (Explore Alternative Span — Try 1 Day Less / More)
- **Fixed Warm-Start Span Lock on "Try 1 Day Less / More" (`js/app.js`, `js/solver_client.js`):**
  - Previously, when a warm-start schedule was loaded, `solver_client.js` extended `activeNumDays` to cover the warm-start's last date, causing both **Try 1 Day Less** and **Try 1 Day More** to revert to the exact same span.
  - Now `Try 1 Day Less` bypasses the longer warm-start schedule for that run (`skipWarmStartOnce`), and both buttons compute `targetExtra` directly from the actual `eligible_date_count - min_span_found` (with max extra span raised to 30 days) and display the current end date in the span bar.

## [2.3.4] — 2026-11-28

### Session Persistence & Refresh Protection
- **Auto-Saved Active Session with 14-Day Auto-Expiration (`js/app.js`):**
  - Automatically persists active session data (student registrations, courses, conflicts, manual overrides, same-day groups, holidays, calendar dates, compared schedules, and active tab) in `localStorage` so refreshing or reopening the browser restores your work instantly.
  - Automatically expires and clears the session after **14 days of inactivity**, ensuring a clean slate when starting a new semester months later, while keeping saved course difficulties and platform defaults intact.
- **Clear Session Control in Settings Modal (`index.html`, `js/app.js`):** Added a dedicated **🗑️ Clear Current Session (Start Fresh)** section inside the **💾 Settings** modal (keeping the main UI uncluttered).
- **Active Search Refresh Guard (`js/app.js`):** Added a `beforeunload` confirmation prompt exclusively while the optimization engine is actively running to prevent losing an in-progress search.

## [2.3.3] — 2026-11-28

### Generalization & Calendar Polish
- **Removed Hardcoded Calendar Dates (`index.html`, `js/app.js`):**
  - Replaced hardcoded default dates (`2026-12-26` / `2027-01-20`) with dynamic local defaults (**today** for start date, **today + 25 days** for end date).
  - Automatically syncs calendar start and end dates from extracted exam dates when importing a dated registrations file (unless the user has manually edited the dates).
  - Added clear bilingual validation if the start date field is cleared.

## [2.3.2] — 2026-11-28

### Bug Fixes (100% English Localization Coverage)
- **Complete Warm-Start & Engine Notices Localization (`js/solver_client.js`, `js/solver_worker_node.js`, `js/solver_worker_code.js`):** Translated all remaining warm-start warnings (including the Hard C3 replacement notice), worker rejection reasons, and error messages when the UI is in English.
- **Core & Importer Error Messages Localization (`js/core.js`, `js/importers.js`):** Translated all validation and file-import error messages so the English UI displays zero Arabic system text.

## [2.3.1] — 2026-11-28

### Bug Fixes (English Localization & UI Visibility)
- **Complete English (EN) UI Parity (`js/app.js`, `js/solver_client.js`):** Translated all remaining dynamic Arabic strings in the Conflicts summary cards & badges, Generate table badges (`students`), Random Seed placeholder, Autosave banner (now re-renders immediately on language toggle), Print view, Calendar tooltips, Student table, and solver status messages.
- **Fixed Auto-Stop on Plateau Visibility (`index.html`, `style.css`):** Removed inline `display:flex!important` on `#plateauStopWrap` that overrode `.hidden`, ensuring the Auto-Stop on Plateau option stays strictly hidden unless **Unlimited Search** is checked.

## [2.3.0] — 2026-11-28

### Engine & Optimization Improvements
- **Strict Monotonic Deadline Enforcement (`js/solver_worker_node.js`, `js/solver_worker_code.js`):**
  - Added a unified monotonic `deadlineMs` + `isExpired()` check across `buildFeasibleSeed()`, `localPolish1Move()`, `greedyDaySwaps()`, `greedyDayOrderPolish()`, `repairWithStrategy()`, and periodically inside `stepChunk()` (every 256 moves).
  - Removed post-deadline unbounded polishing in `finishSearch()` when `TIME_LIMIT` or `USER_STOP` is reached, guaranteeing immediate stopping while preserving the best known schedule.
- **Path Relinking & Cooperative Multi-Worker Elite Sharing (`js/solver_worker_node.js`, `js/solver_client.js`):**
  - Added `pathRelink()` between `globalBest` and diverse `Elite Pool` members to escape deep local optima.
  - Added cooperative elite sharing (`inject_elite`) across parallel workers plus optional `student_aware` seed diversification on secondary worker slots while preserving the proven DSATUR construction heuristic as the primary default.
  - Tuned initial SA operator probabilities toward top-performing moves (`single`, `daySwap`, `kempe`) and added `navigator.hardwareConcurrency`-aware default worker capping.
- **Fixed `benchmarks/ablation_bench.js`:** Corrected syntax error on `console.log('\nConfig:', ...)`.

### UI / UX Improvements
- **Logical Tab Flow (`index.html`):** Moved **Evaluate & Compare** (`تقييم ومقارنة الجداول`) to the final tab (#5) after **Generate Schedules**.
- **Cleaner Simple vs Advanced Controls (`index.html`, `js/app.js`):**
  - Moved `maxSolutions`, `consec3Mode`, and `maxStudentsPerDay` into Advanced Mode (`adv-only`).
  - Moved **Auto-Stop on Plateau** into Simple Mode, visible **only when Unlimited Search is enabled**, and **OFF by default**.
- **One-Click Span Exploration (`js/app.js`, `style.css`):** Added **Try 1 Day Less / Try 1 Day More** buttons directly below Auto End Date results (auto-saving the current schedule to Compare before re-running).
- **Platform Settings & Defaults JSON (`index.html`, `js/app.js`):** Added a dedicated **💾 Settings** modal to save current operational/UI defaults to `localStorage`, export/import `almojadwel-settings.json`, or reset to factory defaults (no student/course data included).

## [2.2.4] — 2026-11-28

### Bug Fixes (UI & Test Integrity)
- **Instant Metric Tooltips (`style.css`, `js/app.js`):** Replaced slow native `title` tooltips on `.metric-q` (`؟`) icons with instant CSS `data-tip` hover/focus tooltips plus click/tap toggle support for desktop and mobile.
- **Fixed `tests/parity_tests.js` 120-Schedule Parity Loop:** Now evaluates all 120 schedules (`assignsToCheck`, both conflict-free and mutated/conflicted cases separately) using `WorkerNode.evaluatePayloadAssign()` vs `Core.evaluateSchedule()`, asserting 0 mismatches across all 120 cases.

### Validation & Elite Pool Refinements (No New Algorithms Added)
- **Mode-Aware Elite Pool & Diversity Tracking (`js/solver_worker_node.js`, `js/solver_worker_code.js`):**
  - Elite Pool now sorts strictly by `objective` in `soft`/`off` modes (and `h3` then `objective` in `hard` mode).
  - Feeds polished local optima into the Elite Pool after initial `greedyDayOrderPolish()` and at the end of each basin.
  - Records `elitePoolDiversityPct` and `repairTimeMs` / `repairAvgMs` in `instrumentation.ruinAndRecreate`.
- **Ablation Benchmark Script (`benchmarks/ablation_bench.js`):** Added configurable `repairMode` (`both` / `regret2` / `mrvGreedy`) and `enableElitePool` flags plus a reproducible Node.js ablation runner comparing Baseline vs Regret-2 only vs Elite Pool only vs Both.

## [2.2.3] — 2026-11-28

### UI Improvements (Metric Clarity)
- **Metric Tooltips & Collapsible Guide (`js/app.js`, `style.css`):** Added an inline `؟` tooltip on every schedule metric card and a collapsible bilingual **Metric Definitions Guide** below the metrics grid in both the **Generate** and **Evaluate & Compare** tabs explaining `Global Quality Index (%)`, `Penalty/Student`, `Prep Time Met (%)`, `Penalty Score`, and all student/conflict/capacity metrics.

### Search Quality Improvements (ALNS & Diversity)
- **Regret-2 Repair (`js/solver_worker_code.js`, `js/solver_worker_node.js`):** Upgraded ALNS repair to run both **Regret-2 Repair** (prioritizing groups with the highest cost gap between their best and second-best valid days) and **MRV Greedy Repair**, automatically keeping the strictly better repaired schedule and recording `repairWins` in `instrumentation`.
- **Elite Solution Pool (`ELITE_MAX = 5`, similarity `< 0.85`):** Maintains a diverse pool of top structurally distinct schedules and alternates ALNS restart bases between `globalBest` and diverse Elite Pool members across 3 destroy sizes (`25% / 40% / 55%`).

## [2.2.2] — 2026-11-28

### Objective Function & Evaluation Improvements
- **Convex / Quadratic Shortfall Penalty (`js/core.js`, `js/solver_client.js`, `js/solver_worker_code.js`):**
  - Replaced flat gap-only penalties (`4 / 2 / 1`) for `gap > 0` with quadratic shortfall penalties: `shortfall = max(0, targetDest - gapEff)`, `penalty = shortfall^2` (while keeping `gap === 0` at `15 + 10 * targetDest` so avoiding consecutive exams remains top priority).
  - Expanded `penEdges` lookup table in `solver_client.js` and `solver_worker_code.js` from gaps `0..3` to **gaps `0..6`** (flat 7-slot stride `peFwd` / `peRev`), preserving 100% evaluation parity for all custom targets `0..7`.
  - Result: The solver now strictly prefers balanced preparation shortfalls (e.g., `target=4` getting `3d` + `target=3` getting `2d` = `1^2 + 1^2 = 2`) over skewed shortfalls (`target=4` getting `2d` + `target=3` getting `3d` = `2^2 + 0^2 = 4`).

### New Global Normalized Metrics (Cross-Term / Difficulty-Invariant)
- **Global Quality Index (`global_quality_index`, 0%–100%):** Normalized against a schedule-independent worst-case baseline $W_{\max}$ (`Core.computeWorstPossiblePenalty`), allowing fair schedule quality comparisons across different semesters, student counts, and course difficulty settings.
- **Penalty per Student (`penalty_per_student`):** Average objective penalty divided by evaluated students.
- **Preparation Satisfaction Rate (`prep_satisfaction_pct`, 0%–100%):** Weight-free percentage of non-first student exams meeting their target study days.
- Displayed live during search (`renderLiveProgress`), in the Comparison Table (`renderComparisonTable`), and in both Generated & Evaluated detail views.

### Tests
- Added quadratic shortfall fairness tests (`target` up to `7`) and Global Quality Index bound tests to `tests/parity_tests.js`.

## [2.2.1] — 2026-11-28

### Bug Fixes
- **Multi-column XLSX Student Exam Cards Importer (`js/importers.js`):** Added `extractStudentCardsFromRows()` to automatically detect and flatten Ibn Al-Haytham Student Exam Cards exported to `.xlsx` (including 2-column side-by-side layouts like `Committtes Seat Report` across 14 columns) and normalized internal NBSP (`\u00a0`) characters.
- **Warm Start Transparency & Partial Matching (`js/solver_client.js`, `js/solver_worker_code.js`):** Normalized whitespace when matching course names, added partial warm-start recovery (keeping matched groups and greedily placing unmatched ones), and surfaced explicit warnings when a warm-start schedule is rejected (conflict/capacity/date mismatch) or replaced due to `hard` 3-consecutive-days violations (`h3 > 0`).

### Search Quality Improvements (Dense Graphs)
- **Day-Order Permutation Operators (`js/solver_worker_code.js`):** Added **Day-Insert / Shift** (`Op 5`) and **2-Opt Day Segment Reversal** (`Op 6`) plus `greedyDayOrderPolish()` to break through plateaus on high-density conflict graphs (>50% density) without ever breaking hard conflicts or capacity.
- **Density-Aware Operator Allocation:** Automatically shifts initial operator probabilities toward day-ordering moves when conflict graph density exceeds 45%.

## [2.2.0] — 2026-11-28

### Bug Fixes (Correctness First)
- **Removed hardcoded `dayScratch` 32-course limit (`js/solver_worker_code.js`):** Pre-allocates `Int32Array(maxEnrLen)` once per run based on the maximum student enrollment count, preventing out-of-bounds corruption for students taking >32 exam groups.
- **100% Evaluation Parity (`js/core.js`, `js/solver_client.js`, `js/solver_worker_code.js`):**
  - `Core.evaluateSchedule()` now respects `consecutive3Mode` (`hard` / `soft` / `off`), `fairnessMultiConsec` (`true` / `false`), `manualOverrides`, and `titaniumLinks`.
  - Replaced group-level `max(target)` approximation for `Titanium Links` with exact directional penalty edges (`penEdges`) derived directly from actual student course enrollments and individual course targets.
  - Separated hard conflict edges (`confEdges`, reflecting manual add/remove overrides) from study-gap penalty edges (`penEdges`).
  - Matched `fairnessMultiConsec` course count (`courseCount >= 4`) between the worker and `Core.evaluateSchedule()`.
- **Corrected Result State Model (`js/solver_client.js`, `js/solver_worker_code.js`):**
  - Separated schedule validity/optimality (`status`), span optimality (`span_status`), and stopping cause (`termination_reason`).
  - Failed greedy seed construction now returns `UNKNOWN` (`SEED_CONSTRUCTION_FAILED`) instead of falsely claiming `INFEASIBLE`.
  - `INFEASIBLE` is only emitted on mathematical proof (0 eligible days, single group exceeding daily capacity, or proven conflict clique larger than available days).
  - Hard 3-consecutive-days mode (`hard`) now classifies any remaining violation (`h3 > 0`) as `FEASIBLE_WITH_HARD_VIOLATION` with a clear warning instead of marking it `FEASIBLE`.

### Performance Improvements
- **Hybrid `studentCost()` (`js/solver_worker_code.js`):** Uses insertion sort on `dayScratch` for small enrollments (`<= 10`) and an $O(	ext{len} + D)$ stamp-based bucket scan for larger enrollments (`> 10`).
- **Differential `greedyDaySwaps()` (`js/solver_worker_code.js`):** Evaluates only incident penalty edges and affected students on the two swapped days instead of calling `evalFull()` on the entire graph.

### Search Quality Improvements
- **Expanded Tabu Search with Aspiration Criteria:** Extended Tabu tracking to both single-course moves and 2-group swaps, with an Aspiration Criterion allowing Tabu moves that strictly improve `globalBest`.
- **ALNS (Adaptive Large Neighborhood Search):** Implemented 4 destroy operators (`cost_based`, `student_pressured`, `adjacent_days`, `random_controlled`), MRV full-objective repair (accounting for both pair penalties and student `h3`/fairness costs), and adaptive operator probability updates.
- **Configurable Random Seed & Instrumentation:** Replaced hardcoded seed `1337` with configurable/recorded `seed_used` and added full operator/restart/timeline instrumentation.

### New Features
- **Multiple Alternative Schedules (`maxSolutions` 1–5):** Connected the UI selector to multi-seed worker execution with configurable parallel worker cap (`1–4`), schedule similarity metric (`Core.scheduleSimilarity`), and automatic deduplication (`similarity > 0.95`).
- **Automated Tests & Benchmark Suite:** Added `tests/parity_tests.js`, `benchmarks/generator.js`, `benchmarks/run_bench.js`, and `benchmarks/README.md`.

### UI Improvements
- **Full-Day Move & Full-Day Swap:** Added one-click "Swap Two Full Days" and "Move All Courses of Day A to Day B" controls in both the **Generate** tab and the **Evaluate & Compare** tab, with instant constraint validation and **Undo / Redo / Reset**.
- **Holiday Badge Clarity:** Removed `(عيد)` / `(Eid)` from non-study holiday badges and legends, displaying **`لا تُحسب مذاكرة`** / **`Non-study day`**.
- **Transparent Status & Metadata:** Added clear badges for `status`, `span_status`, `termination_reason`, and `seed_used`, plus explicit Hard-mode violation alerts.

### Breaking Changes
- None. All existing `localStorage` settings, Excel/CSV importers, autosave keys, and warm-start formats from `2.1.0` remain backward-compatible.
