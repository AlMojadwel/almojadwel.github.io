// Smart Scheduler 3.6.7 — Compact Interactive Tutorial Center (10-Step Full Tour + 6 Per-Feature Mini-Tours)
// Never forces Simple/Advanced mode switches behind the user's back; teaches #modeToggleBtn cleanly.
(function (global) {
  'use strict';

  var activeTourId = null;
  var stepIdx = 0;
  var highlightedEl = null;
  var hooks = null;
  var openedStudentMgrByTour = false;
  var previewedTwoPeriodSub = false;
  var previewedManualBox = false;

  function $(id) { return document.getElementById(id); }
  function isEn() { return document.documentElement && document.documentElement.lang === 'en'; }
  function tr(ar, en) { return isEn() ? en : ar; }
  function esc(str) { return String(str || '').replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); }
  function isAdvancedActive() { return document.body.classList.contains('advanced-mode'); }

  function clearHighlight() {
    if (highlightedEl) {
      highlightedEl.classList.remove('tut-highlight-target');
      highlightedEl = null;
    }
  }

  function clearStepPreviews() {
    if (previewedTwoPeriodSub) {
      previewedTwoPeriodSub = false;
      var tpChk = $('twoPeriodMode'), tpWrap = $('twoPeriodSubWrap');
      if (tpWrap && (!tpChk || !tpChk.checked)) tpWrap.classList.add('hidden');
    }
    if (previewedManualBox) {
      previewedManualBox = false;
      var mb = $('manualScheduleBox');
      if (mb) mb.classList.add('hidden');
    }
  }

  function highlightSelector(sel, forceScrollTop) {
    clearHighlight();
    if (!sel) return;
    var el = document.querySelector(sel);
    if (!el || el.offsetParent === null) return;
    highlightedEl = el;
    el.classList.add('tut-highlight-target');
    try {
      if (el.closest('.modal-card')) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else {
        var rect = el.getBoundingClientRect();
        if (forceScrollTop || rect.height > window.innerHeight * 0.45) {
          window.scrollTo({ top: Math.max(0, rect.top + window.scrollY - 88), behavior: 'smooth' });
        } else {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    } catch (_) {}
  }

  function switchTab(tabName) {
    if (!tabName) return;
    var btn = document.querySelector('nav button[data-tab="' + tabName + '"]');
    if (btn && !btn.classList.contains('active')) btn.click();
  }

  function openAcc(id, openState) {
    var el = $(id);
    if (el && el.tagName === 'DETAILS') el.open = !!openState;
  }

  function ensureStudentModalOpen(subTab) {
    var modal = $('studentManagerModal');
    if (modal && modal.classList.contains('hidden')) {
      if (hooks && hooks.hasRegistrations && !hooks.hasRegistrations()) return false;
      if ($('openStudentManagerBtn')) { $('openStudentManagerBtn').click(); openedStudentMgrByTour = true; }
    }
    if (subTab === 'levels' && $('smTabLevels') && !$('smTabLevels').classList.contains('active')) $('smTabLevels').click();
    else if (subTab === 'regs' && $('smTabRegs') && !$('smTabRegs').classList.contains('active')) $('smTabRegs').click();
    return !!(modal && !modal.classList.contains('hidden'));
  }

  function closeStudentModalIfTourOpened() {
    if (openedStudentMgrByTour) {
      openedStudentMgrByTour = false;
      var modal = $('studentManagerModal');
      if (modal && !modal.classList.contains('hidden')) modal.classList.add('hidden');
    }
  }

  function cleanupTourSideEffects() {
    clearHighlight();
    clearStepPreviews();
    closeStudentModalIfTourOpened();
  }

  function getCurrentTabId() {
    var activeBtn = document.querySelector('nav button.active');
    return activeBtn ? (activeBtn.dataset.tab || 'data') : 'data';
  }

  function enableAdvButtonAction() {
    return {
      label: tr('⚙️ تفعيل الوضع المتقدم الآن للمتابعة', '⚙️ Switch to Advanced Mode Now'),
      style: 'background:#0f766e;color:#fff;',
      run: function () {
        if (!isAdvancedActive() && $('modeToggleBtn')) $('modeToggleBtn').click();
        setTimeout(renderStep, 40);
      }
    };
  }

  function getTourCatalog() {
    var hasData = !!(hooks && hooks.hasRegistrations && hooks.hasRegistrations());
    var isDemo = !!(hooks && hooks.isDemoMode && hooks.isDemoMode());
    var hasSol = !!(hooks && hooks.hasGeneratedSchedule && hooks.hasGeneratedSchedule());
    var advOn = isAdvancedActive();

    return {
      full: {
        id: 'full', icon: '🚀',
        title: tr('الجولة الشاملة (من الصفر حتى النشر)', 'Full End-to-End Tour (Import to Portal)'),
        shortDesc: tr('رحلة سريعة عبر دورة العمل كاملة على بيانات تجريبية جاهزة.', 'Complete workflow walkthrough from data import to Student Portal.'),
        badge: tr('10 خطوات', '10 steps'),
        needsData: false,
        steps: [
          {
            tab: 'data', target: hasData ? '#importResult' : '#emptyDemoPromptWrap',
            title: tr('1. استيراد التسجيلات أو تجربة البيانات الجاهزة', '1. Import Registrations or Try Demo Data'),
            body: hasData
              ? tr('بياناتك الحالية جاهزة ومحمية تمامًا — ستأخذك هذه الجولة عبر جميع مراحل إعداد ونشر جدول الامتحانات.', 'Your current dataset is loaded and safe — let’s walk through every stage.')
              : tr('ارفع شيت Excel أو CSV (أو تقرير ابن الهيثم)، أو اضغط الزر أدناه لتحميل بيانات تجريبية واقعية (246 طالبًا · 52 مادة بأسماء وأكواد وهمية) لتجربة المنصة فورًا.', 'Upload an Excel/CSV file, or click below to load a realistic anonymized demo dataset (246 synthetic students · 52 courses).'),
            tryTip: hasData ? null : tr('💡 جرّب الآن: اضغط زر تحميل البيانات التجريبية أدناه للانتقال فورًا للخطوة التالية.', '💡 Try now: click the Demo Data button below.'),
            action: (!hasData && global.DemoData) ? {
              label: tr('✨ تحميل البيانات التجريبية (246 طالبًا · 52 مادة)', '✨ Load Demo Data (246 Students · 52 Courses)'),
              style: 'background:#0f766e;color:#fff;',
              run: function () { if (hooks && hooks.loadDemoData) hooks.loadDemoData(); stepIdx = 1; renderStep(); }
            } : null
          },
          {
            tab: 'data', target: hasData ? '#studentManagerBar' : '#data',
            title: tr('2. إدارة تسجيلات الطلاب والمستويات', '2. Manage Student Registrations & Levels'),
            body: tr('من هذا الشريط يمكنك تعديل مواد أي طالب، إضافة طالب محوّل متأخر، حذف طالب، تعيين أو حذف المستويات ديناميكيًا (مع Undo/Redo وحفظ وإلغاء)، أو استعادة الملف الأصلي بضغطة واحدة.', 'Edit any student’s courses, add late transfers, delete students, assign/delete dynamic levels (with Undo/Redo), or restore the original file.'),
            tryTip: tr('💡 يمكنك لاحقًا فتح جولة «👥 البيانات وإدارة الطلاب» من زر «📚 الجولات» لشرح كل زر داخلها.', '💡 Open the dedicated Student & Levels tour anytime from All Tours.')
          },
          {
            tab: 'data', target: hasData ? '#courseSettings' : '#data', scrollTop: true,
            title: tr('3. إعدادات المواد (الامتحان التحريري والصعوبة)', '3. Course Settings (Written Exam & Difficulty)'),
            body: tr('كل المواد تبدأ افتراضيًا كامتحانات تحريرية — أزل علامة الصح من أي مادة غير تحريرية، واضبط صعوبة كل مادة (سهل=1 يوم، متوسط=2، صعب=3) أو حدّد لها أيام مذاكرة مخصصة.', 'All courses start as written exams — uncheck non-written ones, set difficulties (Easy=1d, Med=2d, Hard=3d), or assign custom study-day targets.')
          },
          {
            tab: 'conflicts', target: '#conflictReport', scrollTop: true,
            title: tr('4. التعارضات والقيود الإدارية', '4. Automatic Conflicts & Admin Rules'),
            body: tr('يستنتج النظام جميع التعارضات تلقائيًا (اضغط على أي رقم طلاب لعرض الأكواد المشتركة). كما يمكنك فتح القوائم المطوية بالأسفل للتعارضات اليدوية ومجموعات نفس اليوم وتثبيت تاريخ مادة.', 'Conflicts are derived automatically (click any shared student count to inspect IDs). Expand the accordions below for manual overrides, Same-Day Groups, or pinned dates.')
          },
          {
            tab: 'calendar', target: '#calBrushBar', scrollTop: true,
            title: tr('5. التقويم التفاعلي والإجازات والأيام الإضافية', '5. Live Interactive Calendar & Holidays'),
            body: tr('اختر «فترة ثابتة» (الافتراضي) أو «نهاية تلقائية» (فيظهر لك خيار «أيام إضافية للراحة» هنا في التقويم مباشرة)، ثم اختر نوع الإجازة من هذا الشريط واضغط أو اسحب على الأيام مباشرة.', 'Choose Fixed Date Range (default) or Auto End Date (which shows Extra Rest Days right here), pick Study vs. Non-Study holiday, then click or drag directly on days.'),
            tryTip: tr('💡 جرّب الآن: اضغط على أي يوم أخضر أسفل الشريط لتحويله لإجازة، واضغط مجددًا لإلغائها.', '💡 Try now: click any green day below to toggle a holiday.')
          },
          {
            tab: 'generate', target: '#genQuickCard', scrollTop: true,
            title: tr('6. تشغيل المحرك الذكي لتوليد الجدول', '6. Run the Hybrid Optimization Engine'),
            body: tr('اضبط مهلة البحث (أو فعّل البحث المفتوح) واضغط «▶ بدء البحث عن الجدول». ويمكنك أيضًا تحسين جدول موجود مسبقًا عبر «📂 تحسين فوق جدول سابق». وإن كانت الفترة ضيقة، يظهر «المستشار الذكي» بخيارات جاهزة بضغطة واحدة.', 'Set your search time (or Unlimited Search) and click Start Search, or refine an existing file via Warm-Start. Tight windows trigger one-click Smart Guided Recovery.'),
            action: (hasData && !hasSol) ? {
              label: tr('⚡ تشغيل بحث تجريبي سريع الآن (3 ثوانٍ)', '⚡ Run Quick 3-Second Demo Search Now'),
              style: 'background:#0369a1;color:#fff;',
              run: function () { if (hooks && hooks.runQuickDemoSearch) hooks.runQuickDemoSearch(function () { if (activeTourId === 'full') { stepIdx = 6; renderStep(); } }); }
            } : null
          },
          {
            tab: 'generate', target: hasSol ? '#genBreakdownAcc' : '#generateResult', scrollTop: true,
            title: tr('7. التقييم الذكي، دليل الضرر، وتفصيل المواد', '7. Smart Metrics, Damage Manual & Course Breakdown'),
            body: tr('اضغط على شارات التتاليات داخل البطاقات لعرض الطلاب مرتبين بالضغط، وافتح «📐 دليل حساب نقاط الضرر» لفهم المعادلات، واضغط على «📊 تفصيل التتاليات ونقص المذاكرة حسب المادة» لترتيب أكثر المواد إجهادًا.', 'Click Consecutive pills to inspect pressured students, open Damage Manual (📐), and expand Course Breakdown (📊) to see which courses drive pressure.')
          },
          {
            tab: 'generate', target: hasSol ? '#genScheduleTable' : '#generateResult', scrollTop: true,
            title: tr('8. البحث السريع والتعديل بالسحب والإفلات', '8. Quick Find & Live Drag-and-Drop Editing'),
            body: tr('اضغط «🔍 بحث عن مادة» (أو /) للوصول لأي مادة، ثم اضغط على أي مادة لتلوين الأيام الآمنة بالأخضر والمتعارضة بالأحمر، واسحبها لأي يوم أو فترة (أو اسحب يومًا كاملًا لتبديل يومين!) مع Undo/Redo وشريط «أثر التعديل».', 'Use "🔍 Find Course" (or /), click any course pill to highlight safe vs. conflicting days, and drag courses or full days with instant Undo/Redo and Edit Impact.')
          },
          {
            tab: 'evaluate', target: '#evalUploadGrid', scrollTop: true,
            title: tr('9. بوابة التقييم والمقارنة والجدول اليدوي', '9. Evaluate, Compare & Build Manual Schedules'),
            body: tr('في تبويب «تقييم ومقارنة الجداول» يمكنك رفع أي جدول جاهز (Excel/CSV) لتقييمه، أو الضغط على «➕ إنشاء جدول يدوي من الصفر» لبناء جدول بنفسك، ومقارنة عدة بدائل رقميًا وبصريًا جنبًا إلى جنب.', 'Upload any existing Excel/CSV timetable to evaluate it, click "➕ Create Manual Schedule from Scratch" to build one yourself, and compare options side-by-side.')
          },
          {
            tab: hasSol ? 'generate' : 'evaluate', target: hasSol ? '#genActionBar' : '#evaluate', scrollTop: true,
            title: tr('10. التصدير الرسمي (Excel / PDF) وبوابة الطلاب', '10. Official Export (Excel / PDF) & Student Portal'),
            body: tr('صدّر الجدول كـ Excel (.xlsx) أو CSV أو طباعته PDF، أو اضغط «🎓 رابط بوابة الطلاب» لإنشاء رابط مختصر وآمن للدفعة (مع إمكانية تحديث نفس الرابط لاحقًا دون تغييره).', 'Export as Excel (.xlsx), CSV, or Print/PDF, or click "🎓 Student Portal Link" to publish a short privacy-first link (updatable in-place anytime).'),
            action: isDemo ? {
              label: tr('🗑️ إنهاء الجولة ومسح البيانات التجريبية', '🗑️ Finish & Clear Demo Data'),
              style: 'background:#dc2626;color:#fff;',
              run: function () { close(); if (hooks && hooks.clearDemoData) hooks.clearDemoData(); }
            } : null
          }
        ]
      },

      student_mgr: {
        id: 'student_mgr', icon: '👥',
        title: tr('البيانات وإدارة الطلاب والمستويات', 'Data, Students & Dynamic Levels'),
        shortDesc: tr('تعديل مواد طالب، إضافة/حذف طالب، القوائم الديناميكية، حذف مستوى، واستعادة الملف الأصلي.', 'Staged edits, late transfers, dynamic levels, delete level & restore original file.'),
        badge: tr('6 خطوات', '6 steps'),
        needsData: true,
        steps: [
          {
            tab: 'data', onEnter: function () { ensureStudentModalOpen('regs'); }, target: '#smRegSearch',
            title: tr('1. البحث عن طالب وتعديل مواده بأمان', '1. Search Any Student & Stage Course Edits'),
            body: tr('اكتب كود الطالب أو جزءًا من اسمه هنا ثم اضغط «تعديل». يمكنك حذف أو إضافة أي مادة له داخل مسودة مؤقتة لا تؤثر على الجدول إلا بعد الضغط على حفظ.', 'Type a Student ID or name here and click Edit. All changes stay staged on a draft until you click Save.'),
            tryTip: tr('💡 جرّب الآن: اكتب 2026 في خانة البحث المظلّلة واختر أي طالب لتجربة تعديل مواده.', '💡 Try now: type 2026 in the highlighted search box and pick a student.')
          },
          {
            tab: 'data', onEnter: function () { ensureStudentModalOpen('regs'); openAcc('smAddStudentAcc', true); }, target: '#smAddStudentAcc',
            title: tr('2. إضافة طالب جديد (تحويل متأخر)', '2. Add New Student (Late Transfer)'),
            body: tr('أدخل كود الطالب واسمه واختر مستواه من القائمة المنسدلة الديناميكية (أو أضف مستوى مخصصًا). يمنع النظام تلقائيًا تكرار كود طالب مسجل بالفعل حتى لا تتلف بياناته بالخطأ.', 'Enter Student ID, optional name, and pick their level from the dynamic dropdown. Duplicate IDs are blocked automatically.')
          },
          {
            tab: 'data', onEnter: function () { ensureStudentModalOpen('regs'); openAcc('smAddStudentAcc', false); }, target: '.sm-lvl-actions-bar',
            title: tr('3. شريط التراجع (Undo/Redo) وحفظ التعديلات', '3. Undo / Redo & Staged Save / Cancel'),
            body: tr('كل تعديل (إضافة/حذف مادة أو طالب) يُسجل في شريط Undo/Redo. عند الضغط على «💾 حفظ التعديلات» يُعيد النظام حساب التعارضات ويفحص صلاحية كل جدول مفتوح فورًا.', 'Every edit is tracked in Undo/Redo. Clicking Save rebuilds conflicts and audits all open schedules for validity.')
          },
          {
            tab: 'data', onEnter: function () { ensureStudentModalOpen('levels'); }, target: '.sm-filter-bar',
            title: tr('4. تعيين المستويات الديناميكي والفلاتر الذكية', '4. Dynamic Levels & Smart Bulk Filters'),
            body: tr('ابحث بالكود أو صفِّ حسب مادة معينة أو «بدون مستوى فقط»، ثم حدّد الطلاب الظاهرين وعيّن لهم المستوى جماعيًا — أو غيّر مستوى أي طالب مباشرة من القائمة المنسدلة (تتكيف مع 4 إلى 7+ سنوات + «➕ إضافة مستوى جديد...»).', 'Filter by ID, course, or missing-level-only for bulk assignment, or change individual levels via the dynamic dropdown.')
          },
          {
            tab: 'data', onEnter: function () { ensureStudentModalOpen('levels'); }, target: '.sm-del-lvl-bar',
            title: tr('5. حذف مستوى بالكامل (مع إمكانية التراجع)', '5. Delete an Entire Level (Undoable)'),
            body: tr('لإلغاء مستوى معين أو تنظيف مستوى أُضيف بالخطأ، اختره هنا واضغط «حذف المستوى» ليرجع كل طلابه إلى «بدون مستوى» داخل المسودة — ويمكنك التراجع بـ Undo قبل الحفظ.', 'Pick any level here to delete it and unassign its students inside the draft—fully reversible with Undo.')
          },
          {
            tab: 'data', onEnter: function () { ensureStudentModalOpen('levels'); }, target: '#smExportXlsxBtn',
            title: tr('6. التصدير المحمي واستعادة الملف الأصلي', '6. Protected Export & Restore Original File'),
            body: tr('زر «📊 تصدير شيت التسجيلات المعدّل» يحميك من تصدير بيانات قديمة إذا كانت لديك تعديلات غير محفوظة (حفظ / تجاهل / البقاء). وبجانبه «🔄 استعادة الملف الأصلي» لإرجاع كل شيء كما كان عند الرفع.', 'Export guards against unsaved drafts (Save / Discard / Stay), and Restore Original File reverts all edits back to the original uploaded sheet.')
          }
        ]
      },

      conflicts: {
        id: 'conflicts', icon: '⚖️',
        title: tr('التعارضات والقيود الإدارية', 'Conflicts, Overrides & Date Constraints'),
        shortDesc: tr('عرض الطلاب المشتركين، التعارضات اليدوية، مجموعات نفس اليوم، وتثبيت تاريخ مادة.', 'Shared students, manual overrides, Same-Day Groups & pinned dates.'),
        badge: tr('5 خطوات', '5 steps'),
        needsData: false,
        steps: [
          {
            tab: 'conflicts', onEnter: function () { openAcc('accOverrides', false); openAcc('accTitanium', false); openAcc('accDateConstraints', false); }, target: '#conflictReport', scrollTop: true,
            title: tr('1. تقرير التعارضات والطلاب المشتركون', '1. Conflict Report & Clickable Shared Counts'),
            body: tr('يعرض الجدول كل مادتين بينهما طلاب مشتركون (لا يمكن وضعهما في نفس الفترة). اضغط على أي رقم في عمود «الطلاب المشتركون» لفتح قائمة الأكواد المشتركة فورًا.', 'Lists every pair of written courses sharing students. Click any student count to inspect exact overlapping IDs.'),
            tryTip: tr('💡 جرّب الآن: اضغط على أي رقم أزرق داخل الجدول المظلّل لمعاينة الطلاب المشتركين.', '💡 Try now: click any blue student count in the table.')
          },
          {
            tab: 'conflicts', onEnter: function () { openAcc('accOverrides', true); openAcc('accTitanium', false); openAcc('accDateConstraints', false); }, target: '#accOverrides', scrollTop: true,
            title: tr('2. تعديلات يدوية على التعارضات', '2. Manual Conflict Overrides'),
            body: tr('لمنع مادتين من النزول في نفس اليوم (مثل نفس أستاذ المادة أو القاعة)، اخترهما واضغط «إضافة تعارض يدوي». ويمكنك أيضًا إزالة تعارض مستنتج عند الضرورة.', 'Force two courses onto different days (e.g., same professor), or override an inferred conflict when administratively approved.')
          },
          {
            tab: 'conflicts', onEnter: function () { openAcc('accOverrides', false); openAcc('accTitanium', true); openAcc('accDateConstraints', false); }, target: '#accTitanium', scrollTop: true,
            title: tr('3. مجموعات نفس اليوم (Same-Day Groups)', '3. Same-Day Groups (Titanium Links)'),
            body: tr('إذا كانت هناك مادتان أو أكثر (بلا تعارض بينها) يجب امتحانهما في نفس اليوم تمامًا، ابحث عنها وحدّدها هنا وأنشئ «مجموعة نفس اليوم».', 'Bind two or more non-conflicting courses so the solver always schedules them on the exact same date.')
          },
          {
            tab: 'conflicts', onEnter: function () { openAcc('accOverrides', false); openAcc('accTitanium', false); openAcc('accDateConstraints', true); }, target: '#accDateConstraints', scrollTop: true,
            title: tr('4. تثبيت يوم محدد أو نطاق أيام لمادة', '4. Pin a Course to a Date or Date Range'),
            body: tr('اختر أي مادة وحدّد «تثبيت في يوم محدد» (مثل امتحان موحّد) أو «نطاق أيام (من — إلى)» لإلزام المحرك بوضعها في الأسبوع الأول أو الثاني مثلًا.', 'Pin a course to one exact date or constrain it within a date window (e.g., first week only).')
          },
          {
            tab: 'conflicts', onEnter: function () { openAcc('accDateConstraints', false); }, target: '#rebuildConflicts',
            title: tr('5. التحقق من القيود وإعادة بناء التعارضات', '5. Validate Rules & Rebuild Conflicts'),
            body: tr('بعد إضافة قيودك، اضغط هذا الزر لتحديث المصفوفة والتأكد من عدم وجود أي تناقض بين «مجموعات نفس اليوم» والتعارضات قبل الانتقال للتقويم.', 'Click this button after editing rules to rebuild the conflict graph and verify there are no contradictions.')
          }
        ]
      },

      calendar: {
        id: 'calendar', icon: '📅',
        title: tr('التقويم التفاعلي والإجازات', 'Interactive Calendar & Holidays'),
        shortDesc: tr('الفترة الثابتة مقابل التلقائية، أيام الراحة الإضافية، والضغط/السحب للإجازات.', 'Fixed vs. Auto range, Extra Rest Days, and direct holiday clicks/drags.'),
        badge: tr('4 خطوات', '4 steps'),
        needsData: false,
        steps: [
          {
            tab: 'calendar', target: '#calModeToggle', scrollTop: true,
            title: tr('1. فترة ثابتة مقابل نهاية تلقائية', '1. Fixed Date Range vs. Auto End Date'),
            body: tr('«فترة ثابتة» (الافتراضي) تلتزم بتاريخ بداية ونهاية محددين من الكلية. أما «نهاية تلقائية» فيبحث فيها المحرك عن أقصر فترة ممكنة ويُظهر لك هنا مباشرة خيار «أيام إضافية للراحة».', 'Fixed Date Range (default) sticks strictly to your start/end dates. Auto End Date finds the shortest feasible span and reveals Extra Rest Days right below.')
          },
          {
            tab: 'calendar', target: '#calDatesGrid',
            title: tr('2. التواريخ والأيام الإضافية والإجازات الأسبوعية', '2. Dates, Extra Rest Days & Weekly Off Days'),
            body: tr('غيّر تاريخ البداية أو النهاية (أو الأيام الإضافية في الوضع التلقائي) وعلّم على الإجازات الأسبوعية أدناه، وسيتحدث التقويم البصري لحظيًا دون أي زر تحديث.', 'Adjust start/end dates (or Extra Rest Days in Auto mode) and weekly off days — the visual calendar updates live automatically.')
          },
          {
            tab: 'calendar', target: '#calBrushBar',
            title: tr('3. الفرق بين «إجازة مذاكرة» و«إجازة لا تُحسب مذاكرة»', '3. Study Holiday vs. Non-Study Holiday (Eid)'),
            body: tr('«إجازة عادية» يوم بلا امتحانات لكن الطالب يذاكر فيه (يُحسب ضمن فجوة المذاكرة). أما «إجازة لا تُحسب مذاكرة» (مثل العيد) فلا يمتحن فيها ولا تُعدّ ضمن أيام مذاكرته!', 'Regular Holiday = no exams, counts as a study day. Non-Study Holiday (e.g., Eid) = no exams AND excluded from study gaps!'),
            tryTip: tr('💡 اختر النوع المطلوب من هذين الزرين قبل الضغط على الأيام (يعمل بسلاسة على الموبايل واللاب).', '💡 Pick the holiday type here before tapping days (works on mobile & desktop).')
          },
          {
            tab: 'calendar', target: '#calendarResult', scrollTop: true,
            title: tr('4. الضغط والسحب المباشر على أيام التقويم', '4. Click & Drag Directly on Calendar Days'),
            body: tr('اضغط على أي يوم أخضر لتحويله إلى إجازة، أو اسحب بالماوس عبر عدة أيام لتحديد عطلة كاملة بضغطة واحدة! واضغط مجددًا لإرجاعه يوم امتحان متاح.', 'Click any green day to mark a holiday, or drag across multiple days for a holiday span. Click an existing holiday to clear it.'),
            tryTip: tr('💡 جرّب الآن: اضغط على أي يوم في التقويم المظلّل وراقب تحديث عدد الأيام المتاحة تلقائيًا.', '💡 Try now: click a day and watch Eligible Exam Days update live.')
          }
        ]
      },

      engine: {
        id: 'engine', icon: '⚙️',
        title: tr('المحرك والإعدادات المتقدمة', 'Engine, Two-Period & Advanced Settings'),
        shortDesc: tr('كيف تفعّل الوضع المتقدم، البحث المفتوح، تحسين جدول سابق، الفترتين، والأولويات الخاصة.', 'Learn how to toggle Advanced Mode, Unlimited Search, Warm-Start, 2-Period & Priorities.'),
        badge: tr('7 خطوات', '7 steps'),
        needsData: false,
        steps: [
          {
            tab: 'generate', target: '#modeToggleBtn', scrollTop: true,
            title: tr('1. كيف تفتح الوضع المتقدم (متى ما احتجته)', '1. How to Toggle Advanced Mode (Whenever You Need It)'),
            body: advOn
              ? tr('أنت حاليًا داخل «الوضع المتقدم» بالفعل (ولن يغيّر الدليل وضعك تلقائيًا). من هذا الزر في الأعلى يمكنك التبديل بحرية بين «الوضع المبسّط» اليومي و«الوضع المتقدم» في أي وقت.', 'You are already in Advanced Mode (this tour will never force-change your mode). Use this top button anytime to switch between Simple and Advanced modes.')
              : tr('للحفاظ على بساطة الواجهة اليومية، تُخفى الإعدادات المتقدمة (الفترتين، الأولويات، وخيارات المحرك) في الوضع المبسّط. اضغط على الزر المظلّل بالأعلى «⚙️ وضع متقدم» (أو الزر أدناه) لإظهارها الآن، ويمكنك العودة للمبسّط منه وقتما تشاء.', 'Advanced controls (Two-Period, Priorities, Engine options) stay tucked away in Simple Mode. Click the highlighted "⚙️ Advanced Mode" button above (or below) to reveal them anytime.'),
            tryTip: advOn
              ? tr('✓ كل الإعدادات المتقدمة ظاهرة أمامك الآن — اضغط «التالي →» لاستعراضها خطوة بخطوة.', '✓ All advanced sections are visible — click Next to explore them.')
              : tr('💡 جرّب الآن: اضغط على «⚙️ وضع متقدم» بالأعلى (أو الزر أدناه) ثم اضغط «التالي →».', '💡 Try now: click "⚙️ Advanced Mode" above (or below), then click Next.'),
            action: advOn ? null : enableAdvButtonAction()
          },
          {
            tab: 'generate', target: '#genQuickCard', scrollTop: true,
            title: tr('2. بطاقة التشغيل السريع، البحث المفتوح، والسعة اليومية', '2. Quick-Run Card, Unlimited Search & Daily Capacity'),
            body: tr('حدّد مهلة البحث بالثواني أو فعّل «بحث مفتوح» (مع خيار الإيقاف التلقائي عند التشبّع)، وفي الوضع المتقدم يظهر هنا «أقصى عدد طلاب في اليوم/الفترة» حسب سعة قاعاتك. وعند الانتهاء يصلك تنبيه صوتي وإشعار داخل الصفحة.', 'Set a time limit or Unlimited Search (with Plateau Auto-Stop), and in Advanced Mode set daily/period hall capacity. Audio chime & toast alert fire when finished.')
          },
          {
            tab: 'generate', target: '#quickWarmStartBtn',
            title: tr('3. تحسين فوق جدول سابق (Warm-Start)', '3. Optimize an Existing Schedule (Warm-Start)'),
            body: tr('لو لديك جدول مقترح مسبقًا (Excel/CSV) وتريد من المحرك تقليل ضرره وتتالياته بدل البدء من الصفر، اضغط هذا الزر لرفعه كنقطة انطلاق للمحرك.', 'Have an existing draft timetable (Excel/CSV)? Click here to seed the solver and optimize from it instead of starting from scratch.')
          },
          {
            tab: 'generate',
            onEnter: function () { if (isAdvancedActive()) { openAcc('accPolicies', true); openAcc('studentPriorityBox', false); openAcc('accEngine', false); } },
            target: advOn ? '#accPolicies' : '#modeToggleBtn', scrollTop: true,
            title: tr('4. سياسات الجدول (منع 3 أيام متتالية والعدالة)', '4. Schedule Policies (3+ Consecutive Ban & Fairness)'),
            body: advOn
              ? tr('اضبط التعامل مع 3 أيام امتحانات متتالية (الافتراضي: منع صارم = 0 طلاب)، وسياسة العدالة لتقليل تكرار التتاليات للطالب الواحد (عادية +40 أو تصاعدية +100/+300).', 'Configure the Strict 3-Consecutive-Days ban (default 0 students) and Fairness policy (Standard +40 vs. Progressive +100/+300).')
              : tr('هذا القسم يظهر داخل «الوضع المتقدم» لضبط منع 3 أيام متتالية وسياسة العدالة (+40 عادية أو +100/+300 تصاعدية). فعّل الوضع المتقدم بالأعلى (أو من الزر أدناه) لمشاهدته أمامك.', 'This section lives in Advanced Mode to configure the 3-Consecutive-Day ban and Fairness policy. Toggle Advanced Mode above (or below) to inspect it live.'),
            action: advOn ? null : enableAdvButtonAction()
          },
          {
            tab: 'generate',
            onEnter: function () {
              if (isAdvancedActive()) {
                openAcc('accPolicies', true);
                var tpWrap = $('twoPeriodSubWrap');
                if (tpWrap && tpWrap.classList.contains('hidden')) { tpWrap.classList.remove('hidden'); previewedTwoPeriodSub = true; }
              }
            },
            target: advOn ? '#twoPeriodSection' : '#modeToggleBtn',
            title: tr('5. نظام الفترتين في اليوم (4 سقوف و4 سياسات)', '5. Two-Period Mode (4 Caps & 4 Steering Policies)'),
            body: advOn
              ? tr('عند تفعيل الفترتين تختار سقف الجمع (من «سهل+سهل فقط» حتى «مفتوح صعب+صعب» بسُلّم تفضيل صارم)، وسياسة توجيه المحرك (طوارئ / متوازن / مرن / واقعي مطابق للضرر الظاهر). وفي الوضع المبسّط يقترح «المستشار الذكي» أنسب سقف تلقائيًا عند ضيق الفترة.', 'Pick a same-day difficulty cap (Easy+Easy up to Open Hard+Hard on a strict ladder) and steering policy (Emergency, Balanced, Flexible, or exact Realistic).')
              : tr('خيارات نظام الفترتين (4 سقوف صعوبة + 4 سياسات توجيه) تظهر داخل «الوضع المتقدم». فعّله من الزر أدناه لمعاينتها مباشرة (أو اعتمد على «المستشار الذكي» في الوضع المبسّط عند ضيق الفترة).', 'Two-Period options (4 difficulty caps + 4 steering policies) appear in Advanced Mode. Click below to preview them live.'),
            tryTip: advOn ? tr('💡 القائمتان معروضتان الآن للمعاينة فقط دون تفعيل الفترتين فعليًا.', '💡 Previewing the two sub-dropdowns without enabling Two-Period mode.') : null,
            action: advOn ? null : enableAdvButtonAction()
          },
          {
            tab: 'generate',
            onEnter: function () { if (isAdvancedActive()) { openAcc('accPolicies', false); openAcc('studentPriorityBox', true); openAcc('accEngine', false); } },
            target: advOn ? '#studentPriorityBox' : '#modeToggleBtn', scrollTop: true,
            title: tr('6. أولوية الخريجين وطلاب الظروف الخاصة (بخصوصية تامة)', '6. Private Graduating & Special-Needs Priorities'),
            body: advOn
              ? tr('أعطِ أولوية (من 1× حتى 100×) لفرقة كاملة أو لطلاب ذوي ظروف خاصة. هذه الأوزان توجّه المحرك داخليًا فقط ولا تظهر أبدًا في الجداول المطبوعة أو بوابة الطلاب، ومعك زر «🙈 إخفاء الأسماء هنا».', 'Assign 1×–100× weights to academic levels or individual students. Weights steer the solver internally only and never appear in exports or the Student Portal.')
              : tr('قسم «أولوية الخريجين والظروف الخاصة» (أوزان خاصة من 1× حتى 100× لا تظهر في التصدير أو بوابة الطلاب) يظهر داخل «الوضع المتقدم».', 'Private Graduating & Special-Needs Priorities (1×–100× internal weights) appear in Advanced Mode.'),
            action: advOn ? null : enableAdvButtonAction()
          },
          {
            tab: 'generate',
            onEnter: function () { if (isAdvancedActive()) { openAcc('accPolicies', false); openAcc('studentPriorityBox', false); openAcc('accEngine', true); } },
            target: advOn ? '#accEngine' : '#modeToggleBtn', scrollTop: true,
            title: tr('7. خيارات المحرك (البدائل، سرعة العمال، وبذرة Seed)', '7. Engine Options (Alternatives, Workers & Seed)'),
            body: advOn
              ? tr('اختر إنتاج بديل واحد (لتركيز كل الوقت عليه) أو 2–4 بدائل مختلفة، واضبط عدد العمال المتوازيين (تلقائي موصى به لحماية الأجهزة القديمة)، أو ثبّت بذرة العشوائية Seed.', 'Generate 1 focused schedule or 2–4 distinct alternatives, configure parallel workers (Auto recommended), or set a random Seed.')
              : tr('خيارات «عدد البدائل (1–4)» و«سرعة العمال» و«بذرة Seed» متاحة داخل «الوضع المتقدم».', 'Alternatives count (1–4), parallel workers, and random Seed options are available in Advanced Mode.'),
            action: advOn ? null : enableAdvButtonAction()
          }
        ]
      },

      editor: {
        id: 'editor', icon: '✏️',
        title: tr('التعديل التفاعلي، التصدير، وبوابة الطلاب', 'Interactive Editing, Export & Student Portal'),
        shortDesc: tr('شارات التتاليات، دليل الضرر، البحث السريع، السحب والإفلات، Excel/PDF، ورابط الطلاب.', 'Drill-downs, Damage Manual, Find (/), drag & drop, Excel/PDF & Portal links.'),
        badge: tr('6 خطوات', '6 steps'),
        needsData: true,
        steps: [
          {
            tab: 'generate', target: hasSol ? '#generateResult .metric-grid' : '#runGenerate', scrollTop: true,
            title: tr('1. بطاقات التقييم وشارات التتاليات التفاعلية', '1. Smart Metric Cards & Clickable Consecutive Pills'),
            body: hasSol
              ? tr('تعرض البطاقات نقاط الضرر، مؤشر الجودة GQI، وشارات التتاليات (0 يوم، 2+2، إلخ). اضغط على أي شارة لعرض الطلاب المتأثرين مرتبين حسب الضغط، واضغط على أي طالب لفتح جدوله الشخصي بالكامل.', 'Inspect Penalty Score, GQI, and clickable Consecutive pills. Click any pill to view affected students sorted by pressure.')
              : tr('لرؤية كل أدوات التقييم والتحرير والتصدير عمليًا أمامك، اضغط الزر أدناه لتوليد جدول تجريبي سريع في 3 ثوانٍ.', 'Click below to generate a quick 3-second demo schedule to see every tool live.'),
            action: (!hasSol && hasData) ? {
              label: tr('⚡ توليد جدول تجريبي الآن (3 ثوانٍ)', '⚡ Generate Quick Demo Schedule (3s)'),
              style: 'background:#0369a1;color:#fff;',
              run: function () { if (hooks && hooks.runQuickDemoSearch) hooks.runQuickDemoSearch(function () { if (activeTourId === 'editor') renderStep(); }); }
            } : null
          },
          {
            tab: 'generate', target: hasSol ? '#genBreakdownAcc' : '#generateResult', scrollTop: true,
            title: tr('2. دليل حساب نقاط الضرر وتفصيل المواد', '2. Damage Manual & Course Breakdown'),
            body: tr('فوق هذا الشريط يوجد زر «📐 دليل حساب نقاط الضرر» لشرح المعادلات ببساطة. واضغط على «📊 تفصيل التتاليات ونقص المذاكرة حسب المادة» لترتيب أكثر المواد تسببًا في الضغط والقفز لأي مادة بضغطة واحدة.', 'Click Damage Manual (📐) above for plain-language formulas, and expand Course Breakdown (📊) to see which courses drive pressure.')
          },
          {
            tab: 'generate', target: hasSol ? '#genTblSearchWrap' : '#generateResult',
            title: tr('3. البحث السريع عن مادة (زر 🔍 أو اختصار /)', '3. Quick Find Course (🔍 Button or / Shortcut)'),
            body: tr('اضغط «🔍 بحث عن مادة» (أو مفتاح / على الكيبورد) واكتب اسم المادة أو كودها لتقفز الصفحة إليها وتُميّزها فورًا مع إظهار أيامها الآمنة والمتعارضة. ولإغلاق البحث اضغط في أي مكان فاضي.', 'Click "🔍 Find Course" (or press /) to jump to and highlight any course with its safe vs. conflicting days.')
          },
          {
            tab: 'generate', target: hasSol ? '#genScheduleTable' : '#generateResult', scrollTop: true,
            title: tr('4. السحب والإفلات، تبديل الأيام، و«أثر التعديل»', '4. Drag & Drop, Swap Days, Undo/Redo & Edit Impact'),
            body: tr('اضغط على أي مادة لتلوين الأيام المتعارضة بالأحمر والأيام الآمنة بالأخضر، ثم اسحبها لأي يوم أو فترة (أو اسحب يومًا كاملًا لتبديل يومين!). يظهر فورًا شريط «أثر التعديل» بالتبديل بين «آخر خطوة» و«محصلة التعديلات» مع Undo/Redo كامل.', 'Click any course pill to color-code safe vs. conflicting days, drag courses or full days, and monitor instant Undo/Redo & Edit Impact.')
          },
          {
            tab: 'generate', target: hasSol ? '#exportGenXlsx' : '#generateResult',
            title: tr('5. التصدير الرسمي (Excel / CSV / طباعة PDF)', '5. Official Exports (Excel, CSV & Print / PDF)'),
            body: tr('صدّر الجدول كملف Excel (.xlsx) منسّق بالعربية/الإنجليزية، أو CSV، أو اضغط «🖨️ طباعة / PDF» لطباعة جدول رسمي جاهز للاعتماد. ويمكنك تعديل اسم الجدول بأيقونة ✏️ ليظهر بالاسم الجديد في كل تصدير.', 'Export a formatted Excel (.xlsx) file, CSV, or Print/PDF. Rename any schedule with ✏️ so your custom title carries into all exports.')
          },
          {
            tab: 'generate', target: hasSol ? '#genPortalShareBtn' : '#generateResult',
            title: tr('6. بوابة الطلاب وتحديث نفس الرابط دون تغييره', '6. Private Student Portal & In-Place Link Updates'),
            body: tr('اضغط «🎓 رابط بوابة الطلاب» لإنشاء رابط مختصر وآمن للدفعة (بالأكواد فقط بدون أسماء أو نقاط ضرر) مع إمكانية تعديل العنوان. وإذا عدّلت الجدول لاحقًا اختر «🔄 تحديث نفس الرابط» ليتحدّث عند الطلاب فورًا بنفس اللينك!', 'Click "🎓 Student Portal Link" to publish a short, privacy-first link (student IDs only, editable title). Update it in-place anytime with "🔄 Update Same Link"!')
          }
        ]
      },

      compare: {
        id: 'compare', icon: '📊',
        title: tr('المقارنة وبناء الجدول اليدوي', 'Evaluate, Compare & Manual Schedule'),
        shortDesc: tr('رفع جدول جاهز وتقييمه، إنشاء جدول يدوي من الصفر، المقارنة (Pareto)، والتصدير.', 'Upload existing files, build manual schedules from scratch, compare & export.'),
        badge: tr('5 خطوات', '5 steps'),
        needsData: false,
        steps: [
          {
            tab: 'evaluate', target: '#evalUploadGrid', scrollTop: true,
            title: tr('1. رفع وتقييم أي جدول جاهز (Excel / CSV)', '1. Upload & Evaluate Any Existing Schedule'),
            body: tr('أعطِ الجدول اسمًا مميزًا هنا وارفع ملفه (Excel صادر من المنصة أو CSV به عمودا المادة والتاريخ)، ثم اضغط «تقييم وإضافة للمقارنة» ليحلّله النظام بالكامل (تعارضات، نقاط ضرر، GQI، وتتالي كل طالب).', 'Name your timetable, upload an Excel or CSV file, and click Evaluate & Add to Compare for full conflict, penalty, GQI, and student analytics.')
          },
          {
            tab: 'evaluate',
            onEnter: function () { var mb = $('manualScheduleBox'); if (mb && mb.classList.contains('hidden')) { mb.classList.remove('hidden'); previewedManualBox = true; } },
            target: '#manualScheduleBox',
            title: tr('2. إنشاء جدول يدوي من الصفر وتقييمه لحظيًا', '2. Create a Manual Schedule from Scratch'),
            body: tr('اضغط «➕ إنشاء جدول يدوي من الصفر» ليفتح هذا الصندوق: حدد تاريخ البداية والنهاية المبدئيين، ثم اضغط «إنشاء» فتظهر المواد غير المجدولة — اضغط على أي مادة لتتلوّن الأيام الآمنة بالأخضر واسحبها مباشرة، مع إمكانية إضافة أو حذف أيام (×).', 'Click "➕ Create Manual Schedule from Scratch" to open this setup box: pick dates, click Create, then click any unscheduled course to see green safe days and drag courses directly!')
          },
          {
            tab: 'evaluate', target: '#createManualScheduleBtn',
            title: tr('3. المقارنة الرقمية العادلة (Pareto) وإعادة التسمية', '3. Fair Side-by-Side Comparison & Pareto Badges'),
            body: tr('كل جدول ترفعه أو تبنيه يدويًا أو ترسله من تبويب «الإنشاء» يظهر في جدول مقارنة موحّد بنفس المقياس مع تمييز أفضل البدائل بشارة Pareto، وإمكانية تعديل اسم أي جدول (✏️) أو تحديث تقييم كل الجداول بعد أي تغيير.', 'Every uploaded, manual, or generated schedule appears in one fair comparison table with Pareto badges, inline renaming (✏️), and one-click Refresh.')
          },
          {
            tab: 'evaluate', target: '#evaluate', scrollTop: true,
            title: tr('4. المقارنة البصرية والمحرر التفاعلي داخل المقارنة', '4. Visual Day-by-Day Compare & Full Interactive Editor'),
            body: tr('اضغط على أي جدول في قائمة المقارنة لفتح تقريره الكامل بالأسفل: بطاقات التقييم، تفصيل المواد، البحث السريع، والسحب والإفلات المباشر لتعديله وملاحظة تحسّنه لحظيًا في جدول المقارنة بالأعلى.', 'Click any row in the comparison table to open its full report below: metric cards, Course Breakdown, Find Course, and live drag-and-drop editing.')
          },
          {
            tab: 'evaluate', target: '#evaluate', scrollTop: true,
            title: tr('5. التصدير الرسمي وبوابة الطلاب من صفحة المقارنة', '5. Export (Excel / PDF) & Student Portal from Compare'),
            body: tr('من شريط أدوات أي جدول مفتوح في صفحة المقارنة (سواء كان مرفوعًا أو يدويًا أو من المحرك)، يمكنك تصديره كـ Excel (.xlsx) أو CSV، طباعته كـ PDF رسمي، أو إنشاء/تحديث «🎓 رابط بوابة الطلاب» مباشرة!', 'From any opened schedule’s toolbar in Compare (uploaded, manual, or generated), export Excel (.xlsx), CSV, Print/PDF, or publish/update its Student Portal link!')
          }
        ]
      }
    };
  }

  function openHub() {
    cleanupTourSideEffects();
    activeTourId = null;
    if ($('tutOverlay')) $('tutOverlay').classList.add('hidden');
    var modal = $('tutHubModal'), body = $('tutHubBody'), title = $('tutHubTitle');
    if (!modal || !body) return;
    if (title) title.textContent = tr('🎓 دليل الاستخدام والجولات التفاعلية', '🎓 Interactive Tutorial Center');
    if ($('closeTutHubModal')) $('closeTutHubModal').textContent = tr('إغلاق ×', 'Close ×');

    var catalog = getTourCatalog();
    var hasData = !!(hooks && hooks.hasRegistrations && hooks.hasRegistrations());
    var isDemo = !!(hooks && hooks.isDemoMode && hooks.isDemoMode());
    var curTab = getCurrentTabId();
    var tabToTourMap = { data: 'student_mgr', conflicts: 'conflicts', calendar: 'calendar', generate: 'engine', evaluate: 'compare' };
    var currentTourId = tabToTourMap[curTab] || '';

    var demoBarHtml = '';
    if (!hasData && global.DemoData) {
      demoBarHtml =
        '<div class="tut-hub-demo-box">' +
          '<span>✨ ' + tr('الموقع فارغ — جرّب ببيانات تجريبية واقعية (246 طالبًا · 52 مادة بأسماء وأكواد وهمية).', 'No data loaded — try a realistic anonymized demo dataset (246 synthetic students · 52 courses).') + '</span>' +
          '<button type="button" id="tutHubLoadDemoBtn" style="background:#0f766e;color:#fff;padding:6px 12px;min-height:32px;font-size:12.5px;">' + tr('✨ تحميل البيانات التجريبية', '✨ Load Demo Data') + '</button>' +
        '</div>';
    } else if (isDemo) {
      demoBarHtml =
        '<div class="tut-hub-demo-box">' +
          '<span>✨ ' + tr('وضع التجربة نشط الآن على البيانات التجريبية الواقعية.', 'Demo sandbox is active.') + '</span>' +
          '<button type="button" id="tutHubClearDemoBtn" class="btn-subtle" style="padding:5px 11px;min-height:30px;font-size:12px;">' + tr('🗑️ مسح البيانات التجريبية', '🗑️ Clear Demo Data') + '</button>' +
        '</div>';
    }

    var fullT = catalog.full;
    var heroHtml =
      '<div class="tut-hub-hero">' +
        '<div style="flex:1 1 260px;">' +
          '<div style="font-weight:800;font-size:15px;margin-bottom:2px;">' + fullT.icon + ' ' + esc(fullT.title) + ' <span class="badge badge-green" style="font-size:11px;">' + esc(fullT.badge) + '</span></div>' +
          '<div class="muted" style="font-size:12.5px;">' + esc(fullT.shortDesc) + '</div>' +
        '</div>' +
        '<button type="button" data-start-tour="full" style="background:#0f766e;color:#fff;padding:8px 15px;min-height:38px;font-size:13px;">' + tr('▶ ابدأ الجولة الشاملة', '▶ Start Full Tour') + '</button>' +
      '</div>';

    var subOrder = ['student_mgr', 'conflicts', 'calendar', 'engine', 'editor', 'compare'];
    var rowsHtml = subOrder.map(function (tid) {
      var t = catalog[tid], isHere = (tid === currentTourId);
      return '<div class="tut-hub-row' + (isHere ? ' is-current-tab' : '') + '">' +
        '<div class="tut-hub-row-info">' +
          '<div class="tut-hub-row-title"><span>' + t.icon + ' ' + esc(t.title) + '</span>' +
            '<span class="muted" style="font-size:11.5px;font-weight:600;">(' + esc(t.badge) + ')</span>' +
            (isHere ? ('<span class="tut-here-pill">📍 ' + tr('أنت هنا الآن', 'Current Tab') + '</span>') : '') +
          '</div>' +
          '<div class="tut-hub-row-sub">' + esc(t.shortDesc) + '</div>' +
        '</div>' +
        '<button type="button" data-start-tour="' + t.id + '" class="tut-hub-row-btn ' + (isHere ? '' : 'btn-subtle') + '"' + (isHere ? ' style="background:#0f766e;color:#fff;"' : '') + '>' + tr('ابدأ ▸', 'Start ▸') + '</button>' +
      '</div>';
    }).join('');

    body.innerHTML = demoBarHtml + heroHtml +
      '<div style="font-weight:700;font-size:13px;color:#64748b;margin:8px 0 4px;">' + tr('أو اختر شرح قسم محدد:', 'Or jump to a specific feature:') + '</div>' +
      '<div class="tut-hub-list">' + rowsHtml + '</div>';

    if ($('tutHubLoadDemoBtn')) $('tutHubLoadDemoBtn').onclick = function () { if (hooks && hooks.loadDemoData) hooks.loadDemoData(); openHub(); };
    if ($('tutHubClearDemoBtn')) $('tutHubClearDemoBtn').onclick = function () { if (hooks && hooks.clearDemoData) hooks.clearDemoData(); openHub(); };
    body.querySelectorAll('[data-start-tour]').forEach(function (btn) {
      btn.onclick = function () { modal.classList.add('hidden'); startTour(btn.getAttribute('data-start-tour'), 0, false); };
    });
    modal.classList.remove('hidden');
  }

  function startTour(tourId, startStepIdx, autoLoadDemoIfEmpty) {
    var catalog = getTourCatalog(), tour = catalog[tourId] || catalog.full;
    var hasData = !!(hooks && hooks.hasRegistrations && hooks.hasRegistrations());
    if ((autoLoadDemoIfEmpty || tour.needsData) && !hasData && hooks && hooks.loadDemoData) {
      hooks.loadDemoData();
      if (tourId === 'full' && startStepIdx === 0) startStepIdx = 1;
    }
    cleanupTourSideEffects();
    if ($('tutHubModal')) $('tutHubModal').classList.add('hidden');
    activeTourId = tour.id;
    stepIdx = (typeof startStepIdx === 'number') ? startStepIdx : 0;
    renderStep();
  }

  function renderStep() {
    if (!activeTourId) return;
    var overlay = $('tutOverlay'); if (!overlay) return;
    var catalog = getTourCatalog(), tour = catalog[activeTourId];
    if (!tour || !tour.steps || !tour.steps.length) { close(); return; }
    if (stepIdx < 0) stepIdx = 0;
    if (stepIdx >= tour.steps.length) stepIdx = tour.steps.length - 1;
    var s = tour.steps[stepIdx];

    clearStepPreviews();
    if (tour.id !== 'student_mgr') closeStudentModalIfTourOpened();
    if (s.tab) switchTab(s.tab);
    if (typeof s.onEnter === 'function') { try { s.onEnter(); } catch (_) {} }

    $('tutStepBadge').textContent = tr('خطوة ', 'Step ') + (stepIdx + 1) + ' / ' + tour.steps.length;
    if ($('tutTourName')) $('tutTourName').textContent = tour.icon + ' ' + tour.title;
    $('tutTitle').textContent = s.title;
    $('tutBody').textContent = s.body;

    var tipEl = $('tutTryTip');
    if (tipEl) { if (s.tryTip) { tipEl.textContent = s.tryTip; tipEl.classList.remove('hidden'); } else { tipEl.textContent = ''; tipEl.classList.add('hidden'); } }

    $('tutDots').innerHTML = tour.steps.map(function (_, i) { return '<span class="tut-dot ' + (i === stepIdx ? 'active' : '') + '"></span>'; }).join('');
    $('tutPrev').textContent = tr('← السابق', '← Back');
    $('tutPrev').disabled = (stepIdx === 0);
    $('tutNext').textContent = (stepIdx === tour.steps.length - 1) ? tr('إنهاء الجولة ✓', 'Finish Tour ✓') : tr('التالي →', 'Next →');
    if ($('tutBackToHub')) $('tutBackToHub').textContent = tr('📚 الجولات', '📚 All Tours');
    $('tutClose').textContent = tr('إغلاق ×', 'Close ×');

    var actEl = $('tutActionArea');
    if (actEl) {
      if (s.action) {
        actEl.innerHTML = '<button type="button" id="tutStepActionBtn" style="' + (s.action.style || '') + '">' + s.action.label + '</button>';
        actEl.classList.remove('hidden');
        if ($('tutStepActionBtn')) $('tutStepActionBtn').onclick = s.action.run;
      } else { actEl.innerHTML = ''; actEl.classList.add('hidden'); }
    }

    overlay.classList.remove('hidden');
    setTimeout(function () { if (activeTourId) highlightSelector(s.target, !!s.scrollTop); }, 95);
  }

  function close() {
    activeTourId = null;
    cleanupTourSideEffects();
    if ($('tutOverlay')) $('tutOverlay').classList.add('hidden');
    if ($('tutHubModal')) $('tutHubModal').classList.add('hidden');
  }

  function init(appHooks) {
    hooks = appHooks || {};
    if ($('startTutorialBtn')) $('startTutorialBtn').onclick = openHub;
    if ($('closeTutHubModal') && $('tutHubModal')) {
      $('closeTutHubModal').onclick = function () { $('tutHubModal').classList.add('hidden'); };
      $('tutHubModal').onclick = function (e) { if (e.target === $('tutHubModal')) $('tutHubModal').classList.add('hidden'); };
    }
    if ($('tutClose')) $('tutClose').onclick = close;
    if ($('tutBackToHub')) $('tutBackToHub').onclick = openHub;
    if ($('tutPrev')) $('tutPrev').onclick = function () { if (stepIdx > 0) { stepIdx--; renderStep(); } };
    if ($('tutNext')) $('tutNext').onclick = function () { var c = getTourCatalog(), t = c[activeTourId]; if (t && stepIdx < t.steps.length - 1) { stepIdx++; renderStep(); } else close(); };
    // Auto-refresh active tour step if the user clicks #modeToggleBtn manually during the Engine tour!
    if ($('modeToggleBtn')) {
      $('modeToggleBtn').addEventListener('click', function () {
        if (activeTourId === 'engine') setTimeout(renderStep, 45);
      });
    }
  }

  global.InteractiveTutorial = {
    init: init, openHub: openHub,
    open: function (startIdx, autoLoadDemo) { startTour('full', startIdx || 0, !!autoLoadDemo); },
    startTour: startTour, close: close,
    refresh: function () { if (activeTourId) renderStep(); else if ($('tutHubModal') && !$('tutHubModal').classList.contains('hidden')) openHub(); },
    isOpen: function () { return !!activeTourId; }
  };
})(typeof window !== 'undefined' ? window : this);
