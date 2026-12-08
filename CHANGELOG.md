# Changelog — Smart Scheduler (المُجدول)

## [3.6.8] — 2026-12-08 (Mobile-First Student Portal Upgrade, Full Highlighted Schedule View & Silent Cloudflare Worker Protection)

### Student Portal & Security Refinements (Zero Solver Engine or Formula Changes — `core.js`, `importers.js`, `solver_client.js`, `solver_worker_*.js` 100% Byte-for-Byte Untouched)
- **Fixed Mobile Dhikr Card Vertical Spacing Bug (`student.html`):** Overrode `.sp-dhikr-text` with `flex: 0 0 auto; width: 100%;` inside `@media (max-width: 640px)` so switching `.sp-dhikr-bar` to `flex-direction: column` on phones no longer turns `flex-basis: 240px` into a giant empty vertical gap, and tightened mobile padding and button sizes for a crisp mobile-first layout.
- **Full Department Schedule View + Personal Course Highlighting (`student.html`, `js/student_portal.js`):**
  - Added a clean segmented 2-tab switcher (**`🎯 جدولي الشخصي`** | **`📅 الجدول العام الكامل`**) once a student enters their ID, plus a **`📅 استعراض الجدول العام الكامل`** button to browse the full schedule even before entering an ID.
  - Displays all scheduled exams grouped chronologically day-by-day (with period badges when two-period mode is active), automatically highlighting the student's own enrolled courses (`✓ مادتك` / `✓ Yours`), with live course search, a **`🎯 إظهار موادي فقط`** quick filter, Copy Full Schedule, Print/PDF, and full AR/EN + Dark/Light support — using the existing payload with zero size increase.
- **Silent Multi-Layer Protection for Cloudflare Worker (`cloudflare/student_portal_worker.js`, `js/portal_share.js`, `js/site_config.js`):**
  - Protects `/publish` and `/update` without requiring any password/PIN from Student Affairs: strict `Origin` allow-list (`https://almojadwel.github.io` + localhost, configurable via `env.ALLOWED_ORIGINS`), strict JSON schema & 2 MB size validation (supporting up to 50,000 students and 3,000 courses), read-first per-IP rate limiting (default 20 publishes/IP/hour so blocked spam consumes 0 KV writes), and ready-to-activate silent **Cloudflare Turnstile** support (`turnstileSiteKey` in `js/site_config.js` + `env.TURNSTILE_SECRET_KEY` in Worker secrets).
- **Audit Polish (`js/portal_share.js`, `PROJECT_CONTEXT.md`, `README.md`):**
  - Verified the return value of `document.execCommand('copy')` in `js/portal_share.js` legacy clipboard fallback before showing a success message.
  - Clarified exact Student Portal payload contents (course names, exam dates/periods, student IDs, and enrolled course indices — zero student names or scores) in `PROJECT_CONTEXT.md` and browser/CDN compatibility notes in `README.md`.
  - Added clear Arabic inline comments in `js/site_config.js` for `originalAuthorLinkedIn`, `developerLinkedIn`, `developerGitHub`, and `turnstileSiteKey`.

## [3.6.7] — 2026-12-07 (Final Production Polish: 100% Live Bilingual Re-Render & Prominent Manual-Edit Bar)

### Final Polish (Zero Solver Heuristic or Formula Changes)
- **100% Live AR ⇄ EN Language Switching (`js/app.js`):**
  - Extracted `#importResult` rendering into a live `renderImportSummary()` helper backed by `state.importBannerState` (covering file imports, demo sandbox, restored sessions, and course-settings updates) and wired it into `applyLanguage()`, eliminating the last remaining Arabic cards/banner when switching to English.
  - Wired `updateGenAccordionBadges()`, `renderOverridesList()`, `renderTitaniumList()`, and `renderDateConstraintsList()` directly into `applyLanguage()` so Generate accordion status pills and empty-state rule labels always translate instantaneously.
- **Prominent Interactive Manual-Edit Dropdown Bar (`js/app.js`, `style.css`):** Upgraded `.gen-manual-acc` in both **Generate Schedules** and **Evaluate & Compare** to match `.breakdown-acc` with larger padding (`13px 16px`), crisp hover framing, and an explicit **«فتح الأدوات ▾» / «Expand ▾»** indicator with rotating chevron.

## [3.6.6] — 2026-12-07 (Complete Tutorial Overhaul, Calendar Extra Rest Days Relocation & Two-Period Dropdown Fix)

### Fixes & UX Refinements (Zero Solver Heuristic or Formula Changes)
- **Complete Interactive Tutorial Center Audit & Simplification (`js/tutorial.js`, `index.html`, `style.css`):**
  - **Decluttered Tour Hub:** Replaced the crowded multi-card grid + duplicate suggestion box with a compact 1-card **🚀 Full End-to-End Tour (10 steps)** hero and 6 clean slim rows (marking the user's active tab with a subtle **`📍 أنت هنا الآن`** pill).
  - **Added Dedicated Compare & Manual Schedule Tour (5 steps):** Covers uploading existing Excel/CSV timetables, **➕ Create Manual Schedule from Scratch** (with live setup box preview), Pareto comparison & renaming (`✏️`), visual editing, and exporting / Student Portal sharing directly from Compare.
  - **Explicit Export & Student Portal Coverage:** Both the 10-step Full Tour and the 6-step Interactive Editor Tour explicitly spotlight official exports (**Excel / CSV / Print PDF**) and **🎓 Student Portal Link** (including in-place link updates).
  - **Respects User's Simple / Advanced Mode:** Removed automatic mode switching completely; the Engine & Advanced Settings tour now teaches users how to toggle **`#modeToggleBtn`** themselves (with an optional opt-in button) and never switches anyone out of Advanced Mode.
  - **Fixed All Spotlight Layering, Scrolling & Selector Bugs:** Lowered `.tut-highlight-target` `z-index` to `20` so highlighted background sections never bleed over open modals (`z-index: 999`); aligned tall sections (`#courseSettings`, `#conflictReport`, `#accPolicies`, `#studentPriorityBox`, `#accEngine`, `#genScheduleTable`) cleanly to the top of the viewport; verified 100% of tutorial selectors against live DOM IDs (`#genQuickCard`, `#quickWarmStartBtn`, `#twoPeriodSection`, `#studentPriorityBox`, `#genActionBar`, `#genScheduleTable`, `#evalUploadGrid`, `#manualScheduleBox`).
- **Moved «Extra Rest Days» to Calendar Tab (`index.html`, `js/app.js`):** Relocated `#extraSpanWrap` (along with its `?` tooltip and a new bilingual `field-hint`) from Tab 4 Generate to Tab 3 Calendar right beside Start Date, appearing cleanly in both Simple and Advanced modes whenever **Auto End Date** is selected.
- **Fixed Two-Period Dropdown Widths & Click Area (`index.html`, `style.css`):** Wrapped both Two-Period `<select>` controls inside equal-width `.tp-field` blocks (`max-width: 520px`, `select { width: 100% }`) with `width: fit-content` labels so both dropdowns align identically and clicking empty space beside a dropdown no longer opens it accidentally.

## [3.6.5] — 2026-12-07 (Interactive Tutorial Hub, Empty-State Demo Link & Full Portal Sync)
- Introduced the Interactive Tutorial Hub, restored `#emptyDemoPromptWrap` in empty Tab 1, and synchronized full `student.html` & `site_config.js` features.

## [3.6.4] — 2026-12-07 (Anonymized Demo Dataset, Smart Guided Recovery, Auto-Live Calendar & UI Polish)
- Added 100% anonymized realistic demo dataset (`js/demo_data.js`), Smart Guided Recovery, Fixed Date Range default with always-live visual calendar & mobile-friendly holiday brush, Restore Original Uploaded File, Delete Entire Level, dynamic level `<select>` in Add New Student, Combobox Auto Flip-Up, prominent Course Breakdown bar, English dynamic re-rendering, and reliable AudioContext + Search Complete toast.

## [3.6.3] — 2026-12-07 (Full Undo/Redo on Student Registrations, Export Draft Guard & Duplicate ID Protection)
- Added unified Undo/Redo + Save/Cancel on Student Registrations, guarded `.xlsx` export against unsaved drafts, blocked duplicate Student ID overwrites, cleared abandoned custom levels on cancel, added no-op detection on bulk level edits, and fixed `tests/importer_tests.js` Test 4 comment.

## [3.6.2] — 2026-12-07 (Dynamic Levels Dropdown, Levels Undo/Redo, Unsaved Draft Protection & Prominent Course Search)
- Replaced `<datalist>` with dynamic `<select>` level dropdowns (`4..7+` years + `➕ Add custom level`), staged Undo/Redo on Assign Levels, 3-choice unsaved-changes guard, and prominent **`🔍 بحث عن مادة` / `🔍 Find Course`** capsule with click-outside dismissal.

## [3.6.1] — 2026-12-07 (Audit & Evaluation Consistency Release)
- Unified visible same-day pair pressure (`+30..+150`) for 100% `Realistic` vs. visible parity; added `student_objective_share` for exact Edit Impact parity; removed hardcoded course keyword exclusions; fixed `benchmarks/run_bench.js` `parityDiff`; hid Period 1 badges when no Period 2 exists; added Copy-as-Text fallback & unified lang/theme keys.

## [3.6.0] — 2026-12-07 (Two-Period Parity, Student & Levels Manager, In-Place Portal Updates & Clean UX Suite)
- Decoupled internal two-period steering from visible penalty & GQI, added 4-level Same-Day Cap + `Realistic` mode, Student & Levels Manager modal, Edit Impact cumulative toggle, collapsible Conflicts & Rules, Quick Course Search, Course Breakdown, schedule renaming, 30s-fade Footer Dhikr, 10s-fade Student Portal Dhikr bar + About footer, and Cloudflare Worker `/update` with `editToken`.

## [3.5.13] — 2026-12-04 (Mobile-First Student Portal, Resilient Short-Link Loader & Serene Dhikr Widget)

### Improvements & Fixes
- **Resilient Short-Link Loading (`js/student_portal.js`, `js/portal_share.js`, `js/site_config.js`):**
  - Added automatic `https://` normalization for `studentPortalWorkerUrl` and sanitized `?id=` parameters against trailing punctuation from chat apps (WhatsApp/Telegram).
  - Added 3-attempt automatic retry with backoff (`cache: 'no-store'`) to eliminate temporary `404` errors caused by Cloudflare KV edge propagation or mobile network hiccups, plus a one-tap **«🔄 إعادة المحاولة»** button.
  - Pre-configured `studentPortalWorkerUrl` in `js/site_config.js` and bumped `?v=3.5.13` to bust stale mobile caches.
- **Mobile-First Student Portal (`student.html`, `js/student_portal.js`):**
  - Added responsive **Mobile Exam Cards** on screens ≤ 640px (eliminating horizontal table scrolling), with color-coded left/right accent bars (blue = 1st exam, green = comfortable gap, amber = consecutive/double day), 48px tap targets, `16px` input font to prevent iOS zoom, **Copy My Schedule as Text** button, and auto-remember of the student's last searched ID.
- **Serene Dhikr & Tasbih Card (`student.html`, `js/student_portal.js`):**
  - Added an interactive Islamic Remembrance & exam du'a card with a synced Tasbih counter (`scheduler3000_dhikr_prefs_v1`) and one-tap cycling.

## [3.5.12] — 2026-12-04 (Importer Test Suite Fix & Import Instruction Text Alignment)

### Fixes
- **Fixed Automated Importer Tests (`tests/importer_tests.js`):** Loaded `js/core.js` before `js/importers.js`, updated property names to match the live API (`suggested_mapping`, `header_row`, `selected_sheet`, `student_names`, `student_levels`, direct `parseScheduleFile()` map), and added Test 4 verifying that dateless courses in a dated sheet remain exam-required by default and are flagged for admin review.
- **Aligned Import Instructions (`index.html`, `js/app.js`):** Updated both Arabic and English `data_p` text to accurately state that all courses default to written exams (except Graduation Projects/Seminars) and dateless courses are flagged for manual review rather than auto-excluded.

## [3.5.11] — 2026-12-04 (Audit Release: Parity Test #10 Fix, Importer Tests, Unscheduled Diff & Docs Accuracy)

### Audit Fixes & Additions
- **Fixed Parity Test #10 (`tests/parity_tests.js`):** Updated lines 409–410 to compare weighted worker objective against `ev.weighted_objective_score` (preserving the unweighted `1×` display `ev.objective_score`), and added an explicit assertion verifying `prep.workerPayload.worstPossiblePenalty >= doneMsg.objective`.
- **Added Automated Importer Tests (`tests/importer_tests.js`, `js/importers.js`):** Made `js/importers.js` Node-compatible (`globalThis` fallback) and added `tests/importer_tests.js` covering Arabic/English CSV imports, quoted fields, and two-period schedule imports.
- **Handled `Scheduled → Unscheduled` in Student Before/After Diff (`js/app.js`):** Courses removed from a schedule now appear in the student's Before/After diff banner and show an `أُزيلت (غير مجدولة)` badge on the "Before" view.
- **Updated Deployment & Privacy Docs (`README.md`, `PROJECT_CONTEXT.md`, `js/portal_share.js`, `benchmarks/ablation_bench.js`):**
  - Added `student.html` to the GitHub Pages deployment file list in `README.md`.
  - Clarified single-cohort Student Portal link scope (IDs + dates only, no names/scores) in both the share modal and `PROJECT_CONTEXT.md`.
  - Clarified 14-day `localStorage` TTL is measured from last save (`savedAt`).
  - Renamed ablation configurations in `benchmarks/ablation_bench.js` to accurately describe feature-disabled current-engine ablations.

## [3.5.10] — 2026-12-04 (Before/After Student Timetable Comparison on Edit Impact & Pre-Release Full Audit)

### Improvements & Audit Fixes
- **Before / After Student Timetable Comparison (`js/app.js`, `style.css`):**
  - Opening any student from the **Last Edit Impact** modal now displays a crisp **Before vs. After Diff Banner** showing pressure delta (`Before ← After`), consecutive pairs delta, and the exact moved courses (`oldDate ← newDate`).
  - Added an instant **`بعد التعديل (الحالي)` ⇄ `قبل التعديل`** toggle inside the student visual modal so you can flick between the student's old and new timetables (with study gaps and full visual calendar grid) in place, with inline moved-course badges (`نُقلت من ...` / `نُقلت إلى ...`).
  - Added a **Show / Hide Student Names** privacy toggle directly inside the Edit Impact modal.
- **Pre-Release Audit Cleanup (`js/app.js`):** Removed stale `seniorLevelSelect` listener reference, cleaned up duplicate calls in `togglePriorityMaskBtn.onclick`, and ensured `syncPriorityMaskBtnUI()` runs cleanly on language switch.

## [3.5.9] — 2026-12-04 (Vertical Centering Fix for Student Portal Preview Button)

### Fix
- **Centered `.about-link-btn` Text Vertically (`style.css`):** Switched `.about-link-btn` from `display: inline-block` to `display: inline-flex; align-items: center; justify-content: center;` so the **«👁️ معاينة صفحة الطالب ↗»** button aligns perfectly centered alongside **«📋 نسخ الرابط للطلاب»** inside `.btn-row`.

## [3.5.8] — 2026-12-04 (Interactive Consecutive-Students Drill-Down Modals, Bilingual Tooltips & Updated Guides/Tutorial)

### Improvements & Fixes
- **Clickable Consecutive & Same-Day Double Exam Drill-Downs (`js/app.js`, `style.css`):**
  - Clicking any pill in the **Consecutive Exams** card (`3+ متتالي`, `متعدد (2+2)`, `يومين متتاليين`) — or the **Same-Day Double Exams** count in Two-Period mode — opens a wide modal listing all affected students **sorted by pressure score** (highest first).
  - Includes instant ID/name search, a **Show/Hide Student Names** privacy toggle right inside the modal, and a **View Timetable** button that opens the visual student modal cleanly on top (`z-index: 1050`).
- **Updated Metrics Guide, Bilingual `?` Tooltips & Guided Tutorial (`index.html`, `js/app.js`):**
  - Rewrote `renderMetricsGuideHtml()` (AR & EN) to match the consolidated 5-card dashboard, unweighted (`1×`) comparison score, and interactive consecutive pills.
  - Added full English translations (`data-i18n-tip`) for all 9 `?` help tooltips in `index.html`.
  - Updated the 6-step Interactive Guided Tutorial (AR & EN) to cover Simple/Advanced modes, Two-Period mode, multi-level & special-needs priorities, Plateau Auto-Stop, amber vs. red conflict highlights, clickable drill-downs, and Student Portal sharing.
  - Synced the Auto-Workers dropdown label formula (`hardwareConcurrency / 2`) with `solver_client.js`.

## [3.5.7] — 2026-12-04 (Consolidated Smart Metric Cards, Compact Live Progress & Default-Collapsed Visual Comparison)

### Improvements & Fixes
- **Consolidated Schedule Summary Cards (`js/app.js`, `style.css`):** Reduced both the Generated and Compare evaluation dashboards from 13–14 cards down to **5 clean, information-dense cards** (+1 when Two-Period mode is active):
  - **Penalty Score** with per-student average directly underneath.
  - **Relative Quality (GQI)**.
  - **Exam Days** with start → end date range underneath.
  - **Prep Time Met (%)** with shortfalls count & average study gap underneath.
  - **Consecutive Exams** unified card with 3 crisp pills (`3+ Consec`, `Multi 2+2`, `2-Day Consec`).
  - Removed the redundant `Max Students/Day` and `Conflicts` big cards, replacing the latter with a crisp inline status badge (`✓ بلا تعارضات` / `⚠️ X تعارض`) beside the schedule title.
- **Streamlined Live Progress Box (`js/app.js`):** Reduced live search metrics from 9 cards to **5 essential cards** in a single row (`Elapsed`, `Since Last Imp.`, `Best Penalty`, `Global Quality`, `Moves Tested`).
- **Fixed Visual Comparison Initial State (`js/app.js`):** Set `state.visCompareOpen = false` initially so the day-by-day visual comparison always starts collapsed until explicitly expanded.

## [3.5.6] — 2026-12-04 (Fixed Unresponsive Inline Stop & Live Snapshot Buttons)

### Critical Fix
- **Fixed Inline Stop & Live Snapshot Buttons (`index.html`, `js/app.js`):** Separated persistent action controls (`#liveStopGenerateBtn`, `#takeLiveSnapshotBtn`) from the frequently-updated stats container (`#liveProgressBody`) inside `#liveProgress`. Previously, high-frequency multi-worker progress updates replaced `innerHTML` every ~50ms, destroying the button between `mousedown` and `mouseup` and preventing `click` from firing.

## [3.5.5] — 2026-12-04 (Global Plateau Timer Fix, Combobox Alignment & Cleaner Action Bar)

### Fixes & Improvements
- **Fixed Global Plateau Timer & Auto-Stop (`js/solver_client.js`):** Tracked `globalLastImpMs` across parallel workers so **`منذ آخر تحسّن`** no longer resets to `0s` on secondary workers' local moves, and enforced a true global plateau auto-stop across all workers when the configured idle threshold is reached.
- **Fixed Combobox Vertical Alignment (`style.css`):** Removed the extra `margin-top: 4px` on `.cb-wrap` so searchable course dropdowns align flush with adjacent `<select>` and `<input>` fields inside `.grid`.
- **Calmer Generated Schedule Action Bar & Compact Metric Cards (`js/app.js`, `style.css`):** Styled secondary export/utility buttons subtly so **«🔄 استكمال التحسين»** and **«🎓 رابط بوابة الطلاب»** stand out clearly, and tightened metric card padding so the timetable sits higher on screen.
- **Accurate Auto-Workers Badge (`js/app.js`):** Synced the Engine Options accordion badge formula (`hardwareConcurrency / 2`, clamped `1..4`) with `solver_client.js`.

## [3.5.4] — 2026-12-04 (Inline Stop Button in Live Progress, Multi-Level Independent Priorities, Level Search/Exclude Modal & Generate UX Fixes)

### Improvements & Fixes
- **Inline Stop Button Inside Live Progress Box (`js/app.js`, `style.css`):** Added a synced **`⏹ إيقاف واستلام أفضل حل`** button right in the `#liveProgress` header so you can stop searches immediately while monitoring live metrics or inspecting previous schedules without scrolling back up.
- **Restored Plateau Auto-Stop Visibility (`index.html`):** Moved `plateauStopWrap` back into the top Quick-Run card directly beneath **`بحث مفتوح`** so it appears immediately when enabled in both Simple and Advanced modes.
- **Removed Duplicate Warm-Start Input (`index.html`, `js/app.js`):** Removed the redundant file input inside **«⚙️ خيارات المحرك»** — the clean **`📂 تحسين فوق جدول سابق`** button in the Quick-Run card serves both Simple and Advanced modes.
- **Multi-Level Priority with Independent Weights, Search/Exclude Modal & Privacy Mask (`index.html`, `js/app.js`, `style.css`):**
  - Select multiple academic levels simultaneously with independent weights per level (`بدون 1×` / `2×` / `3×` / `5×`).
  - Click `👁️` next to any level to search students by ID/name and exclude specific individuals from that level's priority.
  - Added per-student weight overrides on manually added graduating/senior student chips (`افتراضي` / `2×` / `3×` / `5×` / `10×`).
  - Added a dedicated **`🙈 إخفاء الأسماء هنا`** privacy mask toggle inside the Priority section and shortened the English accordion title to **`🎯 Graduating & Special-Needs Priority`**.

## [3.5.3] — 2026-12-04 (Always-Fair Unweighted Comparison Score & Student Portal Language Toggle Fix)

### Fixes & Improvements
- **Always-Fair Unweighted Comparison Metrics (`js/core.js`, `js/solver_client.js`):**
  - Priority weights (`2×` / `10×` / `25×` / `100×`) remain active strictly inside the optimization engine and candidate ranking (`weighted_objective_score`).
  - Displayed **Penalty Score (`objective_score`)**, **Penalty/Student**, and **Relative Quality (GQI)** are now always computed on the real unweighted (`1×`) batch scale — allowing clean, apples-to-apples comparisons between prioritized and standard schedules with zero extra cards or jargon.
- **Fixed Student Portal Status Message Language Switching (`js/student_portal.js`, `student.html`):** Corrected element ID reference (`spLoadStatus`) so empty-link and error banners switch immediately between Arabic and English when toggling the language button, and added Dark Mode styling for alert banners.

## [3.5.2] — 2026-12-04 (Proportional Two-Period Policy Penalties, Absolute 100× Priority, Default-Collapsed Visual Compare & Full AR/EN Audit)

### Improvements
- **Proportional Disallowed Two-Period Penalties (`js/core.js`):** Scaled disallowed two-period difficulty pair penalties cleanly with the selected two-period policy mode so they always remain strictly above allowed pairs (`Emergency`: `900 / 1200`, `Balanced`: `550 / 750`, `Flexible`: `300 / 450`).
- **Absolute Zero-Penalty Priority (`100×`) (`index.html`, `js/app.js`, `js/core.js`, `js/solver_worker_node.js`):** Added **`مطلقة — تصفير الضرر (100×)`** to both the global Special-Needs weight selector and per-student chip dropdowns (with weight clamp raised to `100×`) to drive 1–3 critical cases to `0` penalty whenever mathematically feasible without risking solver infeasibility.
- **Visual Day-by-Day Comparison Collapsed by Default (`js/app.js`):** Keeps the Compare tab compact until you explicitly click to expand the visual side-by-side comparison.
- **Full AR/EN & Student Portal i18n Audit (`js/student_portal.js`, `js/app.js`):**
  - Fixed `student.html` status/error messages staying in Arabic after toggling the language button to English.
  - Added all 6 missing English weekday translations (`day_sun`..`day_fri`) to `I18N_EN` — achieving **100% (`164/164`)** i18n key coverage across `index.html`.

## [3.5.1] — 2026-12-04 (Search Completion Alerts, Amber Two-Period Policy Violations, Logical Level Sorting & UI Polish)

### Improvements
- **Search Completion Notification & Chime (`js/app.js`):** When a search finishes (time limit, plateau stop, or optimal convergence), the app plays a soft 2-note chime, sends a Desktop Notification (if permitted), and updates the browser tab title (`✅ انتهى البحث`) until you return.
- **Two-Period Difficulty Violation Distinction & Fair Penalty (`js/core.js`, `js/app.js`, `style.css`):**
  - Differentiated physical same-period conflicts (**Red `⚠️`**) from disallowed two-period difficulty pairs (**Amber `⚡`** — e.g., `Hard + Any` or `Medium + Medium` across Period 1 & Period 2) with explicit explanatory tooltips.
  - Added fair proportional penalties in manual evaluation: **`+800` objective / `+140` student pressure** for `Hard + Any` across two periods, and **`+600` / `+110`** for `Medium + Medium` (or disallowed `Easy + Medium`).
- **Logical Level Sorting, Counts & Student Preview (`index.html`, `js/app.js`):** Sorted academic levels logically (`إعدادي ← الأول ← الثاني ← الثالث ← الرابع ← الخامس`), displayed student counts next to each level, and added a **«👁️ عرض الطلاب»** modal button.
- **UI Polish (`index.html`, `js/app.js`, `style.css`):**
  - Matched unified Combobox trigger styling to native `<select>` elements across Light & Dark modes.
  - Restricted the Compare-tab **Fairness Policy** selector to Advanced mode (`adv-only`).
  - Added a clean **«📂 تحسين فوق جدول سابق»** quick button in the Quick-Run card (accessible in both Simple & Advanced modes).

## [3.5.0] — 2026-12-04 (Clean Generate Dashboard, Unified Searchable Combobox, Persistent Multi-Run Tabs & Per-Student Priority)

### Major UX Improvements
- **Persistent Multi-Run Solution Tabs & Non-Destructive Background Search (`js/app.js`, `style.css`):**
  - Starting a new search or clicking **«استكمال التحسين»** no longer wipes the current schedule from view — you can continue browsing the timetable, inspecting students, and checking intersections while the new search runs in the background.
  - When the search finishes, newly generated schedules are **appended as new tabs** right beside your previous schedules (with closable `×` tabs and a **«🗑️ مسح الكل»** button), so you never lose a previous schedule when iterating.
- **Per-Student Priority Override (`index.html`, `js/app.js`, `style.css`):** Keep a global default priority weight for Special-Needs students (`3×` / `10×` / `25×`) while optionally overriding any individual student's weight directly inside their chip (`افتراضي` / `3×` / `10×` / `25×`).
- **Unified Searchable Dropdown / Combobox (`js/app.js`, `style.css`):** Consolidated search and selection into a single clean Combobox across all course selectors (`ovCourseA`, `ovCourseB`, `dcCourse`, `conflictCourseFilter`, `cmpEditCourse`, `manualEditCourse`) with auto-focused search, keyboard navigation (`↑`/`↓`/`Enter`/`Esc`), and full Dark Mode & RTL support.
- **Decluttered «Generate Schedules» Dashboard (`index.html`, `js/app.js`, `style.css`):**
  - Elevated daily essentials (`Time Limit` + `Unlimited`, `Extra Rest Days`, `Max Capacity`, and the primary **Start Search** button) into a compact top Quick-Run card.
  - Organized advanced policies, student priorities, and engine options/warm-start into 3 clean collapsible accordions with live status summary badges, and converted verbose field hints into compact `?` tooltips.

## [3.4.4] — 2026-12-04 (Persistent Same-Day Conflict Highlighting on Manual Edits)

### Improvements
- **Persistent Same-Day Conflict Highlighting (`js/app.js`, `style.css`):** Any two (or more) courses with an active same-day conflict now stay visibly highlighted in red (`conflict-pill` + `⚠️` prefix + partner tooltip) along with a red accent on their day row (`has-conflict-day`) across both the **Evaluate/Compare** and **Generated Solutions** tables (in both Light and Dark modes) until the conflict is resolved.

## [3.4.3] — 2026-12-04 (Baseline Fatigue in Student Pressure, Priority Toggles, Auto Worker Count & Global Deselect)

### Improvements
- **Realistic Cumulative Fatigue in `student_penalty` (`js/core.js`):** Restored the fixed baseline multi-consecutive fatigue (`+40` per extra consecutive pair) inside `student_penalty` so students with 3+ consecutive pairs keep their true stress ranking while remaining 100% invariant across fairness policy switches (`Standard` / `Progressive` / `Off`).
- **Independent Priority Enable/Disable Toggles (`index.html`, `js/app.js`):** Added separate checkboxes (`enableSeniorPriority`, `enableSpecialPriority`) so you can temporarily disable graduating-level priority, special-needs priority, or both without clearing saved student IDs.
- **Search Speed Selector Polish (`index.html`, `js/app.js`):** Dynamically displays the detected auto worker count (e.g., `Auto by device — 4 workers`), added option `3` (`High (3)`), and refined option `1` wording for accuracy.
- **Click Anywhere / `Esc` to Clear Course Selection (`js/app.js`):** Clicking anywhere outside course pills/modals or pressing `Escape` now immediately clears multi-course highlighting and hides the intersection bar.

## [3.4.2] — 2026-12-04 (Cumulative Multi-Course Intersection & Calendar Holiday Shortcuts)

### Improvements
- **Cumulative Multi-Course Selection (2, 3+ Courses without Ctrl) (`js/app.js`):** Clicking courses in any schedule table now accumulates them seamlessly (highlighting all selected courses together, computing combined safe/conflicting days, and showing the exact intersection `A ∩ B ∩ C` of students enrolled in all selected courses with a modal list). Clicking a selected course again removes it; clicking empty space or `×` clears the selection.
- **Direct Non-Study Holiday Shortcut in Visual Calendar (`js/app.js`):** Normal click/drag adds or removes regular study holidays; holding `Ctrl` or `Shift` while clicking/dragging directly adds, switches, or removes non-study holidays without changing any checkboxes.

## [3.4.1] — 2026-12-04 (UX Polish: Searchable Course Pickers, Default Names in Shared/Impact Modals & Compare Fairness Bar)

### Improvements
- **Student Names Shown by Default in Shared & Impact Modals (`js/app.js`):** When student names are present in the imported sheet, the Shared Students modal and Edit Impact modal now display student names automatically by default (while keeping the public `student.html` portal 100% name-free).
- **Searchable Course Dropdowns Everywhere (`js/app.js`, `style.css`):** Added a clean, reusable `attachSelectSearch()` filter to all course dropdowns across the platform (`ovCourseA`, `ovCourseB`, `dcCourse`, `conflictCourseFilter`, `manualEditCourse`) plus a live search box for Same-Day Groups (`titaniumPicker`).
- **Open Affected Student Timetables Directly (`js/app.js`, `style.css`):** Added a **«عرض الجدول» / «View»** button on every student row inside the Edit Impact modal (`showImpactModal`) that opens `openStudentModal` cleanly on top (`z-index: 1050`) so you can inspect exactly how each student's schedule changed.
- **Direct Fairness Policy Control & Visible Refresh Buttons (`js/app.js`, `style.css`):** Added a compact Evaluation Fairness selector (`Standard` / `Progressive` / `Off`) and a prominent **«🔄 تحديث التقييم»** button directly in the Comparison Table header (synced with the Generate tab and auto-refreshing all compared schedules), plus Refresh buttons in Evaluation Details and Generated Solutions toolbars.

## [3.4.0] — 2026-12-04 (Student Portal, Live Snapshot & Administrative UX Suite)

### New Features
- **Privacy-First Student Portal (`student.html`, `js/student_portal.js`, `js/portal_share.js`, `cloudflare/student_portal_worker.js`):**
  - One-click **«🎓 رابط بوابة الطلاب»** button in both Comparison and Generated Solutions views.
  - Generates a self-contained, `deflate-raw`-compressed direct link (`student.html#z=...`) requiring zero accounts and zero servers — with optional automatic short-link support (`?id=...`) via Cloudflare Workers + KV (`SITE_CONFIG.studentPortalWorkerUrl`) and seamless fallback.
  - Students enter only their Student ID to view their personal timetable, study days before each exam, and Print/PDF button — zero student names, zero penalty scores, and zero administrative data.
- **Live Snapshot During Search (`js/solver_client.js`, `js/app.js`):** Added `SolverClient.getLiveSnapshot()` and a live **«📸 إرسال أفضل جدول حالي للمقارنة»** button inside the progress panel to evaluate and inspect the current best timetable without stopping the background search.
- **Comparison Evaluation Refresh (`index.html`, `js/app.js`):** Added a **«🔄 تحديث تقييم الجداول»** button to re-evaluate all compared schedules instantly after changing course difficulties, study targets, or evaluation settings.
- **Manual Scheduling UX Polish (`js/app.js`):** Added instant course-name search, an **«إظهار المواد بدون تاريخ فقط»** filter checkbox, and date-picker memory (`lastManualEditDate`) so the calendar no longer resets to the first day on every course assignment.
- **Edit Impact Analysis (`js/app.js`):** Moving/editing courses or swapping days now displays a compact impact banner showing how many students improved vs. worsened, with a modal listing before/after pressure deltas.
- **Shared Students Inspection (`js/app.js`):** Conflict counts in both the Conflict Report and Evaluation Details are now clickable to display exact shared Student IDs (and names if enabled). Clicking one course pill and then another in any schedule table displays a compact intersection bar showing their shared students.
- **Clean Search Speed Selector (`index.html`, `js/app.js`):** Replaced the raw worker-count number field with a clear dropdown (`Auto by device` / `Quiet 1` / `Balanced 2` / `Max 4`).

## [3.3.1] — 2026-12-03 (Hotfix & UX Polish)

### Critical Fixes
- **Fixed `ReferenceError` in `Core.evaluateSchedule()` (`js/core.js`):** Properly declared `fairnessMode`, `studentWeights`, and `totalStudentWeight` locally inside `evaluateSchedule()`.
- **Fixed Undated Courses Exclusion (`js/core.js`, `js/app.js`):** `defaultExamRequired()` no longer automatically excludes courses that lack an exam date in an imported registration file; only known non-written keywords (`مشروع تخرج`, `سمينار`, `seminar`, `graduation project`) default to non-written, while all other courses remain written exams by default.
- **Fixed Parity Test #10 (`tests/parity_tests.js`):** Corrected API calls (`tc.params`, `prepareProblemPayload`, `assignToScheduleObj`, `all_student_cases`) and added regression assertions for strict calendar date validation, undated course retention, `stress_rank` tie-breaking, and `student_penalty` invariance.

### Quality & UX Improvements
- **User-Friendly Student Priority Search & Chips (`index.html`, `style.css`, `js/app.js`):** Added instant search by Student ID or Student Name with one-click `+ Add` buttons and removable student chips for both Seniority/Graduates and Special-Circumstance priority lists (with collapsible bulk-paste fallback).
- **Strict Calendar Date Validation (`js/core.js`):** `isoToOrdinal()` now rejects invalid rollover dates such as `2027-02-31` and `2027-13-01`.
- **Invariant Student Pressure & Consistent `stress_rank` (`js/core.js`):** Decoupled solver fairness bonus from `student_penalty` so student stress rankings remain invariant across fairness modes, and aligned `sameTier` with all 6 sort criteria.
- **Adaptive `parallelWorkers` & Live `GQI` Consistency (`index.html`, `js/app.js`, `js/solver_client.js`):** Default worker count now adapts automatically to `navigator.hardwareConcurrency` (protecting older PCs), and live `GQI` shows `N/A` while Hard C3 violations are being repaired.
- **Worker Header & Docs Sync:** Updated `solver_worker_node.js` header comment to `3.3.1` (100% literal parity with `solver_worker_code.js`), clarified the progressive fairness label, and updated `README.md` and `PROJECT_CONTEXT.md`.

## [3.3.0] — 2026-12-03

### New Features & Enhancements
- **Student Stress Rank in Visual Timetable Modal (`js/core.js`, `js/app.js`):** Each student now receives a competition-based `stress_rank` (`#X` of `Y`) plus `more_pressured_count` / `more_pressured_pct`, displayed in a clear summary banner at the top of the student timetable modal.
- **About Project Modal & Configurable Developer Profile (`js/site_config.js`, `js/about.js`, `index.html`):** Added an "About" (`ℹ️ عن المشروع`) modal documenting **Eng. Abdelhady Ibrahim Mahrous** (launch date: November 2026) and the project's lineage from **Eng. Abdullah Ibrahim Mahrous**'s *Automated AI Exam Scheduler* (Jan – Apr 2026) with a direct clickable link. Developer links (including future LinkedIn) are isolated in `js/site_config.js`.
- **GQI Unavailable Status for Invalid Schedules (`js/app.js`):** When `valid === false` (conflicts, missing courses, or hard constraint violations), `GQI` now displays **"غير متاح (جدول غير صالح)" / "N/A (Invalid Schedule)"** while keeping `Objective Score` and all diagnostic metrics visible, with updated conservative relative index documentation.
- **Advanced Student & Seniority Priority (`js/core.js`, `js/solver_client.js`, `js/solver_worker_node.js`, `js/app.js`):** Added private Advanced Settings supporting cohort/level priority (auto-detected from `student_levels` or pasted senior IDs at `2×` / `3×`) and special-circumstance student priority (`3×` / `10×` / `25×`) using integer weights (`Int32Array`-safe, zero performance impact, never shown in printed/student views).
- **Fairness 2.0 — Optional Progressive Consecutive Penalty (`js/core.js`, `js/solver_client.js`, `js/solver_worker_node.js`):** Added an optional `progressive` fairness mode (`+100` for 2nd consecutive pair, `+300` for 3rd+) alongside the unchanged `standard` (`+40`) default, with full `W_max >= objective_score` upper-bound support.
- **AI & Developer Handover Guide (`PROJECT_CONTEXT.md`) + Parity Test #10 (`tests/parity_tests.js`):** Added `PROJECT_CONTEXT.md` documenting architecture and locked design decisions, and extended the parity suite to 10 tests covering Fairness 2.0, weighted student priority parity, `W_max >= objective_score`, and `stress_rank`.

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
