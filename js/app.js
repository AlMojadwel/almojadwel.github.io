(function () {
  function $(id) { return document.getElementById(id); }
  var LANG_KEY = 'scheduler3000_lang_v1';
  var currentLang = 'ar';
  try { currentLang = localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ar'; } catch (_) {}
  function isEn() { return currentLang === 'en'; }
  function tr(ar, en) { return isEn() ? en : ar; }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function showError(target, err) {
    $(target).innerHTML = '<p class="danger"></p>';
    $(target).firstChild.textContent = err.message || String(err);
  }

  var STORAGE_KEY = 'scheduler3000_course_settings_v1';
  var STORAGE_KEY_TARGETS = 'scheduler3000_difficulty_targets_v2';
  function diffLabel(d) { return isEn() ? ({ easy: 'Easy', medium: 'Medium', hard: 'Hard' }[d] || d) : ({ easy: 'سهلة', medium: 'متوسطة', hard: 'صعبة' }[d] || d); }

  var state = {
    registrations: null,
    studentNames: {},
    courses: [],
    courseCodes: {},
    examRequired: {},
    difficulties: {},
    courseTargets: {},
    mapping: {},
    importInfo: null,
    conflicts: [],
    lastConflictSummary: null,
    holidays: [], // [{ date: 'YYYY-MM-DD', countsAsStudy: true|false }]
    manualOverrides: [],
    titaniumLinks: [],
    courseDateConstraints: [],
    generatedResult: null,
    activeSolutionIdx: 0,
    difficultyTargets: { easy: 1, medium: 2, hard: 3 },
    activeJobId: null,
    pollTimer: null,
    warmStartSchedule: null,
    skipWarmStartOnce: false,
    warmStartLabel: '',
    showCourseCounts: false,
    showStudentNames: false,
    visCompareOpen: true,
    comparedSchedules: [], // [{ label, data, schedule }]
    activeCompareIdx: -1,
    activeTab: 'data',
    isGenerating: false
  };

  function loadSavedCourseSettings() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch (_) { return {}; }
  }
  function persistCourseSettings() {
    try {
      var saved = loadSavedCourseSettings();
      state.courses.forEach(function (c) {
        saved[c] = {
          examRequired: state.examRequired[c] !== false,
          difficulty: state.difficulties[c] || 'medium',
          courseTarget: (state.courseTargets[c] !== undefined && state.courseTargets[c] !== null && state.courseTargets[c] !== '') ? Number(state.courseTargets[c]) : null
        };
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch (_) {}
    if (typeof persistActiveSession === 'function') persistActiveSession();
  }

  function loadSavedTargets() {
    try {
      var t = JSON.parse(localStorage.getItem(STORAGE_KEY_TARGETS) || 'null');
      if (t && typeof t === 'object') {
        state.difficultyTargets = {
          easy: Math.max(0, Math.min(7, Number(t.easy !== undefined ? t.easy : 1))),
          medium: Math.max(0, Math.min(7, Number(t.medium !== undefined ? t.medium : 2))),
          hard: Math.max(0, Math.min(7, Number(t.hard !== undefined ? t.hard : 3)))
        };
      }
    } catch (_) {}
  }
  function persistTargets() {
    try { localStorage.setItem(STORAGE_KEY_TARGETS, JSON.stringify(state.difficultyTargets)); } catch (_) {}
  }
  function syncTargetsToUI() {
    if ($('targetEasy')) $('targetEasy').value = String(state.difficultyTargets.easy);
    if ($('targetMedium')) $('targetMedium').value = String(state.difficultyTargets.medium);
    if ($('targetHard')) $('targetHard').value = String(state.difficultyTargets.hard);
  }
  function readTargetsFromUI() {
    if ($('targetEasy')) state.difficultyTargets.easy = Math.max(0, Math.min(7, Number($('targetEasy').value) || 0));
    if ($('targetMedium')) state.difficultyTargets.medium = Math.max(0, Math.min(7, Number($('targetMedium').value) || 0));
    if ($('targetHard')) state.difficultyTargets.hard = Math.max(0, Math.min(7, Number($('targetHard').value) || 0));
    persistTargets();
    if (state.courses.length) renderCourses();
  }
  loadSavedTargets();
  syncTargetsToUI();
  ['targetEasy', 'targetMedium', 'targetHard'].forEach(function (id) {
    if ($(id)) $(id).onchange = readTargetsFromUI;
  });
  if ($('presetDefaultTargets')) {
    $('presetDefaultTargets').onclick = function () {
      state.difficultyTargets = { easy: 0, medium: 1, hard: 2 };
      syncTargetsToUI();
      persistTargets();
      if (state.courses.length) renderCourses();
    };
  }
  if ($('presetStrictTargets')) {
    $('presetStrictTargets').onclick = function () {
      state.difficultyTargets = { easy: 1, medium: 2, hard: 3 };
      syncTargetsToUI();
      persistTargets();
      if (state.courses.length) renderCourses();
    };
  }
  function syncUnlimitedTimeUI() {
    if (!$('unlimitedTime')) return;
    var isUnlim = $('unlimitedTime').checked;
    if ($('timeLimit')) $('timeLimit').disabled = isUnlim;
    if ($('timeLimitWrap')) $('timeLimitWrap').style.opacity = isUnlim ? '0.5' : '1';
    if ($('plateauStopWrap')) $('plateauStopWrap').classList.toggle('hidden', !isUnlim);
  }
  if ($('unlimitedTime')) {
    $('unlimitedTime').onchange = syncUnlimitedTimeUI;
    syncUnlimitedTimeUI();
  }

  function getMaxStudentsPerDay() {
    var el = $('maxStudentsPerDay');
    if (!el || !el.value.trim()) return null;
    var v = Number(el.value);
    return (v && v > 0) ? Math.floor(v) : null;
  }

  function getEvalOptions() {
    return {
      consecutive3Mode: $('consec3Mode') ? $('consec3Mode').value : 'hard',
      fairnessMultiConsec: $('fairnessMulti') ? $('fairnessMulti').checked : true,
      manualOverrides: state.manualOverrides || [],
      titaniumLinks: state.titaniumLinks || [],
      courseDateConstraints: state.courseDateConstraints || [],
      twoPeriodMode: !!($('twoPeriodMode') && $('twoPeriodMode').checked),
      allowEasyMediumSameDay: !!($('twoPeriodMode') && $('twoPeriodMode').checked && $('allowEasyMediumSameDay') && $('allowEasyMediumSameDay').checked),
      twoPeriodPenaltyMode: ($('twoPeriodPenaltyMode') ? $('twoPeriodPenaltyMode').value : 'emergency')
    };
  }

  // Navigation
  document.querySelectorAll('nav button').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('nav button').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      document.querySelectorAll('.panel').forEach(function (x) { x.classList.add('hidden'); });
      $(b.dataset.tab).classList.remove('hidden');
      state.activeTab = b.dataset.tab;
      if (typeof persistActiveSession === 'function') persistActiveSession();
    };
  });

  // Static Browser Engine Status (No Server Required!)
  state.serverVersion = '3.2.4';
  if ($('status')) $('status').textContent = tr('يعمل في المتصفح · 3.2.4', 'Browser Engine · 3.2.4');

  // Student Modal
  $('closeStudentModal').onclick = function () { $('studentModal').classList.add('hidden'); };
  $('studentModal').onclick = function (e) { if (e.target === $('studentModal')) $('studentModal').classList.add('hidden'); };

  // Calendar mode toggle
  function getCalendarMode() {
    var checked = document.querySelector('input[name="calMode"]:checked');
    return checked ? checked.value : 'auto';
  }
  function syncCalendarModeUI() {
    var mode = getCalendarMode();
    $('endWrap').classList.toggle('hidden', mode === 'auto');
    $('horizonWrap').classList.toggle('hidden', mode !== 'auto');
    if ($('extraSpanWrap')) $('extraSpanWrap').classList.toggle('hidden', mode === 'fixed');
  }
  function syncTwoPeriodUI() {
    if (!$('twoPeriodMode')) return;
    var on = $('twoPeriodMode').checked;
    if ($('twoPeriodSubWrap')) $('twoPeriodSubWrap').classList.toggle('hidden', !on);
  }
  if ($('twoPeriodMode')) {
    $('twoPeriodMode').onchange = syncTwoPeriodUI;
    syncTwoPeriodUI();
  }
  document.querySelectorAll('input[name="calMode"]').forEach(function (r) {
    r.onchange = function () {
      syncCalendarModeUI();
      if (typeof persistActiveSession === 'function') persistActiveSession();
    };
  });
  syncCalendarModeUI();

  function todayLocalIso(offsetDays) {
    var d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  var userEditedCalendarDates = false;
  if ($('start')) {
    if (!$('start').value) $('start').value = todayLocalIso(0);
    $('start').addEventListener('change', function () {
      userEditedCalendarDates = true;
      if (typeof persistActiveSession === 'function') persistActiveSession();
    });
  }
  if ($('end')) {
    if (!$('end').value) $('end').value = todayLocalIso(25);
    $('end').addEventListener('change', function () {
      userEditedCalendarDates = true;
      if (typeof persistActiveSession === 'function') persistActiveSession();
    });
  }

  // Import mapping
  function mappingSelect(field, label, headers, selected) {
    var wrap = document.createElement('label');
    wrap.appendChild(document.createTextNode(label));
    var select = document.createElement('select');
    select.id = 'map_' + field;
    var none = document.createElement('option');
    none.value = '';
    none.textContent = tr('— غير محدد —', '— Not selected —');
    select.appendChild(none);
    headers.forEach(function (h, i) {
      var o = document.createElement('option');
      o.value = String(i);
      o.textContent = (i + 1) + '. ' + h;
      select.appendChild(o);
    });
    if (selected !== undefined && selected !== null) select.value = String(selected);
    wrap.appendChild(select);
    return wrap;
  }

  function getFieldLabels() { return isEn() ? { student: 'Student ID / Code *', student_name: 'Student Name (optional)', course: 'Course Name *', course_code: 'Course Code', level: 'Level', exam_date: 'Exam Date', start_time: 'Start Time', end_time: 'End Time' } : { student: 'عمود رقم/كود الطالب *', student_name: 'عمود اسم الطالب (اختياري)', course: 'عمود اسم المادة *', course_code: 'عمود كود المادة', level: 'عمود المستوى', exam_date: 'عمود تاريخ الامتحان', start_time: 'عمود بداية الامتحان', end_time: 'عمود نهاية الامتحان' }; }

  if ($('downloadTemplateBtn')) { $('downloadTemplateBtn').onclick = function () { window.Importers.downloadRegistrationTemplate(isEn()); }; }

  $('previewImport').onclick = async function () {
    try {
      var file = $('registrationsFile').files[0];
      if (!file) throw new Error(tr('اختر ملف التسجيلات أولًا.', 'Please select a registrations file first.'));
      var data = await window.Importers.inspectUpload(file, $('sheetName').value || null);
      state.importInfo = data;
      state.mapping = data.suggested_mapping;
      var sheet = $('sheetName');
      sheet.innerHTML = '';
      data.sheets.forEach(function (n) {
        var op = document.createElement('option');
        op.value = n;
        op.textContent = n;
        sheet.appendChild(op);
      });
      sheet.value = data.selected_sheet;
      var fields = $('mappingFields');
      fields.innerHTML = '';
      var fl = getFieldLabels();
      Object.keys(fl).forEach(function (key) {
        fields.appendChild(mappingSelect(key, fl[key], data.headers, data.suggested_mapping[key]));
      });
      var html = '<table><tr>' + data.headers.map(function (h) { return '<th>' + escapeHtml(h) + '</th>'; }).join('') + '</tr>';
      data.preview.forEach(function (row) {
        html += '<tr>' + data.headers.map(function (_, i) { return '<td>' + escapeHtml(row[i] || '') + '</td>'; }).join('') + '</tr>';
      });
      $('importPreview').innerHTML = html + '</table><p>' + tr('صف العناوين: ', 'Header row: ') + (data.header_row + 1) + ' · ' + tr('عدد الصفوف بعده: ', 'Data rows: ') + data.row_count + ' · ' + tr('الصيغة: ', 'Format: ') + data.format + '</p>';
      $('importMapping').classList.remove('hidden');
      $('importResult').innerHTML = '<p class="success">' + tr('تمت قراءة الملف. راجع معاينة الأعمدة قبل الاستيراد.', 'File read successfully. Review column preview before importing.') + '</p>';
    } catch (e) { showError('importResult', e); }
  };

  $('confirmImport').onclick = async function () {
    try {
      var file = $('registrationsFile').files[0];
      var mapping = {};
      Object.keys(getFieldLabels()).forEach(function (key) {
        var v = $('map_' + key).value;
        if (v !== '') mapping[key] = Number(v);
      });
      if (mapping.student === undefined || mapping.course === undefined) {
        throw new Error(tr('حدد عمود الطالب وعمود المادة.', 'Please map at least Student ID and Course Name columns.'));
      }
      var data = await window.Importers.parseRegistrations(file, mapping, state.importInfo.header_row, $('sheetName').value || null);

      state.registrations = data.registrations;
      state.studentNames = data.student_names || {};
      state.courses = data.courses;
      state.courseCodes = data.course_codes || {};
      state.mapping = mapping;
      state.examRequired = data.default_exam_required || {};
      state.difficulties = {};
      state.courseTargets = {};
      state.manualOverrides = [];
      state.titaniumLinks = [];
      state.courseDateConstraints = [];

      // Restore any saved course settings from localStorage
      var saved = loadSavedCourseSettings();
      var restoredCount = 0;
      state.courses.forEach(function (c) {
        if (saved[c]) {
          state.examRequired[c] = saved[c].examRequired !== false;
          state.difficulties[c] = saved[c].difficulty || 'medium';
          if (saved[c].courseTarget !== undefined && saved[c].courseTarget !== null && saved[c].courseTarget !== '') {
            state.courseTargets[c] = Number(saved[c].courseTarget);
          }
          restoredCount++;
        } else {
          if (state.examRequired[c] === undefined) state.examRequired[c] = true;
          state.difficulties[c] = 'medium';
        }
      });

      renderCourses();
      renderConstraintPickers();
      state.conflicts = data.registration_conflicts || [];
      renderConflictReport(state.conflicts);

      var noteParts = [];
      if (restoredCount > 0) noteParts.push(tr('تم استرجاع إعدادات محفوظة لـ ' + restoredCount + ' مادة تلقائيًا.', 'Auto-restored saved settings for ' + restoredCount + ' course(s).'));
      if (data.courses_without_dates && data.courses_without_dates.length) {
        noteParts.push(tr('تم اقتراح المواد التي بدون تاريخ امتحان في الملف (' + data.courses_without_dates.join('، ') + ') كغير تحريرية — راجعها وعدّلها إذا لزم.', 'Courses without dates in file (' + data.courses_without_dates.join(', ') + ') were suggested as non-written — review if needed.'));
      }
      $('importResult').innerHTML =
        '<div class="metric-grid">' +
          '<div class="metric">' + tr('الطلاب', 'Students') + '<b>' + data.student_count + '</b></div>' +
          '<div class="metric">' + tr('المواد', 'Courses') + '<b>' + data.course_count + '</b></div>' +
          '<div class="metric">' + tr('التسجيلات الفريدة', 'Unique Enrollments') + '<b>' + data.enrollment_count + '</b></div>' +
          '<div class="metric">' + tr('صفوف مكررة تم تجاهلها', 'Duplicates Ignored') + '<b>' + data.duplicate_rows_ignored + '</b></div>' +
        '</div>' +
        '<p class="success">' + tr('تم الاستيراد بنجاح. ', 'Imported successfully. ') + escapeHtml(noteParts.join(' ')) + '</p>';
      $('courseSettings').classList.remove('hidden');
      if (restoredCount > 0) await rebuildConflicts();

      if (!userEditedCalendarDates && data.extracted_schedule_count > 0 && data.extracted_schedule) {
        var extDates = Object.keys(data.extracted_schedule).map(function (c) { return data.extracted_schedule[c]; })
          .filter(function (ds) { return /^\d{4}-\d{2}-\d{2}$/.test(String(ds || '')); })
          .sort();
        if (extDates.length) {
          if ($('start')) $('start').value = extDates[0];
          if ($('end')) $('end').value = extDates[extDates.length - 1];
        }
      }

      if (typeof persistActiveSession === 'function') persistActiveSession();
      if ($('autoEvalExtracted') && $('autoEvalExtracted').checked && data.extracted_schedule_count > 0) {
        readTargetsFromUI();
        var evData = window.Core.evaluateSchedule(
          data.extracted_schedule, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), getEvalOptions()
        );
        var baseLabel = file.name.replace(/\.(csv|xlsx|xlsm|xls)$/i, '');
        state.comparedSchedules.push({
          label: tr('جدول الملف: ', 'File Schedule: ') + baseLabel,
          data: evData,
          schedule: data.extracted_schedule
        });
        state.activeCompareIdx = state.comparedSchedules.length - 1;
        renderComparisonTable();
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
        $('importResult').insertAdjacentHTML('beforeend',
          '<p class="info-note">' +
          tr('✓ تم استخراج جدول الملف (' + data.extracted_schedule_count + ' مادة) وإضافته تلقائيًا لتبويب «تقييم ومقارنة الجداول». يمكنك الآن ضبط صعوبة المواد وتحديد التحريري بالأسفل، ثم الانتقال لتبويب التقييم وقتما تشاء.',
             '✓ Extracted file schedule (' + data.extracted_schedule_count + ' courses) and added it to the Evaluate & Compare tab. You can now adjust course settings below and switch to Evaluate whenever ready.') +
          '</p>'
        );
      }
    } catch (e) { showError('importResult', e); }
  };

  function renderCourses() {
    var html = '<table><tr><th>' + tr('المادة', 'Course') + '</th><th>' + tr('لها امتحان تحريري؟', 'Written Exam?') + '</th><th>' + tr('الصعوبة', 'Difficulty') + '</th><th>' + tr('أيام مخصصة (اختياري)', 'Custom Days (Optional)') + '</th></tr>';
    state.courses.forEach(function (c) {
      var q = escapeHtml(c);
      var diff = state.difficulties[c] || 'medium';
      var defDays = state.difficultyTargets[diff] !== undefined ? state.difficultyTargets[diff] : 1;
      var curVal = (state.courseTargets[c] !== undefined && state.courseTargets[c] !== null && state.courseTargets[c] !== '') ? String(state.courseTargets[c]) : '';
      html += '<tr>' +
        '<td>' + q + (state.courseCodes[c] ? '<div class="muted">' + tr('كود: ', 'Code: ') + escapeHtml(state.courseCodes[c]) + '</div>' : '') + '</td>' +
        '<td><label class="inline-check"><input type="checkbox" autocomplete="off" data-course="' + q + '" ' + (state.examRequired[c] ? 'checked' : '') + '> ' + tr('نعم', 'Yes') + '</label></td>' +
        '<td><select autocomplete="off" data-difficulty="' + q + '"><option value="easy" ' + (diff === 'easy' ? 'selected' : '') + '>' + tr('سهلة', 'Easy') + '</option><option value="medium" ' + (diff === 'medium' ? 'selected' : '') + '>' + tr('متوسطة', 'Medium') + '</option><option value="hard" ' + (diff === 'hard' ? 'selected' : '') + '>' + tr('صعبة', 'Hard') + '</option></select></td>' +
        '<td><input type="number" autocomplete="off" min="0" max="7" style="width:115px;padding:7px;" data-course-target="' + q + '" value="' + escapeHtml(curVal) + '" placeholder="' + tr('افتراضي', 'Default') + ' (' + defDays + ')"></td>' +
      '</tr>';
    });
    $('courseTable').innerHTML = html + '</table><p class="muted">' + tr('اترك خانة «أيام مخصصة» فارغة لاستخدام افتراضي مستوى الصعوبة، أو اكتب رقمًا (0 إلى 7) لتخصيص هذه المادة وحدها. كل تعديل يُحفظ تلقائيًا.', 'Leave Custom Days blank to use the difficulty default, or enter 0–7 to override this course. Changes auto-save.') + '</p>';
    document.querySelectorAll('[data-course], [data-course-target]').forEach(function (el) {
      el.onchange = function () { readCourseSettings(); persistCourseSettings(); };
    });
    document.querySelectorAll('[data-difficulty]').forEach(function (el) {
      el.onchange = function () {
        readCourseSettings();
        persistCourseSettings();
        var c = el.getAttribute('data-difficulty');
        var defD = state.difficultyTargets[el.value] !== undefined ? state.difficultyTargets[el.value] : 1;
        var tInp = document.querySelector('[data-course-target="' + CSS.escape(c) + '"]');
        if (tInp) tInp.placeholder = tr('افتراضي', 'Default') + ' (' + defD + ')';
      };
    });
  }

  function readCourseSettings() {
    document.querySelectorAll('[data-course]').forEach(function (e) {
      state.examRequired[e.getAttribute('data-course')] = e.checked;
    });
    document.querySelectorAll('[data-difficulty]').forEach(function (e) {
      state.difficulties[e.getAttribute('data-difficulty')] = e.value;
    });
    document.querySelectorAll('[data-course-target]').forEach(function (e) {
      var c = e.getAttribute('data-course-target');
      var v = e.value.trim();
      if (v === '') {
        delete state.courseTargets[c];
      } else {
        state.courseTargets[c] = Math.max(0, Math.min(7, Number(v) || 0));
      }
    });
  }

  // Export / Import course settings JSON
  $('exportSettingsBtn').onclick = function () {
    readCourseSettings();
    persistCourseSettings();
    readTargetsFromUI();
    var payload = { examRequired: state.examRequired, difficulties: state.difficulties, difficultyTargets: state.difficultyTargets, courseTargets: state.courseTargets };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'scheduler3000_course_settings.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };
  $('importSettingsBtn').onclick = function () { $('settingsFileInput').click(); };
  $('settingsFileInput').onchange = async function (ev) {
    try {
      var file = ev.target.files[0];
      if (!file) return;
      var parsed = JSON.parse(await file.text());
      var ex = parsed.examRequired || {};
      var df = parsed.difficulties || {};
      if (parsed.difficultyTargets) {
        state.difficultyTargets = {
          easy: Math.max(0, Math.min(5, Number(parsed.difficultyTargets.easy) || 0)),
          medium: Math.max(0, Math.min(5, Number(parsed.difficultyTargets.medium !== undefined ? parsed.difficultyTargets.medium : 1))),
          hard: Math.max(0, Math.min(5, Number(parsed.difficultyTargets.hard !== undefined ? parsed.difficultyTargets.hard : 2)))
        };
        syncTargetsToUI();
        persistTargets();
      }
      var ct = parsed.courseTargets || {};
      state.courses.forEach(function (c) {
        if (ex[c] !== undefined) state.examRequired[c] = !!ex[c];
        if (df[c]) state.difficulties[c] = df[c];
        if (ct[c] !== undefined && ct[c] !== null && ct[c] !== '') state.courseTargets[c] = Number(ct[c]);
        else delete state.courseTargets[c];
      });
      persistCourseSettings();
      renderCourses();
      renderConstraintPickers();
      await rebuildConflicts();
      $('importResult').innerHTML = '<p class="success">' + tr('تم تحميل إعدادات المواد المحفوظة وتطبيقها بنجاح.', 'Saved course settings loaded and applied successfully.') + '</p>';
    } catch (e) { showError('importResult', new Error(tr('تعذر قراءة ملف الإعدادات: ', 'Failed to read settings file: ') + e.message)); }
    ev.target.value = '';
  };

  function writtenCourses() {
    return state.courses.filter(function (c) { return state.examRequired[c] !== false; }).slice().sort();
  }

  function renderConstraintPickers() {
    var wc = writtenCourses();
    var opts = '<option value="">' + tr('— اختر مادة —', '— Select course —') + '</option>' + wc.map(function (c) {
      return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
    }).join('');
    $('ovCourseA').innerHTML = opts;
    $('ovCourseB').innerHTML = opts;
    $('titaniumPicker').innerHTML = wc.map(function (c) {
      return '<label class="titanium-opt"><input type="checkbox" class="tit-chk" value="' + escapeHtml(c) + '"> ' + escapeHtml(c) + '</label>';
    }).join('') || '<span class="muted">' + tr('استورد المواد أولًا.', 'Import courses first.') + '</span>';
    if ($('dcCourse')) $('dcCourse').innerHTML = opts;
    renderOverridesList();
    renderTitaniumList();
    renderDateConstraintsList();
  }

  function renderOverridesList() {
    if (!state.manualOverrides.length) {
      $('overrideList').innerHTML = '<span class="muted">' + tr('لا توجد تعديلات يدوية مضافة.', 'No manual overrides added.') + '</span>';
      return;
    }
    $('overrideList').innerHTML = state.manualOverrides.map(function (ov, idx) {
      var act = ov.action === 'add' ? tr('إضافة تعارض', 'Add conflict') : tr('إزالة تعارض', 'Remove conflict');
      var rText = ov.reason ? ' (' + ov.reason + ')' : '';
      return '<span class="holiday-chip">' + escapeHtml(act + ': ' + ov.course_a + ' × ' + ov.course_b + rText) + ' <button type="button" data-rm-ov="' + idx + '">×</button></span>';
    }).join('');
    document.querySelectorAll('[data-rm-ov]').forEach(function (b) {
      b.onclick = function () {
        state.manualOverrides.splice(Number(b.getAttribute('data-rm-ov')), 1);
        renderOverridesList();
        if (typeof persistActiveSession === 'function') persistActiveSession();
      };
    });
  }

  $('addOverrideBtn').onclick = function () {
    var a = $('ovCourseA').value, b = $('ovCourseB').value, act = $('ovAction').value, reason = $('ovReason').value.trim();
    if (!a || !b || a === b) { showError('conflictReport', new Error(tr('اختر مادتين مختلفتين للتعديل اليدوي.', 'Select two different courses for a manual override.'))); return; }
    state.manualOverrides.push({ course_a: a, course_b: b, action: act, reason: reason });
    $('ovReason').value = '';
    renderOverridesList();
    if (typeof persistActiveSession === 'function') persistActiveSession();
  };

  function renderTitaniumList() {
    if (!state.titaniumLinks.length) {
      $('titaniumList').innerHTML = '<span class="muted">' + tr('لا توجد مجموعات نفس يوم مضافة.', 'No same-day groups added.') + '</span>';
      return;
    }
    $('titaniumList').innerHTML = state.titaniumLinks.map(function (grp, idx) {
      return '<span class="holiday-chip">' + tr('مجموعة #', 'Group #') + (idx + 1) + ': ' + escapeHtml(grp.join(' + ')) + ' <button type="button" data-rm-tit="' + idx + '">×</button></span>';
    }).join('');
    document.querySelectorAll('[data-rm-tit]').forEach(function (b) {
      b.onclick = function () {
        state.titaniumLinks.splice(Number(b.getAttribute('data-rm-tit')), 1);
        renderTitaniumList();
        if (typeof persistActiveSession === 'function') persistActiveSession();
      };
    });
  }

  $('addTitaniumBtn').onclick = function () {
    var selected = Array.prototype.slice.call(document.querySelectorAll('.tit-chk:checked')).map(function (x) { return x.value; });
    if (selected.length < 2) { showError('conflictReport', new Error(tr('اختر مادتين على الأقل لإنشاء مجموعة نفس يوم.', 'Select at least 2 courses to create a same-day group.'))); return; }
    state.titaniumLinks.push(selected);
    document.querySelectorAll('.tit-chk:checked').forEach(function (x) { x.checked = false; });
    renderTitaniumList();
    if (typeof persistActiveSession === 'function') persistActiveSession();
  };

  function syncDateConstraintTypeUI() {
    if (!$('dcType')) return;
    var isRange = $('dcType').value === 'range';
    if ($('dcPinWrap')) $('dcPinWrap').classList.toggle('hidden', isRange);
    if ($('dcMinWrap')) $('dcMinWrap').classList.toggle('hidden', !isRange);
    if ($('dcMaxWrap')) $('dcMaxWrap').classList.toggle('hidden', !isRange);
  }
  if ($('dcType')) {
    $('dcType').onchange = syncDateConstraintTypeUI;
    syncDateConstraintTypeUI();
  }

  function renderDateConstraintsList() {
    var box = $('dateConstraintList');
    if (!box) return;
    if (!state.courseDateConstraints || !state.courseDateConstraints.length) {
      box.innerHTML = '<span class="muted">' + tr('لا توجد قيود أيام مضافة لمواد معينة.', 'No course date constraints added.') + '</span>';
      return;
    }
    box.innerHTML = state.courseDateConstraints.map(function (dc, idx) {
      var desc = dc.type === 'pin'
        ? (tr('تثبيت: ', 'Pin: ') + dc.course + ' → ' + dc.date)
        : (tr('نطاق: ', 'Range: ') + dc.course + ' (' + (dc.min_date || '…') + ' → ' + (dc.max_date || '…') + ')');
      return '<span class="holiday-chip">' + escapeHtml(desc) + ' <button type="button" data-rm-dc="' + idx + '">×</button></span>';
    }).join('');
    box.querySelectorAll('[data-rm-dc]').forEach(function (b) {
      b.onclick = function () {
        state.courseDateConstraints.splice(Number(b.getAttribute('data-rm-dc')), 1);
        renderDateConstraintsList();
        if (typeof persistActiveSession === 'function') persistActiveSession();
      };
    });
  }

  if ($('addDateConstraintBtn')) {
    $('addDateConstraintBtn').onclick = function () {
      var errBox = $('dcErrorMsg');
      if (errBox) errBox.innerHTML = '';
      function showDcErr(msg) {
        if (errBox) errBox.innerHTML = '<p class="danger" style="margin:4px 0;">⚠️ ' + escapeHtml(msg) + '</p>';
        showError('conflictReport', new Error(msg));
      }
      var c = $('dcCourse') ? $('dcCourse').value : '';
      var t = $('dcType') ? $('dcType').value : 'pin';
      if (!c) { showDcErr(tr('اختر المادة أولًا لإضافة قيد اليوم.', 'Select a course first to add a date constraint.')); return; }
      if (t === 'pin') {
        var d = $('dcDate') ? $('dcDate').value : '';
        if (!d) { showDcErr(tr('حدد اليوم المطلوب لتثبيت المادة.', 'Select the pinned exam date.')); return; }
        // Immediate conflict check against other courses already pinned to the exact same date
        var adj = getActiveConflictAdjacency();
        var confs = adj[c] || {};
        var clashing = (state.courseDateConstraints || []).filter(function (x) {
          return x.type === 'pin' && x.date === d && x.course !== c && !!confs[x.course];
        }).map(function (x) { return x.course; });
        if (clashing.length) {
          showDcErr(tr(
            'لا يمكن تثبيت «' + c + '» في يوم ' + d + ' لوجود تعارض طلابي مباشر مع: ' + clashing.join('، ') + ' (مثبتة في نفس اليوم).',
            'Cannot pin "' + c + '" on ' + d + ': direct student conflict with already-pinned course(s): ' + clashing.join(', ') + '.'
          ));
          return;
        }
        // Warn if pinned date is a holiday or blocked weekday
        var blockedW = getBlockedWeekdays();
        var isBlockedW = false;
        try { isBlockedW = blockedW.indexOf(window.Core.ordinalPyWeekday(window.Core.isoToOrdinal(d))) >= 0; } catch (_) {}
        var isHol = (state.holidays || []).some(function (h) { return h.date === d; });
        if (isBlockedW || isHol) {
          showDcErr(tr(
            'لا يمكن تثبيت «' + c + '» في يوم ' + d + ' لأنه يوم إجازة في إعدادات التقويم الحالية.',
            'Cannot pin "' + c + '" on ' + d + ' because it is marked as a holiday/off-day in Calendar Setup.'
          ));
          return;
        }
        state.courseDateConstraints = state.courseDateConstraints.filter(function (x) { return x.course !== c; });
        state.courseDateConstraints.push({ course: c, type: 'pin', date: d });
      } else {
        var dMin = $('dcMinDate') ? $('dcMinDate').value : '';
        var dMax = $('dcMaxDate') ? $('dcMaxDate').value : '';
        if (!dMin && !dMax) { showDcErr(tr('حدد تاريخ البداية أو النهاية (أو كليهما) لنطاق المادة.', 'Specify a start date, end date, or both for the range.')); return; }
        if (dMin && dMax && dMin > dMax) { showDcErr(tr('تاريخ البداية يجب أن يسبق تاريخ النهاية.', 'Start date must be on or before end date.')); return; }
        state.courseDateConstraints = state.courseDateConstraints.filter(function (x) { return x.course !== c; });
        state.courseDateConstraints.push({ course: c, type: 'range', min_date: dMin || null, max_date: dMax || null });
      }
      renderDateConstraintsList();
      if (typeof persistActiveSession === 'function') persistActiveSession();
    };
  }

  $('saveCourseSettings').onclick = async function () {
    readCourseSettings();
    persistCourseSettings();
    renderConstraintPickers();
    await rebuildConflicts();
    if (state.comparedSchedules && state.comparedSchedules.length && state.registrations) {
      readTargetsFromUI();
      state.comparedSchedules.forEach(function (it) {
        if (it.schedule) {
          it.data = window.Core.evaluateSchedule(
            it.schedule, state.registrations, state.difficulties, state.examRequired,
            getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), getEvalOptions()
          );
        }
      });
      renderComparisonTable();
      if (state.activeCompareIdx >= 0) renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
    }
  };
  $('rebuildConflicts').onclick = rebuildConflicts;

  async function rebuildConflicts() {
    try {
      if (!state.registrations) throw new Error(tr('استورد بيانات الطلاب أولًا.', 'Please import student registrations first.'));
      readCourseSettings();
      var builtC = window.Core.buildConflicts(state.registrations, state.examRequired);
      var writtenSet = new Set(builtC.courses.filter(function (c) { return window.Core.requiredExam(c, state.examRequired); }));
      var ovR = window.Core.applyManualConflictOverrides(builtC.pairs, state.manualOverrides);
      var validL = window.Core.validateTitaniumLinks(state.titaniumLinks, ovR.pairSet, writtenSet);
      var d = {
        courses: builtC.courses,
        registration_conflicts: builtC.pairs.map(function (p) { return { course_a: p[0], course_b: p[1], shared_students: builtC.counts[p[0] + '\u0000' + p[1]] || 0 }; }),
        effective_conflicts: ovR.finalPairs.map(function (p) { return { course_a: p[0], course_b: p[1], shared_students: builtC.counts[p[0] + '\u0000' + p[1]] || 0 }; }),
        manual_override_audit: ovR.audit,
        titanium_links: validL
      };
      state.conflicts = d.effective_conflicts || [];
      state.lastConflictSummary = {
        totalCourses: d.courses.length,
        writtenCount: writtenCourses().length,
        regConflictCount: (d.registration_conflicts || []).length,
        effConflictCount: state.conflicts.length
      };
      renderConflictReport(state.conflicts);
      $('importResult').innerHTML = '<p class="success">' + tr('تم حفظ إعدادات المواد وإعادة حساب التعارضات.', 'Course settings saved and conflicts rebuilt.') + '</p>';
    } catch (e) { showError('conflictReport', e); }
  }

  function renderConflictReport(conflicts) {
    var summaryHtml = '';
    if (state.lastConflictSummary) {
      var s = state.lastConflictSummary;
      summaryHtml = '<div class="metric-grid">' +
        '<div class="metric">' + tr('كل المواد', 'All Courses') + '<b>' + s.totalCourses + '</b></div>' +
        '<div class="metric">' + tr('مواد الامتحان التحريري', 'Written-Exam Courses') + '<b>' + s.writtenCount + '</b></div>' +
        '<div class="metric">' + tr('تعارضات التسجيلات', 'Registration Conflicts') + '<b>' + s.regConflictCount + '</b></div>' +
        '<div class="metric">' + tr('التعارضات الفعّالة', 'Effective Conflicts') + '<b>' + s.effConflictCount + '</b></div>' +
      '</div><div class="info-note"><b>' + tr('معنى أزواج التعارض:', 'Conflict Pairs Explained:') + '</b> ' +
      tr('كل زوج مادتين يُحسب مرة واحدة. التعديلات اليدوية محفوظة بشكل منفصل عن تعارضات التسجيلات الأصلية.', 'Each pair of courses is counted once. Manual overrides are stored separately from raw registration conflicts.') + '</div>';
    }
    if (!conflicts || !conflicts.length) {
      $('conflictReport').innerHTML = summaryHtml + '<p class="success">' + tr('لا توجد تعارضات بين المواد التي تتطلب امتحانًا تحريريًا.', 'No conflicts among written-exam courses.') + '</p>';
      return;
    }
    var courses = writtenCourses();
    var h = summaryHtml + '<div class="course-filter"><label>' + tr('اختر مادة لعرض تعارضاتها', 'Filter conflicts by course') + '<select id="conflictCourseFilter"><option value="">' + tr('كل المواد', 'All Courses') + '</option>' + courses.map(function (c) { return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>'; }).join('') + '</select></label><span class="muted">' + tr('كل مادة تظهر مرة كعنوان، وتحتها قائمة المواد المتعارضة معها.', 'Each course appears once as a heading with its conflicting courses listed underneath.') + '</span></div><div id="conflictGroups">';
    courses.forEach(function (c) {
      var rel = conflicts.filter(function (x) { return x.course_a === c || x.course_b === c; }).map(function (x) {
        return { name: x.course_a === c ? x.course_b : x.course_a, count: x.shared_students || 0 };
      }).sort(function (a, b) { return b.count - a.count; });
      if (!rel.length) return;
      h += '<details class="conflict-course" data-conflict-course="' + escapeHtml(c) + '" open><summary>' + escapeHtml(c) + '<span class="summary-count">' + rel.length + ' ' + tr('مواد متعارضة', 'conflicting courses') + '</span></summary><table><tr><th>' + tr('المادة المتعارضة معها', 'Conflicting Course') + '</th><th>' + tr('الطلاب المشتركون', 'Shared Students') + '</th></tr>' + rel.map(function (x) { return '<tr><td>' + escapeHtml(x.name) + '</td><td>' + x.count + '</td></tr>'; }).join('') + '</table></details>';
    });
    $('conflictReport').innerHTML = h + '</div>';
    $('conflictCourseFilter').onchange = function () {
      var v = this.value;
      document.querySelectorAll('[data-conflict-course]').forEach(function (el) {
        el.classList.toggle('hidden', !!v && el.getAttribute('data-conflict-course') !== v);
        if (v && el.getAttribute('data-conflict-course') === v) el.open = true;
      });
    };
  }

  // Holidays (study vs non-study)
  function getRegularHolidays() {
    return state.holidays.filter(function (h) { return h.countsAsStudy; }).map(function (h) { return h.date; });
  }
  function getNonStudyHolidays() {
    return state.holidays.filter(function (h) { return !h.countsAsStudy; }).map(function (h) { return h.date; });
  }
  function renderHolidayList() {
    if (!state.holidays.length) {
      $('holidayList').innerHTML = '<span class="muted">' + tr('لم تتم إضافة إجازات استثنائية.', 'No exceptional holidays added.') + '</span>';
      return;
    }
    $('holidayList').innerHTML = state.holidays.map(function (h) {
      var cls = h.countsAsStudy ? 'holiday-chip' : 'holiday-chip non-study';
      var tag = h.countsAsStudy ? tr('تُحسب مذاكرة', 'Counts as study') : tr('لا تُحسب مذاكرة', 'Non-study day');
      return '<span class="' + cls + '">' + h.date + ' · ' + tag + ' <button type="button" data-remove-holiday="' + h.date + '">×</button></span>';
    }).join('');
    document.querySelectorAll('[data-remove-holiday]').forEach(function (b) {
      b.onclick = function () {
        var dt = b.getAttribute('data-remove-holiday');
        state.holidays = state.holidays.filter(function (h) { return h.date !== dt; });
        renderHolidayList();
        if (typeof persistActiveSession === 'function') persistActiveSession();
        if ($('calendarResult') && $('calendarResult').innerHTML.trim()) $('checkCalendar').click();
      };
    });
  }
  $('addHoliday').onclick = function () {
    var d = $('holidayDate').value;
    if (!d) { showError('calendarResult', new Error(tr('اختر تاريخ الإجازة أولًا.', 'Please select a holiday date first.'))); return; }
    var countsStudy = $('holidayCountsStudy').checked;
    state.holidays = state.holidays.filter(function (h) { return h.date !== d; });
    state.holidays.push({ date: d, countsAsStudy: countsStudy });
    state.holidays.sort(function (a, b) { return a.date.localeCompare(b.date); });
    $('holidayDate').value = '';
    renderHolidayList();
    if (typeof persistActiveSession === 'function') persistActiveSession();
    if ($('calendarResult') && $('calendarResult').innerHTML.trim()) $('checkCalendar').click();
  };
  renderHolidayList();

  function getBlockedWeekdays() {
    return Array.prototype.slice.call(document.querySelectorAll('#weekdayChoices input:checked')).map(function (x) { return Number(x.value); });
  }

  // Visual Calendar Grid Renderer (Sat -> Fri)
  function renderVisualCalendar(startIso, endIso, eligibleSet, blockedSet, studyHolSet, nonStudyHolSet) {
    var startD = new Date(startIso + 'T00:00:00');
    var endD = new Date(endIso + 'T00:00:00');
    var monthNames = isEn() ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] : ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var dayHdrs = isEn() ? ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'] : ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
    // Convert JS getDay() (0=Sun..6=Sat) -> column index (0=Sat, 1=Sun, ..., 6=Fri)
    function satCol(jsDay) { return (jsDay + 1) % 7; }
    // Convert JS getDay() -> Python weekday() (0=Mon..6=Sun)
    function pyWeekday(jsDay) { return (jsDay + 6) % 7; }

    var html = '<div class="cal-interactive-hint">' +
      tr('💡 <b>تحديد تفاعلي:</b> اضغط على أي يوم لإضافته/إزالته كإجازة، أو <b>اسحب بالماوس</b> (أو Shift + Click) لتحديد نطاق إجازات كامل مباشرة من التقويم (يتبع خيار «تُحسب يوم مذاكرة» أعلاه).',
         '💡 <b>Interactive:</b> Click any day to toggle holiday, or <b>click & drag</b> (or Shift+Click) across days to toggle a whole holiday range directly on the calendar.') +
      '</div><div class="cal-legend">' +
      '<span><i class="cal-dot" style="background:#e6f6ec;border:1px solid #a6dfc0;"></i> ' + tr('يوم امتحان متاح', 'Eligible Exam Day') + ' (' + eligibleSet.size + ')</span>' +
      '<span><i class="cal-dot" style="background:#e2e8f0;"></i> ' + tr('إجازة أسبوعية', 'Weekly Off') + '</span>' +
      '<span><i class="cal-dot" style="background:#fff6df;border:1px solid #f0d080;"></i> ' + tr('إجازة عادية (تُحسب مذاكرة)', 'Regular Holiday (Study)') + '</span>' +
      '<span><i class="cal-dot" style="background:#f3e8ff;border:1px solid #d8b4fe;"></i> ' + tr('إجازة لا تُحسب مذاكرة', 'Non-Study Holiday') + '</span>' +
      '</div><div class="cal-months">';

    var curY = startD.getFullYear(), curM = startD.getMonth();
    var endY = endD.getFullYear(), endM = endD.getMonth();
    while (curY < endY || (curY === endY && curM <= endM)) {
      var firstDay = new Date(curY, curM, 1);
      var daysInMonth = new Date(curY, curM + 1, 0).getDate();
      html += '<div class="cal-month"><h4>' + monthNames[curM] + ' ' + curY + '</h4><div class="cal-grid">' +
        dayHdrs.map(function (h) { return '<div class="cal-hdr">' + h + '</div>'; }).join('');
      var pad = satCol(firstDay.getDay());
      for (var p = 0; p < pad; p++) html += '<div class="cal-cell empty"></div>';
      for (var day = 1; day <= daysInMonth; day++) {
        var dtObj = new Date(curY, curM, day);
        var iso = curY + '-' + String(curM + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        var cls = 'out', title = iso;
        if (dtObj >= startD && dtObj <= endD) {
          if (nonStudyHolSet.has(iso)) { cls = 'hol-nostudy'; title = iso + tr(' (إجازة لا تُحسب للمذاكرة)', ' (Non-study holiday)'); }
          else if (studyHolSet.has(iso)) { cls = 'hol-study'; title = iso + tr(' (إجازة تُحسب مذاكرة)', ' (Study holiday)'); }
          else if (blockedSet.has(pyWeekday(dtObj.getDay()))) { cls = 'weekly'; title = iso + tr(' (إجازة أسبوعية)', ' (Weekly off)'); }
          else if (eligibleSet.has(iso)) { cls = 'exam'; title = iso + tr(' (يوم امتحان متاح)', ' (Eligible exam day)'); }
        }
        var isInteractive = (dtObj >= startD && dtObj <= endD && cls !== 'weekly');
        html += '<div class="cal-cell ' + cls + (isInteractive ? ' cal-interactive' : '') + '"' + (isInteractive ? ' data-cal-date="' + iso + '"' : '') + ' title="' + title + '">' + day + '</div>';
      }
      html += '</div></div>';
      curM++;
      if (curM > 11) { curM = 0; curY++; }
    }
    return html + '</div>';
  }

  $('checkCalendar').onclick = async function () {
    try {
      var mode = getCalendarMode();
      if (!$('start').value) throw new Error(tr('يرجى تحديد تاريخ البداية أولًا.', 'Please select a start date first.'));
      var payload = {
        mode: mode,
        start_date: $('start').value,
        end_date: mode === 'fixed' ? $('end').value : null,
        max_horizon_days: Number($('maxHorizon').value) || 60,
        blocked_weekdays: getBlockedWeekdays(),
        holidays: getRegularHolidays(),
        non_study_holidays: getNonStudyHolidays()
      };
      var allH = payload.holidays.concat(payload.non_study_holidays);
      var eligDays, calEndIso;
      if (payload.mode === 'auto') {
        var hRes = window.Core.eligibleDatesHorizon(payload.start_date, payload.max_horizon_days, payload.blocked_weekdays, allH);
        eligDays = hRes.dates;
        calEndIso = hRes.endDate;
      } else {
        if (!payload.end_date) throw new Error(tr('يجب تحديد تاريخ النهاية في وضع الفترة الثابتة', 'End date is required in Fixed Date Range mode.'));
        eligDays = window.Core.eligibleDates(payload.start_date, payload.end_date, payload.blocked_weekdays, allH);
        calEndIso = payload.end_date;
      }
      var d = {
        mode: payload.mode,
        start_date: payload.start_date,
        end_date: calEndIso,
        eligible_dates: eligDays,
        blocked_weekdays: payload.blocked_weekdays,
        holidays: payload.holidays,
        non_study_holidays: payload.non_study_holidays
      };
      $('calendarResult').innerHTML = renderVisualCalendar(
        d.start_date,
        d.end_date,
        new Set(d.eligible_dates),
        new Set(d.blocked_weekdays),
        new Set(d.holidays),
        new Set(d.non_study_holidays)
      );
      bindInteractiveCalendar($('calendarResult'));
    } catch (e) { showError('calendarResult', e); }
  };

  var lastCalAnchorIso = null;
  function bindInteractiveCalendar(containerEl) {
    if (!containerEl) return;
    var cells = Array.prototype.slice.call(containerEl.querySelectorAll('[data-cal-date]'));
    if (!cells.length) return;
    var isDragging = false;
    var dragStartIso = null;
    var dragEndIso = null;

    function highlightRange(aIso, bIso) {
      var lo = aIso <= bIso ? aIso : bIso;
      var hi = aIso <= bIso ? bIso : aIso;
      for (var i = 0; i < cells.length; i++) {
        var dt = cells[i].getAttribute('data-cal-date');
        cells[i].classList.toggle('cal-selecting', dt >= lo && dt <= hi);
      }
    }

    function applyRangeToggle(aIso, bIso) {
      var lo = aIso <= bIso ? aIso : bIso;
      var hi = aIso <= bIso ? bIso : aIso;
      var rangeDates = cells
        .map(function (el) { return el.getAttribute('data-cal-date'); })
        .filter(function (dt) { return dt >= lo && dt <= hi; });
      if (!rangeDates.length) return;
      var countsStudy = $('holidayCountsStudy') ? $('holidayCountsStudy').checked : true;
      var existingMap = {};
      state.holidays.forEach(function (h) { existingMap[h.date] = h; });
      // If start date is already a holiday with same study flag (or single click on existing holiday), remove the range; otherwise add as holidays
      var startEx = existingMap[aIso];
      var removing = !!(startEx && (rangeDates.length > 1 || startEx.countsAsStudy === countsStudy));
      var rangeSet = new Set(rangeDates);
      if (removing) {
        state.holidays = state.holidays.filter(function (h) { return !rangeSet.has(h.date); });
      } else {
        state.holidays = state.holidays.filter(function (h) { return !rangeSet.has(h.date); });
        rangeDates.forEach(function (dt) {
          state.holidays.push({ date: dt, countsAsStudy: countsStudy });
        });
        state.holidays.sort(function (x, y) { return x.date.localeCompare(y.date); });
      }
      renderHolidayList();
      if (typeof persistActiveSession === 'function') persistActiveSession();
      $('checkCalendar').click();
    }

    cells.forEach(function (cell) {
      var dt = cell.getAttribute('data-cal-date');
      cell.onmousedown = function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        if (e.shiftKey && lastCalAnchorIso) {
          applyRangeToggle(lastCalAnchorIso, dt);
          return;
        }
        isDragging = true;
        dragStartIso = dt;
        dragEndIso = dt;
        highlightRange(dragStartIso, dragEndIso);
      };
      cell.onmouseenter = function () {
        if (!isDragging) return;
        dragEndIso = dt;
        highlightRange(dragStartIso, dragEndIso);
      };
    });

    function finishDrag() {
      if (!isDragging) return;
      isDragging = false;
      var a = dragStartIso, b = dragEndIso || dragStartIso;
      dragStartIso = null;
      dragEndIso = null;
      if (a) {
        lastCalAnchorIso = b;
        applyRangeToggle(a, b);
      }
    }
    containerEl.onmouseup = finishDrag;
    document.addEventListener('mouseup', finishDrag, { once: false });
  }

  async function parseScheduleFileViaApi(file) {
    return await window.Importers.parseScheduleFile(file);
  }

  // RFC-4180 CSV parser
  function parseCSVLine(line) {
    var out = [], cur = '', inQ = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') { inQ = false; }
        else { cur += ch; }
      } else {
        if (ch === '"') { inQ = true; }
        else if (ch === ',') { out.push(cur.trim()); cur = ''; }
        else { cur += ch; }
      }
    }
    out.push(cur.trim());
    return out;
  }

  async function readCSV(file) {
    var text = await file.text();
    var lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(function (x) { return x.trim(); });
    var headers = parseCSVLine(lines.shift());
    return lines.map(function (line) {
      var values = parseCSVLine(line), row = {};
      headers.forEach(function (h, i) { row[h] = values[i] || ''; });
      return row;
    });
  }

  // Open Visual Student Schedule Modal
  function hasImportedStudentNames() {
    return !!(state.studentNames && Object.keys(state.studentNames).length > 0);
  }
  function isStudentNamesActive() {
    return hasImportedStudentNames() && !!state.showStudentNames;
  }
  function getStudentName(studentId) {
    if (!isStudentNamesActive()) return '';
    return (state.studentNames && state.studentNames[studentId]) ? state.studentNames[studentId] : '';
  }

  function openStudentModal(studentCase, fullSchedule) {
    var sName = getStudentName(studentCase.student);
    var sDisplay = sName ? (sName + ' [' + studentCase.student + ']') : studentCase.student;
    $('studentModalTitle').textContent = tr('الجدول البصري للطالب: ', 'Visual Timetable for Student: ') + sDisplay + ' (' + studentCase.exam_count + ' ' + tr('امتحانات', 'exams') + ' · ' + studentCase.consecutive_exam_pairs + ' ' + tr('تتالي', 'consec.') + ')';
    var exams = studentCase.exams || [];
    var myCoursesMap = {};
    var dateExamCount = {};
    exams.forEach(function (ex) {
      myCoursesMap[ex.course] = ex;
      dateExamCount[ex.date] = (dateExamCount[ex.date] || 0) + 1;
    });

    // 1. Chronological student courses table
    var examRows = exams.map(function (ex) {
      var isSameDayDouble = (dateExamCount[ex.date] || 0) >= 2;
      var gapTxt = ex.gap_before === null ? tr('أول امتحان', 'First Exam') : (ex.gap_before === 0 ? tr('0 يوم (متتالي ⚠️)', '0 days (Consec. ⚠️)') : (ex.gap_before === 1 ? tr('يوم واحد', '1 day') : ex.gap_before + ' ' + tr('أيام', 'days')));
      var shortWarn = ex.gap_before !== null && (ex.gap_before === 0 || ex.gap_before < ex.target_days);
      var showPer = fullSchedule && scheduleHasPeriods(fullSchedule);
      var perTag = showPer ? (' <span class="badge ' + (isSameDayDouble ? 'badge-amber' : 'badge-blue') + '">' + (ex.period === 2 ? tr('فترة 2', 'P2') : tr('فترة 1', 'P1')) + '</span>') : '';
      var sdTag = isSameDayDouble ? (' · ' + tr('فترتين نفس اليوم ⚠️', '2 Exams Same Day ⚠️')) : '';
      var gapBadgeCls = shortWarn ? 'badge-red' : (isSameDayDouble ? 'badge-amber' : 'badge-green');
      return '<tr><td><b>' + escapeHtml(arDayName(ex.date)) + '</b> <span class="day-sub">' + escapeHtml(ex.date) + '</span>' + perTag + '</td><td>' + escapeHtml(ex.course) + '</td><td>' + escapeHtml(diffLabel(ex.difficulty) || ex.difficulty) + '</td><td><span class="badge ' + gapBadgeCls + '">' + gapTxt + sdTag + '</span></td><td>' + ex.target_days + ' ' + tr('يوم', 'd') + (ex.combined_same_day ? ' <span class="muted" style="font-size:11px;">' + tr('(فترتين)', '(2/day)') + '</span>' : '') + '</td></tr>';
    }).join('');

    var html = '<h4>' + tr('مواد الطالب مرتبة بالتاريخ ووقت المذاكرة قبل كل مادة', 'Student Courses by Date & Study Gaps') + '</h4>' +
      '<table><tr><th>' + tr('اليوم والتاريخ', 'Day & Date') + '</th><th>' + tr('المادة', 'Course') + '</th><th>' + tr('الصعوبة', 'Difficulty') + '</th><th>' + tr('أيام المذاكرة قبلها', 'Study Days Before') + '</th><th>' + tr('المستهدف', 'Target') + '</th></tr>' + examRows + '</table>';

    // 2. Full schedule visual grid highlighting this student's courses
    if (fullSchedule) {
      var byDate = buildByDateMap(fullSchedule);
      var sortedDates = Object.keys(byDate).sort();
      html += '<h4 style="margin-top:20px;">' + tr('الجدول الكامل للامتحانات (أخضر: مرتاح · برتقالي: فترتين بوقت مذاكرة كافٍ · أحمر: ضغط أو نقص مذاكرة)', 'Full Exam Schedule (Green: comfortable · Orange: 2 exams/day with adequate prep · Red: pressured/shortfall)') + '</h4>' +
        '<div class="vis-days-grid">' +
        sortedDates.map(function (d) {
          var cs = byDate[d].slice().sort();
          var hasMine = cs.some(function (c) { return !!myCoursesMap[c]; });
          var isSameDayDoubleDay = (dateExamCount[d] || 0) >= 2;
          var hasWarn = cs.some(function (c) {
            var ex = myCoursesMap[c];
            return ex && ex.gap_before !== null && (ex.gap_before === 0 || ex.gap_before < ex.target_days);
          });
          var cardCls = hasWarn ? 'vis-day-card pressured-day' : (isSameDayDoubleDay ? 'vis-day-card double-ok-day' : (hasMine ? 'vis-day-card has-student' : 'vis-day-card'));
          var pills = cs.map(function (c) {
            var ex = myCoursesMap[c];
            if (!ex) return '<span class="vis-pill">' + escapeHtml(c) + '</span>';
            var warn = ex.gap_before !== null && (ex.gap_before === 0 || ex.gap_before < ex.target_days);
            var pillCls = warn ? 'mine-warn' : (isSameDayDoubleDay ? 'mine-amber' : 'mine');
            var gBase = ex.gap_before === null ? tr('أول', '1st') : (ex.gap_before + tr('ي', 'd'));
            var gLabel = isSameDayDoubleDay ? (gBase + ' · ' + tr('فترتين ⚠️', '2/day ⚠️')) : gBase;
            return '<span class="vis-pill ' + pillCls + '">' + escapeHtml(c) + ' (' + gLabel + ')</span>';
          }).join('');
          return '<div class="' + cardCls + '"><div class="vis-day-title">' + escapeHtml(arDayName(d)) + ' · <span class="day-sub">' + escapeHtml(d) + '</span></div>' + pills + '</div>';
        }).join('') + '</div>';
    }

    $('studentModalBody').innerHTML = html;
    $('studentModal').classList.remove('hidden');
  }

  // User-friendly Student Cases table (shows top 20 by default, searches ALL students)
  function buildStudentRowHtml(c, origIdx) {
    var consec = c.consecutive_exam_days || 1;
    var pairs = c.consecutive_exam_pairs || 0;
    var badgeCls = consec >= 3 ? 'badge-red' : (consec === 2 ? 'badge-amber' : 'badge-green');
    var consecText = consec >= 3 ? (consec + tr(' أيام متتالية ⚠️', ' consec. days ⚠️')) : (consec === 2 ? tr('يومان متتاليان', '2 consec. days') : tr('لا يوجد تتالي', 'No streak'));
    var pairBadgeCls = pairs >= 2 ? 'badge-red' : (pairs === 1 ? 'badge-amber' : 'badge-green');
    var gapsHtml = (c.study_gaps || []).length
      ? c.study_gaps.map(function (g) {
          return '<span class="gap-chip ' + (g === 0 ? 'zero' : '') + '">' + (g === 0 ? tr('0 يوم', '0d') : (g === 1 ? tr('يوم', '1d') : g + tr(' أيام', 'd'))) + '</span>';
        }).join(' ')
      : '<span class="muted">—</span>';
    var sfHtml = (c.difficulty_shortfalls || []).length
      ? c.difficulty_shortfalls.map(function (sf) {
          return '<span class="shortfall-tag">' + escapeHtml(sf.course) + ': ' + sf.gap_days + tr(' يوم بدل ', 'd vs ') + sf.target_days + tr('', 'd') + '</span>';
        }).join('')
      : '<span class="badge badge-green">' + tr('لا يوجد نقص', 'None') + '</span>';
    var penVal = c.student_penalty !== undefined ? c.student_penalty : 0;
    var penCls = penVal >= 100 ? 'badge-red' : (penVal >= 30 ? 'badge-amber' : 'badge-green');
    var sdBadge = (c.same_day_double_pairs && c.same_day_double_pairs > 0)
      ? ' <span class="badge badge-red">' + tr('فترتين نفس اليوم ⚠️', '2 Exams/Day ⚠️') + '</span>'
      : '';
    return '<tr>' +
      '<td><b>' + escapeHtml(c.student) + '</b>' + (getStudentName(c.student) ? '<span class="student-name-sub">' + escapeHtml(getStudentName(c.student)) + '</span>' : '') + '</td>' +
      '<td><button type="button" data-open-student="' + origIdx + '">' + tr('عرض الجدول', 'View') + '</button></td>' +
      '<td><span class="badge ' + penCls + '">' + penVal + '</span>' + sdBadge + '</td>' +
      '<td>' + c.exam_count + '</td>' +
      '<td><span class="badge ' + badgeCls + '">' + consecText + '</span></td>' +
      '<td><span class="badge ' + pairBadgeCls + '">' + pairs + ' ' + tr('تتالي', 'pairs') + '</span></td>' +
      '<td>' + gapsHtml + '</td>' +
      '<td>' + sfHtml + '</td>' +
    '</tr>';
  }

  function renderWorstStudentsHtml(cases, searchId) {
    if (!cases || !cases.length) return '<p class="muted">' + tr('لا توجد بيانات طلاب لعرضها.', 'No student data to display.') + '</p>';
    var hasNames = hasImportedStudentNames();
    var namesOn = isStudentNamesActive();
    var ph = namesOn
      ? tr('ابحث بكود أو اسم أي طالب من الـ ' + cases.length + ' طالب...', 'Search student ID or name (' + cases.length + ' total)...')
      : tr('ابحث بكود أي طالب من الـ ' + cases.length + ' طالب...', 'Search any student ID (' + cases.length + ' total)...');
    var colHdr = namesOn ? tr('الطالب (الكود / الاسم)', 'Student (ID / Name)') : tr('كود الطالب', 'Student ID');
    var toggleHtml = hasNames
      ? '<label class="inline-check" style="font-size:13px;"><input type="checkbox" id="' + searchId + '_namesToggle" ' + (namesOn ? 'checked' : '') + '> ' + tr('🔒 إظهار أسماء الطلاب والبحث بالاسم', '🔒 Show & Search Student Names') + '</label>'
      : '';
    return '<div class="flex-between" style="margin:8px 0;gap:10px;">' +
      '<input type="text" id="' + searchId + '" class="student-search" style="margin:0;" placeholder="' + ph + '">' +
      toggleHtml +
      '<span id="' + searchId + '_info" class="muted">' + tr('عرض أعلى ' + Math.min(20, cases.length) + ' طالبًا ضغطًا من إجمالي ' + cases.length + ' طالب', 'Showing top ' + Math.min(20, cases.length) + ' pressured of ' + cases.length + ' students') + '</span>' +
      '</div>' +
      '<div class="preview-wrap"><table>' +
      '<thead><tr><th id="' + searchId + '_colHdr">' + colHdr + '</th><th>' + tr('الجدول', 'Timetable') + '</th><th>' + tr('نقاط الضغط', 'Pressure') + '</th><th>' + tr('الامتحانات', 'Exams') + '</th><th>' + tr('أقصى سلسلة', 'Max Streak') + '</th><th>' + tr('عدد التتاليات', 'Consec. Pairs') + '</th><th>' + tr('فواصل المذاكرة', 'Study Gaps') + '</th><th>' + tr('نقص الاستعداد', 'Prep Shortfalls') + '</th></tr></thead>' +
      '<tbody id="' + searchId + '_tbody"></tbody></table></div>' +
      '<div id="' + searchId + '_moreWrap" class="btn-row" style="margin-top:8px;justify-content:center;"></div>';
  }

  function bindStudentTableInteractions(searchId, containerEl, allCases, fullSchedule) {
    var inp = $(searchId);
    var tbody = $(searchId + '_tbody');
    var info = $(searchId + '_info');
    var moreWrap = $(searchId + '_moreWrap');
    if (!tbody || !allCases) return;
    var displayLimit = 20;

    function renderRows(query) {
      var q = (query || '').trim().toLowerCase();
      var matched = [];
      for (var i = 0; i < allCases.length; i++) {
        var stId = String(allCases[i].student || '');
        var stNm = String(getStudentName(stId) || '');
        if (!q || stId.toLowerCase().indexOf(q) >= 0 || stNm.toLowerCase().indexOf(q) >= 0) {
          matched.push({ item: allCases[i], idx: i });
        }
      }
      var lim = q ? Math.max(50, displayLimit) : displayLimit;
      var shown = matched.slice(0, lim);
      if (!shown.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="muted" style="text-align:center;">' + tr('لم يتم العثور على طالب مطابق.', 'No matching student found.') + '</td></tr>';
      } else {
        tbody.innerHTML = shown.map(function (m) { return buildStudentRowHtml(m.item, m.idx); }).join('');
      }
      if (info) {
        info.textContent = q
          ? (tr('نتائج البحث: ', 'Search results: ') + matched.length + ' ' + tr('طالب', 'students') + (matched.length > shown.length ? tr(' (عرض أول ' + shown.length + ')', ' (showing ' + shown.length + ')') : ''))
          : (tr('عرض أعلى ' + shown.length + ' طالبًا ضغطًا من إجمالي ' + allCases.length + ' طالب (مرتبين حسب نقاط الضغط)', 'Showing top ' + shown.length + ' of ' + allCases.length + ' students (sorted by pressure score)'));
      }
      if (moreWrap) {
        var remaining = matched.length - shown.length;
        if (remaining > 0) {
          var nextBatch = Math.min(30, remaining);
          moreWrap.innerHTML =
            '<button type="button" id="' + searchId + '_loadMoreBtn">' + tr('عرض المزيد (+' + nextBatch + ' طالب)', 'Show More (+' + nextBatch + ')') + '</button>' +
            '<button type="button" id="' + searchId + '_loadAllBtn" style="background:#475569;color:#fff;">' + tr('عرض الكل (' + matched.length + ' طالب)', 'Show All (' + matched.length + ')') + '</button>';
          if ($(searchId + '_loadMoreBtn')) {
            $(searchId + '_loadMoreBtn').onclick = function () {
              displayLimit = shown.length + 30;
              renderRows(inp ? inp.value : '');
            };
          }
          if ($(searchId + '_loadAllBtn')) {
            $(searchId + '_loadAllBtn').onclick = function () {
              displayLimit = matched.length;
              renderRows(inp ? inp.value : '');
            };
          }
        } else if (displayLimit > 20 && matched.length > 20) {
          moreWrap.innerHTML = '<button type="button" id="' + searchId + '_collapseBtn">' + tr('طيّ القائمة (العودة لأعلى 20)', 'Collapse to Top 20') + '</button>';
          if ($(searchId + '_collapseBtn')) {
            $(searchId + '_collapseBtn').onclick = function () {
              displayLimit = 20;
              renderRows(inp ? inp.value : '');
            };
          }
        } else {
          moreWrap.innerHTML = '';
        }
      }
      tbody.querySelectorAll('[data-open-student]').forEach(function (b) {
        b.onclick = function () {
          var idx = Number(b.getAttribute('data-open-student'));
          if (allCases[idx]) openStudentModal(allCases[idx], fullSchedule);
        };
      });
    }

    renderRows('');
    if (inp) {
      inp.oninput = function () { displayLimit = 20; renderRows(inp.value); };
    }
    var nTog = $(searchId + '_namesToggle');
    if (nTog) {
      nTog.onchange = function () {
        state.showStudentNames = !!nTog.checked;
        if (typeof persistActiveSession === 'function') persistActiveSession();
        var namesOn = isStudentNamesActive();
        if (inp) {
          inp.placeholder = namesOn
            ? tr('ابحث بكود أو اسم أي طالب من الـ ' + allCases.length + ' طالب...', 'Search student ID or name (' + allCases.length + ' total)...')
            : tr('ابحث بكود أي طالب من الـ ' + allCases.length + ' طالب...', 'Search any student ID (' + allCases.length + ' total)...');
        }
        var ch = $(searchId + '_colHdr');
        if (ch) ch.textContent = namesOn ? tr('الطالب (الكود / الاسم)', 'Student (ID / Name)') : tr('كود الطالب', 'Student ID');
        renderRows(inp ? inp.value : '');
      };
    }
  }

  // Pareto optimality check
  function computeParetoFlags(items) {
    return items.map(function (a, i) {
      var ea = a.data;
      var dominated = items.some(function (b, j) {
        if (i === j) return false;
        var eb = b.data;
        var noWorse =
          eb.conflict_pair_count <= ea.conflict_pair_count &&
          eb.students_with_3plus_consecutive_days <= ea.students_with_3plus_consecutive_days &&
          (eb.students_with_multi_consecutive_pairs || 0) <= (ea.students_with_multi_consecutive_pairs || 0) &&
          eb.scheduled_days <= ea.scheduled_days &&
          eb.consecutive_student_count <= ea.consecutive_student_count &&
          eb.difficulty_preparation_shortfalls <= ea.difficulty_preparation_shortfalls;
        var strictlyBetter =
          eb.conflict_pair_count < ea.conflict_pair_count ||
          eb.students_with_3plus_consecutive_days < ea.students_with_3plus_consecutive_days ||
          (eb.students_with_multi_consecutive_pairs || 0) < (ea.students_with_multi_consecutive_pairs || 0) ||
          eb.scheduled_days < ea.scheduled_days ||
          eb.consecutive_student_count < ea.consecutive_student_count ||
          eb.difficulty_preparation_shortfalls < ea.difficulty_preparation_shortfalls;
        return noWorse && strictlyBetter;
      });
      return !dominated;
    });
  }

  // Visual Side-by-Side Comparison of 2 Schedules (collapsible)
  function renderVisualScheduleComparison() {
    var wrap = $('visualCompareWrap');
    var items = state.comparedSchedules;
    if (items.length < 2) { wrap.innerHTML = ''; return; }
    var prevA = $('cmpSelA') ? $('cmpSelA').value : '0';
    var prevB = $('cmpSelB') ? $('cmpSelB').value : String(items.length - 1);
    var opts = items.map(function (it, i) { return '<option value="' + i + '">' + escapeHtml(it.label) + '</option>'; }).join('');
    wrap.innerHTML = '<details id="visCmpDetails" class="vis-cmp-box"' + (state.visCompareOpen !== false ? ' open' : '') + '>' +
      '<summary class="vis-cmp-summary"><span>' + tr('مقارنة بصرية بين جدولين (يوم بيوم)', 'Visual Day-by-Day Comparison') + '</span><span class="vis-cmp-toggle-hint">' + tr('اضغط للطيّ أو الفتح', 'Click to collapse / expand') + '</span></summary>' +
      '<div class="vis-cmp-inner">' +
        '<div class="grid"><label>' + tr('الجدول الأول', 'First Schedule') + '<select id="cmpSelA">' + opts + '</select></label>' +
        '<label>' + tr('الجدول الثاني', 'Second Schedule') + '<select id="cmpSelB">' + opts + '</select></label></div>' +
        '<div id="visCmpBody"></div>' +
      '</div></details>';
    if ($('visCmpDetails')) {
      $('visCmpDetails').ontoggle = function () {
        state.visCompareOpen = !!$('visCmpDetails').open;
      };
    }
    $('cmpSelA').value = (Number(prevA) >= 0 && Number(prevA) < items.length) ? prevA : '0';
    $('cmpSelB').value = (Number(prevB) >= 0 && Number(prevB) < items.length) ? prevB : String(items.length - 1);

    function drawSideBySide() {
      var a = items[Number($('cmpSelA').value)];
      var b = items[Number($('cmpSelB').value)];
      if (!a || !b || !a.schedule || !b.schedule) return;
      var byA = {}, byB = {}, allDatesSet = {};
      Object.keys(a.schedule).forEach(function (c) { var d = a.schedule[c]; allDatesSet[d] = true; (byA[d] = byA[d] || []).push(c); });
      Object.keys(b.schedule).forEach(function (c) { var d = b.schedule[c]; allDatesSet[d] = true; (byB[d] = byB[d] || []).push(c); });
      var allDates = Object.keys(allDatesSet).sort();
      var movedCount = Object.keys(a.schedule).filter(function (c) { return b.schedule[c] && a.schedule[c] !== b.schedule[c]; }).length;
      var rows = allDates.map(function (d) {
        var listA = (byA[d] || []).slice().sort().map(function (c) {
          var moved = b.schedule[c] && b.schedule[c] !== d;
          return '<span class="vis-pill ' + (moved ? 'moved' : 'mine') + '" style="display:inline-block;margin:2px;">' + escapeHtml(c) + '</span>';
        }).join('') || '<span class="muted">—</span>';
        var listB = (byB[d] || []).slice().sort().map(function (c) {
          var moved = a.schedule[c] && a.schedule[c] !== d;
          return '<span class="vis-pill ' + (moved ? 'moved' : 'mine') + '" style="display:inline-block;margin:2px;">' + escapeHtml(c) + '</span>';
        }).join('') || '<span class="muted">—</span>';
        return '<tr><td><b>' + escapeHtml(d) + '</b></td><td>' + listA + '</td><td>' + listB + '</td></tr>';
      }).join('');
      $('visCmpBody').innerHTML = '<p class="muted">' + tr('المواد بالأصفر تغيّر يوم امتحانها بين الجدولين (إجمالي المواد المنقولة: ', 'Yellow pills moved to a different day (total moved: ') + '<b>' + movedCount + '</b>' + tr('). المواد بالأخضر في نفس اليوم.', '). Green pills stayed on the same day.') + '</p>' +
        '<table><tr><th>' + tr('التاريخ', 'Date') + '</th><th>' + escapeHtml(a.label) + '</th><th>' + escapeHtml(b.label) + '</th></tr>' + rows + '</table>';
    }
    $('cmpSelA').onchange = drawSideBySide;
    $('cmpSelB').onchange = drawSideBySide;
    drawSideBySide();
  }

  function renderComparisonTable() {
    var wrap = $('compareTableWrap');
    var items = state.comparedSchedules;
    $('clearCompareBtn').classList.toggle('hidden', !items.length);
    if (!items.length) { wrap.innerHTML = ''; $('visualCompareWrap').innerHTML = ''; return; }

    var pareto = computeParetoFlags(items);
    var minObj = Math.min.apply(null, items.map(function (x) { return x.data.objective_score !== undefined ? x.data.objective_score : Infinity; }));
    var maxQual = Math.max.apply(null, items.map(function (x) { return x.data.global_quality_index !== undefined ? x.data.global_quality_index : -1; }));
    var minPps = Math.min.apply(null, items.map(function (x) { return x.data.penalty_per_student !== undefined ? x.data.penalty_per_student : Infinity; }));
    var minDays = Math.min.apply(null, items.map(function (x) { return x.data.scheduled_days; }));
    var minConf = Math.min.apply(null, items.map(function (x) { return x.data.conflict_pair_count; }));
    var min3p = Math.min.apply(null, items.map(function (x) { return x.data.students_with_3plus_consecutive_days; }));
    var minMulti = Math.min.apply(null, items.map(function (x) { return x.data.students_with_multi_consecutive_pairs || 0; }));
    var minConsec = Math.min.apply(null, items.map(function (x) { return x.data.consecutive_student_count; }));
    var minSf = Math.min.apply(null, items.map(function (x) { return x.data.difficulty_preparation_shortfalls; }));
    var maxAvg = Math.max.apply(null, items.map(function (x) { return x.data.average_full_study_days_between_exams || 0; }));
    var minMaxDay = Math.min.apply(null, items.map(function (x) { return x.data.max_daily_students || 0; }));

    var rows = items.map(function (item, idx) {
      var d = item.data;
      var avg = d.average_full_study_days_between_exams === null ? '—' : d.average_full_study_days_between_exams.toFixed(2);
      var multi = d.students_with_multi_consecutive_pairs || 0;
      var isSel = idx === state.activeCompareIdx;
      var objVal = d.objective_score !== undefined ? d.objective_score : '—';
      var maxD = d.max_daily_students || 0;
      return '<tr class="' + (isSel ? 'selected-row' : '') + '" data-row-cmp="' + idx + '">' +
        '<td><b>' + escapeHtml(item.label) + '</b>' + (pareto[idx] && items.length > 1 ? ' <span class="badge badge-blue">Pareto</span>' : '') + '</td>' +
        '<td class="' + (d.objective_score === minObj ? 'best-cell' : '') + '"><b>' + objVal + '</b></td>' +
        '<td class="' + (d.global_quality_index === maxQual ? 'best-cell' : '') + '"><b>' + (d.global_quality_index !== undefined ? (d.global_quality_index + '%') : '—') + '</b></td>' +
        '<td class="' + (d.penalty_per_student === minPps ? 'best-cell' : '') + '">' + (d.penalty_per_student !== undefined ? d.penalty_per_student : '—') + '</td>' +
        '<td class="' + (d.scheduled_days === minDays ? 'best-cell' : '') + '">' + d.scheduled_days + '</td>' +
        '<td class="' + (d.conflict_pair_count === minConf ? 'best-cell' : '') + '">' + d.conflict_pair_count + '</td>' +
        '<td class="' + (d.students_with_3plus_consecutive_days === min3p ? 'best-cell' : '') + '">' + d.students_with_3plus_consecutive_days + '</td>' +
        '<td class="' + (multi === minMulti ? 'best-cell' : '') + '">' + multi + '</td>' +
        '<td class="' + (d.consecutive_student_count === minConsec ? 'best-cell' : '') + '">' + d.consecutive_student_count + '</td>' +
        '<td class="' + (d.difficulty_preparation_shortfalls === minSf ? 'best-cell' : '') + '">' + d.difficulty_preparation_shortfalls + '</td>' +
        '<td class="' + ((d.average_full_study_days_between_exams || 0) === maxAvg ? 'best-cell' : '') + '">' + avg + '</td>' +
        '<td class="' + (maxD === minMaxDay ? 'best-cell' : '') + '">' + maxD + '</td>' +
        '<td><button type="button" data-view-cmp="' + idx + '">' + tr('التفاصيل', 'Details') + '</button> <button type="button" data-rm-cmp="' + idx + '">×</button></td>' +
      '</tr>';
    }).join('');

    wrap.innerHTML = '<div class="compare-box"><h3>' + tr('مقارنة الجداول', 'Schedule Comparison') + ' (' + items.length + ')</h3>' +
      '<p class="muted">' + tr('الخلايا الخضراء تمثل الأفضل في كل مقياس. شارة <b>الأمثل</b> تعني أنه لا يوجد جدول آخر يتفوق عليه في جميع المقاييس معًا.', 'Green cells mark the best value per metric. <b>Pareto</b> means no other schedule beats it on all metrics simultaneously.') + '</p>' +
      '<table><tr><th>' + tr('الجدول', 'Schedule') + '</th><th>' + tr('نقاط الضرر', 'Penalty Score') + '</th><th>' + tr('مؤشر الجودة العام', 'Global Quality') + '</th><th>' + tr('الضرر/طالب', 'Pen/Student') + '</th><th>' + tr('الأيام', 'Days') + '</th><th>' + tr('التعارضات', 'Conflicts') + '</th><th>' + tr('3+ متتالي', '3+ Consec') + '</th><th>' + tr('متعدد (2+2)', 'Multi (2+2)') + '</th><th>' + tr('طلاب متتالي', 'Consec Students') + '</th><th>' + tr('نقص الاستعداد', 'Shortfalls') + '</th><th>' + tr('متوسط المذاكرة', 'Avg Study Days') + '</th><th>' + tr('أقصى طلاب/يوم', 'Max Students/Day') + '</th><th>' + tr('إجراء', 'Action') + '</th></tr>' + rows + '</table></div>';

    wrap.querySelectorAll('[data-row-cmp]').forEach(function (trEl) {
      trEl.onclick = function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('[data-rm-cmp]')) return;
        state.activeCompareIdx = Number(trEl.getAttribute('data-row-cmp'));
        renderComparisonTable();
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
      };
    });
    wrap.querySelectorAll('[data-view-cmp]').forEach(function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation();
        state.activeCompareIdx = Number(b.getAttribute('data-view-cmp'));
        renderComparisonTable();
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
        var rep = $('report');
        if (rep && rep.scrollIntoView) rep.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
    wrap.querySelectorAll('[data-rm-cmp]').forEach(function (b) {
      b.onclick = function () {
        var rm = Number(b.getAttribute('data-rm-cmp'));
        state.comparedSchedules.splice(rm, 1);
        state.activeCompareIdx = state.comparedSchedules.length ? 0 : -1;
        renderComparisonTable();
        if (state.activeCompareIdx >= 0) renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
        else $('report').innerHTML = '';
      };
    });
    renderVisualScheduleComparison();
    if (typeof persistActiveSession === 'function') persistActiveSession();
  }

  function renderMetricCards(metrics) {
    return '<div class="metric-grid">' + metrics.map(function (m) {
      var tipAttr = m[2] ? (' data-tip="' + escapeHtml(m[2]) + '"') : '';
      var qIcon = m[2] ? ('<button type="button" class="metric-q"' + tipAttr + ' aria-label="' + escapeHtml(m[2]) + '" onclick="this.classList.toggle(\'tip-open\')">' + tr('؟', '?') + '</button>') : '';
      return '<div class="metric"><span class="metric-lbl"><span>' + m[0] + '</span>' + qIcon + '</span><b>' + m[1] + '</b></div>';
    }).join('') + '</div>';
  }

  function renderMetricsGuideHtml() {
    var items = isEn() ? [
      ['Penalty Score', 'Total weighted discomfort across all students (0-day consecutive exams carry the highest weight 15 + 10×target; study-day shortfalls carry quadratic penalty (target − gap)²; repeated consecutive pairs add fairness penalty). Lower is better.'],
      ['Global Quality (%)', 'Normalized 0%–100% score comparing this schedule against a schedule-independent worst-case baseline W_max (where every student has all exams on consecutive days with the same course difficulties). Allows fair comparisons across different semesters and difficulty settings. 95%+ is excellent.'],
      ['Penalty / Student', 'Total Penalty Score divided by evaluated students. Useful to compare schedule quality when student headcount changes between terms.'],
      ['Prep Time Met (%)', 'Weight-free percentage of non-first student exams that have at least their target study days before them.'],
      ['Exam Days', 'Number of distinct calendar days that contain at least one scheduled exam.'],
      ['Max Students / Day', 'Peak total student sittings on the busiest exam day (helps verify hall capacity).'],
      ['Conflicts', 'Pairs of courses scheduled on the exact same day that share at least one student (must be 0).'],
      ['3+ Consecutive Days', 'Students who have 3 or more exams on consecutive study days with 0 rest days in between.'],
      ['Multi-Consec (2+2)', 'Students who experience 2 or more separate pairs of consecutive exams across the timetable.'],
      ['Consecutive Students', 'Total distinct students who have at least one pair of back-to-back exams (0 study days gap).'],
      ['Prep Shortfalls', 'Total count of student-exam instances where actual study days before the exam are fewer than the course target.'],
      ['Avg Study Days', 'Average number of full effective study days between consecutive exams per student (excluding non-study holidays).']
    ] : [
      ['نقاط الضرر', 'مجموع العقوبات الموزونة لجميع الطلاب: الامتحانان المتتاليان (0 يوم راحة) لهما أعلى عقوبة (15 + 10×الهدف)، ونقص أيام المذاكرة يُحسب بـ مربع النقص (الهدف − الفجوة)² لتوزيع النقص بعدالة، وتكرار التتاليات على نفس الطالب يضيف عقوبة عدالة. كلما قلّ الرقم كان الجدول أفضل.'],
      ['مؤشر الجودة العام (%)', 'مقياس معياري من 0% إلى 100% ينسب ضرر الجدول إلى أسوأ ضرر نظري ممكن (W_max: لو وُضعت كل امتحانات كل طالب متتالية بدون راحة بنفس صعوبات المواد الحالية). ثابت عبر الفصول الدراسية وتغيّر أعداد الطلاب أو الصعوبات؛ 95% فأعلى ممتاز، و90%–95% جيد جدًا.'],
      ['متوسط الضرر/طالب', 'نقاط الضرر الكلية مقسومة على عدد الطلاب المُقيَّمين؛ يتيح مقارنة جودة الجداول حتى عند تغيّر عدد الطلاب من ترم لآخر.'],
      ['استيفاء وقت المذاكرة (%)', 'نسبة الامتحانات (عدا أول امتحان لكل طالب) التي يتوفر قبلها عدد أيام مذاكرة يساوي أو يفوق المستهدف للمادة، بدون أي أوزان.'],
      ['أيام الامتحانات', 'عدد الأيام الفعلية التي يُعقد فيها امتحان واحد على الأقل داخل الجدول.'],
      ['أقصى طلاب في يوم', 'أكبر عدد إجمالي من الطلاب يمتحنون في يوم واحد (للتأكد من استيعاب القاعات واللجان).'],
      ['أزواج التعارض / التعارضات', 'عدد أزواج المواد المجدولة في نفس اليوم ويوجد بينها طلاب مشتركون (يجب أن يكون 0).'],
      ['طلاب 3+ أيام متتالية', 'عدد الطلاب الذين لديهم 3 امتحانات أو أكثر في أيام متتالية بلا أي يوم راحة بينهم.'],
      ['طلاب بتتاليات متعددة (2+2)', 'عدد الطلاب الذين يتعرضون لأكثر من تتالي واحد (يومان متتاليان أكثر من مرة خلال جدول الامتحانات).'],
      ['طلاب بامتحانات متتالية', 'إجمالي الطلاب الذين لديهم امتحانان متتاليان (0 يوم مذاكرة بينهما) مرة واحدة على الأقل.'],
      ['نقص استعداد الصعوبة', 'إجمالي عدد حالات الامتحانات التي يقل فيها عدد أيام المذاكرة قبل المادة عن المستهدف المحدد لصعوبتها.'],
      ['متوسط أيام المذاكرة', 'متوسط عدد أيام المذاكرة الفعلية الكاملة بين كل امتحانين متتاليين للطالب (بعد استبعاد الإجازات غير المحتسبة للمذاكرة).']
    ];
    return '<details class="metric-guide"><summary>ℹ️ ' + tr('شرح معاني جميع مؤشرات تقييم الجدول (اضغط للعرض)', 'What do these metrics mean? (click to expand)') + '</summary><ul>' +
      items.map(function (it) { return '<li><b>' + escapeHtml(it[0]) + ':</b> ' + escapeHtml(it[1]) + '</li>'; }).join('') +
      '</ul></details>';
  }

  function getActiveConflictAdjacency() {
    var adj = {};
    if (state.conflicts && state.conflicts.length) {
      state.conflicts.forEach(function (cf) {
        if (!adj[cf.course_a]) adj[cf.course_a] = {};
        if (!adj[cf.course_b]) adj[cf.course_b] = {};
        adj[cf.course_a][cf.course_b] = true;
        adj[cf.course_b][cf.course_a] = true;
      });
    } else if (state.registrations) {
      var built = window.Core.buildConflicts(state.registrations, state.examRequired);
      var ovR = window.Core.applyManualConflictOverrides(built.pairs, state.manualOverrides || []);
      ovR.finalPairs.forEach(function (p) {
        if (!adj[p[0]]) adj[p[0]] = {};
        if (!adj[p[1]]) adj[p[1]] = {};
        adj[p[0]][p[1]] = true;
        adj[p[1]][p[0]] = true;
      });
    }
    return adj;
  }

  function bindConflictHoverHighlighting(containerEl, pillAttr, rowAttr) {
    if (!containerEl) return;
    var adj = getActiveConflictAdjacency();
    var pills = Array.prototype.slice.call(containerEl.querySelectorAll('[' + pillAttr + ']'));
    var rows = Array.prototype.slice.call(containerEl.querySelectorAll('[' + rowAttr + ']'));
    if (!pills.length) return;

    var allowEM = !!($('twoPeriodMode') && $('twoPeriodMode').checked && $('allowEasyMediumSameDay') && $('allowEasyMediumSameDay').checked);
    function clearHover() {
      for (var i = 0; i < pills.length; i++) {
        pills[i].classList.remove('hover-source');
        pills[i].classList.remove('hover-conflict');
      }
      for (var j = 0; j < rows.length; j++) {
        rows[j].classList.remove('hover-conflict-day');
        rows[j].classList.remove('hover-warn-day');
        rows[j].classList.remove('hover-safe-day');
      }
    }

    function applyHover(courseName, srcPill) {
      clearHover();
      var confs = adj[courseName] || {};
      srcPill.classList.add('hover-source');
      var srcRow = srcPill.closest('[' + rowAttr + ']');
      var isTwoPeriodGrid = rows.some(function (r) { return (r.getAttribute(rowAttr) || '').indexOf('|') >= 0; });
      var conflictRows = new Set();
      var warnRows = new Set();
      var forbiddenDays = new Set();
      var warnDays = new Set();
      for (var i = 0; i < pills.length; i++) {
        var p = pills[i];
        var cn = p.getAttribute(pillAttr);
        if (cn && confs[cn]) {
          p.classList.add('hover-conflict');
          var r = p.closest('[' + rowAttr + ']');
          if (r) {
            conflictRows.add(r);
            if (isTwoPeriodGrid) {
              var rVal = r.getAttribute(rowAttr) || '';
              var rDay = stripSlotDate(rVal);
              var pol = window.Core.sameDayPairPolicy(state.difficulties[courseName], state.difficulties[cn], allowEM);
              if (!pol.allowed) forbiddenDays.add(rDay);
              else warnDays.add(rDay);
            }
          }
        }
      }
      for (var j = 0; j < rows.length; j++) {
        var row = rows[j];
        if (row === srcRow) continue;
        var rv = row.getAttribute(rowAttr) || '';
        var rDay = stripSlotDate(rv);
        if (conflictRows.has(row) || (isTwoPeriodGrid && forbiddenDays.has(rDay))) {
          row.classList.add('hover-conflict-day');
        } else if (isTwoPeriodGrid && warnDays.has(rDay)) {
          row.classList.add('hover-warn-day');
        } else {
          row.classList.add('hover-safe-day');
        }
      }
    }

    var activeCourse = null;
    pills.forEach(function (pill) {
      var cn = pill.getAttribute(pillAttr);
      pill.addEventListener('click', function (e) {
        e.stopPropagation();
        if (activeCourse === cn) {
          activeCourse = null;
          clearHover();
        } else {
          activeCourse = cn;
          applyHover(cn, pill);
        }
      });
    });
    containerEl.addEventListener('click', function (e) {
      if (!e.target.closest('[' + pillAttr + ']')) {
        if (activeCourse !== null) {
          activeCourse = null;
          clearHover();
        }
      }
    });
  }

  function nextSuggestedIsoDate(datesArr) {
    if (!datesArr || !datesArr.length) return todayLocalIso(1);
    var last = datesArr[datesArr.length - 1];
    try {
      var ord = window.Core.isoToOrdinal(last) + 1;
      return window.Core.ordinalToIso(ord);
    } catch (_) {
      return todayLocalIso(1);
    }
  }

  function renderEvaluationDetail(item) {
    if (!item) return;
    if (!item._originalSchedule) {
      item._originalSchedule = Object.assign({}, item.schedule || {});
      item._originalData = item.data;
      item._history = [];
      item._redo = [];
    }
    if (!item._redo) item._redo = [];
    var data = item.data;
    var missingList = data.missing_course_registrations || [];
    var missingCoursesSet = new Set(missingList.map(function (m) { return m.course; }));
    var missingCoursesArr = Array.from(missingCoursesSet).sort();

    var metrics = [
      [tr('نقاط الضرر', 'Penalty Score'), data.objective_score !== undefined ? data.objective_score : '—', tr('مجموع العقوبات الموزونة لجميع الطلاب (الأقل أفضل).', 'Total weighted student discomfort (lower is better).')],
      [tr('مؤشر الجودة العام', 'Global Quality'), data.global_quality_index !== undefined ? (data.global_quality_index + '%') : '—', tr('نسبة معيارية من 100% منسوبة لأسوأ ضرر نظري ممكن W_max (95%+ ممتاز).', '0–100% score normalized against worst-case W_max (95%+ is excellent).')],
      [tr('متوسط الضرر/طالب', 'Penalty/Student'), data.penalty_per_student !== undefined ? data.penalty_per_student : '—', tr('نقاط الضرر مقسومة على عدد الطلاب المُقيّمين.', 'Total penalty divided by evaluated students.')],
      [tr('استيفاء وقت المذاكرة', 'Prep Time Met'), data.prep_satisfaction_pct !== undefined ? (data.prep_satisfaction_pct + '%') : '—', tr('نسبة الامتحانات التي توفر قبلها أيام المذاكرة المستهدفة.', '% of non-first exams meeting target study days.')],
      [tr('أيام الامتحانات', 'Exam Days'), data.scheduled_days, tr('عدد الأيام الفعلية التي تحتوي على امتحانات.', 'Distinct days with scheduled exams.')],
      [tr('أقصى عدد طلاب في يوم', 'Max Students/Day'), data.max_daily_students || 0, tr('أكبر عدد طلاب يمتحنون في يوم واحد (سعة القاعات).', 'Peak student sittings on a single day.')],
      [tr('أزواج التعارض', 'Conflict Pairs'), data.conflict_pair_count, tr('أزواج مواد متعارضة في نفس اليوم (يجب أن يكون 0).', 'Same-day conflicting course pairs (must be 0).')],
      [tr('طلاب 3+ أيام متتالية', '3+ Consecutive Days'), data.students_with_3plus_consecutive_days, tr('طلاب لديهم 3 امتحانات متتالية أو أكثر بلا راحة.', 'Students with 3+ back-to-back exam days.')],
      [tr('طلاب بتتاليات متعددة (2+2)', 'Multi-Consec (2+2)'), data.students_with_multi_consecutive_pairs || 0, tr('طلاب يتكرر لديهم تتالي يومين أكثر من مرة.', 'Students with 2+ separate consecutive exam pairs.')],
      [tr('طلاب بامتحانات متتالية', 'Consecutive Students'), data.consecutive_student_count, tr('طلاب لديهم امتحانان متتاليان مرة واحدة على الأقل.', 'Students with at least one 0-day gap.')],
      [tr('نقص استعداد الصعوبة', 'Prep Shortfalls'), data.difficulty_preparation_shortfalls, tr('عدد حالات الامتحانات الأقل من أيام المذاكرة المستهدفة.', 'Count of exams below target study days.')],
      [tr('متوسط أيام المذاكرة', 'Avg Study Days'), data.average_full_study_days_between_exams === null ? '—' : data.average_full_study_days_between_exams.toFixed(2), tr('متوسط أيام المذاكرة الفعلية بين كل امتحانين للطالب.', 'Average effective study days between consecutive exams.')]
    ];
    if (data.two_period_mode_applied) {
      metrics.push([tr('طلاب بامتحانين نفس اليوم', 'Same-Day Double Exams'), data.same_day_double_exam_students || 0, tr('عدد الطلاب الذين لديهم امتحانان في فترتين مختلفتين في نفس اليوم.', 'Students with two exams in different periods on the same day.')]);
    }

    // Build editable schedule table: scheduled dates + unscheduled written courses row
    var cmpTwoP = scheduleHasPeriods(item.schedule || {}) || !!item._manualTwoPeriod;
    var byD = buildByDateMap(item.schedule || {});
    var byS = cmpTwoP ? buildBySlotMap(item.schedule || {}) : {};
    if (!item._extraDates) item._extraDates = [];
    var cmpExtraSet = new Set(item._extraDates);
    var cmpDateSet = {};
    Object.keys(byD).forEach(function (d) { cmpDateSet[d] = true; });
    item._extraDates.forEach(function (d) { if (d) cmpDateSet[d] = true; });
    var sortedDates = Object.keys(cmpDateSet).sort();
    var cCounts = data.course_student_counts || {};
    var renderCmpPill = function (c) {
      return '<span class="course-pill" draggable="true" data-cmp-drag="' + escapeHtml(c) + '" title="' + tr('اسحب المادة لنقلها ليوم/فترة أخرى أو للأسفل لإزالتها · اضغط لتمييز المواد المتعارضة', 'Drag to move or drop in Unscheduled tray · Click to highlight conflicts') + '">' +
        escapeHtml(c) + ' <span class="course-cnt-subtle">(' + (cCounts[c] || 0) + ')</span>' +
        '<button type="button" class="pill-unsched-btn" data-cmp-unsched="' + escapeHtml(c) + '" title="' + tr('إزالة المادة من الجدول (تركها بدون تاريخ)', 'Remove from schedule (move to Unscheduled)') + '">×</button></span>';
    };
    var schedRowsHtml = sortedDates.map(function (d) {
      var dayCs = byD[d] || [];
      var rmBtn = (!dayCs.length && cmpExtraSet.has(d))
        ? '<button type="button" class="rm-day-btn" data-cmp-rm-day="' + escapeHtml(d) + '" title="' + tr('حذف هذا اليوم الفارغ', 'Remove this empty day') + '">×</button>'
        : '';
      var swapPBtn = (cmpTwoP && dayCs.length)
        ? '<button type="button" class="swap-p-btn" data-cmp-swap-p="' + escapeHtml(d) + '" title="' + tr('تبديل الفترة الأولى بالثانية في هذا اليوم', 'Swap Period 1 & Period 2 on this day') + '">⇄</button>'
        : '';
      var dayTd = '<td class="day-drag-cell" draggable="true" data-cmp-day-drag="' + escapeHtml(d) + '" title="' + tr('اسحب هذا اليوم وأفلته فوق يوم آخر لتبديل اليومين بالكامل', 'Drag this day onto another day to swap both days') + '"><span class="day-grip">⋮⋮</span><b>' + escapeHtml(arDayName(d)) + '</b> <span class="day-sub">' + escapeHtml(d) + '</span>' + rmBtn + '</td>';
      if (cmpTwoP) {
        var p1Cs = byS[d + '|1'] || [];
        var p2Cs = byS[d + '|2'] || [];
        var p1Html = p1Cs.length ? p1Cs.map(renderCmpPill).join('') : '<span class="muted">' + tr('فترة 1 فارغة', 'Empty P1') + '</span>';
        var p2Html = p2Cs.length ? p2Cs.map(renderCmpPill).join('') : '<span class="muted">' + tr('فترة 2 فارغة', 'Empty P2') + '</span>';
        return '<tr class="drop-row" data-cmp-day-row="' + escapeHtml(d) + '">' + dayTd +
          '<td class="period-cell" data-cmp-drop="' + escapeHtml(d + '|1') + '">' + p1Html + '</td>' +
          '<td class="swap-col">' + swapPBtn + '</td>' +
          '<td class="period-cell" data-cmp-drop="' + escapeHtml(d + '|2') + '">' + p2Html + '</td></tr>';
      }
      var pills = dayCs.length
        ? dayCs.map(renderCmpPill).join('')
        : '<span class="muted">' + tr('يوم فارغ مضاف — اسحب مادة هنا', 'Added empty day — drag a course here') + '</span>';
      return '<tr class="drop-row" data-cmp-drop="' + escapeHtml(d) + '">' + dayTd + '<td>' + pills + '</td></tr>';
    }).join('');

    var unschedColSpan = cmpTwoP ? ' colspan="3"' : '';
    var unschedContent = missingCoursesArr.length
      ? missingCoursesArr.map(function (c) {
          var cntU = cCounts[c] !== undefined ? cCounts[c] : 0;
          return '<span class="course-pill conflict-pill" draggable="true" data-cmp-drag="' + escapeHtml(c) + '" title="' + tr('اضغط لتمييز الأيام الآمنة (أخضر) والمتعارضة (أحمر) · اسحب المادة لإسقاطها في أي يوم بالجدول', 'Click to highlight safe (green) & conflicting (red) days · Drag onto any date row') + '">' + escapeHtml(c) + ' <span class="course-cnt-subtle">(' + cntU + ')</span></span>';
        }).join('')
      : '<span class="muted">' + tr('جميع المواد مجدولة ✓ — اسحب أي مادة هنا لإزالتها من الجدول (بدون تاريخ)، أو اضغط × على المادة.', 'All courses scheduled ✓ — drag any course here to unschedule it, or click × on a course.') + '</span>';
    schedRowsHtml += '<tr class="unsched-drop-row" data-cmp-unsched-drop="1"><td><span class="badge ' + (missingCoursesArr.length ? 'badge-red' : 'badge-green') + '">' + tr('مواد بدون تاريخ', 'Unscheduled') + ' (' + missingCoursesArr.length + ')</span></td><td' + unschedColSpan + '>' + unschedContent + '</td></tr>';

    // Course selector for editing: all written exam courses (scheduled & missing)
    var allWritten = writtenCourses();
    var editableCourses = allWritten.length ? allWritten : Object.keys(item.schedule || {}).sort();
    var courseOptsHtml = editableCourses.map(function (c) {
      var curD = (item.schedule && item.schedule[c]) ? item.schedule[c] : tr('بدون تاريخ', 'No date');
      return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + ' (' + escapeHtml(curD) + ')</option>';
    }).join('');

    var defaultDateVal = (item.schedule && editableCourses[0] && item.schedule[editableCourses[0]])
      ? item.schedule[editableCourses[0]]
      : ($('start') && $('start').value ? $('start').value : todayLocalIso(0));

    var histLen = item._history ? item._history.length : 0;

    $('report').innerHTML =
      (state.comparedSchedules.length > 1
        ? '<div class="detail-tabs"><b>' + tr('اختر الجدول لعرض تفاصيله وتعديله:', 'Select schedule to inspect or edit:') + '</b> ' +
          state.comparedSchedules.map(function (it, i) {
            return '<button type="button" class="' + (i === state.activeCompareIdx ? 'active' : '') + '" data-switch-detail="' + i + '">' + escapeHtml(it.label) + '</button>';
          }).join('') + '</div>'
        : '') +
      '<div class="flex-between"><h3>' + tr('تفاصيل التقييم: ', 'Evaluation Details: ') + escapeHtml(item.label) + '</h3>' +
      '<div class="btn-row">' +
        '<button type="button" id="cmpExportXlsx" style="background:#147c66;color:#fff;">' + tr('📊 تصدير Excel', '📊 Export Excel') + '</button>' +
        '<button type="button" id="cmpPrintPdfBtn" style="background:#475569;color:#fff;">' + tr('🖨️ طباعة / PDF', '🖨️ Print / PDF') + '</button>' +
      '</div></div>' +
      renderMetricCards(metrics) + renderMetricsGuideHtml() +
      '<p class="' + (data.valid ? 'success' : 'danger') + '">' +
        (data.valid
          ? tr('الجدول مستوفٍ لجميع القيود (بلا تعارضات، وبلا مواد ناقصة، وضمن السعة والقيود الصارمة).', 'Schedule satisfies all constraints (no conflicts, no missing courses, within capacity and hard rules).')
          : (function () {
              var issues = [];
              if (missingCoursesArr.length) issues.push(tr(missingCoursesArr.length + ' مواد بدون تاريخ مكتمل (' + missingCoursesArr.join('، ') + ')', missingCoursesArr.length + ' course(s) missing date'));
              if (data.conflict_pair_count > 0) issues.push(tr(data.conflict_pair_count + ' تعارضات في نفس اليوم', data.conflict_pair_count + ' same-day conflict(s)'));
              if (data.days_exceeding_capacity && data.days_exceeding_capacity.length) issues.push(tr('تجاوز السعة اليومية في ' + data.days_exceeding_capacity.length + ' يوم', 'Capacity exceeded on ' + data.days_exceeding_capacity.length + ' day(s)'));
              if (data.hard_c3_violated) issues.push(tr('مخالفة قيد Hard: ' + data.students_with_3plus_consecutive_days + ' طالب بـ 3 أيام متتالية', 'Hard C3 violated: ' + data.students_with_3plus_consecutive_days + ' student(s) with 3+ consecutive days'));
              if (data.titanium_violations && data.titanium_violations.length) issues.push(tr('مخالفة مجموعة نفس اليوم (' + data.titanium_violations.length + ')', 'Same-day group violation (' + data.titanium_violations.length + ')'));
              if (data.date_constraint_violations && data.date_constraint_violations.length) issues.push(tr('مخالفة قيود أيام مواد معينة (' + data.date_constraint_violations.length + ')', 'Course date constraint violation (' + data.date_constraint_violations.length + ')'));
              return '⚠️ ' + issues.join(' · ');
            })()) +
      '</p>' +
      '<p>' + tr('الفترة: ', 'Date Range: ') + escapeHtml((data.start_date || '—') + ' → ' + (data.end_date || '—')) + ' · ' + tr('مواد غير تحريرية مستبعدة: ', 'Non-written courses excluded: ') + data.non_exam_course_count + (data.unknown_scheduled_courses && data.unknown_scheduled_courses.length ? ' · ' + tr('مواد غير معروفة في التسجيلات: ', 'Unknown courses: ') + escapeHtml(data.unknown_scheduled_courses.join('، ')) : '') + '</p>' +
      '<h3>' + tr('مواعيد الجدول الحالية', 'Current Schedule Dates') + '</h3>' +
      '<div class="edit-toolbar">' +
        '<div class="btn-row">' +
          '<button type="button" id="cmpUndoBtn" ' + (histLen ? '' : 'disabled') + '>' + tr('↩️ تراجع', '↩️ Undo') + ' (' + histLen + ')</button>' +
          '<button type="button" id="cmpRedoBtn" ' + (item._redo.length ? '' : 'disabled') + '>' + tr('↪️ إعادة', '↪️ Redo') + ' (' + item._redo.length + ')</button>' +
          '<button type="button" id="cmpResetBtn" ' + ((histLen || item._redo.length) ? '' : 'disabled') + '>' + tr('🔄 استعادة الجدول الأصلي', '🔄 Reset to Original') + '</button>' +
          '<button type="button" id="cmpToggleTwoPBtn" style="background:#0369a1;color:#fff;">' + (cmpTwoP ? tr('📅 دمج في فترة واحدة', '📅 Merge to 1 Period') : tr('🕒 فتح نظام الفترتين للتعديل', '🕒 Enable 2-Period Editing')) + '</button>' +
          (cmpTwoP ? '<button type="button" id="cmpConsolidateBtn" style="background:#0f766e;color:#fff;">' + tr('🧹 تجميع الفترتين تلقائيًا', '🧹 Auto-Consolidate Periods') + '</button>' : '') +
        '</div>' +
        '<div class="add-day-inline">' +
          '<input type="date" id="cmpAddDayInput" value="' + escapeHtml(nextSuggestedIsoDate(sortedDates)) + '">' +
          '<button type="button" id="cmpAddDayBtn" style="background:#0f766e;color:#fff;">' + tr('➕ إضافة يوم للجدول', '➕ Add Day') + '</button>' +
        '</div>' +
        '<span class="muted">' + tr('💡 اضغط على أي مادة (مجدولة أو غير مجدولة) لتمييز الأيام الآمنة (أخضر) والمتعارضة (أحمر) · اسحبها لأي يوم، أو اضغط × لإزالتها للأسفل.', '💡 Click any course (scheduled or unscheduled) to highlight safe (green) & conflicting (red) days · Drag to any day, or click × to unschedule.') + '</span>' +
      '</div>' +
      '<table><tr><th>' + tr('اليوم والتاريخ', 'Day & Date') + '</th>' + (cmpTwoP ? ('<th>' + tr('الفترة الأولى', 'Period 1') + '</th><th class="swap-col" title="' + tr('تبديل الفترتين', 'Swap Periods') + '">⇄</th><th>' + tr('الفترة الثانية', 'Period 2') + '</th>') : ('<th>' + tr('المواد', 'Courses') + '</th>')) + '</tr>' + schedRowsHtml + '</table>' +
      '<div class="manual-edit-box"><h4 style="margin:0 0 8px;">' + tr('✏️ تعديل تواريخ مواد هذا الجدول (إضافة / تغيير / حذف تاريخ مادة)', '✏️ Edit Course Dates in This Schedule (set, change, or clear date)') + '</h4>' +
      '<div class="grid" style="margin:8px 0;">' +
        '<label>' + tr('اختر المادة', 'Select Course') + '<select id="cmpEditCourse">' + courseOptsHtml + '</select></label>' +
        '<label>' + tr('التاريخ الجديد', 'New Date') + '<input id="cmpEditDate" type="date" value="' + escapeHtml(stripSlotDate(defaultDateVal)) + '"></label>' +
      '</div>' +
      '<div class="btn-row">' +
        '<button type="button" id="cmpApplyDateBtn" style="background:#0284c7;color:#fff;">' + tr('حفظ التاريخ وإعادة التقييم', 'Save Date & Re-evaluate') + '</button>' +
        '<button type="button" id="cmpClearDateBtn" style="background:#fdecec;color:#b42318;">' + tr('إزالة تاريخ المادة', 'Clear Course Date') + '</button>' +
      '</div>' +
      '<hr style="border:0;border-top:1px solid #cbd5e1;margin:12px 0;">' +
      '<h4 style="margin:0 0 8px;">' + tr('📆 نقل يوم كامل أو تبديل يومين كاملين', '📆 Move Full Day or Swap Two Full Days') + '</h4>' +
      '<div class="grid" style="margin:8px 0;">' +
        '<label>' + tr('اليوم الأول (المصدر)', 'Day A (Source)') + '<select id="cmpDayA">' + sortedDates.map(function (d) { return '<option value="' + escapeHtml(d) + '">' + escapeHtml(arDayName(d) + ' · ' + d + ' (' + (byD[d] ? byD[d].length : 0) + ')') + '</option>'; }).join('') + '</select></label>' +
        '<label>' + tr('اليوم الثاني (الهدف)', 'Day B (Target)') + '<input id="cmpDayB" type="date" value="' + escapeHtml(sortedDates[1] || sortedDates[0] || stripSlotDate(defaultDateVal)) + '"></label>' +
      '</div>' +
      '<div class="btn-row">' +
        '<button type="button" id="cmpSwapDaysBtn" style="background:#0f766e;color:#fff;">' + tr('⇄ تبديل اليومين بالكامل', '⇄ Swap Both Days') + '</button>' +
        '<button type="button" id="cmpMoveDayBtn" style="background:#0369a1;color:#fff;">' + tr('➡ نقل جميع مواد اليوم الأول إلى الثاني', '➡ Move All Day A Courses to Day B') + '</button>' +
      '</div>' +
      '<div id="cmpEditMsg" class="muted" style="margin-top:8px;"></div></div>' +
      '<h3>' + tr('تفاصيل التعارضات', 'Conflict Details') + '</h3>' + (data.conflicts.length ? '<table><tr><th>' + tr('المادة الأولى', 'Course A') + '</th><th>' + tr('المادة الثانية', 'Course B') + '</th><th>' + tr('الطلاب', 'Students') + '</th></tr>' + data.conflicts.map(function (x) { return '<tr><td>' + escapeHtml(x.course_a) + '</td><td>' + escapeHtml(x.course_b) + '</td><td>' + x.affected_students + '</td></tr>'; }).join('') + '</table>' : '<p class="success">' + tr('لا توجد تعارضات.', 'No conflicts.') + '</p>') +
      '<h3>' + tr('حالات الطلاب الأكثر ضغطًا (اضغط «عرض الجدول» لأي طالب)', 'Most Pressured Students (click View for any student)') + '</h3>' + renderWorstStudentsHtml(data.all_student_cases || data.worst_student_cases, 'evalStudentSearch');

    bindStudentTableInteractions('evalStudentSearch', $('report'), data.all_student_cases || data.worst_student_cases, item.schedule);

    $('report').querySelectorAll('[data-switch-detail]').forEach(function (b) {
      b.onclick = function () {
        state.activeCompareIdx = Number(b.getAttribute('data-switch-detail'));
        renderComparisonTable();
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
      };
    });

    if ($('cmpEditCourse') && $('cmpEditDate')) {
      $('cmpEditCourse').onchange = function () {
        var c = $('cmpEditCourse').value;
        if (item.schedule && item.schedule[c]) $('cmpEditDate').value = stripSlotDate(item.schedule[c]);
      };
    }

    function commitComparedSchedule(nextSched) {
      try {
        item._history.push({ schedule: Object.assign({}, item.schedule || {}), data: item.data });
        item._redo = [];
        item.schedule = nextSched;
        readTargetsFromUI();
        var cmpEvalOpts = Object.assign({}, getEvalOptions(), { twoPeriodMode: scheduleHasPeriods(item.schedule) || !!item._manualTwoPeriod });
        item.data = window.Core.evaluateSchedule(
          item.schedule, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), cmpEvalOpts
        );
        renderComparisonTable();
        renderEvaluationDetail(item);
      } catch (err) {
        if ($('cmpEditMsg')) $('cmpEditMsg').textContent = '⚠️ ' + (err.message || String(err));
      }
    }

    if ($('cmpApplyDateBtn')) {
      $('cmpApplyDateBtn').onclick = function () {
        var c = $('cmpEditCourse').value;
        var dVal = $('cmpEditDate').value;
        if (!c || !dVal) {
          if ($('cmpEditMsg')) $('cmpEditMsg').textContent = tr('اختر المادة والتاريخ أولًا.', 'Select course and date first.');
          return;
        }
        var nextSched = Object.assign({}, item.schedule || {});
        nextSched[c] = (cmpTwoP && dVal.indexOf('|') < 0) ? (dVal + '|1') : dVal;
        commitComparedSchedule(nextSched);
      };
    }

    if ($('cmpClearDateBtn')) {
      $('cmpClearDateBtn').onclick = function () {
        var c = $('cmpEditCourse').value;
        if (!c) return;
        var nextSched = Object.assign({}, item.schedule || {});
        delete nextSched[c];
        commitComparedSchedule(nextSched);
      };
    }

    if ($('cmpUndoBtn')) {
      $('cmpUndoBtn').onclick = function () {
        if (!item._history || !item._history.length) return;
        item._redo.push({ schedule: Object.assign({}, item.schedule || {}), data: item.data });
        var prev = item._history.pop();
        item.schedule = prev.schedule;
        item.data = prev.data;
        renderComparisonTable();
        renderEvaluationDetail(item);
      };
    }

    if ($('cmpRedoBtn')) {
      $('cmpRedoBtn').onclick = function () {
        if (!item._redo || !item._redo.length) return;
        item._history.push({ schedule: Object.assign({}, item.schedule || {}), data: item.data });
        var nxt = item._redo.pop();
        item.schedule = nxt.schedule;
        item.data = nxt.data;
        renderComparisonTable();
        renderEvaluationDetail(item);
      };
    }

    if ($('cmpResetBtn')) {
      $('cmpResetBtn').onclick = function () {
        if (!item._originalSchedule) return;
        item._history = [];
        item._redo = [];
        item.schedule = Object.assign({}, item._originalSchedule);
        item.data = item._originalData;
        renderComparisonTable();
        renderEvaluationDetail(item);
      };
    }

    if ($('cmpSwapDaysBtn')) {
      $('cmpSwapDaysBtn').onclick = function () {
        var dA = $('cmpDayA') ? $('cmpDayA').value : '';
        var dB = $('cmpDayB') ? $('cmpDayB').value : '';
        if (!dA || !dB || dA === dB) {
          if ($('cmpEditMsg')) $('cmpEditMsg').textContent = tr('اختر يومين مختلفين للتبديل.', 'Select two different days to swap.');
          return;
        }
        var swRes = swapTwoDaysInSchedule(item.schedule || {}, dA, dB);
        if (swRes.changed) commitComparedSchedule(swRes.schedule);
      };
    }

    if ($('cmpMoveDayBtn')) {
      $('cmpMoveDayBtn').onclick = function () {
        var dA = $('cmpDayA') ? $('cmpDayA').value : '';
        var dB = $('cmpDayB') ? $('cmpDayB').value : '';
        if (!dA || !dB || dA === dB) {
          if ($('cmpEditMsg')) $('cmpEditMsg').textContent = tr('اختر يومين مختلفين للنقل.', 'Select two different days to move.');
          return;
        }
        var mvRes = moveDayInSchedule(item.schedule || {}, dA, dB);
        if (mvRes.changed) commitComparedSchedule(mvRes.schedule);
      };
    }

    // Bind Drag & Drop (Courses AND Full Days) inside Compare/Evaluate schedule table
    var cmpDraggedCourse = null;
    var cmpDraggedDay = null;
    $('report').querySelectorAll('[data-cmp-drag]').forEach(function (pill) {
      pill.ondragstart = function (e) {
        e.stopPropagation();
        cmpDraggedDay = null;
        cmpDraggedCourse = pill.getAttribute('data-cmp-drag');
        pill.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', 'COURSE:' + cmpDraggedCourse);
        }
      };
      pill.ondragend = function () {
        cmpDraggedCourse = null;
        pill.classList.remove('dragging');
        $('report').querySelectorAll('.drop-over,.day-drop-over').forEach(function (r) { r.classList.remove('drop-over'); r.classList.remove('day-drop-over'); });
      };
    });
    $('report').querySelectorAll('[data-cmp-day-drag]').forEach(function (cell) {
      cell.ondragstart = function (e) {
        cmpDraggedCourse = null;
        cmpDraggedDay = cell.getAttribute('data-cmp-day-drag');
        var trEl = cell.closest('tr');
        if (trEl) trEl.classList.add('day-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', 'DAY:' + cmpDraggedDay);
        }
      };
      cell.ondragend = function () {
        cmpDraggedDay = null;
        $('report').querySelectorAll('.day-dragging,.drop-over,.day-drop-over').forEach(function (r) {
          r.classList.remove('day-dragging'); r.classList.remove('drop-over'); r.classList.remove('day-drop-over');
        });
      };
    });
    $('report').querySelectorAll('[data-cmp-drop]').forEach(function (row) {
      row.ondragover = function (e) {
        e.preventDefault();
        row.classList.add(cmpDraggedDay ? 'day-drop-over' : 'drop-over');
      };
      row.ondragleave = function () {
        row.classList.remove('drop-over');
        row.classList.remove('day-drop-over');
      };
      row.ondrop = function (e) {
        e.preventDefault();
        row.classList.remove('drop-over');
        row.classList.remove('day-drop-over');
        var targetDate = row.getAttribute('data-cmp-drop');
        var rawTransfer = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
        var srcDay = cmpDraggedDay || (rawTransfer.indexOf('DAY:') === 0 ? rawTransfer.slice(4) : null);
        if (srcDay) {
          var targetCalDay = stripSlotDate(targetDate);
          if (targetCalDay && srcDay !== targetCalDay) {
            var swDrop = swapTwoDaysInSchedule(item.schedule || {}, srcDay, targetCalDay);
            if (swDrop.changed) commitComparedSchedule(swDrop.schedule);
          }
          return;
        }
        var cName = cmpDraggedCourse || (rawTransfer.indexOf('COURSE:') === 0 ? rawTransfer.slice(7) : '');
        if (cName && targetDate && (!item.schedule || item.schedule[cName] !== targetDate)) {
          var nextSched = Object.assign({}, item.schedule || {});
          nextSched[cName] = targetDate;
          commitComparedSchedule(nextSched);
        }
      };
    });
    bindConflictHoverHighlighting($('report'), 'data-cmp-drag', 'data-cmp-drop');
    $('report').querySelectorAll('[data-cmp-unsched]').forEach(function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation();
        var cn = btn.getAttribute('data-cmp-unsched');
        if (!cn || !item.schedule || item.schedule[cn] === undefined) return;
        var nextS = Object.assign({}, item.schedule);
        delete nextS[cn];
        commitComparedSchedule(nextS);
      };
    });
    $('report').querySelectorAll('[data-cmp-unsched-drop]').forEach(function (uRow) {
      uRow.ondragover = function (e) {
        if (cmpDraggedDay) return;
        e.preventDefault();
        uRow.classList.add('drop-over');
      };
      uRow.ondragleave = function () {
        uRow.classList.remove('drop-over');
      };
      uRow.ondrop = function (e) {
        e.preventDefault();
        uRow.classList.remove('drop-over');
        if (cmpDraggedDay) return;
        var rawT = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
        if (rawT.indexOf('DAY:') === 0) return;
        var cn = cmpDraggedCourse || (rawT.indexOf('COURSE:') === 0 ? rawT.slice(7) : '');
        if (cn && item.schedule && item.schedule[cn] !== undefined) {
          var nextS = Object.assign({}, item.schedule);
          delete nextS[cn];
          commitComparedSchedule(nextS);
        }
      };
    });
    if ($('cmpAddDayBtn')) {
      $('cmpAddDayBtn').onclick = function () {
        var dVal = $('cmpAddDayInput') ? $('cmpAddDayInput').value : '';
        if (!dVal) return;
        if (!item._extraDates) item._extraDates = [];
        if (item._extraDates.indexOf(dVal) < 0) item._extraDates.push(dVal);
        renderEvaluationDetail(item);
      };
    }
    $('report').querySelectorAll('[data-cmp-rm-day]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var dt = b.getAttribute('data-cmp-rm-day');
        if (item._extraDates) item._extraDates = item._extraDates.filter(function (x) { return x !== dt; });
        renderEvaluationDetail(item);
      };
    });
    $('report').querySelectorAll('[data-cmp-swap-p]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var dt = b.getAttribute('data-cmp-swap-p');
        var resSw = swapPeriodsInDay(item.schedule || {}, dt);
        if (resSw.changed) commitComparedSchedule(resSw.schedule);
      };
    });
    if ($('cmpToggleTwoPBtn')) {
      $('cmpToggleTwoPBtn').onclick = function () {
        item._manualTwoPeriod = !cmpTwoP;
        var nextS = cmpTwoP ? convertScheduleToOnePeriod(item.schedule || {}) : convertScheduleToTwoPeriod(item.schedule || {});
        commitComparedSchedule(nextS);
      };
    }
    if ($('cmpConsolidateBtn')) {
      $('cmpConsolidateBtn').onclick = function () {
        var cRes = window.SolverClient.consolidateScheduleObj(item.schedule || {}, getActiveConflictAdjacency(), data.course_student_counts || {}, getMaxStudentsPerDay());
        if (cRes.moved > 0) commitComparedSchedule(cRes.schedule);
        else if ($('cmpEditMsg')) $('cmpEditMsg').textContent = tr('جميع المواد مجمّعة بالفعل في الفترة الأولى بأفضل شكل ممكن.', 'All courses are already optimally consolidated into Period 1.');
      };
    }

    if ($('cmpExportXlsx')) {
      $('cmpExportXlsx').onclick = function () {
        exportScheduleXlsx(item.schedule || {}, item.label, data.course_student_counts || {}, false);
      };
    }
    if ($('cmpPrintPdfBtn')) {
      $('cmpPrintPdfBtn').onclick = function () {
        printPrettySchedule(cmpTwoP ? byS : byD, data, item.label, false);
      };
    }
  }

  $('clearCompareBtn').onclick = function () {
    state.comparedSchedules = [];
    state.activeCompareIdx = -1;
    renderComparisonTable();
    $('report').innerHTML = '';
  };

  $('runEval').onclick = async function () {
    try {
      if (!state.registrations) throw new Error(tr('استورد بيانات الطلاب أولًا من تبويب بيانات الطلاب والمواد.', 'Please import student registrations first from the Students & Courses tab.'));
      var file = $('scheduleFile').files[0];
      if (!file) throw new Error(tr('اختر ملف الجدول أولًا.', 'Please select a schedule file first.'));
      readCourseSettings();
      var schedule = await parseScheduleFileViaApi(file);
      readTargetsFromUI();
      var data = window.Core.evaluateSchedule(
        schedule, state.registrations, state.difficulties, state.examRequired,
        getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), getEvalOptions()
      );
      var label = $('scheduleLabel').value.trim() || file.name.replace(/\.(csv|xlsx|xlsm|xls)$/i, '');
      state.comparedSchedules.push({ label: label, data: data, schedule: schedule });
      state.activeCompareIdx = state.comparedSchedules.length - 1;
      $('scheduleLabel').value = '';
      renderComparisonTable();
      renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
    } catch (e) { showError('report', e); }
  };

  if ($('createManualScheduleBtn') && $('manualScheduleBox')) {
    $('createManualScheduleBtn').onclick = function () {
      try {
        if (!state.registrations) throw new Error(tr('استورد بيانات الطلاب أولًا من تبويب بيانات الطلاب والمواد.', 'Please import student registrations first from the Students & Courses tab.'));
        var box = $('manualScheduleBox');
        var isHidden = box.classList.contains('hidden');
        if (isHidden) {
          var sDef = ($('start') && $('start').value) ? $('start').value : todayLocalIso(7);
          var eDef = ($('end') && $('end').value && $('end').value >= sDef)
            ? $('end').value
            : window.Core.ordinalToIso(window.Core.isoToOrdinal(sDef) + 14);
          if ($('manualStartDate')) $('manualStartDate').value = sDef;
          if ($('manualEndDate')) $('manualEndDate').value = eDef;
        }
        box.classList.toggle('hidden');
      } catch (e) { showError('report', e); }
    };
  }
  if ($('cancelCreateManualBtn') && $('manualScheduleBox')) {
    $('cancelCreateManualBtn').onclick = function () {
      $('manualScheduleBox').classList.add('hidden');
    };
  }
  if ($('confirmCreateManualBtn')) {
    $('confirmCreateManualBtn').onclick = function () {
      try {
        if (!state.registrations) throw new Error(tr('استورد بيانات الطلاب أولًا من تبويب بيانات الطلاب والمواد.', 'Please import student registrations first from the Students & Courses tab.'));
        var sVal = $('manualStartDate') ? $('manualStartDate').value : '';
        var eVal = $('manualEndDate') ? $('manualEndDate').value : '';
        if (!sVal || !eVal || sVal > eVal) {
          throw new Error(tr('يرجى تحديد تاريخ بداية ونهاية صحيحين للجدول اليدوي.', 'Please select valid start and end dates for the manual schedule.'));
        }
        readCourseSettings();
        readTargetsFromUI();
        var respectH = $('manualRespectHolidays') ? $('manualRespectHolidays').checked : true;
        var blocked = respectH ? getBlockedWeekdays() : [];
        var allH = respectH ? getRegularHolidays().concat(getNonStudyHolidays()) : [];
        var initDates = window.Core.eligibleDates(sVal, eVal, blocked, allH);
        if (!initDates.length) {
          throw new Error(tr('لا توجد أيام متاحة ضمن الفترة المختارة (جميعها إجازات). وسّع الفترة أو ألغِ استبعاد الإجازات.', 'No eligible days found in the selected range (all blocked/holidays). Widen the range or uncheck holiday exclusion.'));
        }
        var emptySched = {};
        var cmpEvalOpts = Object.assign({}, getEvalOptions(), { twoPeriodMode: false });
        var data = window.Core.evaluateSchedule(
          emptySched, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), cmpEvalOpts
        );
        var manualNum = state.comparedSchedules.length + 1;
        var label = ($('scheduleLabel') && $('scheduleLabel').value.trim())
          ? $('scheduleLabel').value.trim()
          : tr('جدول يدوي #' + manualNum, 'Manual Schedule #' + manualNum);
        state.comparedSchedules.push({
          label: label,
          data: data,
          schedule: emptySched,
          _extraDates: initDates,
          _manualTwoPeriod: false
        });
        state.activeCompareIdx = state.comparedSchedules.length - 1;
        if ($('scheduleLabel')) $('scheduleLabel').value = '';
        if ($('manualScheduleBox')) $('manualScheduleBox').classList.add('hidden');
        renderComparisonTable();
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
        if ($('report')) $('report').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) { showError('report', e); }
    };
  }

  // Schedule Generation & Interactive Drag-and-Drop Editor
  function scheduleHasPeriods(scheduleObj) {
    return Object.keys(scheduleObj || {}).some(function (c) { return String(scheduleObj[c] || '').indexOf('|') >= 0; });
  }
  function stripSlotDate(tok) {
    return String(tok || '').split('|')[0];
  }
  function slotPeriodNum(tok) {
    var parts = String(tok || '').split('|');
    return (parts.length > 1 && parts[1] === '2') ? '2' : '1';
  }
  function buildByDateMap(scheduleObj) {
    var byD = {};
    Object.keys(scheduleObj || {}).forEach(function (c) {
      var d = stripSlotDate(scheduleObj[c]);
      if (!d) return;
      (byD[d] = byD[d] || []).push(c);
    });
    Object.keys(byD).forEach(function (d) { byD[d].sort(); });
    return byD;
  }
  function buildBySlotMap(scheduleObj) {
    var byS = {};
    Object.keys(scheduleObj || {}).forEach(function (c) {
      var raw = String(scheduleObj[c] || '');
      if (!raw) return;
      var k = raw.indexOf('|') >= 0 ? raw : (raw + '|1');
      (byS[k] = byS[k] || []).push(c);
    });
    Object.keys(byS).forEach(function (k) { byS[k].sort(); });
    return byS;
  }
  function swapTwoDaysInSchedule(schedObj, dayA, dayB) {
    var updated = Object.assign({}, schedObj || {});
    var changed = false;
    Object.keys(updated).forEach(function (c) {
      var raw = String(updated[c] || '');
      var hasP = raw.indexOf('|') >= 0;
      var iso = stripSlotDate(raw);
      var suffix = hasP ? ('|' + slotPeriodNum(raw)) : '';
      if (iso === dayA) { updated[c] = dayB + suffix; changed = true; }
      else if (iso === dayB) { updated[c] = dayA + suffix; changed = true; }
    });
    return { schedule: updated, changed: changed };
  }
  function swapPeriodsInDay(schedObj, dayIso) {
    var updated = Object.assign({}, schedObj || {});
    var changed = false;
    Object.keys(updated).forEach(function (c) {
      var raw = String(updated[c] || '');
      if (stripSlotDate(raw) === dayIso) {
        var curP = slotPeriodNum(raw);
        updated[c] = dayIso + '|' + (curP === '2' ? '1' : '2');
        changed = true;
      }
    });
    return { schedule: updated, changed: changed };
  }
  function convertScheduleToTwoPeriod(schedObj) {
    var updated = {};
    var adj = getActiveConflictAdjacency();
    var byDay = {};
    Object.keys(schedObj || {}).forEach(function (c) {
      var raw = String(schedObj[c] || '');
      if (!raw) return;
      if (raw.indexOf('|') >= 0) {
        updated[c] = raw;
      } else {
        (byDay[raw] = byDay[raw] || []).push(c);
      }
    });
    Object.keys(byDay).forEach(function (d) {
      var cs = byDay[d].slice().sort();
      var p1 = [];
      cs.forEach(function (c) {
        var confs = adj[c] || {};
        var clashesP1 = p1.some(function (x) { return !!confs[x]; });
        if (clashesP1) {
          updated[c] = d + '|2';
        } else {
          updated[c] = d + '|1';
          p1.push(c);
        }
      });
    });
    return updated;
  }
  function convertScheduleToOnePeriod(schedObj) {
    var updated = {};
    Object.keys(schedObj || {}).forEach(function (c) {
      var raw = String(schedObj[c] || '');
      if (!raw) return;
      updated[c] = stripSlotDate(raw);
    });
    return updated;
  }
  function moveDayInSchedule(schedObj, dayA, dayB) {
    var updated = Object.assign({}, schedObj || {});
    var changed = false;
    Object.keys(updated).forEach(function (c) {
      var raw = String(updated[c] || '');
      var hasP = raw.indexOf('|') >= 0;
      var iso = stripSlotDate(raw);
      var suffix = hasP ? ('|' + slotPeriodNum(raw)) : '';
      if (iso === dayA) { updated[c] = dayB + suffix; changed = true; }
    });
    return { schedule: updated, changed: changed };
  }

  function renderGeneratedSolutions() {
    var res = state.generatedResult;
    if (!res) return;
    var badge = '<span class="status-badge status-' + escapeHtml(res.status) + '">' + tr('حالة المحرك: ', 'Engine Status: ') + escapeHtml(res.status) + '</span>';
    if (!res.solutions || !res.solutions.length) {
      $('generateResult').innerHTML = badge + '<p class="danger">' + escapeHtml(res.message || tr('لم يتم إيجاد حل.', 'No feasible schedule found.')) + '</p>';
      return;
    }
    var sol = res.solutions[state.activeSolutionIdx] || res.solutions[0];
    if (!sol._originalSchedule) {
      sol._originalSchedule = Object.assign({}, sol.schedule);
      sol._originalEval = sol.evaluation;
      sol._history = [];
      sol._redo = [];
    }
    if (!sol._redo) sol._redo = [];
    var ev = sol.evaluation;
    var gapBadge = sol.optimality_gap_pct !== null && sol.optimality_gap_pct !== undefined
      ? ' <span class="badge badge-blue adv-only">' + tr('فجوة الإثبات: ', 'Optimality Gap: ') + sol.optimality_gap_pct + '% (' + tr('الضرر: ', 'Penalty: ') + sol.objective_value + ' / ' + tr('الحد النظري: ', 'Bound: ') + sol.best_bound + ')</span>'
      : '';

    var warnHtml = '';
    if (res.warm_start_warnings && res.warm_start_warnings.length) {
      warnHtml = '<div class="notice" style="margin:10px 0;"><b>⚠️ ' + tr('ملاحظة حول الجدول المبدئي:', 'Warm-Start Notice:') + '</b><br>' +
        res.warm_start_warnings.map(escapeHtml).join('<br>') + '</div>';
    }

    var conflictSet = {};
    var conflictAlertHtml = '';
    var alertItems = [];
    if (ev.conflicts && ev.conflicts.length) {
      ev.conflicts.forEach(function (cf) {
        conflictSet[cf.course_a] = true;
        conflictSet[cf.course_b] = true;
      });
      alertItems.push(tr('تعارض في نفس اليوم (' + ev.conflicts.length + '): ', 'Same-day conflicts (' + ev.conflicts.length + '): ') +
        ev.conflicts.map(function (cf) {
          return escapeHtml(cf.course_a) + ' × ' + escapeHtml(cf.course_b) + ' (' + cf.affected_students + ' ' + tr('طالب', 'students') + ')';
        }).join(' · '));
    }
    if (ev.days_exceeding_capacity && ev.days_exceeding_capacity.length) {
      alertItems.push(tr('تجاوز السعة اليومية في ' + ev.days_exceeding_capacity.length + ' يوم: ', 'Daily capacity exceeded on ' + ev.days_exceeding_capacity.length + ' day(s): ') +
        ev.days_exceeding_capacity.map(function (dc) { return dc.date + ' (' + dc.total_students + '/' + dc.limit + ')'; }).join(' · '));
    }
    if (ev.hard_c3_violated) {
      alertItems.push(tr('مخالفة قيد Hard لـ 3 أيام متتالية: يوجد ' + ev.students_with_3plus_consecutive_days + ' طالب بـ 3+ أيام متتالية (هذا الجدول أفضل محاولة ولا يُصنّف مستوفيًا لوضع Hard).',
        'Hard 3-consecutive-days violation: ' + ev.students_with_3plus_consecutive_days + ' student(s) affected (best-effort attempt, NOT valid in Hard mode).'));
    }
    if (ev.titanium_violations && ev.titanium_violations.length) {
      alertItems.push(tr('مخالفة مجموعة نفس اليوم (' + ev.titanium_violations.length + ').', 'Same-day group violation (' + ev.titanium_violations.length + ').'));
    }
    if (ev.date_constraint_violations && ev.date_constraint_violations.length) {
      alertItems.push(tr('مخالفة قيود أيام مواد معينة (' + ev.date_constraint_violations.length + '): ', 'Course date constraint violations (' + ev.date_constraint_violations.length + '): ') +
        ev.date_constraint_violations.map(function (v) { return escapeHtml(v.course) + ' (' + v.actual + ')'; }).join(' · '));
    }
    if (alertItems.length) {
      conflictAlertHtml = '<div class="conflict-alert">⚠️ ' + alertItems.join('<br>⚠️ ') + '</div>';
    }

    var tabs = '<div class="sol-tabs">' + res.solutions.map(function (s, i) {
      var simTag = (res.solutions.length > 1 && i > 0 && s.similarity_to_best_pct !== undefined)
        ? (' · ' + tr('تشابه ', 'sim ') + s.similarity_to_best_pct + '%')
        : '';
      return '<button type="button" class="' + (i === state.activeSolutionIdx ? 'active' : '') + '" data-sol-idx="' + i + '">' + tr('البديل #', 'Option #') + s.solution_index + ' (' + tr('ضرر: ', 'pen: ') + s.objective_value + ' · ' + tr('3+ متتالي: ', '3+ consec: ') + s.evaluation.students_with_3plus_consecutive_days + simTag + ')</button>';
    }).join('') +
      ' <button type="button" id="continueOptBtn" style="background:#0369a1;color:#fff;">' + tr('🔄 استكمال التحسين من هذا الجدول', '🔄 Continue Optimizing') + '</button>' +
      ' <button type="button" id="sendToCompareBtn">' + tr('إرسال للمقارنة البصرية والتقييم', 'Send to Compare') + '</button>' +
      ' <button type="button" id="exportGenXlsx" style="background:#147c66;color:#fff;">' + tr('📊 تصدير Excel', '📊 Export Excel') + '</button>' +
      ' <button type="button" id="printGenBtn" style="background:#475569;color:#fff;">' + tr('🖨️ طباعة / PDF', '🖨️ Print / PDF') + '</button>' +
      ' <button type="button" id="exportGenCsv">' + tr('تصدير CSV', 'Export CSV') + '</button></div>';

    var currentObj = ev.objective_score !== undefined ? ev.objective_score : sol.objective_value;
    var metrics = [
      [tr('نقاط الضرر', 'Penalty Score'), currentObj !== null && currentObj !== undefined ? currentObj : '—', tr('مجموع العقوبات الموزونة لجميع الطلاب (الأقل أفضل).', 'Total weighted student discomfort (lower is better).')],
      [tr('مؤشر الجودة العام', 'Global Quality'), ev.global_quality_index !== undefined ? (ev.global_quality_index + '%') : '—', tr('نسبة معيارية من 100% منسوبة لأسوأ ضرر نظري ممكن W_max (95%+ ممتاز).', '0–100% score normalized against worst-case W_max (95%+ is excellent).')],
      [tr('متوسط الضرر/طالب', 'Penalty/Student'), ev.penalty_per_student !== undefined ? ev.penalty_per_student : '—', tr('نقاط الضرر مقسومة على عدد الطلاب المُقيّمين.', 'Total penalty divided by evaluated students.')],
      [tr('استيفاء وقت المذاكرة', 'Prep Time Met'), ev.prep_satisfaction_pct !== undefined ? (ev.prep_satisfaction_pct + '%') : '—', tr('نسبة الامتحانات التي توفر قبلها أيام المذاكرة المستهدفة.', '% of non-first exams meeting target study days.')],
      [tr('أيام الامتحانات', 'Exam Days'), ev.scheduled_days, tr('عدد الأيام الفعلية التي تحتوي على امتحانات.', 'Distinct days with scheduled exams.')],
      [tr('من / إلى', 'Date Range'), (ev.start_date || '—') + ' → ' + (ev.end_date || '—'), tr('تاريخ أول وآخر امتحان في هذا البديل.', 'First and last exam dates in this schedule.')],
      [tr('التعارضات', 'Conflicts'), ev.conflict_pair_count, tr('أزواج مواد متعارضة في نفس اليوم (يجب أن يكون 0).', 'Same-day conflicting course pairs (must be 0).')],
      [tr('أقصى طلاب في يوم', 'Max Students/Day'), ev.max_daily_students || 0, tr('أكبر عدد طلاب يمتحنون في يوم واحد (سعة القاعات).', 'Peak student sittings on a single day.')],
      [tr('طلاب 3+ أيام متتالية', '3+ Consecutive Days'), ev.students_with_3plus_consecutive_days, tr('طلاب لديهم 3 امتحانات متتالية أو أكثر بلا راحة.', 'Students with 3+ back-to-back exam days.')],
      [tr('طلاب بتتاليات متعددة (2+2)', 'Multi-Consec (2+2)'), ev.students_with_multi_consecutive_pairs || 0, tr('طلاب يتكرر لديهم تتالي يومين أكثر من مرة.', 'Students with 2+ separate consecutive exam pairs.')],
      [tr('طلاب بامتحانات متتالية', 'Consecutive Students'), ev.consecutive_student_count, tr('طلاب لديهم امتحانان متتاليان مرة واحدة على الأقل.', 'Students with at least one 0-day gap.')],
      [tr('متوسط أيام المذاكرة', 'Avg Study Days'), ev.average_full_study_days_between_exams === null ? '—' : ev.average_full_study_days_between_exams.toFixed(2), tr('متوسط أيام المذاكرة الفعلية بين كل امتحانين للطالب.', 'Average effective study days between consecutive exams.')],
      [tr('نقص استعداد الصعوبة', 'Prep Shortfalls'), ev.difficulty_preparation_shortfalls, tr('عدد حالات الامتحانات الأقل من أيام المذاكرة المستهدفة.', 'Count of exams below target study days.')]
    ];
    if (ev.two_period_mode_applied) {
      metrics.push([tr('طلاب بامتحانين نفس اليوم', 'Same-Day Double Exams'), ev.same_day_double_exam_students || 0, tr('عدد الطلاب الذين لديهم امتحانان في فترتين مختلفتين في نفس اليوم.', 'Students with two exams in different periods on the same day.')]);
    }

    // Combine eligible dates from solver + any dates currently in schedule
    var genTwoP = scheduleHasPeriods(sol.schedule || {});
    if (!sol._extraDates) sol._extraDates = [];
    var extraDateSet = new Set(sol._extraDates);
    var genByDate = buildByDateMap(sol.schedule || {});
    var genBySlot = genTwoP ? buildBySlotMap(sol.schedule || {}) : {};
    var allEligibleSet = {};
    (res.eligible_dates || []).forEach(function (d) { allEligibleSet[d] = true; });
    Object.keys(genByDate).forEach(function (d) { allEligibleSet[d] = true; });
    sol._extraDates.forEach(function (d) { if (d) allEligibleSet[d] = true; });
    var sortedEligibleDates = Object.keys(allEligibleSet).sort();

    var showCounts = !!(state.showCourseCounts || getMaxStudentsPerDay());
    var cCounts = ev.course_student_counts || {};
    var dailyLoads = ev.daily_student_loads || {};
    var slotLoads = ev.slot_student_loads || {};
    var renderGenPill = function (c) {
      var cnt = cCounts[c] !== undefined ? cCounts[c] : 0;
      var cntSpan = showCounts ? ' <span class="course-cnt-subtle">(' + cnt + ')</span>' : '';
      var cls = 'course-pill' + (conflictSet[c] ? ' conflict-pill' : '');
      return '<span class="' + cls + '" draggable="true" data-drag-course="' + escapeHtml(c) + '" title="' + tr('اسحب المادة لنقلها · اضغط لتمييز المواد المتعارضة', 'Drag to move · Click to highlight conflicts') + '">' + escapeHtml(c) + cntSpan + '</span>';
    };
    var rowsHtml = sortedEligibleDates.map(function (d) {
      var dayCourses = genByDate[d] || [];
      var rmBtn = (!dayCourses.length && extraDateSet.has(d))
        ? '<button type="button" class="rm-day-btn" data-gen-rm-day="' + escapeHtml(d) + '" title="' + tr('حذف هذا اليوم الفارغ', 'Remove this empty day') + '">×</button>'
        : '';
      var swapPBtn = (genTwoP && dayCourses.length)
        ? '<button type="button" class="swap-p-btn" data-gen-swap-p="' + escapeHtml(d) + '" title="' + tr('تبديل الفترة الأولى بالثانية في هذا اليوم', 'Swap Period 1 & Period 2 on this day') + '">⇄</button>'
        : '';
      var dayCell = '<td class="day-drag-cell" draggable="true" data-gen-day-drag="' + escapeHtml(d) + '" title="' + tr('اسحب هذا اليوم وأفلته فوق يوم آخر لتبديل اليومين بالكامل', 'Drag this day onto another day to swap both days') + '"><span class="day-grip">⋮⋮</span>' + escapeHtml(arDayName(d)) + rmBtn + '</td><td><b>' + escapeHtml(d) + '</b></td>';
      if (genTwoP) {
        var p1Cs = genBySlot[d + '|1'] || [];
        var p2Cs = genBySlot[d + '|2'] || [];
        var l1 = slotLoads[d + '|1'] || { total_students: 0, exceeds_capacity: false };
        var l2 = slotLoads[d + '|2'] || { total_students: 0, exceeds_capacity: false };
        var p1Load = showCounts && p1Cs.length ? ('<div class="period-load-bar"><span class="badge ' + (l1.exceeds_capacity ? 'badge-red' : 'badge-green') + '">' + l1.total_students + ' ' + tr('طالب', 'students') + (l1.exceeds_capacity ? ' ⚠️' : '') + '</span></div>') : '';
        var p2Load = showCounts && p2Cs.length ? ('<div class="period-load-bar"><span class="badge ' + (l2.exceeds_capacity ? 'badge-red' : 'badge-green') + '">' + l2.total_students + ' ' + tr('طالب', 'students') + (l2.exceeds_capacity ? ' ⚠️' : '') + '</span></div>') : '';
        var p1Html = (p1Cs.length ? p1Cs.map(renderGenPill).join('') : '<span class="muted">' + tr('فترة 1 فارغة — اسحب مادة هنا', 'Empty P1 — drag here') + '</span>') + p1Load;
        var p2Html = (p2Cs.length ? p2Cs.map(renderGenPill).join('') : '<span class="muted">' + tr('فترة 2 فارغة — اسحب مادة هنا', 'Empty P2 — drag here') + '</span>') + p2Load;
        return '<tr class="drop-row" data-gen-day-row="' + escapeHtml(d) + '">' + dayCell +
          '<td class="period-cell" data-drop-date="' + escapeHtml(d + '|1') + '">' + p1Html + '</td>' +
          '<td class="swap-col">' + swapPBtn + '</td>' +
          '<td class="period-cell" data-drop-date="' + escapeHtml(d + '|2') + '">' + p2Html + '</td></tr>';
      }
      var load = dailyLoads[d] || { total_students: 0, exceeds_capacity: false };
      var coursesHtml = dayCourses.length
        ? dayCourses.map(renderGenPill).join('')
        : '<span class="muted">' + tr('يوم متاح فارغ — اسحب مادة هنا', 'Empty eligible day — drag a course here') + '</span>';
      var totTd = '';
      if (showCounts) {
        var totBadge = dayCourses.length
          ? '<span class="badge ' + (load.exceeds_capacity ? 'badge-red' : 'badge-green') + '">' + load.total_students + ' ' + tr('طالب', 'students') + (load.exceeds_capacity ? ' ⚠️' : '') + '</span>'
          : '<span class="muted">0</span>';
        totTd = '<td>' + totBadge + '</td>';
      }
      return '<tr class="drop-row" data-drop-date="' + escapeHtml(d) + '">' + dayCell + '<td>' + coursesHtml + '</td>' + totTd + '</tr>';
    }).join('');

    var histLen = sol._history ? sol._history.length : 0;
    var redoLen = sol._redo ? sol._redo.length : 0;
    var toolbarHtml =
      '<div class="edit-toolbar">' +
        '<div class="btn-row">' +
          '<button type="button" id="undoEditBtn" ' + (histLen ? '' : 'disabled') + '>' + tr('↩️ تراجع', '↩️ Undo') + ' (' + histLen + ')</button>' +
          '<button type="button" id="redoEditBtn" ' + (redoLen ? '' : 'disabled') + '>' + tr('↪️ إعادة', '↪️ Redo') + ' (' + redoLen + ')</button>' +
          '<button type="button" id="resetEditBtn" ' + ((histLen || redoLen) ? '' : 'disabled') + '>' + tr('🔄 استعادة الجدول الأصلي', '🔄 Reset to Original') + '</button>' +
          '<button type="button" id="genToggleTwoPBtn" style="background:#0369a1;color:#fff;">' + (genTwoP ? tr('📅 دمج في فترة واحدة', '📅 Merge to 1 Period') : tr('🕒 فتح نظام الفترتين للتعديل', '🕒 Enable 2-Period Editing')) + '</button>' +
          (genTwoP ? '<button type="button" id="genConsolidateBtn" style="background:#0f766e;color:#fff;">' + tr('🧹 تجميع الفترتين تلقائيًا', '🧹 Auto-Consolidate Periods') + '</button>' : '') +
        '</div>' +
        '<label class="inline-check"><input type="checkbox" id="toggleCourseCounts" ' + (showCounts ? 'checked' : '') + '> ' + tr('إظهار أعداد الطلاب', 'Show Student Counts') + '</label>' +
        '<div class="add-day-inline">' +
          '<input type="date" id="genAddDayInput" value="' + escapeHtml(nextSuggestedIsoDate(sortedEligibleDates)) + '">' +
          '<button type="button" id="genAddDayBtn" style="background:#0f766e;color:#fff;">' + tr('➕ إضافة يوم للجدول', '➕ Add Day') + '</button>' +
        '</div>' +
        '<span class="muted">' + tr('💡 اضغط على أي مادة لتمييز تعارضاتها (أحمر) والأيام الآمنة (أخضر) · اسحب المادة لنقلها أو اسحب مقبض اليوم (⋮⋮) لتبديل يومين بالكامل.', '💡 Click any course to highlight conflicts (red) & safe days (green) · Drag a course to move or drag the day grip (⋮⋮) to swap two full days.') + '</span>' +
      '</div>';

    var dateOptionsHtml = sortedEligibleDates.map(function (d) {
      return '<option value="' + escapeHtml(d) + '">' + escapeHtml(arDayName(d) + ' · ' + d) + '</option>';
    }).join('');
    var slotOptionsHtml = genTwoP
      ? sortedEligibleDates.map(function (d) {
          return '<option value="' + escapeHtml(d + '|1') + '">' + escapeHtml(arDayName(d) + ' · ' + d + ' — ' + tr('فترة 1', 'P1')) + '</option>' +
                 '<option value="' + escapeHtml(d + '|2') + '">' + escapeHtml(arDayName(d) + ' · ' + d + ' — ' + tr('فترة 2', 'P2')) + '</option>';
        }).join('')
      : dateOptionsHtml;
    var sortedCourseNames = Object.keys(sol.schedule).sort();

    var metaPills = '<div class="meta-pills">' + badge +
      (res.span_status ? ' <span class="badge badge-blue">' + tr('الفترة: ', 'Span: ') + escapeHtml(res.span_status) + '</span>' : '') +
      (res.termination_reason ? ' <span class="badge badge-amber">' + tr('سبب التوقف: ', 'Stop: ') + escapeHtml(res.termination_reason) + '</span>' : '') +
      (sol.seed_used !== undefined ? ' <span class="badge badge-blue">Seed: ' + escapeHtml(sol.seed_used) + '</span>' : '') +
      '</div>';
    var spanTryHtml = '';
    if (res.mode === 'auto' && res.eligible_date_count) {
      var curDays = res.eligible_date_count;
      var minSpan = (res.min_span_found !== undefined && res.min_span_found !== null) ? res.min_span_found : 1;
      var curExtra = Math.max(0, curDays - minSpan);
      var canLess = curDays > minSpan;
      var canMore = curExtra < 30;
      var endTag = res.min_span_end_date ? (' · ' + tr('تنتهي ', 'ends ') + res.min_span_end_date) : '';
      spanTryHtml = '<div class="span-try-bar">' +
        '<span>📅 <b>' + tr('اختبار مدة بديلة (المدة الحالية: ' + curDays + ' يومًا متاحًا' + endTag + '):', 'Explore Alternative Span (current: ' + curDays + ' eligible days' + endTag + '):') + '</b> ' +
        '<span class="muted">' + tr('يُحفظ الجدول الحالي تلقائيًا في تبويب المقارنة قبل التشغيل.', 'Current schedule is auto-saved to Compare before re-running.') + '</span></span>' +
        '<div class="btn-row">' +
          '<button type="button" id="tryLessDayBtn" ' + (canLess ? '' : 'disabled') + '>' + tr('➖ جرّب يوم أقل (' + (curDays - 1) + ')', '➖ Try 1 Day Less (' + (curDays - 1) + ')') + '</button>' +
          '<button type="button" id="tryMoreDayBtn" style="background:#0369a1;color:#fff;" ' + (canMore ? '' : 'disabled') + '>' + tr('➕ جرّب يوم زيادة (' + (curDays + 1) + ')', '➕ Try 1 Day More (' + (curDays + 1) + ')') + '</button>' +
        '</div></div>';
    }
    $('generateResult').innerHTML = metaPills + gapBadge + '<p>' + escapeHtml(res.message) + '</p>' + warnHtml + conflictAlertHtml + tabs + spanTryHtml +
      renderMetricCards(metrics) + renderMetricsGuideHtml() +
      '<h3>' + tr('الجدول المقترح (البديل #', 'Proposed Schedule (Option #') + sol.solution_index + ')</h3>' +
      toolbarHtml +
      '<table><tr><th>' + tr('اليوم', 'Day') + '</th><th>' + tr('التاريخ', 'Date') + '</th>' + (genTwoP ? ('<th>' + tr('الفترة الأولى', 'Period 1') + '</th><th class="swap-col" title="' + tr('تبديل الفترتين', 'Swap Periods') + '">⇄</th><th>' + tr('الفترة الثانية', 'Period 2') + '</th>') : ('<th>' + tr('المواد المجدولة بالتوازي', 'Scheduled Courses') + '</th>' + (showCounts ? '<th>' + tr('إجمالي الطلاب', 'Total Students') + '</th>' : ''))) + '</tr>' + rowsHtml + '</table>' +
      '<div class="manual-edit-box"><h4 style="margin:0 0 8px;">' + tr('✏️ نقل مادة ليوم آخر متاح (يمنع أيام الإجازات تلقائيًا)', '✏️ Move Course to Another Eligible Day (holidays blocked automatically)') + '</h4>' +
      '<div class="grid" style="margin:8px 0;">' +
        '<label>' + tr('اختر المادة', 'Select Course') + '<select id="manualEditCourse">' + sortedCourseNames.map(function (c) { return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + ' (' + sol.schedule[c] + ')</option>'; }).join('') + '</select></label>' +
        '<label>' + tr('اختر اليوم الجديد (الأيام المتاحة فقط)', 'Select New Day (eligible only)') + '<select id="manualEditDate">' + slotOptionsHtml + '</select></label>' +
      '</div>' +
      '<button type="button" id="applyManualEditBtn" style="background:#0284c7;color:#fff;">' + tr('تطبيق النقل وإعادة التقييم فورًا', 'Apply Move & Re-evaluate') + '</button>' +
      '<hr style="border:0;border-top:1px solid #cbd5e1;margin:14px 0;">' +
      '<h4 style="margin:0 0 8px;">' + tr('📆 تبديل يومين كاملين أو نقل يوم كامل', '📆 Swap Two Full Days or Move All Courses of a Day') + '</h4>' +
      '<div class="grid" style="margin:8px 0;">' +
        '<label>' + tr('اليوم الأول (المصدر)', 'Day A (Source)') + '<select id="genDayA">' + dateOptionsHtml + '</select></label>' +
        '<label>' + tr('اليوم الثاني (الهدف)', 'Day B (Target)') + '<select id="genDayB">' + dateOptionsHtml + '</select></label>' +
      '</div>' +
      '<div class="btn-row">' +
        '<button type="button" id="genSwapDaysBtn" style="background:#0f766e;color:#fff;">' + tr('⇄ تبديل اليومين بالكامل', '⇄ Swap Both Days') + '</button>' +
        '<button type="button" id="genMoveDayBtn" style="background:#0369a1;color:#fff;">' + tr('➡ نقل جميع مواد اليوم الأول إلى الثاني', '➡ Move All Day A Courses to Day B') + '</button>' +
      '</div>' +
      '<span id="manualEditMsg" class="muted" style="display:block;margin-top:8px;"></span></div>' +
      '<h3>' + tr('حالات الطلاب الأكثر ضغطًا في هذا البديل (اضغط «عرض الجدول» لأي طالب)', 'Most Pressured Students in This Schedule (click View for any student)') + '</h3>' + renderWorstStudentsHtml(ev.all_student_cases || ev.worst_student_cases, 'genStudentSearch');

    if ($('manualEditDate') && sortedCourseNames.length) {
      $('manualEditDate').value = sol.schedule[sortedCourseNames[0]] || sortedEligibleDates[0] || '';
    }

    bindStudentTableInteractions('genStudentSearch', $('generateResult'), ev.all_student_cases || ev.worst_student_cases, sol.schedule);

    async function moveCourseToDate(courseName, newDate) {
      if (!courseName || !newDate || sol.schedule[courseName] === newDate) return;
      if ($('manualEditMsg')) $('manualEditMsg').textContent = tr('جاري إعادة التقييم...', 'Re-evaluating...');
      try {
        var prevSnapshot = Object.assign({}, sol.schedule);
        var updated = Object.assign({}, sol.schedule);
        updated[courseName] = newDate;
        var genEvalOpts = Object.assign({}, getEvalOptions(), { twoPeriodMode: scheduleHasPeriods(updated) });
        var newEv = window.Core.evaluateSchedule(
          updated, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), genEvalOpts
        );
        sol._history.push({ schedule: prevSnapshot, evaluation: sol.evaluation });
        sol._redo = [];
        sol.schedule = updated;
        sol.by_date = buildByDateMap(updated);
        sol.evaluation = newEv;
        renderGeneratedSolutions();
      } catch (err) {
        if ($('manualEditMsg')) $('manualEditMsg').textContent = tr('خطأ: ', 'Error: ') + (err.message || err);
      }
    }

    // Bind Drag & Drop (Courses AND Full Days)
    var draggedCourse = null;
    var draggedDay = null;
    $('generateResult').querySelectorAll('[data-drag-course]').forEach(function (pill) {
      pill.ondragstart = function (e) {
        e.stopPropagation();
        draggedDay = null;
        draggedCourse = pill.getAttribute('data-drag-course');
        pill.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', 'COURSE:' + draggedCourse);
        }
      };
      pill.ondragend = function () {
        draggedCourse = null;
        pill.classList.remove('dragging');
        $('generateResult').querySelectorAll('.drop-over,.day-drop-over').forEach(function (r) { r.classList.remove('drop-over'); r.classList.remove('day-drop-over'); });
      };
    });
    $('generateResult').querySelectorAll('[data-gen-day-drag]').forEach(function (cell) {
      cell.ondragstart = function (e) {
        draggedCourse = null;
        draggedDay = cell.getAttribute('data-gen-day-drag');
        var trEl = cell.closest('tr');
        if (trEl) trEl.classList.add('day-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', 'DAY:' + draggedDay);
        }
      };
      cell.ondragend = function () {
        draggedDay = null;
        $('generateResult').querySelectorAll('.day-dragging,.drop-over,.day-drop-over').forEach(function (r) {
          r.classList.remove('day-dragging'); r.classList.remove('drop-over'); r.classList.remove('day-drop-over');
        });
      };
    });
    $('generateResult').querySelectorAll('[data-drop-date]').forEach(function (row) {
      row.ondragover = function (e) {
        e.preventDefault();
        row.classList.add(draggedDay ? 'day-drop-over' : 'drop-over');
      };
      row.ondragleave = function () {
        row.classList.remove('drop-over');
        row.classList.remove('day-drop-over');
      };
      row.ondrop = function (e) {
        e.preventDefault();
        row.classList.remove('drop-over');
        row.classList.remove('day-drop-over');
        var targetDate = row.getAttribute('data-drop-date');
        var rawTransfer = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
        var srcDay = draggedDay || (rawTransfer.indexOf('DAY:') === 0 ? rawTransfer.slice(4) : null);
        if (srcDay) {
          var targetCalDay = stripSlotDate(targetDate);
          if (targetCalDay && srcDay !== targetCalDay) {
            var swGen = swapTwoDaysInSchedule(sol.schedule, srcDay, targetCalDay);
            if (swGen.changed) commitGenSchedule(swGen.schedule);
          }
          return;
        }
        var cName = draggedCourse || (rawTransfer.indexOf('COURSE:') === 0 ? rawTransfer.slice(7) : '');
        if (cName && targetDate) moveCourseToDate(cName, targetDate);
      };
    });
    bindConflictHoverHighlighting($('generateResult'), 'data-drag-course', 'data-drop-date');
    if ($('genAddDayBtn')) {
      $('genAddDayBtn').onclick = function () {
        var dVal = $('genAddDayInput') ? $('genAddDayInput').value : '';
        if (!dVal) return;
        if (!sol._extraDates) sol._extraDates = [];
        if (sol._extraDates.indexOf(dVal) < 0) sol._extraDates.push(dVal);
        renderGeneratedSolutions();
      };
    }
    $('generateResult').querySelectorAll('[data-gen-rm-day]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var dt = b.getAttribute('data-gen-rm-day');
        if (sol._extraDates) sol._extraDates = sol._extraDates.filter(function (x) { return x !== dt; });
        renderGeneratedSolutions();
      };
    });
    $('generateResult').querySelectorAll('[data-gen-swap-p]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var dt = b.getAttribute('data-gen-swap-p');
        var resSw = swapPeriodsInDay(sol.schedule, dt);
        if (resSw.changed) commitGenSchedule(resSw.schedule);
      };
    });
    if ($('genToggleTwoPBtn')) {
      $('genToggleTwoPBtn').onclick = function () {
        var nextS = genTwoP ? convertScheduleToOnePeriod(sol.schedule) : convertScheduleToTwoPeriod(sol.schedule);
        res.two_period_mode = !genTwoP;
        commitGenSchedule(nextS);
      };
    }
    if ($('genConsolidateBtn')) {
      $('genConsolidateBtn').onclick = function () {
        var cRes = window.SolverClient.consolidateScheduleObj(sol.schedule, getActiveConflictAdjacency(), ev.course_student_counts || {}, getMaxStudentsPerDay());
        if (cRes.moved > 0) commitGenSchedule(cRes.schedule);
        else if ($('manualEditMsg')) $('manualEditMsg').textContent = tr('جميع المواد مجمّعة بالفعل في الفترة الأولى بأفضل شكل ممكن.', 'All courses are already optimally consolidated into Period 1.');
      };
    }

    if ($('toggleCourseCounts')) {
      $('toggleCourseCounts').onchange = function () {
        state.showCourseCounts = $('toggleCourseCounts').checked;
        renderGeneratedSolutions();
      };
    }
    function commitGenSchedule(updated) {
      try {
        var prevSnapshot = Object.assign({}, sol.schedule);
        var genEvalOpts = Object.assign({}, getEvalOptions(), { twoPeriodMode: scheduleHasPeriods(updated) });
        var newEv = window.Core.evaluateSchedule(
          updated, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), genEvalOpts
        );
        sol._history.push({ schedule: prevSnapshot, evaluation: sol.evaluation });
        sol._redo = [];
        sol.schedule = updated;
        sol.by_date = buildByDateMap(updated);
        sol.evaluation = newEv;
        renderGeneratedSolutions();
      } catch (err) {
        if ($('manualEditMsg')) $('manualEditMsg').textContent = '⚠️ ' + (err.message || err);
      }
    }

    if ($('genDayB') && sortedEligibleDates.length > 1) {
      $('genDayB').value = sortedEligibleDates[1];
    }
    if ($('genSwapDaysBtn')) {
      $('genSwapDaysBtn').onclick = function () {
        var dA = $('genDayA') ? $('genDayA').value : '';
        var dB = $('genDayB') ? $('genDayB').value : '';
        if (!dA || !dB || dA === dB) {
          if ($('manualEditMsg')) $('manualEditMsg').textContent = tr('اختر يومين مختلفين للتبديل.', 'Select two different days to swap.');
          return;
        }
        var swB = swapTwoDaysInSchedule(sol.schedule, dA, dB);
        if (swB.changed) commitGenSchedule(swB.schedule);
      };
    }
    if ($('genMoveDayBtn')) {
      $('genMoveDayBtn').onclick = function () {
        var dA = $('genDayA') ? $('genDayA').value : '';
        var dB = $('genDayB') ? $('genDayB').value : '';
        if (!dA || !dB || dA === dB) {
          if ($('manualEditMsg')) $('manualEditMsg').textContent = tr('اختر يومين مختلفين للنقل.', 'Select two different days to move.');
          return;
        }
        var mvB = moveDayInSchedule(sol.schedule, dA, dB);
        if (mvB.changed) commitGenSchedule(mvB.schedule);
      };
    }

    if ($('undoEditBtn')) {
      $('undoEditBtn').onclick = function () {
        if (!sol._history || !sol._history.length) return;
        sol._redo.push({ schedule: Object.assign({}, sol.schedule), evaluation: sol.evaluation });
        var last = sol._history.pop();
        sol.schedule = last.schedule;
        sol.by_date = buildByDateMap(last.schedule);
        sol.evaluation = last.evaluation;
        renderGeneratedSolutions();
      };
    }
    if ($('redoEditBtn')) {
      $('redoEditBtn').onclick = function () {
        if (!sol._redo || !sol._redo.length) return;
        sol._history.push({ schedule: Object.assign({}, sol.schedule), evaluation: sol.evaluation });
        var nxt = sol._redo.pop();
        sol.schedule = nxt.schedule;
        sol.by_date = buildByDateMap(nxt.schedule);
        sol.evaluation = nxt.evaluation;
        renderGeneratedSolutions();
      };
    }
    if ($('resetEditBtn')) {
      $('resetEditBtn').onclick = function () {
        if (!sol._originalSchedule) return;
        sol._history = [];
        sol._redo = [];
        sol.schedule = Object.assign({}, sol._originalSchedule);
        sol.by_date = buildByDateMap(sol.schedule);
        sol.evaluation = sol._originalEval;
        renderGeneratedSolutions();
      };
    }

    document.querySelectorAll('[data-sol-idx]').forEach(function (b) {
      b.onclick = function () {
        state.activeSolutionIdx = Number(b.getAttribute('data-sol-idx'));
        renderGeneratedSolutions();
      };
    });

    if ($('continueOptBtn')) {
      $('continueOptBtn').onclick = function () {
        setWarmStart(sol.schedule, tr('البديل #', 'Option #') + sol.solution_index + ' (' + tr('ضرر: ', 'pen: ') + currentObj + ')');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    }

    function autoSaveCurrentToCompare() {
      var already = state.comparedSchedules.some(function (it) {
        return it.schedule && window.Core.scheduleSimilarity(it.schedule, sol.schedule) >= 0.999;
      });
      if (!already) {
        var lbl = tr(
          'تلقائي (' + res.eligible_date_count + ' يوم · ضرر ' + currentObj + ')',
          'Auto (' + res.eligible_date_count + 'd · pen ' + currentObj + ')'
        );
        state.comparedSchedules.push({ label: lbl, data: ev, schedule: Object.assign({}, sol.schedule) });
        state.activeCompareIdx = state.comparedSchedules.length - 1;
        renderComparisonTable();
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
      }
    }

    if ($('tryLessDayBtn')) {
      $('tryLessDayBtn').onclick = function () {
        var minSpan = (res.min_span_found !== undefined && res.min_span_found !== null) ? res.min_span_found : 1;
        var curDays = res.eligible_date_count || minSpan;
        var targetExtra = curDays - 1 - minSpan;
        if (targetExtra < 0) return;
        autoSaveCurrentToCompare();
        // Bypass warm-start for this shorter-span run so a longer warm-start schedule cannot force the span back up
        state.skipWarmStartOnce = true;
        if ($('extraSpanDays')) $('extraSpanDays').value = String(targetExtra);
        $('runGenerate').click();
      };
    }
    if ($('tryMoreDayBtn')) {
      $('tryMoreDayBtn').onclick = function () {
        var minSpan = (res.min_span_found !== undefined && res.min_span_found !== null) ? res.min_span_found : 1;
        var curDays = res.eligible_date_count || minSpan;
        var targetExtra = curDays + 1 - minSpan;
        if (targetExtra > 30) return;
        autoSaveCurrentToCompare();
        if ($('extraSpanDays')) $('extraSpanDays').value = String(targetExtra);
        $('runGenerate').click();
      };
    }

    $('sendToCompareBtn').onclick = function () {
      state.comparedSchedules.push({
        label: tr('جدول المحرك (البديل #', 'Generated (Option #') + sol.solution_index + ')',
        data: ev,
        schedule: sol.schedule
      });
      state.activeCompareIdx = state.comparedSchedules.length - 1;
      renderComparisonTable();
      renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
      document.querySelector('nav button[data-tab="evaluate"]').click();
    };

    if ($('exportGenXlsx')) {
      $('exportGenXlsx').onclick = function () {
        exportScheduleXlsx(sol.schedule, tr('جدول الامتحانات المقترح — البديل #', 'Proposed Exam Schedule — Option #') + sol.solution_index, ev.course_student_counts || {}, false);
      };
    }
    if ($('printGenBtn')) {
      $('printGenBtn').onclick = function () {
        printPrettySchedule(genTwoP ? genBySlot : genByDate, ev, tr('جدول الامتحانات المقترح — البديل #', 'Proposed Exam Schedule — Option #') + sol.solution_index, false);
      };
    }
    if ($('manualEditCourse') && $('manualEditDate')) {
      $('manualEditCourse').onchange = function () {
        var c = $('manualEditCourse').value;
        if (sol.schedule[c]) $('manualEditDate').value = sol.schedule[c];
      };
    }
    if ($('applyManualEditBtn')) {
      $('applyManualEditBtn').onclick = function () {
        moveCourseToDate($('manualEditCourse').value, $('manualEditDate').value);
      };
    }

    $('exportGenCsv').onclick = function () {
      var lines = ['course,date'];
      Object.keys(sol.schedule).sort().forEach(function (c) {
        lines.push('"' + c.replace(/"/g, '""') + '",' + sol.schedule[c]);
      });
      var blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'scheduler3000_solution_' + sol.solution_index + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };
  }

  function setGeneratingUI(running) {
    state.isGenerating = !!running;
    if (!running) {
      stopForceMode = false;
      if (stopRetryTimer) { clearTimeout(stopRetryTimer); stopRetryTimer = null; }
    }
    $('runGenerate').disabled = running;
    $('stopGenerate').classList.toggle('hidden', !running);
    $('stopGenerate').disabled = false;
    $('stopGenerate').textContent = tr('⏹ إيقاف واستلام أفضل حل', '⏹ Stop & Deliver Best Schedule');
    $('liveProgress').classList.toggle('hidden', !running);
  }

  function renderLiveProgress(progress, unlimited) {
    var phaseMap = isEn() ? {
      initializing: 'Preparing optimization model...',
      finding_min_span: 'Computing minimum exam span...',
      smart_local_search: 'Fast holiday-aware seeding & day-swap search...',
      optimizing: 'Optimizing timetable & reducing student pressure...'
    } : {
      initializing: 'تجهيز النموذج الرياضي...',
      finding_min_span: 'حساب أقصر فترة ممكنة...',
      smart_local_search: 'تحسين أولي فائق السرعة (توزيع المواد الصعبة بعد الإجازات وتبديل الأيام)...',
      optimizing: 'تحسين الجدول وتقليل التتاليات والضغط...'
    };
    var phaseTxt = phaseMap[progress.phase] || tr('جاري البحث...', 'Searching...');
    var objTxt = progress.live_objective !== null && progress.live_objective !== undefined ? progress.live_objective : '—';
    var boundTxt = progress.live_best_bound !== null && progress.live_best_bound !== undefined ? progress.live_best_bound : '—';
    var elapsedFmt = Number(progress.elapsed_seconds || 0).toFixed(1);
    var sinceLast = progress.seconds_since_last_improvement !== undefined ? Math.floor(Number(progress.seconds_since_last_improvement) || 0) : 0;
    var pctImpFmt = Number(progress.total_improvement_pct || 0).toFixed(1);
    var lastDelta = progress.last_delta !== null && progress.last_delta !== undefined ? ('-' + progress.last_delta) : '—';
    var qualFmt = (progress.live_quality_index !== null && progress.live_quality_index !== undefined) ? (Number(progress.live_quality_index).toFixed(1) + '%') : null;
    var ppsFmt = (progress.live_penalty_per_student !== null && progress.live_penalty_per_student !== undefined) ? Number(progress.live_penalty_per_student).toFixed(2) : null;
    var conv = progress.convergence_status || 'starting';
    var convMsg = '';
    if (conv === 'stable') {
      convMsg = tr('🟢 النتيجة مستقرة منذ ' + sinceLast + ' ثانية (وصل المحرك لمرحلة التشبّع) — يمكنك الضغط على «إيقاف» واستلام هذا الجدول الآن.', '🟢 Stable for ' + sinceLast + 's (plateau reached) — you can click Stop and accept this schedule now.');
    } else if (conv === 'slowing') {
      convMsg = tr('🟡 التحسّن يتباطأ (آخر تحسّن منذ ' + sinceLast + ' ثانية) — يمكنك الانتظار قليلًا أو الإيقاف الآن.', '🟡 Improvement slowing down (last gain ' + sinceLast + 's ago) — wait a bit or Stop now.');
    } else if (conv === 'improving') {
      convMsg = tr('🔵 المحرك يحسّن الجدول بنشاط (آخر قفزة: ' + lastDelta + ' نقطة) — يُنصح بالانتظار قليلًا.', '🔵 Actively improving (last drop: ' + lastDelta + ' pts) — recommended to wait.');
    } else {
      convMsg = tr('⏳ جاري البحث عن أول حل صالح...', '⏳ Searching for first feasible schedule...');
    }
    var modeTxt = unlimited ? tr('بحث مفتوح (اضغط إيقاف وقتما تشاء)', 'Unlimited Search (click Stop anytime)') : tr('بحث محدد بمهلة زمنية', 'Time-limited Search');
    $('liveProgress').innerHTML =
      '<b>⏳ ' + escapeHtml(phaseTxt) + '</b> <span class="muted">(' + modeTxt + ')</span>' +
      '<div class="live-stats">' +
        '<div class="ls-card"><span class="ls-lbl">' + tr('الوقت المنقضي', 'Elapsed') + '</span><b class="ls-val">' + elapsedFmt + tr(' ث', 's') + '</b></div>' +
        '<div class="ls-card"><span class="ls-lbl">' + tr('منذ آخر تحسّن', 'Since Last Imp.') + '</span><b class="ls-val">' + sinceLast + tr(' ث', 's') + '</b></div>' +
        '<div class="ls-card"><span class="ls-lbl">' + tr('آخر تحسّن', 'Last Gain') + '</span><b class="ls-val">' + (lastDelta === '—' ? '—' : ('‎' + lastDelta + '‎' + tr(' نقطة', ' pts'))) + '</b></div>' +
        '<div class="ls-card"><span class="ls-lbl">' + tr('التحسينات', 'Improvements') + '</span><b class="ls-val">' + (progress.improvements_count || 0) + '</b></div>' +
        '<div class="ls-card"><span class="ls-lbl">' + tr('نسبة التحسّن الكلية', 'Total Improvement') + '</span><b class="ls-val">' + pctImpFmt + '%</b></div>' +
        '<div class="ls-card"><span class="ls-lbl">' + tr('أفضل نقاط ضرر', 'Best Penalty') + '</span><b class="ls-val">' + objTxt + '</b></div>' +
        (qualFmt !== null ? '<div class="ls-card"><span class="ls-lbl">' + tr('مؤشر الجودة العام', 'Global Quality') + '</span><b class="ls-val">' + qualFmt + '</b></div>' : '') +
        (ppsFmt !== null ? '<div class="ls-card"><span class="ls-lbl">' + tr('متوسط الضرر/طالب', 'Penalty/Student') + '</span><b class="ls-val">' + ppsFmt + '</b></div>' : '') +
        '<div class="ls-card"><span class="ls-lbl">' + tr('محاولات مفحوصة', 'Moves Tested') + '</span><b class="ls-val">' + ((progress.moves_evaluated || 0).toLocaleString()) + '</b></div>' +
      '</div>' +
      '<div class="conv-banner conv-' + escapeHtml(conv) + '">' + escapeHtml(convMsg) + '</div>' +
      '<div class="live-dhikr">✨ ' + tr('اغتنم وقت الانتظار:', 'While waiting:') + ' <b>' + escapeHtml(getLiveDhikr(progress.elapsed_seconds || 0)) + '</b></div>';
  }

  function clearPoll() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  var stopRetryTimer = null;
  var stopForceMode = false;
  $('stopGenerate').onclick = function () {
    if (stopForceMode) {
      $('stopGenerate').disabled = true;
      $('stopGenerate').textContent = tr('جاري الإيقاف الإجباري الفوري...', 'Forcing immediate stop...');
      window.SolverClient.stopScheduleSearch(true);
      setTimeout(function () {
        if (state.isGenerating && $('stopGenerate')) {
          $('stopGenerate').disabled = false;
        }
      }, 800);
      return;
    }
    $('stopGenerate').disabled = true;
    $('stopGenerate').textContent = tr('جاري الإيقاف واستلام أفضل حل...', 'Stopping & delivering best schedule...');
    window.SolverClient.stopScheduleSearch(false);
    if (stopRetryTimer) clearTimeout(stopRetryTimer);
    stopRetryTimer = setTimeout(function () {
      if (state.isGenerating && $('stopGenerate')) {
        stopForceMode = true;
        $('stopGenerate').disabled = false;
        $('stopGenerate').textContent = tr('⏹ إيقاف إجباري فوري (اضغط مجددًا)', '⏹ Force Stop Now (Click Again)');
      }
    }, 1000);
  };

  $('runGenerate').onclick = function () {
    try {
      if (!state.registrations) throw new Error(tr('استورد بيانات الطلاب أولًا من تبويب بيانات الطلاب والمواد.', 'Please import student registrations first.'));
      if (!$('start').value) throw new Error(tr('يرجى تحديد تاريخ البداية أولًا من تبويب إعداد التقويم.', 'Please select a start date first in the Calendar Setup tab.'));
      readCourseSettings();
      readTargetsFromUI();
      $('generateResult').innerHTML = '';
      var mode = getCalendarMode();
      var unlimited = $('unlimitedTime') && $('unlimitedTime').checked;
      var payload = {
        registrations: state.registrations,
        start_date: $('start').value,
        mode: mode,
        end_date: mode === 'fixed' ? $('end').value : null,
        max_horizon_days: Number($('maxHorizon').value) || 60,
        blocked_weekdays: getBlockedWeekdays(),
        holidays: getRegularHolidays(),
        non_study_holidays: getNonStudyHolidays(),
        exam_required: state.examRequired,
        difficulties: state.difficulties,
        difficulty_targets: state.difficultyTargets,
        course_targets: state.courseTargets,
        manual_overrides: state.manualOverrides,
        titanium_links: state.titaniumLinks,
        course_date_constraints: state.courseDateConstraints,
        time_limit_seconds: unlimited ? null : (Number($('timeLimit').value) || 60),
        max_solutions: Number($('maxSolutions').value) || 1,
        consecutive_3_mode: $('consec3Mode').value,
        fairness_multi_consec: $('fairnessMulti').checked,
        two_period_mode: !!($('twoPeriodMode') && $('twoPeriodMode').checked),
        allow_easy_medium_same_day: !!($('twoPeriodMode') && $('twoPeriodMode').checked && $('allowEasyMediumSameDay') && $('allowEasyMediumSameDay').checked),
        two_period_penalty_mode: ($('twoPeriodPenaltyMode') ? $('twoPeriodPenaltyMode').value : 'emergency'),
        extra_span_days: Number($('extraSpanDays').value) || 0,
        auto_stop_plateau_seconds: (unlimited && $('autoStopPlateau') && $('autoStopPlateau').checked) ? Math.max(5, Number($('plateauSeconds') ? $('plateauSeconds').value : 35) || 35) : 0,
        max_students_per_day: getMaxStudentsPerDay(),
        initial_schedule: state.skipWarmStartOnce ? null : (state.warmStartSchedule || null),
        seed: ($('solverSeed') && $('solverSeed').value.trim()) ? Number($('solverSeed').value) : null,
        parallel_workers: ($('parallelWorkers') && $('parallelWorkers').value.trim()) ? Number($('parallelWorkers').value) : 4
      };
      state.skipWarmStartOnce = false;
      setGeneratingUI(true);
      renderLiveProgress({ phase: 'initializing', elapsed_seconds: 0, improvements_count: 0, moves_evaluated: 0 }, unlimited);

      window.SolverClient.startScheduleSearch(
        payload,
        function (progress) { renderLiveProgress(progress, unlimited); },
        function (result) {
          setGeneratingUI(false);
          state.generatedResult = result;
          state.activeSolutionIdx = 0;
          renderGeneratedSolutions();
          checkAutosave();
        },
        function (err) {
          setGeneratingUI(false);
          showError('generateResult', err);
        }
      );
    } catch (e) {
      setGeneratingUI(false);
      showError('generateResult', e);
    }
  };

  // Interactive Guided Tutorial (Bilingual AR/EN)
  function getTutSteps() {
    if (isEn()) {
      return [
        {
          tab: 'data',
          title: 'Welcome to Smart Scheduler!',
          body: 'This platform analyzes student registrations to build fair, conflict-free exam timetables, and lets you evaluate and compare existing schedules. Let us walk through the 5 main steps.'
        },
        {
          tab: 'data',
          title: 'Step 1: Import Registrations & Course Settings',
          body: 'Upload your student enrollment file (Excel or CSV), review the column preview, and click Import. Then mark written-exam courses and set their difficulty levels (settings auto-save in your browser and can be exported as JSON).'
        },
        {
          tab: 'conflicts',
          title: 'Step 2: Review Conflicts & Administrative Rules',
          body: 'Inspect registration-derived conflicts and shared student counts. You can add/remove manual conflict overrides or create Same-Day Groups to force specific courses onto the exact same day.'
        },
        {
          tab: 'calendar',
          title: 'Step 3: Calendar & Holidays Setup',
          body: 'Choose Auto End Date or Fixed Date Range, set weekly off days and exceptional holidays (distinguishing study holidays from non-study holidays like Eid), then preview the visual calendar.'
        },
        {
          tab: 'generate',
          title: 'Step 4: Generate Optimized Schedules',
          body: 'Configure 3-consecutive-day policy and optional daily hall capacity. You can enable Unlimited Search to watch the penalty score drop live and click Stop at any time to receive the best schedule found.'
        },
        {
          tab: 'evaluate',
          title: 'Step 5: Evaluate, Compare & Inspect Student Timetables',
          body: 'Upload any Excel or CSV schedule to compare numerically (with Pareto badges) and visually day-by-day. Search by any student ID and click View Schedule to inspect their study gaps visually.'
        }
      ];
    }
    return [
      {
        tab: 'data',
        title: 'مرحبًا بك في المُجدول!',
        body: 'هذه المنصة تحلّل تسجيلات الطلاب وتبني جداول امتحانات عادلة بلا تعارضات، وتسمح لك أيضًا بتقييم ومقارنة الجداول الموجودة. لنمر سريعًا على الخطوات الخمس الأساسية.'
      },
      {
        tab: 'data',
        title: 'الخطوة 1: استيراد التسجيلات وإعداد المواد',
        body: 'ارفع ملف تسجيلات الطلاب (Excel أو CSV أو تقرير ابن الهيثم)، ثم راجع معاينة الأعمدة واضغط «استيراد». بعدها حدد المواد التي لها امتحان تحريري، واختر صعوبة كل مادة (تُحفظ إعداداتك تلقائيًا في المتصفح ويمكنك تصديرها JSON).'
      },
      {
        tab: 'conflicts',
        title: 'الخطوة 2: مراجعة التعارضات والقيود الإدارية',
        body: 'هنا ترى التعارضات المستنتجة تلقائيًا من تسجيلات الطلاب وعدد الطلاب المشتركين بين كل مادتين. يمكنك إضافة أو إزالة تعارض يدويًا، أو إنشاء «مجموعات نفس اليوم» لإجبار مواد معينة على نفس اليوم.'
      },
      {
        tab: 'calendar',
        title: 'الخطوة 3: إعداد التقويم والإجازات',
        body: 'اختر «نهاية تلقائية» ليبحث البرنامج عن أقصر فترة مناسبة، أو «فترة ثابتة» بتواريخ محددة. حدد الإجازات الأسبوعية والاستثنائية، وميّز بين إجازة تُحسب يوم مذاكرة وإجازة لا تُحسب للمذاكرة (مثل العيد)، ثم اعرض التقويم البصري.'
      },
      {
        tab: 'generate',
        title: 'الخطوة 4: إنشاء الجداول المحسّنة + زر الإيقاف',
        body: 'اضبط وضع منع 3 أيام متتالية والحد الأقصى لطلاب القاعات (إن لزم). يمكنك تفعيل «بحث مفتوح» ومتابعة نزول نقاط الضرر لحظيًا، ثم الضغط على «إيقاف واستلام أفضل حل» في أي وقت. كلما قلّت نقاط الضرر كان الجدول أفضل.'
      },
      {
        tab: 'evaluate',
        title: 'الخطوة 5: تقييم ومقارنة الجداول والجدول البصري للطالب',
        body: 'يمكنك هنا رفع أي جدول (Excel أو CSV) للمقارنة، أو إرسال البدائل التي أنشأها المحرك لمقارنتها رقميًا (مع شارة Pareto للحلول الأكثر توازنًا) وبصريًا يومًا بيوم. كما يمكنك البحث بكود أي طالب والضغط على «عرض الجدول» لرؤية أيام مذاكرته وضغطه بصريًا.'
      }
    ];
  }

  var tutIdx = 0;
  function renderTutorialStep() {
    var steps = getTutSteps();
    var step = steps[tutIdx];
    if (!step) return;
    var tabBtn = document.querySelector('nav button[data-tab="' + step.tab + '"]');
    if (tabBtn) tabBtn.click();
    $('tutStepBadge').textContent = tr('خطوة ', 'Step ') + (tutIdx + 1) + ' / ' + steps.length;
    $('tutTitle').textContent = step.title;
    $('tutBody').textContent = step.body;
    $('tutPrevBtn').disabled = tutIdx === 0;
    $('tutPrevBtn').textContent = tr('← السابق', '← Previous');
    $('tutNextBtn').textContent = tutIdx === steps.length - 1 ? tr('إنهاء ✓', 'Finish ✓') : tr('التالي →', 'Next →');
    if ($('tutCloseBtn')) $('tutCloseBtn').textContent = tr('تخطي ×', 'Skip ×');
    $('tutDots').innerHTML = steps.map(function (_, i) {
      return '<span class="tut-dot ' + (i === tutIdx ? 'active' : '') + '"></span>';
    }).join('');
    $('tutorialOverlay').classList.remove('hidden');
  }

  if ($('startTutorialBtn')) {
    $('startTutorialBtn').onclick = function () { tutIdx = 0; renderTutorialStep(); };
  }
  if ($('tutCloseBtn')) {
    $('tutCloseBtn').onclick = function () { $('tutorialOverlay').classList.add('hidden'); };
  }
  if ($('tutPrevBtn')) {
    $('tutPrevBtn').onclick = function () { if (tutIdx > 0) { tutIdx--; renderTutorialStep(); } };
  }
  if ($('tutNextBtn')) {
    $('tutNextBtn').onclick = function () {
      if (tutIdx < getTutSteps().length - 1) { tutIdx++; renderTutorialStep(); }
      else { $('tutorialOverlay').classList.add('hidden'); }
    };
  }
  if ($('tutorialOverlay')) {
    $('tutorialOverlay').onclick = function (e) {
      if (e.target === $('tutorialOverlay')) $('tutorialOverlay').classList.add('hidden');
    };
  }


  // Warm-Start (Improve from existing CSV or previous solution)
  function setWarmStart(scheduleObj, label) {
    state.warmStartSchedule = scheduleObj;
    state.warmStartLabel = label || tr('جدول مبدئي', 'Warm-start schedule');
    var count = scheduleObj ? Object.keys(scheduleObj).length : 0;
    if ($('warmStartBadge')) {
      $('warmStartBadge').textContent = tr('✓ جاهز للتحسين فوق: ', '✓ Ready to optimize from: ') + state.warmStartLabel + ' (' + count + ' ' + tr('مادة', 'courses') + ')';
    }
    if ($('warmStartStatus')) {
      $('warmStartStatus').classList.toggle('hidden', !scheduleObj);
    }
  }
  if ($('clearWarmStartBtn')) {
    $('clearWarmStartBtn').onclick = function () {
      state.warmStartSchedule = null;
      state.warmStartLabel = '';
      if ($('warmStartFile')) $('warmStartFile').value = '';
      if ($('warmStartStatus')) $('warmStartStatus').classList.add('hidden');
    };
  }
  if ($('warmStartFile')) {
    $('warmStartFile').onchange = async function (ev) {
      try {
        var file = ev.target.files[0];
        if (!file) return;
        var sched = await parseScheduleFileViaApi(file);
        setWarmStart(sched, file.name);
      } catch (e) {
        showError('generateResult', e);
      }
    };
  }

  // Creative, Serene Islamic Remembrance (أذكار وصلاة على النبي ﷺ)
  var ADHKAR_LIST = [
    'اللهم صلِّ وسلم وبارك على نبينا محمد ﷺ',
    'سبحان الله وبحمده، سبحان الله العظيم',
    'أستغفر الله العظيم الذي لا إله إلا هو الحي القيوم وأتوب إليه',
    'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير',
    'لا حول ولا قوة إلا بالله العلي العظيم',
    'الحمد لله حمدًا كثيرًا طيبًا مباركًا فيه'
  ];

  function getLiveDhikr(elapsedSec) {
    var idx = Math.floor((elapsedSec || 0) / 12) % ADHKAR_LIST.length;
    return ADHKAR_LIST[idx];
  }

  var DHIKR_PREF_KEY = 'scheduler3000_dhikr_prefs_v1';
  var dhikrPrefs = { enabled: true, sound: false, count: 0 };
  try {
    var savedD = JSON.parse(localStorage.getItem(DHIKR_PREF_KEY) || 'null');
    if (savedD && typeof savedD === 'object') {
      dhikrPrefs.enabled = savedD.enabled !== false;
      dhikrPrefs.sound = !!savedD.sound;
      dhikrPrefs.count = Number(savedD.count) || 0;
    }
  } catch (_) {}

  function saveDhikrPrefs() {
    try { localStorage.setItem(DHIKR_PREF_KEY, JSON.stringify(dhikrPrefs)); } catch (_) {}
  }

  function syncDhikrUI() {
    if ($('dhikrToggleBtn')) $('dhikrToggleBtn').textContent = dhikrPrefs.enabled ? tr('🕌 أذكار: مفعّل', '🕌 Dhikr: On') : tr('🕌 أذكار: متوقف', '🕌 Dhikr: Off');
    if ($('dhikrSoundBtn')) $('dhikrSoundBtn').textContent = dhikrPrefs.sound ? tr('🔔 الصوت: نغمة هادئة', '🔔 Sound: Chime') : tr('🔕 الصوت: صامت', '🔕 Sound: Muted');
    if ($('dhikrCount')) $('dhikrCount').textContent = String(dhikrPrefs.count);
  }

  // Gentle synthesized soft bell chime (Web Audio API, completely offline, only if user enables sound)
  function playGentleChime() {
    if (!dhikrPrefs.sound) return;
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      var ctx = new AudioCtx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(528, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.62);
    } catch (_) {}
  }

  var dhikrToastIdx = 0;
  var dhikrHideTimer = null;
  function showDhikrToast() {
    if (!dhikrPrefs.enabled || !$('dhikrToast')) return;
    var text = ADHKAR_LIST[dhikrToastIdx % ADHKAR_LIST.length];
    dhikrToastIdx++;
    $('dhikrToastText').textContent = text;
    if ($('dhikrCount')) $('dhikrCount').textContent = String(dhikrPrefs.count);
    $('dhikrToast').classList.remove('hidden');
    playGentleChime();
    if (dhikrHideTimer) clearTimeout(dhikrHideTimer);
    dhikrHideTimer = setTimeout(function () {
      if ($('dhikrToast')) $('dhikrToast').classList.add('hidden');
    }, 15000);
  }

  if ($('dhikrToggleBtn')) {
    $('dhikrToggleBtn').onclick = function () {
      dhikrPrefs.enabled = !dhikrPrefs.enabled;
      saveDhikrPrefs();
      syncDhikrUI();
      if (dhikrPrefs.enabled) showDhikrToast();
      else if ($('dhikrToast')) $('dhikrToast').classList.add('hidden');
    };
  }
  if ($('dhikrSoundBtn')) {
    $('dhikrSoundBtn').onclick = function () {
      dhikrPrefs.sound = !dhikrPrefs.sound;
      saveDhikrPrefs();
      syncDhikrUI();
      if (dhikrPrefs.sound) playGentleChime();
    };
  }
  if ($('dhikrToastClose')) {
    $('dhikrToastClose').onclick = function () { $('dhikrToast').classList.add('hidden'); };
  }
  if ($('dhikrTasbihBtn')) {
    $('dhikrTasbihBtn').onclick = function () {
      dhikrPrefs.count++;
      saveDhikrPrefs();
      syncDhikrUI();
      $('dhikrToast').classList.add('hidden');
    };
  }
  var footerDhikrIdx = 0;
  if ($('footerDhikr')) {
    $('footerDhikr').onclick = function () {
      footerDhikrIdx = (footerDhikrIdx + 1) % ADHKAR_LIST.length;
      $('footerDhikr').textContent = '✨ ' + ADHKAR_LIST[footerDhikrIdx];
    };
  }
  syncDhikrUI();
  // Show a gentle reminder every 5 minutes (300,000 ms)
  setInterval(showDhikrToast, 5 * 60 * 1000);


  // Arabic Weekday helper
  function arDayName(iso) {
    try {
      var names = isEn() ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
      return names[new Date(iso + 'T00:00:00').getDay()] || '';
    } catch (_) { return ''; }
  }

  // Export clean RTL Excel (.xlsx)
  function exportScheduleXlsx(scheduleObj, title, courseCounts, includeCounts) {
    try {
      window.Importers.exportScheduleXlsxLocal(scheduleObj, title, courseCounts, includeCounts, isEn());
    } catch (e) {
      showError('generateResult', e);
    }
  }

  // Pretty Print / Save PDF
  function printPrettySchedule(byDateObj, ev, title, includeCounts) {
    var showC = !!includeCounts;
    var hasP = Object.keys(byDateObj || {}).some(function (k) { return k.indexOf('|') >= 0; });
    var cCounts = (ev && ev.course_student_counts) ? ev.course_student_counts : {};
    var rows = Object.keys(byDateObj).sort().map(function (k) {
      var d = stripSlotDate(k);
      var pLbl = slotPeriodNum(k) === '2' ? tr('الفترة الثانية', 'Period 2') : tr('الفترة الأولى', 'Period 1');
      var tot = 0;
      var cs = byDateObj[k].map(function (c) {
        var cnt = cCounts[c] || 0;
        tot += cnt;
        return showC ? (escapeHtml(c) + ' (' + cnt + ')') : escapeHtml(c);
      }).join(' ، ');
      return '<tr><td style="text-align:center;font-weight:bold;">' + escapeHtml(arDayName(d)) + '</td><td style="text-align:center;font-weight:bold;">' + escapeHtml(d) + '</td>' + (hasP ? '<td style="text-align:center;">' + escapeHtml(pLbl) + '</td>' : '') + '<td>' + cs + '</td>' + (showC ? '<td style="text-align:center;font-weight:bold;">' + tot + '</td>' : '') + '</tr>';
    }).join('');
    var win = window.open('', '_blank');
    if (!win) { alert(tr('يرجى السماح بالنوافذ المنبثقة لطباعة الجدول.', 'Please allow pop-ups to print the schedule.')); return; }
    win.document.write(
      '<!doctype html><html lang="' + (isEn() ? 'en' : 'ar') + '" dir="' + (isEn() ? 'ltr' : 'rtl') + '"><head><meta charset="utf-8"><title>' + escapeHtml(title) + '</title>' +
      '<style>body{font-family:Tahoma,Arial,sans-serif;padding:24px;color:#111827}h1{text-align:center;margin:0 0 6px;color:#12263f}p.sub{text-align:center;color:#475569;margin:0 0 18px;font-size:13px}' +
      'table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #cbd5e1;padding:9px 10px;font-size:13px}th{background:#12263f;color:#fff}tr:nth-child(even){background:#f8fafc}' +
      '.foot{margin-top:20px;text-align:center;font-size:11px;color:#64748b}@media print{body{padding:0}}</style></head><body>' +
      '<h1>' + escapeHtml(title) + '</h1>' +
      '<p class="sub">' + tr('أيام الامتحانات: ', 'Exam Days: ') + ev.scheduled_days + ' · ' + tr('التعارضات: ', 'Conflicts: ') + ev.conflict_pair_count + ' · ' + tr('3+ متتالي: ', '3+ Consec: ') + ev.students_with_3plus_consecutive_days + ' · ' + tr('طلاب متتالي: ', 'Consec Students: ') + ev.consecutive_student_count + ' · ' + tr('متوسط المذاكرة: ', 'Avg Study Days: ') + (ev.average_full_study_days_between_exams !== null ? ev.average_full_study_days_between_exams.toFixed(2) : '—') + ' ' + tr('يوم', 'd') + '</p>' +
      '<table><thead><tr><th>' + tr('اليوم', 'Day') + '</th><th>' + tr('التاريخ', 'Date') + '</th>' + (hasP ? '<th>' + tr('الفترة', 'Period') + '</th>' : '') + '<th>' + tr('المواد المجدولة بالتوازي', 'Scheduled Courses') + '</th>' + (showC ? '<th>' + tr('إجمالي الطلاب', 'Total Students') + '</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="foot">' + tr('تم الإنشاء بواسطة المُجدول (Smart Scheduler) — إعداد وتطوير: م. عبدالهادي إبراهيم محروس', 'Generated by Smart Scheduler — Developed by: Eng. Abdelhady Ibrahim Mahrous') + '</div>' +
      '<script>window.onload=function(){window.print();};</script></body></html>'
    );
    win.document.close();
  }

  // Dark Mode Toggle (persisted in localStorage)
  var THEME_KEY = 'scheduler3000_theme_v1';
  function applyTheme(dark) {
    document.body.classList.toggle('dark', !!dark);
    if ($('themeToggleBtn')) $('themeToggleBtn').textContent = dark ? tr('☀️ الوضع الفاتح', '☀️ Light Mode') : tr('🌙 الوضع الليلي', '🌙 Dark Mode');
  }
  try { applyTheme(localStorage.getItem(THEME_KEY) === 'dark'); } catch (_) {}
  if ($('themeToggleBtn')) {
    $('themeToggleBtn').onclick = function () {
      var isDark = !document.body.classList.contains('dark');
      applyTheme(isDark);
      try { localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light'); } catch (_) {}
    };
  }

  // Disk Auto-Save Recovery (Power-Outage Protection)
  var lastAutosaveData = null;
  function checkAutosave() {
    try {
      var d = window.SolverClient.getBrowserAutosave();
      if (d && d.available && d.schedule) {
        lastAutosaveData = d;
        if ($('autosaveInfo')) {
          $('autosaveInfo').textContent = tr('آخر حفظ: ', 'Last saved: ') + (d.saved_at_utc || '') + ' · ' + tr('نقاط الضرر: ', 'Penalty: ') + d.objective_value + ' · ' + d.course_count + ' ' + tr('مادة على', 'courses over') + ' ' + d.day_count + ' ' + tr('يومًا.', 'days.');
        }
        if ($('autosaveBanner')) $('autosaveBanner').classList.remove('hidden');
      }
    } catch (_) {}
  }
  if ($('loadAutosaveWarmBtn')) {
    $('loadAutosaveWarmBtn').onclick = function () {
      if (lastAutosaveData && lastAutosaveData.schedule) {
        setWarmStart(lastAutosaveData.schedule, tr('الحفظ التلقائي (ضرر: ', 'Auto-save (penalty: ') + lastAutosaveData.objective_value + ')');
      }
    };
  }
  if ($('exportAutosaveXlsxBtn')) {
    $('exportAutosaveXlsxBtn').onclick = function () {
      if (lastAutosaveData && lastAutosaveData.schedule) {
        exportScheduleXlsx(lastAutosaveData.schedule, tr('آخر جدول محفوظ تلقائيًا (ضرر: ', 'Last Auto-Saved Schedule (penalty: ') + lastAutosaveData.objective_value + ')');
      }
    };
  }
  if ($('clearAutosaveBtn')) {
    $('clearAutosaveBtn').onclick = function () {
      window.SolverClient.clearBrowserAutosave();
      lastAutosaveData = null;
      if ($('autosaveBanner')) $('autosaveBanner').classList.add('hidden');
    };
  }
  checkAutosave();


  // Simple vs Advanced Mode Toggle (Simple by default)
  var MODE_KEY = 'scheduler3000_ui_mode_v1';
  var isAdvancedMode = false;
  function applyUiMode(adv) {
    isAdvancedMode = !!adv;
    document.body.classList.toggle('advanced-mode', isAdvancedMode);
    if ($('modeToggleBtn')) {
      if (currentLang === 'en') {
        $('modeToggleBtn').textContent = isAdvancedMode ? '✨ Simple Mode' : '⚙️ Advanced Mode';
      } else {
        $('modeToggleBtn').textContent = isAdvancedMode ? '✨ وضع مبسّط' : '⚙️ وضع متقدم';
      }
    }
  }
  try { isAdvancedMode = localStorage.getItem(MODE_KEY) === 'advanced'; } catch (_) {}

  // Bilingual Arabic (Default) / English UI Switcher
  var I18N_EN = {
    tab_data: 'Students & Courses',
    tab_conflicts: 'Conflicts & Rules',
    tab_evaluate: 'Evaluate & Compare',
    tab_calendar: 'Calendar Setup',
    tab_generate: 'Generate Schedules',
    data_h2: 'Import Student Registrations from Excel',
    data_p: 'Upload student enrollment records (Excel or CSV). All courses default to requiring a written exam; courses without dates in a dated sheet are suggested as non-written for your review.',
    lbl_reg_file: 'Registrations File (XLS / XLSX / CSV)',
    hint_reg_file: 'Upload student enrollment file to automatically extract courses and conflicts.',
    lbl_sheet: 'Worksheet (if multiple sheets exist)',
    hint_sheet: 'Select the sheet containing student registrations.',
    opt_first_sheet: 'First sheet will be selected automatically',
    btn_preview: 'Inspect File & Preview Columns',
    btn_dl_template: '📥 Download Registration Template (Excel)',
    h3_confirm_cols: 'Confirm Column Mapping',
    p_confirm_cols: 'Review auto-detected columns. At least Student ID and Course Name are required.',
    btn_confirm_import: 'Import Registrations & Build Conflicts',
    lbl_auto_eval_dates: 'Auto-build & evaluate schedule if dates exist in file',
    h3_course_settings: 'Course Settings (Auto-saved in browser)',
    btn_export_settings: '💾 Export Settings (JSON)',
    btn_import_settings: '📂 Import Saved Settings',
    p_course_settings: 'Toggle written exam requirement and set difficulty level per course. Changes save automatically.',
    h4_diff_targets: 'Target Study Days per Difficulty Level',
    btn_preset_default: 'Default (0 / 1 / 2)',
    btn_preset_strict: 'Strict (1 / 2 / 3)',
    lbl_easy_days: 'Easy Course (study days before)',
    lbl_med_days: 'Medium Course (study days before)',
    lbl_hard_days: 'Hard Course (study days before)',
    hint_diff_targets: 'Applied hierarchically in evaluation and scheduling (avoiding 0-day consecutive exams always has highest priority).',
    btn_save_courses: 'Save Course Settings & Rebuild Conflicts',
    conf_h2: 'Conflict Analysis & Administrative Rules',
    conf_p: 'Base conflicts are derived from student registrations. You can add manual overrides or Same-Day Groups without altering raw enrollment data.',
    h3_overrides: 'Manual Conflict Overrides',
    lbl_course_a: 'First Course',
    lbl_course_b: 'Second Course',
    lbl_action: 'Action',
    opt_add_conf: 'Add manual conflict',
    opt_rm_conf: 'Remove derived conflict',
    lbl_reason: 'Reason (optional)',
    hint_reason: 'Saved in the audit trail for documentation only.',
    btn_add_ov: 'Add Manual Override',
    h3_sameday: 'Same-Day Groups',
    p_sameday: 'Courses in a group are scheduled on the exact same day. No conflict may exist inside a group.',
    btn_add_sameday: 'Create Same-Day Group',
    h3_date_constraints: 'Course-Specific Day Constraints (Pin or Date Range) — Optional',
    p_date_constraints: 'Pin a course to a specific exam date, or restrict it to a date range (e.g., first week or first half).',
    lbl_dc_course: 'Course',
    lbl_dc_type: 'Constraint Type',
    opt_dc_pin: 'Pin to specific date',
    opt_dc_range: 'Date range (from — to)',
    lbl_dc_date: 'Pinned Date',
    lbl_dc_min: 'From Date (optional)',
    lbl_dc_max: 'To Date (optional)',
    btn_add_dc: 'Add Day Constraint',
    btn_rebuild_conf: 'Rebuild Conflicts & Validate Rules',
    eval_h2: 'Evaluate & Compare Schedules',
    eval_p: 'Upload one or more CSV schedules, or send generated alternatives here to compare them numerically and visually day-by-day.',
    lbl_sched_name: 'Schedule Label',
    hint_sched_name: 'Display name used in the comparison table.',
    lbl_sched_csv: 'Schedule File (Excel / CSV)',
    hint_sched_csv: 'CSV with course and date (YYYY-MM-DD) columns.',
    btn_run_eval: 'Evaluate & Add to Comparison',
    btn_create_manual: '➕ Create Manual Schedule from Scratch',
    manual_box_h4: '📅 Choose Initial Exam Date Range for Manual Schedule',
    manual_start_lbl: 'Start Date',
    manual_end_lbl: 'End Date',
    manual_holidays_lbl: 'Exclude weekly off-days & holidays configured in the Calendar tab',
    manual_box_hint: 'These are initial days to get you started — you can freely delete empty days (×) or add new days afterward.',
    btn_confirm_manual: 'Create Manual Schedule Now',
    btn_cancel_manual: 'Cancel',
    btn_clear_cmp: 'Clear Comparison List',
    cal_h2: 'Calendar Setup',
    cal_p: 'Choose auto or fixed exam period, set weekly off days and exceptional holidays (distinguishing study vs non-study holidays like Eid).',
    cal_auto_b: 'Auto End Date',
    cal_auto_s: 'Automatically finds the shortest feasible span plus breathing room',
    cal_fixed_b: 'Fixed Date Range',
    cal_fixed_s: 'Stick strictly to specific start and end dates',
    lbl_start_date: 'Start Date',
    hint_start_date: 'First eligible exam day.',
    lbl_end_date: 'End Date',
    hint_end_date: 'Last eligible exam day (Fixed mode only).',
    lbl_horizon: 'Max Search Horizon (calendar days)',
    hint_horizon: 'Maximum calendar span searched in Auto End Date mode.',
    h3_weekly_off: 'Weekly Off Days',
    day_sat: 'Saturday', day_sun: 'Sunday', day_mon: 'Monday', day_tue: 'Tuesday', day_wed: 'Wednesday', day_thu: 'Thursday', day_fri: 'Friday',
    h3_holidays: 'Exceptional Holidays',
    p_holidays: 'Pick a date and indicate whether it counts as a study day or not (e.g., Eid).',
    lbl_hol_study: 'Counts as study day',
    btn_add_hol: 'Add Holiday',
    btn_check_cal: 'Show Visual Calendar & Eligible Days',
    gen_h2: 'Generate Optimized Schedules (Smart Engine)',
    gen_p: 'Respects all hard conflicts, daily hall capacity, course difficulty, and fair distribution of consecutive exams across students.',
    lbl_max_sol: 'Number of Alternative Schedules (1 to 4)',
    hint_max_sol: 'Choose 1 to focus all search time on the single best schedule.',
    lbl_time_limit: 'Search Time Limit (seconds)',
    hint_time_limit: 'Auto-stop duration (disabled when Unlimited Search is checked).',
    lbl_extra_span: 'Extra Rest Days (Auto End Date mode)',
    hint_extra_span: 'Added beyond minimum span to reduce consecutive exams.',
    lbl_consec3: '3 Consecutive Exam Days Policy',
    opt_c3_hard: 'Strict Ban (0 students)',
    opt_c3_soft: 'High Penalty (balanced)',
    opt_c3_off: 'No special rule',
    hint_consec3: 'Strict Ban guarantees 0 students with 3+ consecutive exam days.',
    lbl_max_cap: 'Max Students per Day (optional)',
    lbl_seed: 'Random Seed (optional)',
    hint_seed: 'Sets the initial random starting point (to revisit an exact schedule 100%, save it in Compare or export Excel).',
    lbl_workers: 'Parallel Workers (1 to 4)',
    hint_workers: 'All workers run in parallel even for 1 schedule to find better results faster (set 1 for 100% deterministic Seed).',
    hint_max_cap: 'Prevents overloading exam halls even when courses share no students. Leave blank for no limit.',
    autosave_title: '💾 Auto-saved schedule found on disk (power-outage protection)',
    btn_load_autosave: '🔄 Continue Optimizing',
    btn_xlsx_autosave: '📊 Download Excel',
    btn_clear_autosave: '🗑️ Dismiss / Delete',
    h4_warm_start: 'Optimize Starting from Existing Schedule (optional)',
    lbl_warm_file: 'Upload Schedule (Excel / CSV) as Warm-Start',
    hint_warm_file: 'Upload any previous schedule to continue improving directly from it.',
    lbl_unlimited: 'Unlimited Search (runs until Stop is clicked or proven optimal)',
    lbl_fairness: 'Fair Load Distribution (reduce repeated consecutive exams per student)',
    lbl_two_period: 'Two-Period Days (Period 1 / Period 2) — allows Easy+Easy in separate periods with high penalty only when needed',
    lbl_allow_easy_med: 'Also allow Easy+Medium on the same day in separate periods (higher penalty — off by default)',
    lbl_tp_penalty: 'Same-Day Double-Exam Penalty Policy',
    opt_tp_emergency: 'Emergency Exit Only (500 / 750 pts) — avoids same-day double exams unless forced',
    opt_tp_balanced: 'Balanced Trade-off (250 / 400 pts) — allows if it relieves 7–10+ students from tough streaks',
    opt_tp_flexible: 'Flexible (100 / 150 pts) — allows Easy+Easy more freely to reduce overall streaks',
    hint_tp_penalty: 'Emergency Exit keeps same-day double exams at 0 unless calendar span forces them (best to avoid student complaints). Balanced allows Easy+Easy when it significantly relieves the rest of the cohort.',
    lbl_auto_stop: 'Auto-Stop on Plateau if no improvement for',
    lbl_plateau_sec: 'seconds',
    lbl_clique: 'Enable Exact Theoretical Bound (optional — slower search)',
    hint_clique: 'Raises mathematical lower bound on small schedules, but slows down improvement on large schedules. Recommended OFF.',
    btn_run_gen: '▶ Start Schedule Search',
    btn_stop_gen: '⏹ Stop & Deliver Best Schedule',
    prefs_title: '💾 Platform Settings & Defaults (JSON)',
    prefs_desc: 'Save your current generation, calendar, and UI settings as browser defaults, or export them as a JSON file to transfer to another device (contains no student or course data).',
    btn_save_prefs: '💾 Save Current as Default',
    btn_export_prefs: '📤 Export (JSON)',
    btn_import_prefs: '📥 Import (JSON)',
    btn_reset_prefs: '🔄 Reset to Factory Defaults',
    sess_title: '🗂️ Active Session (Auto-saved for 14 days)',
    sess_desc: 'Your current session is saved automatically to protect against accidental page refreshes, and auto-expires after 14 days of inactivity. Clearing the session keeps your saved course difficulties and platform defaults.',
    btn_clear_sess: '🗑️ Clear Current Session (Start Fresh)'
  };
  var I18N_AR = {};
  document.querySelectorAll('[data-i18n]').forEach(function (el) {
    I18N_AR[el.getAttribute('data-i18n')] = el.innerHTML;
  });

  function applyLanguage(lang) {
    currentLang = lang === 'en' ? 'en' : 'ar';
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'en' ? 'ltr' : 'rtl';
    var dict = currentLang === 'en' ? I18N_EN : I18N_AR;
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (dict[k] !== undefined) {
        if (currentLang === 'ar') el.innerHTML = dict[k];
        else el.textContent = dict[k];
      }
    });
    if ($('hdrTitle')) $('hdrTitle').textContent = currentLang === 'en' ? 'Smart Scheduler' : 'المُجدول';
    document.title = currentLang === 'en' ? 'Smart Scheduler · 3.2.4' : 'المُجدول | Smart Scheduler · 3.2.4';
    if ($('langToggleBtn')) $('langToggleBtn').textContent = currentLang === 'en' ? '🌐 عربي' : '🌐 EN';
    if ($('hdrSubtitle')) $('hdrSubtitle').textContent = currentLang === 'en' ? 'Smart University Exam Timetabling & Evaluation Platform' : 'منصة ذكية لتحليل وتقييم وإنشاء جداول الامتحانات الجامعية';
    if ($('hdrCredit')) $('hdrCredit').textContent = currentLang === 'en' ? 'Developed by: Eng. Abdelhady Ibrahim Mahrous' : 'إعداد وتطوير: م. عبدالهادي إبراهيم محروس';
    if ($('footerCredit')) $('footerCredit').innerHTML = currentLang === 'en' ? 'Developed by: <b>Eng. Abdelhady Ibrahim Mahrous</b> · Smart Scheduler (v3.2.4)' : 'إعداد وتطوير: <b>م. عبدالهادي إبراهيم محروس</b> · المُجدول (الإصدار 3.2.4)';
    if ($('startTutorialBtn')) $('startTutorialBtn').textContent = currentLang === 'en' ? '❓ Tutorial' : '❓ دليل الاستخدام';
    if ($('status')) $('status').textContent = tr('يعمل في المتصفح · 3.2.4', 'Browser Engine · 3.2.4');
    if ($('scheduleLabel')) $('scheduleLabel').placeholder = tr('مثال: الجدول المقترح أ', 'e.g., Proposed Schedule A');
    if ($('ovReason')) $('ovReason').placeholder = tr('اختياري — مثال: طلب رئيس القسم', 'Optional — e.g., Department request');
    if ($('maxStudentsPerDay')) $('maxStudentsPerDay').placeholder = tr('بدون حد — مثال: 220', 'No limit — e.g., 220');
    if ($('solverSeed')) $('solverSeed').placeholder = tr('عشوائي تلقائي', 'Auto random');
    if ($('modeToggleBtn')) $('modeToggleBtn').title = tr('التبديل بين الوضع المبسّط والوضع المتقدم', 'Toggle Simple / Advanced Mode');
    if ($('appPrefsBtn')) { $('appPrefsBtn').textContent = tr('💾 الإعدادات', '💾 Settings'); $('appPrefsBtn').title = tr('حفظ وتصدير واستيراد الإعدادات الافتراضية (JSON)', 'Save, export, or import default settings (JSON)'); }
    if ($('themeToggleBtn')) $('themeToggleBtn').title = tr('تبديل الوضع الليلي / الفاتح', 'Toggle Dark / Light Mode');
    if ($('dhikrToggleBtn')) $('dhikrToggleBtn').title = tr('إعدادات التذكير بالأذكار', 'Dhikr Reminder Settings');
    if ($('dhikrSoundBtn')) $('dhikrSoundBtn').title = tr('تفعيل أو كتم صوت التنبيه', 'Toggle Reminder Sound');
    if ($('closeStudentModal')) $('closeStudentModal').textContent = tr('إغلاق ×', 'Close ×');
    if ($('closeAppPrefsModal')) $('closeAppPrefsModal').textContent = tr('إغلاق ×', 'Close ×');
    if ($('clearWarmStartBtn')) $('clearWarmStartBtn').textContent = tr('× إلغاء', '× Clear');
    applyUiMode(isAdvancedMode);
    applyTheme(document.body.classList.contains('dark'));
    syncDhikrUI();
    renderHolidayList();
    checkAutosave();
    if (state.warmStartSchedule) setWarmStart(state.warmStartSchedule, state.warmStartLabel);
    if (state.courses && state.courses.length) {
      renderCourses();
      renderOverridesList();
      renderTitaniumList();
    }
    if (state.conflicts && (state.conflicts.length || state.lastConflictSummary)) renderConflictReport(state.conflicts);
    if (state.comparedSchedules && state.comparedSchedules.length) { renderComparisonTable(); if (state.activeCompareIdx >= 0) renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]); }
    if (state.generatedResult) renderGeneratedSolutions();
  }

  applyLanguage(currentLang);

  if ($('modeToggleBtn')) {
    $('modeToggleBtn').onclick = function () {
      applyUiMode(!isAdvancedMode);
      try { localStorage.setItem(MODE_KEY, isAdvancedMode ? 'advanced' : 'simple'); } catch (_) {}
    };
  }
  if ($('langToggleBtn')) {
    $('langToggleBtn').onclick = function () {
      applyLanguage(currentLang === 'ar' ? 'en' : 'ar');
      try { localStorage.setItem(LANG_KEY, currentLang); } catch (_) {}
    };
  }


  // App Preferences & Defaults (localStorage + JSON Export/Import — no student/course data)
  var APP_PREFS_KEY = 'smart_scheduler_app_prefs_v1';
  var FACTORY_APP_PREFS = {
    timeLimit: 60,
    unlimitedTime: false,
    autoStopPlateau: false,
    plateauSeconds: 35,
    maxSolutions: 1,
    consec3Mode: 'hard',
    maxStudentsPerDay: '',
    fairnessMulti: true,
    twoPeriodMode: false,
    allowEasyMediumSameDay: false,
    twoPeriodPenaltyMode: 'emergency',
    extraSpanDays: 3,
    parallelWorkers: 4,
    calMode: 'auto',
    blockedWeekdays: [4],
    theme: 'light',
    lang: 'ar',
    uiMode: 'simple'
  };

  function collectAppPrefs() {
    return {
      version: '3.2.4',
      timeLimit: Number($('timeLimit') ? $('timeLimit').value : 60) || 60,
      unlimitedTime: !!($('unlimitedTime') && $('unlimitedTime').checked),
      autoStopPlateau: !!($('autoStopPlateau') && $('autoStopPlateau').checked),
      plateauSeconds: Number($('plateauSeconds') ? $('plateauSeconds').value : 35) || 35,
      maxSolutions: Number($('maxSolutions') ? $('maxSolutions').value : 1) || 1,
      consec3Mode: $('consec3Mode') ? $('consec3Mode').value : 'hard',
      maxStudentsPerDay: ($('maxStudentsPerDay') && $('maxStudentsPerDay').value.trim()) ? Number($('maxStudentsPerDay').value) : '',
      fairnessMulti: $('fairnessMulti') ? $('fairnessMulti').checked : true,
      twoPeriodMode: !!($('twoPeriodMode') && $('twoPeriodMode').checked),
      allowEasyMediumSameDay: !!($('allowEasyMediumSameDay') && $('allowEasyMediumSameDay').checked),
      twoPeriodPenaltyMode: $('twoPeriodPenaltyMode') ? $('twoPeriodPenaltyMode').value : 'emergency',
      extraSpanDays: Number($('extraSpanDays') ? $('extraSpanDays').value : 3),
      parallelWorkers: Number($('parallelWorkers') ? $('parallelWorkers').value : 4) || 4,
      calMode: getCalendarMode(),
      blockedWeekdays: getBlockedWeekdays(),
      theme: document.body.classList.contains('dark') ? 'dark' : 'light',
      lang: currentLang,
      uiMode: isAdvancedMode ? 'advanced' : 'simple'
    };
  }

  function applyAppPrefs(p) {
    if (!p || typeof p !== 'object') return;
    if (p.timeLimit !== undefined && $('timeLimit')) $('timeLimit').value = String(Math.max(5, Math.min(3600, Number(p.timeLimit) || 60)));
    if (p.unlimitedTime !== undefined && $('unlimitedTime')) { $('unlimitedTime').checked = !!p.unlimitedTime; syncUnlimitedTimeUI(); }
    if (p.autoStopPlateau !== undefined && $('autoStopPlateau')) $('autoStopPlateau').checked = !!p.autoStopPlateau;
    if (p.plateauSeconds !== undefined && $('plateauSeconds')) $('plateauSeconds').value = String(Math.max(5, Math.min(1800, Number(p.plateauSeconds) || 35)));
    if (p.maxSolutions !== undefined && $('maxSolutions')) $('maxSolutions').value = String(Math.max(1, Math.min(4, Number(p.maxSolutions) || 1)));
    if (p.consec3Mode && $('consec3Mode') && ['hard', 'soft', 'off'].indexOf(p.consec3Mode) >= 0) $('consec3Mode').value = p.consec3Mode;
    if (p.maxStudentsPerDay !== undefined && $('maxStudentsPerDay')) $('maxStudentsPerDay').value = (p.maxStudentsPerDay === '' || p.maxStudentsPerDay === null) ? '' : String(p.maxStudentsPerDay);
    if (p.fairnessMulti !== undefined && $('fairnessMulti')) $('fairnessMulti').checked = !!p.fairnessMulti;
    if (p.twoPeriodMode !== undefined && $('twoPeriodMode')) { $('twoPeriodMode').checked = !!p.twoPeriodMode; syncTwoPeriodUI(); }
    if (p.allowEasyMediumSameDay !== undefined && $('allowEasyMediumSameDay')) $('allowEasyMediumSameDay').checked = !!p.allowEasyMediumSameDay;
    if (p.twoPeriodPenaltyMode && $('twoPeriodPenaltyMode') && ['emergency', 'balanced', 'flexible'].indexOf(p.twoPeriodPenaltyMode) >= 0) $('twoPeriodPenaltyMode').value = p.twoPeriodPenaltyMode;
    if (p.extraSpanDays !== undefined && $('extraSpanDays')) $('extraSpanDays').value = String(Math.max(0, Math.min(30, Number(p.extraSpanDays))));
    if (p.parallelWorkers !== undefined && $('parallelWorkers')) $('parallelWorkers').value = String(Math.max(1, Math.min(4, Number(p.parallelWorkers) || 4)));
    if (p.calMode === 'auto' || p.calMode === 'fixed') {
      var rad = document.querySelector('input[name="calMode"][value="' + p.calMode + '"]');
      if (rad) rad.checked = true;
      syncCalendarModeUI();
    }
    if (Array.isArray(p.blockedWeekdays)) {
      var bSet = new Set(p.blockedWeekdays.map(Number));
      document.querySelectorAll('#weekdayChoices input[type="checkbox"]').forEach(function (cb) {
        cb.checked = bSet.has(Number(cb.value));
      });
    }
    if (p.theme === 'dark' || p.theme === 'light') {
      applyTheme(p.theme === 'dark');
      try { localStorage.setItem(THEME_KEY, p.theme); } catch (_) {}
    }
    if (p.uiMode === 'advanced' || p.uiMode === 'simple') {
      applyUiMode(p.uiMode === 'advanced');
      try { localStorage.setItem(MODE_KEY, p.uiMode); } catch (_) {}
    }
    if (p.lang === 'ar' || p.lang === 'en') {
      applyLanguage(p.lang);
      try { localStorage.setItem(LANG_KEY, p.lang); } catch (_) {}
    }
    syncUnlimitedTimeUI();
  }

  // Restore saved browser defaults on startup
  try {
    var savedAppPrefs = JSON.parse(localStorage.getItem(APP_PREFS_KEY) || 'null');
    if (savedAppPrefs && typeof savedAppPrefs === 'object') applyAppPrefs(savedAppPrefs);
  } catch (_) {}

  if ($('appPrefsBtn') && $('appPrefsModal')) {
    $('appPrefsBtn').onclick = function () {
      if ($('appPrefsMsg')) $('appPrefsMsg').textContent = '';
      if (typeof updateSessionStatusUI === 'function') updateSessionStatusUI();
      $('appPrefsModal').classList.remove('hidden');
    };
  }
  if ($('closeAppPrefsModal') && $('appPrefsModal')) {
    $('closeAppPrefsModal').onclick = function () { $('appPrefsModal').classList.add('hidden'); };
    $('appPrefsModal').onclick = function (e) { if (e.target === $('appPrefsModal')) $('appPrefsModal').classList.add('hidden'); };
  }
  if ($('savePrefsDefaultBtn')) {
    $('savePrefsDefaultBtn').onclick = function () {
      try {
        localStorage.setItem(APP_PREFS_KEY, JSON.stringify(collectAppPrefs()));
        if ($('appPrefsMsg')) $('appPrefsMsg').innerHTML = '<span class="success">' + tr('✓ تم حفظ الإعدادات الحالية كافتراضي في المتصفح.', '✓ Current settings saved as browser defaults.') + '</span>';
      } catch (e) {
        if ($('appPrefsMsg')) $('appPrefsMsg').innerHTML = '<span class="danger">' + escapeHtml(e.message || String(e)) + '</span>';
      }
    };
  }
  if ($('exportPrefsJsonBtn')) {
    $('exportPrefsJsonBtn').onclick = function () {
      var prefs = collectAppPrefs();
      var blob = new Blob([JSON.stringify(prefs, null, 2)], { type: 'application/json;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'almojadwel-settings.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if ($('appPrefsMsg')) $('appPrefsMsg').innerHTML = '<span class="success">' + tr('✓ تم تصدير ملف الإعدادات (almojadwel-settings.json).', '✓ Settings exported (almojadwel-settings.json).') + '</span>';
    };
  }
  if ($('importPrefsJsonBtn') && $('prefsFileInput')) {
    $('importPrefsJsonBtn').onclick = function () { $('prefsFileInput').click(); };
    $('prefsFileInput').onchange = async function (ev) {
      try {
        var file = ev.target.files[0];
        if (!file) return;
        var parsed = JSON.parse(await file.text());
        applyAppPrefs(parsed);
        localStorage.setItem(APP_PREFS_KEY, JSON.stringify(collectAppPrefs()));
        if ($('appPrefsMsg')) $('appPrefsMsg').innerHTML = '<span class="success">' + tr('✓ تم استيراد الإعدادات وتطبيقها وحفظها كافتراضي.', '✓ Settings imported, applied, and saved as default.') + '</span>';
      } catch (e) {
        if ($('appPrefsMsg')) $('appPrefsMsg').innerHTML = '<span class="danger">' + tr('تعذر قراءة ملف الإعدادات: ', 'Failed to read settings file: ') + escapeHtml(e.message || String(e)) + '</span>';
      }
      ev.target.value = '';
    };
  }
  if ($('resetPrefsDefaultBtn')) {
    $('resetPrefsDefaultBtn').onclick = function () {
      try { localStorage.removeItem(APP_PREFS_KEY); } catch (_) {}
      applyAppPrefs(FACTORY_APP_PREFS);
      if ($('appPrefsMsg')) $('appPrefsMsg').innerHTML = '<span class="success">' + tr('✓ تمت استعادة إعدادات المصنع الافتراضية.', '✓ Factory defaults restored.') + '</span>';
    };
  }


  // Active Session Persistence (localStorage with 14-day auto-expiration)
  var SESSION_STORAGE_KEY = 'smart_scheduler_active_session_v1';
  var SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
  var isRestoringSession = false;

  function persistActiveSession() {
    if (isRestoringSession) return;
    if (!state.registrations || !Object.keys(state.registrations).length) return;
    try {
      var payload = {
        version: '3.2.4',
        savedAt: Date.now(),
        activeTab: state.activeTab || 'data',
        registrations: state.registrations,
        studentNames: state.studentNames || {},
        showStudentNames: !!state.showStudentNames,
        courses: state.courses,
        courseCodes: state.courseCodes,
        examRequired: state.examRequired,
        difficulties: state.difficulties,
        courseTargets: state.courseTargets,
        holidays: state.holidays,
        manualOverrides: state.manualOverrides,
        titaniumLinks: state.titaniumLinks,
        courseDateConstraints: state.courseDateConstraints || [],
        calMode: getCalendarMode(),
        calStart: $('start') ? $('start').value : '',
        calEnd: $('end') ? $('end').value : '',
        userEditedCalendarDates: !!userEditedCalendarDates,
        comparedSchedules: (state.comparedSchedules || []).slice(0, 10).map(function (it) {
          return { label: it.label, schedule: it.schedule };
        })
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // Ignore quota errors on unusually massive datasets
    }
  }

  function updateSessionStatusUI() {
    var el = $('sessionStatusInfo');
    if (!el) return;
    if (state.registrations && Object.keys(state.registrations).length) {
      var sCnt = Object.keys(state.registrations).length;
      var cCnt = state.courses.length;
      el.textContent = tr(
        'الجلسة المحفوظة حاليًا: ' + sCnt + ' طالبًا · ' + cCnt + ' مادة (تُمسح تلقائيًا بعد 14 يومًا من عدم الاستخدام).',
        'Currently saved session: ' + sCnt + ' students · ' + cCnt + ' courses (auto-expires after 14 days of inactivity).'
      );
      if ($('clearSessionBtn')) $('clearSessionBtn').disabled = false;
    } else {
      el.textContent = tr('لا توجد جلسة محفوظة حاليًا.', 'No active session saved.');
      if ($('clearSessionBtn')) $('clearSessionBtn').disabled = true;
    }
  }

  function clearActiveSession() {
    try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
    state.registrations = null;
    state.studentNames = {};
    state.courses = [];
    state.courseCodes = {};
    state.examRequired = {};
    state.difficulties = {};
    state.courseTargets = {};
    state.conflicts = [];
    state.lastConflictSummary = null;
    state.holidays = [];
    state.manualOverrides = [];
    state.titaniumLinks = [];
    state.courseDateConstraints = [];
    state.generatedResult = null;
    state.activeSolutionIdx = 0;
    state.warmStartSchedule = null;
    state.warmStartLabel = '';
    state.comparedSchedules = [];
    state.activeCompareIdx = -1;
    userEditedCalendarDates = false;

    if ($('registrationsFile')) $('registrationsFile').value = '';
    if ($('importMapping')) $('importMapping').classList.add('hidden');
    if ($('importResult')) $('importResult').innerHTML = '';
    if ($('courseSettings')) $('courseSettings').classList.add('hidden');
    if ($('courseTable')) $('courseTable').innerHTML = '';
    if ($('conflictReport')) $('conflictReport').innerHTML = '';
    if ($('calendarResult')) $('calendarResult').innerHTML = '';
    if ($('generateResult')) $('generateResult').innerHTML = '';
    if ($('report')) $('report').innerHTML = '';
    if ($('compareTableWrap')) $('compareTableWrap').innerHTML = '';
    if ($('visualCompareWrap')) $('visualCompareWrap').innerHTML = '';
    if ($('clearCompareBtn')) $('clearCompareBtn').classList.add('hidden');
    if ($('warmStartStatus')) $('warmStartStatus').classList.add('hidden');
    if ($('start')) $('start').value = todayLocalIso(0);
    if ($('end')) $('end').value = todayLocalIso(25);

    renderHolidayList();
    renderConstraintPickers();
    updateSessionStatusUI();
    var firstTab = document.querySelector('nav button[data-tab="data"]');
    if (firstTab) firstTab.click();
  }

  function restoreActiveSession() {
    var raw = null;
    try { raw = localStorage.getItem(SESSION_STORAGE_KEY); } catch (_) { return; }
    if (!raw) return;
    var s = null;
    try { s = JSON.parse(raw); } catch (_) {
      try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
      return;
    }
    if (!s || typeof s !== 'object' || !s.savedAt || (Date.now() - Number(s.savedAt)) > SESSION_TTL_MS) {
      try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
      return;
    }
    if (!s.registrations || !Object.keys(s.registrations).length) return;

    isRestoringSession = true;
    try {
      state.registrations = s.registrations;
      state.studentNames = (s.studentNames && typeof s.studentNames === 'object') ? s.studentNames : {};
      state.showStudentNames = !!s.showStudentNames;
      state.courses = Array.isArray(s.courses) ? s.courses : [];
      state.courseCodes = s.courseCodes || {};
      state.examRequired = s.examRequired || {};
      state.difficulties = s.difficulties || {};
      state.courseTargets = s.courseTargets || {};
      state.holidays = Array.isArray(s.holidays) ? s.holidays : [];
      state.manualOverrides = Array.isArray(s.manualOverrides) ? s.manualOverrides : [];
      state.titaniumLinks = Array.isArray(s.titaniumLinks) ? s.titaniumLinks : [];
      state.courseDateConstraints = Array.isArray(s.courseDateConstraints) ? s.courseDateConstraints : [];
      if (s.calMode === 'auto' || s.calMode === 'fixed') {
        var cRad = document.querySelector('input[name="calMode"][value="' + s.calMode + '"]');
        if (cRad) cRad.checked = true;
        syncCalendarModeUI();
      }
      if (s.calStart && $('start')) $('start').value = s.calStart;
      if (s.calEnd && $('end')) $('end').value = s.calEnd;
      userEditedCalendarDates = !!s.userEditedCalendarDates;

      renderCourses();
      renderConstraintPickers();
      renderHolidayList();
      if ($('courseSettings')) $('courseSettings').classList.remove('hidden');

      // Rebuild conflicts silently from restored session
      var builtC = window.Core.buildConflicts(state.registrations, state.examRequired);
      var ovR = window.Core.applyManualConflictOverrides(builtC.pairs, state.manualOverrides);
      state.conflicts = ovR.finalPairs.map(function (p) {
        return { course_a: p[0], course_b: p[1], shared_students: builtC.counts[p[0] + '\u0000' + p[1]] || 0 };
      });
      state.lastConflictSummary = {
        totalCourses: builtC.courses.length,
        writtenCount: writtenCourses().length,
        regConflictCount: builtC.pairs.length,
        effConflictCount: state.conflicts.length
      };
      renderConflictReport(state.conflicts);

      // Re-evaluate saved comparison schedules if any
      if (Array.isArray(s.comparedSchedules) && s.comparedSchedules.length) {
        readTargetsFromUI();
        state.comparedSchedules = [];
        s.comparedSchedules.forEach(function (it) {
          if (it && it.schedule && Object.keys(it.schedule).length) {
            try {
              var evD = window.Core.evaluateSchedule(
                it.schedule, state.registrations, state.difficulties, state.examRequired,
                getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), getEvalOptions()
              );
              state.comparedSchedules.push({ label: it.label || tr('جدول محفوظ', 'Saved Schedule'), data: evD, schedule: it.schedule });
            } catch (_) {}
          }
        });
        if (state.comparedSchedules.length) {
          state.activeCompareIdx = state.comparedSchedules.length - 1;
          renderComparisonTable();
          renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
        }
      }

      var sCnt = Object.keys(state.registrations).length;
      var enrCnt = 0;
      Object.keys(state.registrations).forEach(function (k) { enrCnt += (state.registrations[k] || []).length; });
      if ($('importResult')) {
        $('importResult').innerHTML =
          '<div class="metric-grid">' +
            '<div class="metric">' + tr('الطلاب', 'Students') + '<b>' + sCnt + '</b></div>' +
            '<div class="metric">' + tr('المواد', 'Courses') + '<b>' + state.courses.length + '</b></div>' +
            '<div class="metric">' + tr('التسجيلات الفريدة', 'Unique Enrollments') + '<b>' + enrCnt + '</b></div>' +
          '</div>' +
          '<p class="info-note">' + tr(
            '🔄 تم استرجاع جلستك النشطة تلقائيًا (تُحفظ لمدة 14 يومًا، ويمكنك مسحها في أي وقت من زر «💾 الإعدادات»).',
            '🔄 Your active session was restored automatically (kept for 14 days; clear anytime from "💾 Settings").'
          ) + '</p>';
      }

      if (s.activeTab) {
        var tabBtn = document.querySelector('nav button[data-tab="' + s.activeTab + '"]');
        if (tabBtn) tabBtn.click();
      }
    } finally {
      isRestoringSession = false;
    }
    updateSessionStatusUI();
  }

  if ($('clearSessionBtn')) {
    $('clearSessionBtn').onclick = function () {
      clearActiveSession();
      if ($('appPrefsMsg')) {
        $('appPrefsMsg').innerHTML = '<span class="success">' + tr('✓ تم مسح الجلسة الحالية بنجاح. يمكنك الآن استيراد بيانات ترم جديد.', '✓ Current session cleared. You can now import a new semester.') + '</span>';
      }
    };
  }

  // Warn only if user tries to refresh/close while the optimization engine is actively running
  window.addEventListener('beforeunload', function (e) {
    if (state.isGenerating) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  restoreActiveSession();

})();
