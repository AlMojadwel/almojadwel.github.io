# Changelog — Smart Scheduler (المُجدول)

## [3.2.4] — 2026-12-01 (Final Verified Release)

### Mathematical Proof & Regression Fix for `W_max`
- **Proven Two-Period Upper Bound in `computeWorstPossiblePenalty()` (`js/core.js`):** Fixed the cross-day minimum gap lower bound in two-period mode to `max(0, ceil((j - i + 1) / 2) - 2)` (accounting for timeline compression when two exams share a day). By the rearrangement inequality, this mathematically guarantees `worst_possible_penalty >= objective_score` across all valid 1-period and 2-period schedules, all 3 policies, `allowEasyMediumSameDay` true/false, custom `difficultyTargets`/`courseTargets`, and all `C3`/`fairness` settings. (Objective Function and 1-period mode remain 100% unchanged.)
- **Regression & Stress Test #9 (`tests/parity_tests.js`):** Added the exact 9-course counterexample regression test plus an 80-case randomized stress matrix covering 1P/2P, policies, custom targets, and C3/fairness combinations.

## [3.2.3] — 2026-12-01 (Final Release)

### Final Calibration
- **Two-Period Upper Bound in `computeWorstPossiblePenalty()` (`js/core.js`):** Updated the `GQI` denominator to include the exact maximum possible same-day double-exam penalties (`Easy+Easy` / `Easy+Medium` under the active policy) plus their combined preparation upper bounds (`3d` / `4d`) when Two-Period Mode is active, guaranteeing `worst_possible_penalty >= objective_score` and preventing artificial `0%` GQI saturation. (1-period mode remains 100% unchanged.)
- **Extended Test #8 (`tests/parity_tests.js`) & Docs (`benchmarks/README.md`):** Added `W_max >= objective_score` and `GQI` range assertions for all three two-period policies, and updated the example benchmark output filename to `results_v323_30s.json`.

## [3.2.2] — 2026-12-01 (Final QA & Stabilization)

### QA, Tests & Documentation Polish
- **Interactive Date-Range Picker for Manual Schedule Builder (`index.html`, `js/app.js`):** Clicking **➕ Create Manual Schedule from Scratch** now opens a compact inline picker to choose Start & End dates (pre-filled from Calendar Setup) with an optional holiday-exclusion toggle and clear guidance that days can be freely added or removed (`×`).
- **Two-Period Parity Test Suite & `evaluatePayloadAssign` Fix (`js/solver_worker_node.js`, `js/solver_worker_code.js`, `tests/parity_tests.js`):**
  - Updated `evaluatePayloadAssign` to evaluate two-period same-day penalties (`gapMat = -2`), `sameDayEdges` hard conflicts, and combined double-exam preparation targets (`3d` / `4d`).
  - Added Test #8 in `tests/parity_tests.js` verifying 100% parity between Worker, `evaluatePayloadAssign`, and `Core.evaluateSchedule` across all three two-period policies (`emergency`, `balanced`, `flexible`).
- **Unified Version Headers & Documentation (`README.md`, `benchmarks/*`, `tests/parity_tests.js`):**
  - Standardized all benchmark and test file headers to `3.2.2`.
  - Documented the SheetJS CDN internet dependency for `.xlsx` import/export clearly in `README.md`.

## [3.2.1] — 2026-12-01

### Hotfix
- **Excluded Student Counts from Excel & PDF Exports (`js/app.js`):** Updated both Compare and Generate page Excel (`exportScheduleXlsx`) and Print/PDF (`printPrettySchedule`) export actions so student counts are never included in exported official timetables (while remaining visible in the interactive web editor).

## [3.2.0] — 2026-12-01

### New Feature: Interactive Manual Schedule Builder from Scratch
- **Create Manual Schedule from Scratch (`index.html`, `js/app.js`):** Added a **➕ Create Manual Schedule from Scratch** button in the Evaluate & Compare tab. It creates a blank schedule pre-populated with your eligible calendar dates and places all written courses in the interactive **Unscheduled (No Date)** tray at the bottom.
- **Click-to-Highlight Safe Days & Drag-to-Schedule (`js/app.js`):** Clicking any unscheduled course highlights safe days in **green** and conflicting days in **red**, allowing you to build a conflict-free schedule visually by dragging courses onto safe days (in either 1-period or 2-period mode).
- **1-Click & Drag-to-Unschedule (`js/app.js`, `style.css`):**
  - Added a compact **`×`** button on every scheduled course pill in the Compare/Evaluate table to remove its date and return it to the Unscheduled tray immediately (with full Undo/Redo).
  - Turned the bottom **Unscheduled (بدون تاريخ)** row into an always-available drop zone (with full 2-period `colspan` support), so you can also drag any scheduled course back down to unschedule it.

## [3.1.4] — 2026-12-01

### Hotfix
- **Fixed Dragging a Day onto Itself Creating a Fake `DAY:YYYY-MM-DD` Course (`js/app.js`):** Guarded both Compare and Generate `ondrop` handlers so day-drag operations always `return` immediately (even when dropped back on the same day) and course drops strictly require a valid `COURSE:` transfer payload.

## [3.1.3] — 2026-12-01

### UI Consistency & Compare Page Upgrades
- **Collapsible Visual Comparison (`js/app.js`, `style.css`):** Converted the side-by-side visual comparison box on the Compare page into a collapsible `<details>` panel (remembering open/collapsed state across edits).
- **Unified Toolbar Placement Across Compare & Generate (`js/app.js`):** Moved **Undo**, **Redo**, and **Reset to Original** on the Compare page into the unified `.edit-toolbar` directly above the schedule table—matching the Generate page layout.
- **Unified Manual Edit Box Placement (`js/app.js`):** Moved the manual date-editing and day-swap/move box on the Compare page to directly below the schedule table—matching the Generate page layout.
- **Print / PDF Export on Compare Page (`js/app.js`):** Added a **🖨️ Print / PDF** button alongside **📊 Export Excel** on the Compare page supporting both 1-period and 2-period schedules.

## [3.1.2] — 2026-11-30

### Student Pressure Calibration & Visual Clarity
- **Prep-Aware Student Pressure Score (`js/core.js`):** Reduced the realistic student pressure score for same-day double exams when adequate study days are provided (or on the student's first exam): **30 pts** for Easy+Easy (down from 60) and **45 pts** for Easy+Medium (down from 90). Full `60 / 90` pressure still applies when paired with a study-gap shortfall or consecutive streak. Solver steering weights (`500/750`, `250/400`, `100/150`) remain unchanged.
- **3-Color Traffic-Light Status in Student Modal (`js/app.js`, `style.css`):**
  - **Green:** Single exam with adequate study time.
  - **Orange (Amber):** Two exams on the same day with adequate study time (with `2 Exams Same Day ⚠️` notice).
  - **Red:** Actual pressure (consecutive exam streak, study-gap shortfall, or under-prepared double-exam day).

## [3.1.1] — 2026-11-30

### UI & Editing Polish
- **Fixed "Merge to 1 Period" Column Removal (`js/app.js`):** Period mode during manual editing now strictly follows the schedule's own slots (`scheduleHasPeriods()`), so clicking **Merge to 1 Period** immediately removes the Period 2 column even if the Two-Period checkbox is checked.
- **Smart Auto-Split When Converting 1-Period → 2-Period (`js/app.js`):** Clicking **Enable 2-Period Editing** on a 1-period schedule now automatically detects any same-day conflicting courses and moves them into Period 2.
- **Dedicated Middle Swap Column (`⇄`) (`js/app.js`, `style.css`):** Moved the Period 1 ⇄ Period 2 swap button into a clean narrow column directly on the divider between Period 1 and Period 2.
- **Cleaner Period Labels (`index.html`, `js/app.js`):** Removed "Morning / Afternoon" (صباحي / مسائي) suffixes, keeping simply **Period 1** and **Period 2** (الفترة الأولى / الفترة الثانية).
- **Accurate Green/Red Coloring in Student Modal (`js/app.js`):** Same-day double exams that satisfy their combined study-day target now display in **green** (indicating adequate preparation) while retaining the `2 Exams Same Day ⚠️` notice; they turn **red** only when there is an actual study-gap shortfall or consecutive exam streak.

## [3.1.0] — 2026-11-30

### Smart Two-Period Modeling & Interactive Editing
- **Combined Study-Time Rule (`Easy + Easy = Hard (3d)`, `Easy + Medium = Hard + 1 (4d)`) (`js/core.js`, `js/solver_worker_node.js`, `js/solver_client.js`):**
  - When a student has two exams on the same day in two-period mode, the engine and evaluator now treat that day's preparation requirement as a **Hard** exam (`3` study days for Easy+Easy, `4` study days for Easy+Medium) with 100% parity between solver and evaluator and zero overhead in 1-period mode.
- **Decoupled Student Pressure Ranking + Flexible `100 / 150` Policy (`js/core.js`, `index.html`, `js/app.js`):**
  - Separated solver steering penalties (`500/750`, `250/400`, or `100/150`) from realistic student discomfort (`60` / `90` pts) in the "Most Pressured Students" ranking so a relaxed student with one Easy+Easy day no longer outranks a student suffering 3+ consecutive streaks.
  - Added **Flexible (`100 / 150 pts`)** as a 3rd selectable policy under Two-Period Mode.
- **Interactive Period Swap (`⇄`) per Day (`js/app.js`, `style.css`):** One-click `⇄` button on every day row in two-period mode to swap Period 1 and Period 2 instantly (with full Undo/Redo).
- **Convert 1-Period ⇄ 2-Period During Manual Editing + Auto-Consolidate (`js/app.js`, `js/solver_client.js`):**
  - Added **🕒 Enable 2-Period Editing** / **📅 Merge to 1 Period** toggle directly in both the Generated Schedule and Compare/Evaluate toolbars.
  - Added **🧹 Auto-Consolidate Periods** button to pack non-conflicting Period 2 courses back into Period 1 after manual edits.
- **Smart Two-Period Conflict Highlighting (`js/app.js`, `style.css`):** Clicking a course in two-period mode now highlights forbidden slots in **red**, allowed opposite-period slots in **amber**, and safe slots in **green**.

## [3.0.3] — 2026-11-30

### Two-Period Polish & Cost Optimization
- **Automatic Period Consolidation (`js/solver_client.js`):** Added a zero-overhead `consolidatePeriods()` post-pass that packs all non-conflicting courses into **Period 1** whenever hall capacity (`maxStudentsPerDay`) permits—so **Period 2 is never opened unnecessarily**, minimizing proctoring and operational costs without affecting objective scores or student gaps.
- **Red Pressure Highlighting for Same-Day Double Exams (`js/app.js`):** In the student visual timetable modal, days where a student has two exams on the same day are now clearly flagged in red (`badge-red` / `pressured-day` / `فترتين نفس اليوم ⚠️`) even if study days preceded that date.

## [3.0.2] — 2026-11-30

### Enhancement: Configurable Two-Period Penalty Policy
- **Selectable Same-Day Double-Exam Policy (`index.html`, `js/core.js`, `js/solver_client.js`, `js/app.js`):**
  - Added a **Same-Day Double-Exam Penalty Policy** selector under Two-Period Mode (Advanced Mode) with clear inline guidance:
    - **Emergency Exit Only (`500 / 750 pts` — Default):** Avoids placing two exams for the same student on the same day unless genuinely forced by a compressed timeframe.
    - **Balanced Trade-off (`250 / 400 pts`):** Permits Easy+Easy (or Easy+Medium if enabled) when it significantly relieves 7–10+ other students from difficult consecutive streaks.
  - Persisted automatically in App Preferences.

## [3.0.1] — 2026-11-30

### Bug Fixes & Calibration
- **Moved Two-Period Mode to Advanced Mode Only (`index.html`):** Wrapped the two-period days toggle inside `.adv-only` so Simple Mode stays clean and uncluttered.
- **Fixed Most-Pressured Students Ranking (`js/core.js`, `js/app.js`):**
  - `Core.evaluateSchedule()` now computes each student's exact `student_penalty` and `same_day_double_pairs` and sorts all students by `(3+ consecutive days, student_penalty desc, same_day_double_pairs desc, consecutive_exam_pairs desc)`.
  - Added a **Pressure Score (نقاط الضغط)** column and a **2 Exams/Day ⚠️** badge directly in the student table.
- **Show More / Show All Pagination for Pressured Students (`js/app.js`):** Added **Show More (+30)**, **Show All**, and **Collapse to Top 20** buttons beneath the pressured students table so you can browse all students ordered by pressure.
- **Stronger Same-Day Double-Exam Penalty Calibration (`js/core.js`):** Raised the same-day two-period penalty from `100 / 120` to **`500` (Easy+Easy)** and **`750` (Easy+Medium)** per student (automatically synchronized with the solver via `Core.sameDayPairPolicy`), preventing the engine from scheduling conflicting courses on the same day unless genuinely forced by a compressed timeframe.

## [3.0.0] — 2026-11-30

### Major Feature: Two-Period Days (Morning / Afternoon)
- **Full Two-Period Engine (`js/core.js`, `js/solver_client.js`, `js/solver_worker_node.js`, `js/solver_worker_code.js`):**
  - Optional **Two-Period Days** toggle (off by default — 0% impact on single-period mode).
  - Enforces strict hard conflicts within the same day & same period.
  - Allows **Easy + Easy** exams on the same day in separate periods only when needed, with a heavy penalty (`100 pts/student`).
  - Optional sub-toggle (off by default) to also permit **Easy + Medium** in separate periods (`120 pts/student`); **Hard** exams are never paired with another exam for the same student on the same day.
  - Evaluates **Max Students capacity per period** independently when two-period mode is active.
- **Two-Period UI, Drag & Drop, Print & Excel (`js/app.js`, `js/importers.js`, `index.html`, `style.css`):**
  - Separate **Period 1 (Morning)** and **Period 2 (Afternoon)** columns with drag-and-drop between days and periods, plus full-day swap preserving periods.
  - Automatic **Period** column in Excel export, Print/PDF, and schedule file re-import / Warm-Start.

### Quality-of-Life Improvements
- **Delete Empty Added Days (`js/app.js`, `style.css`):** Manually added empty days now display a `×` button to remove them instantly if added by mistake.
- **Auto-Hide Extra Rest Days in Fixed Range Mode (`js/app.js`, `index.html`):** The "Extra Rest Days" field now hides automatically when **Fixed Date Range** is selected.
- **Honest Seed Tooltip (`index.html`, `js/app.js`):** Clarified that Seed sets the initial random starting point for time-bounded search, while Compare/Excel preserves an exact schedule 100%.

## [2.4.2] — 2026-11-30

### Bug Fixes & UX Upgrades
- **Fixed Live Progress KPI Layout (`js/app.js`, `style.css`):** Replaced cramped inline live-stat spans with stacked KPI cards (`.ls-card`) so values like `48.8%`, `22,074,000`, and `-1 نقطة` never overflow or flip direction in RTL.
- **Strict Wall-Clock Timer Enforcement & 1–4 Alternatives Cap (`js/solver_client.js`, `index.html`, `js/app.js`):**
  - Capped alternative schedules to `1–4` (matching max 4 concurrent workers) so no queued 5th worker overruns the timer.
  - Added a strict global wall-clock deadline and hard watchdog timer in `solver_client.js` (with automatic batch budget splitting when `parallelWorkers < maxSolutions`), guaranteeing every time-limited search stops right when the timer ends.
- **Full-Day Drag & Drop (`js/app.js`, `style.css`):** Added a drag grip (`⋮⋮`) on every day row in both the Generated Schedule and Compare/Evaluate tables—drag any day onto another day to swap all courses between the two days instantly.
- **Blind Mode Toggle for Student Names & Honest Search UI (`js/app.js`):** Added a `🔒 Show & Search Student Names` toggle (off by default to prevent bias) that only appears when imported data contains student names. When names are absent or hidden, search labels strictly refer to Student ID only.
- **Click-to-Highlight Conflicts (`js/app.js`):** Switched conflict highlighting from hover (which felt distracting) to click-to-toggle—click any course pill to highlight conflicting courses (red) and safe days (green); click again or outside to clear.
- **Interactive Holiday Range Selection on Visual Calendar (`js/app.js`, `style.css`):** Click any day on the visual calendar to toggle it as a holiday, or click-and-drag (or Shift+Click) across days to add/remove an entire holiday range directly on the calendar.

## [2.4.1] — 2026-11-30

### Critical Hotfix & UI Polish
- **Fixed Stop Button Crash (`js/core.js`, `js/solver_client.js`):** Fixed a `ReferenceError` (`opts` instead of `options`) inside `Core.evaluateSchedule()` that caused `finalizeAll()` to abort right after workers stopped, leaving the Stop button frozen. Also wrapped `finalizeAll()` in `try/catch` so errors are always surfaced cleanly to the UI.
- **Immediate Conflict & Holiday Validation on Course Day Pinning (`js/app.js`, `index.html`):** Attempting to pin two conflicting courses to the exact same date (or pinning a course onto a holiday/off-day) is now blocked immediately with a clear inline error message.
- **Prevented Browser Form-Autofill Shift on Course Difficulties (`js/app.js`):** Added `autocomplete="off"` to dynamically rendered course difficulty/exam/target controls in `renderCourses()`.
- **Persistent "Last Gain" Stat & Zero-Jitter Live Progress (`js/app.js`, `style.css`):** Added a permanent **Last Gain (آخر تحسّن)** card to the live progress stats, formatted elapsed/percentage numbers with fixed decimals (`.toFixed(1)`), and switched `.live-stats` to a fixed CSS grid with `tabular-nums` so numbers never shift horizontally during search.

## [2.4.0] — 2026-11-30

### Bug Fixes & Engine Usability
- **Re-clickable Force Stop Button (`js/app.js`, `js/solver_client.js`):** If workers do not settle within 1 second of clicking Stop, the Stop button automatically re-enables as **Force Stop Now**, allowing an immediate forced delivery of the best found schedules.
- **Fixed Unlimited Search Plateau Toggle Sync (`js/app.js`):** `applyAppPrefs()` now invokes `syncUnlimitedTimeUI()`, ensuring the plateau auto-stop controls always appear immediately when Unlimited Search is restored as enabled.
- **Fixed Calendar Mode Session Persistence (`js/app.js`):** `persistActiveSession()` and `restoreActiveSession()` now save and restore `calMode` (`auto` vs `fixed`), preventing fixed date ranges from reverting to auto end date after refresh.
- **Parallel Workers Always Active & True Alternative Diversity (`js/solver_client.js`, `index.html`):**
  - Default `parallelWorkers` raised to `4`, and all concurrent workers now run in parallel even when requesting `1` schedule (with cooperative elite sharing) to reach better solutions faster.
  - When requesting `2–5` alternative schedules, elite sharing is automatically disabled so each worker explores independently and produces genuinely diverse alternatives.

### New Features (Zero Engine Overhead)
- **Conflict Hover Highlighting (`js/app.js`, `style.css`):** Hovering over any course pill in the schedule editor or comparison table instantly highlights all conflicting courses in red, conflicting days in red tint, and conflict-free days in green tint.
- **Add Day Inline During Manual Editing (`js/app.js`, `style.css`):** Added an inline date picker and **➕ Add Day** button directly in both the Generated Schedule editor and Compare/Evaluate editor.
- **Student Names Support (`js/importers.js`, `js/app.js`):** Automatically captures student names from Ibn Al-Haitham card files and optional Excel/CSV columns, enabling search by student name or ID and displaying the student's name in tables and the visual timetable modal.
- **Course-Specific Day Constraints (`js/core.js`, `js/solver_client.js`, `js/solver_worker_node.js`, `index.html`, `js/app.js`):** Pin any course to a specific exam date or restrict it to a date range (from–to), enforced via a zero-overhead `allowedDayMask` in the solver with upfront infeasibility checks and full `Core.evaluateSchedule()` validation.

## [2.3.6] — 2026-11-30

### Bug Fix (Stop Button with Queued Workers & Global-Best Autosave)
- **Fixed Stop Button Ignoring Queued Workers (`js/solver_client.js`):**
  - Previously, when requested solutions exceeded concurrent workers (e.g., 5 solutions with 4 concurrent workers), clicking **Stop** stopped only the currently running batch and then launched the queued worker(s) while the Stop button remained disabled.
  - Added a `userStopRequested` guard that immediately cancels all queued workers and finalizes with the best schedules collected from the active workers.
- **Protected Browser Auto-Save Against Worse Workers (`js/solver_client.js`):**
  - `saveBrowserAutosave()` now only writes to `localStorage` when a worker achieves a new global best across all workers, preventing a slower/newer worker from overwriting a better autosaved schedule.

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
