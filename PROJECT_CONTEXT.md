# Smart Scheduler (المُجدول) — Project Context & AI Handover Guide

> **Read this file first** before proposing architectural changes, modifying evaluation formulas, or adding features. It documents the architecture, locked design decisions, domain constraints, UI/UX conventions, and current release status.

## 1. Project Identity & Lineage
- **Name:** Smart Scheduler (المُجدول)
- **Current Version:** `3.6.8` (Updated: December 2026)
- **Developer:** Eng. Abdelhady Ibrahim Mahrous (`https://github.com/engabdelhadymahrous`)
- **Origin / Lineage:** Evolution and full web expansion of **Automated AI Exam Scheduler** (Jan – Apr 2026) engineered by **Eng. Abdullah Ibrahim Mahrous** (`https://abdullah-schedular-project.netlify.app/`), which pioneered Python-based CSP backtracking + max-clique heuristics and a multi-threaded Tkinter 2D conflict matrix GUI.
- **Deployment Target:** 100% static client-side web app hosted on **GitHub Pages** (zero backend, zero database, zero server costs; targets modern browsers supporting ES6, Web Workers, and `DecompressionStream` for compressed `#z=` links; SheetJS `.xlsx` support is loaded via jsDelivr CDN). Optional lightweight Cloudflare Worker (`cloudflare/student_portal_worker.js`) enables short Student Portal share URLs.
- **Privacy Guarantee:** During scheduling, editing, and evaluation, all student registrations, names, IDs, grades/levels, and schedules remain strictly local inside the user's browser (`localStorage` with 14-day TTL measured from last save `savedAt`). Only when an admin explicitly generates a **Student Portal** link does the shareable cohort payload (`buildPortalPayload` in `js/portal_share.js`) leave the session — either compressed inside the URL hash (`#z=`) or stored in Cloudflare KV for 90 days when `studentPortalWorkerUrl` is configured. That cohort payload contains **course names, exam dates/periods, student IDs, and each student's enrolled course index list** (strictly **no student names, no grades, and no penalty/priority scores**). Because it is a single-cohort link without per-student authentication, anyone holding the portal link can query `/get` (or decode `#z=`) for that cohort's payload and look up any student ID in it.

---

## 2. File & Module Architecture
| File | Responsibility |
| :--- | :--- |
| `index.html` | Main single-page UI (RTL Arabic default + EN toggle, Simple/Advanced mode, collapsible Generate accordions, persistent Live Progress controls, modals). |
| `student.html` | Standalone bilingual mobile-first Student Portal page (Personal Schedule + Full Department Schedule with student's enrolled courses highlighted, live course filter, compact mobile Dhikr & Tasbih bar, ID-only lookup with auto-remember, Copy-as-Text, dark mode). |
| `style.css` | Light/dark themes, responsive grids, print layout, modals (layered `#studentModal` at `z-index: 1050`), compact metric cards, clickable consecutive pills, before/after diff banner. |
| `js/site_config.js` | Deployment & developer config (`developerLinkedIn`, `originalAuthorLinkedIn`, `developerGitHub`, `studentPortalWorkerUrl`, optional `turnstileSiteKey`). |
| `js/demo_data.js` | Fully anonymized realistic demo dataset (246 synthetic students `20260001..20260246`, 52 courses, pre-set difficulties) for instant sandbox evaluation without uploading real files. |
| `js/tutorial.js` | Compact Interactive Tutorial Center (10-step Full Tour + 6 per-feature mini-tours including Evaluate/Compare & Manual Schedule Builder, teaching `#modeToggleBtn` without force-switching Simple/Advanced mode). |
| `js/about.js` | Standalone bilingual "About" modal module (reads `window.SITE_CONFIG`). |
| `js/portal_share.js` | Generates compressed/shortened Student Portal share links (courses, exam dates/periods, student IDs, and enrolled course indices — no names/scores), supports in-place `/update`, optional silent Turnstile, and verified copy fallback. |
| `js/student_portal.js` | Client-side decoder & resilient loader for `student.html` (auto-normalizes Worker URL, sanitizes `?id=`, 3-attempt retry with `cache: no-store` for KV propagation, mobile cards, Copy-as-Text, synced Dhikr widget). |
| `cloudflare/student_portal_worker.js` | Optional Cloudflare Worker + KV short-link service with `/publish`, `/update` (private `editToken`), `/get`, Origin validation, strict JSON schema/size validation (max 2 MB, up to 50,000 students & 3,000 courses), read-first per-IP rate limiting, and optional silent Turnstile verification. |
| `js/core.js` | Pure deterministic mathematical engine: calendar/gap math, `pairGapPenalty`, `multiConsecPenalty`, `resolveStudentWeight`, `computeWorstPossiblePenalty` (`W_max`), conflict graph builder, and `evaluateSchedule` (returns unweighted `objective_score`, internal `weighted_objective_score`, `global_quality_index`, `stress_rank`). |
| `js/importers.js` | Flexible Excel/CSV/HTML-XLS registration & schedule importer (auto-detects Arabic/English headers including `student_levels` & Ibn Al-Haytham reports). |
| `js/solver_client.js` | Problem builder & multi-worker orchestrator: Titanium Links grouping, `penEdges` construction (weighted by `student_weights`), `studentPatterns`, Clique-Cut infeasibility proof, auto-worker cap (`Math.floor(hardwareConcurrency / 2)`, clamped `1..4`), cooperative elite sharing, global plateau timer (`globalLastImpMs`), and candidate ranking by `weighted_objective_score`. |
| `js/solver_worker_node.js` | Source of truth for the hybrid optimization engine (DSATUR, Tabu Search, Kempe Chain, ALNS, Path Relinking) + `evaluatePayloadAssign` test helper. Uses `Int32Array` throughout for high performance. **Do not modify unless explicitly requested.** |
| `js/solver_worker_code.js` | Browser Web Worker bundle embedding `solver_worker_node.js` as `window.SOLVER_WORKER_SOURCE`. **Must always remain 100% byte-for-byte identical to `solver_worker_node.js`.** |
| `js/app.js` | UI controller, interactive drag-and-drop editor (red `⚠️` same-period conflict vs. amber `⚡` two-period difficulty violation), multi-run tab retention, consolidated 5-card dashboards, clickable consecutive drill-down modals, Before/After Edit Impact student comparison, multi-level & special-needs priority manager, guided tutorial, and full AR/EN i18n (`I18N_EN` + `I18N_EN_TIPS`). |
| `tests/parity_tests.js` | Automated Node.js test suite (10 tests) verifying 100% parity between `Core` (`weighted_objective_score`) and `Worker`, weighted & unweighted `W_max` bounds, boundary cases, two-period policies, Fairness 2.0, and student priority weights. |
| `tests/importer_tests.js` | Automated Node.js test suite verifying CSV registration parsing, names/levels extraction, quoted fields, and two-period schedule imports. |
| `benchmarks/` | Synthetic benchmark generator and ablation runners (`run_bench.js`, `ablation_bench.js`). |

---

## 3. Locked Design Decisions (DO NOT RE-OPEN AS BUGS)
1. **All-Pairs Penalty Calculation (`Core.evaluateSchedule` & `penEdges`) is Intentional and Final:**
   - `pairGapPenalty(gap, target)` returns `0` whenever `gap >= target`. Non-adjacent pairs only activate when a student has 3+ exams compressed into a tight window (capturing cumulative exam fatigue) and enable `O(1)` incremental `penEdges` evaluation inside the Web Worker.
   - `prep_satisfaction_pct` intentionally measures direct preparation before each exam as a complementary metric.
2. **No Penalty on Empty Days or Schedule Span Length is Intentional:**
   - The user defines the exam calendar window; student rest takes strict priority over artificially compressing days.
3. **Always-Fair Unweighted Comparison Score (`1×`) vs. Internal Weighted Optimization (`v3.5.3`):**
   - Student priority weights (`2×` / `3×` / `5×` / `10×` / `25×` / `100×`) are active strictly inside the optimization engine (`solver_worker_node.js`) and multi-worker candidate ranking (`weighted_objective_score`).
   - All displayed evaluation metrics (**Penalty Score `objective_score`**, **Penalty/Student**, and **Relative Quality `GQI`**) are always computed on the real unweighted (`1×`) batch scale so schedules generated with and without priorities can be compared apples-to-apples with zero extra cards or jargon.
   - Note: Live progress penalty during an active search reflects the solver's live weighted objective; once finished, the delivered schedule displays the unweighted `1×` score.
4. **Global Quality Index (`GQI`) is a Conservative Relative Metric:**
   - `W_max` (`computeWorstPossiblePenalty` with `studentWeights: null`) is a **Conservative Theoretical Upper Bound** guaranteed mathematically (`W_max >= objective_score`) across all valid 1-period and 2-period schedules.
   - For **invalid schedules** (`valid === false`), `GQI` is displayed as **Invalid / غير صالح** while `objective_score` and diagnostic counts remain visible.
5. **Credit-Hour System & Multi-Level / Special-Needs Priorities (`v3.5.4`):**
   - Courses are **not** bound to academic years (seniors may retake 1st-year courses). Seniority priority is applied **per student** via imported `student_levels` (multiple levels selectable simultaneously with independent weights `Off/2×/3×/5×`, plus an interactive `👁️` search/exclude modal per level) or individual student search chips (`2×/3×/5×/10×` for seniors; `3×/10×/25×/100×` for special-needs).
   - Overlap rule: when a student qualifies for multiple priorities (e.g., graduating level + special-needs), the engine takes **`Math.max`** (never multiplies them).
   - Privacy: Priority settings live in a collapsed Advanced accordion with a dedicated **`🙈 إخفاء الأسماء هنا`** mask toggle, and never appear in printed reports or the Student Portal.
6. **Clean Administrative UX Conventions (`v3.5.4` – `v3.5.10`):**
   - **Consolidated 5-Card Dashboard:** Both Generated and Compare tabs show 5 smart cards (`Penalty Score + /student`, `Relative Quality`, `Exam Days + date range`, `Prep Time Met + shortfalls/avg gap`, and a unified `Consecutive Exams` card with 3 clickable drill-down pills: `3+ Consec`, `Multi 2+2`, `2-Day Consec`) + 1 optional card for Two-Period mode. `Max Students/Day` and `Conflicts` big cards are intentionally omitted (`Conflicts` is shown as a crisp inline badge next to the schedule title).
   - **Live Progress Box:** 5 essential cards in one row (`Elapsed`, `Since Last Imp.`, `Best Penalty`, `Global Quality`, `Moves Tested`). Action buttons (`#liveStopGenerateBtn`, `#takeLiveSnapshotBtn`) are kept **outside** `#liveProgressBody` so high-frequency progress updates never destroy buttons mid-click.
   - **Visual Comparison:** Day-by-day visual comparison (`state.visCompareOpen`) starts **collapsed (`false`)** by default.
   - **Edit Impact Before/After Comparison:** Opening any affected student from the Edit Impact modal includes a Before/After diff banner, moved-course badges, and an instant **`After ⇄ Before`** view toggle.
   - **Documentation Sync Rule:** Whenever UI cards, metrics, or major workflows change, always update `renderMetricsGuideHtml()`, `?` tooltips (`data-i18n-tip` / `I18N_EN_TIPS`), the 6-step Guided Tutorial (`getTutSteps()`), and this `PROJECT_CONTEXT.md` file in the same release.
7. **No External AI Bot in Core Version:**
   - Dismissed to preserve 100% local privacy, zero API key exposure on static GitHub Pages, and deterministic reliability.

---

8. **Decoupled Two-Period Steering vs. Exact Visible Penalty (`v3.6.0` – `v3.6.8`):**
   - Two-period deterrence weights remain strictly internal (`internal_objective_score` / `weighted_objective_score`, 100% parity with `solver_worker_node.js`).
   - Displayed `objective_score` and `GQI` (`W_max` with `useVisibleScale: true`) use unified visible pressure (`30/45/65/80/110/150` + separate `doubleDayCombTarget`), guaranteeing 100% exact equality in `Realistic` mode.
   - `perStudent` exposes `student_objective_share` (sums to `objective_score` across all fairness policies, used in Edit Impact) alongside invariant `student_penalty` (`stress_rank`).
   - `defaultExamRequired()` defaults 100% of courses to written exams with zero hardcoded department keywords.
9. **Interactive Tutorial Center, Calendar & UI Refinements (`v3.6.0` – `v3.6.8`):**
   - `cloudflare/student_portal_worker.js` supports `/update` via private `editToken` in KV metadata; single-period schedules strip `|1` automatically; `student.html` includes 10s-fade Dhikr bar + About footer + unified lang/theme keys + copy fallback.
   - Calendar defaults to **Fixed Date Range** (first option), houses **Extra Rest Days** (`#extraSpanWrap` with tooltip & field-hint) right inside Auto End Date mode, auto-renders the visual calendar live, and uses a mobile-friendly 2-way holiday brush toggle.
   - `js/tutorial.js` provides a clean, uncluttered Tour Hub (1 hero Full Tour + 6 slim rows with `📍 Current Tab` indicator), smart top-aligned scrolling on tall sections, safe `z-index: 20` highlight layering, and teaches `#modeToggleBtn` without ever force-switching the user's Simple/Advanced mode.
   - Student Manager offers symmetric Undo/Redo + Save/Cancel on both tabs, dynamic `<select>` levels (`4..7+`), Delete Entire Level, Restore Original Uploaded File, Duplicate ID guard, and Export draft guard.

## 4. Verification Checklist for Any Future Release
1. Validate JS syntax/structure across all **18** `.js` files (including `js/site_config.js`, `js/about.js`, `js/portal_share.js`, `js/student_portal.js`, `cloudflare/student_portal_worker.js`) and CSS brace balance in `style.css`.
2. Verify `JSON.parse(SOLVER_WORKER_SOURCE) === solver_worker_node.js` (100% literal parity).
3. Verify 100% i18n coverage (`data-i18n` in `index.html` vs `I18N_EN`, and `data-i18n-tip` vs `I18N_EN_TIPS`), zero duplicate DOM IDs in `index.html` & `student.html`, and unified `?v=` cache-busting tags.
4. Run `node tests/parity_tests.js` (when Node.js is available) and confirm all **10 / 10** tests pass with 0 mismatches.
5. Never alter solver heuristics in `solver_worker_node.js` when making UI/UX changes, and keep `fairnessMode` defaulting to `'standard'` and `studentWeights` defaulting to `null`.
