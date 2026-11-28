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
    courses: [],
    courseCodes: {},
    examRequired: {},
    difficulties: {},
    courseTargets: {},
    mapping: {},
    importInfo: null,
    conflicts: [],
    holidays: [], // [{ date: 'YYYY-MM-DD', countsAsStudy: true|false }]
    manualOverrides: [],
    titaniumLinks: [],
    generatedResult: null,
    activeSolutionIdx: 0,
    difficultyTargets: { easy: 1, medium: 2, hard: 3 },
    activeJobId: null,
    pollTimer: null,
    warmStartSchedule: null,
    warmStartLabel: '',
    showCourseCounts: false,
    comparedSchedules: [], // [{ label, data, schedule }]
    activeCompareIdx: -1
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
  if ($('unlimitedTime')) {
    $('unlimitedTime').onchange = function () {
      $('timeLimit').disabled = $('unlimitedTime').checked;
      $('timeLimitWrap').style.opacity = $('unlimitedTime').checked ? '0.5' : '1';
    };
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
      titaniumLinks: state.titaniumLinks || []
    };
  }

  // Navigation
  document.querySelectorAll('nav button').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('nav button').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      document.querySelectorAll('.panel').forEach(function (x) { x.classList.add('hidden'); });
      $(b.dataset.tab).classList.remove('hidden');
    };
  });

  // Static Browser Engine Status (No Server Required!)
  state.serverVersion = '2.2.4';
  if ($('status')) $('status').textContent = tr('يعمل في المتصفح · 2.2.4', 'Browser Engine · 2.2.4');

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
  }
  document.querySelectorAll('input[name="calMode"]').forEach(function (r) { r.onchange = syncCalendarModeUI; });
  syncCalendarModeUI();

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

  function getFieldLabels() { return isEn() ? { student: 'Student ID / Code *', course: 'Course Name *', course_code: 'Course Code', level: 'Level', exam_date: 'Exam Date', start_time: 'Start Time', end_time: 'End Time' } : { student: 'عمود رقم/كود الطالب *', course: 'عمود اسم المادة *', course_code: 'عمود كود المادة', level: 'عمود المستوى', exam_date: 'عمود تاريخ الامتحان', start_time: 'عمود بداية الامتحان', end_time: 'عمود نهاية الامتحان' }; }

  if ($('downloadTemplateBtn')) { $('downloadTemplateBtn').onclick = function () { window.Importers.downloadRegistrationTemplate(isEn()); }; }

  $('previewImport').onclick = async function () {
    try {
      var file = $('registrationsFile').files[0];
      if (!file) throw new Error('اختر ملف التسجيلات أولًا.');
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
      $('importPreview').innerHTML = html + '</table><p>صف العناوين: ' + (data.header_row + 1) + ' · عدد الصفوف بعده: ' + data.row_count + ' · الصيغة: ' + data.format + '</p>';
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
        throw new Error('حدد عمود الطالب وعمود المادة.');
      }
      var data = await window.Importers.parseRegistrations(file, mapping, state.importInfo.header_row, $('sheetName').value || null);

      state.registrations = data.registrations;
      state.courses = data.courses;
      state.courseCodes = data.course_codes || {};
      state.mapping = mapping;
      state.examRequired = data.default_exam_required || {};
      state.difficulties = {};
      state.courseTargets = {};
      state.manualOverrides = [];
      state.titaniumLinks = [];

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
      if (restoredCount > 0) noteParts.push('تم استرجاع إعدادات محفوظة لـ ' + restoredCount + ' مادة تلقائيًا.');
      if (data.courses_without_dates && data.courses_without_dates.length) {
        noteParts.push('تم اقتراح المواد التي بدون تاريخ امتحان في الملف (' + data.courses_without_dates.join('، ') + ') كغير تحريرية — راجعها وعدّلها إذا لزم.');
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
        '<td>' + q + (state.courseCodes[c] ? '<div class="muted">كود: ' + escapeHtml(state.courseCodes[c]) + '</div>' : '') + '</td>' +
        '<td><label class="inline-check"><input type="checkbox" data-course="' + q + '" ' + (state.examRequired[c] ? 'checked' : '') + '> ' + tr('نعم', 'Yes') + '</label></td>' +
        '<td><select data-difficulty="' + q + '"><option value="easy" ' + (diff === 'easy' ? 'selected' : '') + '>' + tr('سهلة', 'Easy') + '</option><option value="medium" ' + (diff === 'medium' ? 'selected' : '') + '>' + tr('متوسطة', 'Medium') + '</option><option value="hard" ' + (diff === 'hard' ? 'selected' : '') + '>' + tr('صعبة', 'Hard') + '</option></select></td>' +
        '<td><input type="number" min="0" max="7" style="width:115px;padding:7px;" data-course-target="' + q + '" value="' + escapeHtml(curVal) + '" placeholder="' + tr('افتراضي', 'Default') + ' (' + defDays + ')"></td>' +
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
        if (tInp) tInp.placeholder = 'افتراضي (' + defD + ')';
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
      $('importResult').innerHTML = '<p class="success">تم تحميل إعدادات المواد المحفوظة وتطبيقها بنجاح.</p>';
    } catch (e) { showError('importResult', new Error('تعذر قراءة ملف الإعدادات: ' + e.message)); }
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
    }).join('') || '<span class="muted">استورد المواد أولًا.</span>';
    renderOverridesList();
    renderTitaniumList();
  }

  function renderOverridesList() {
    if (!state.manualOverrides.length) {
      $('overrideList').innerHTML = '<span class="muted">' + tr('لا توجد تعديلات يدوية مضافة.', 'No manual overrides added.') + '</span>';
      return;
    }
    $('overrideList').innerHTML = state.manualOverrides.map(function (ov, idx) {
      var act = ov.action === 'add' ? 'إضافة تعارض' : 'إزالة تعارض';
      var rText = ov.reason ? ' (' + ov.reason + ')' : '';
      return '<span class="holiday-chip">' + escapeHtml(act + ': ' + ov.course_a + ' × ' + ov.course_b + rText) + ' <button type="button" data-rm-ov="' + idx + '">×</button></span>';
    }).join('');
    document.querySelectorAll('[data-rm-ov]').forEach(function (b) {
      b.onclick = function () {
        state.manualOverrides.splice(Number(b.getAttribute('data-rm-ov')), 1);
        renderOverridesList();
      };
    });
  }

  $('addOverrideBtn').onclick = function () {
    var a = $('ovCourseA').value, b = $('ovCourseB').value, act = $('ovAction').value, reason = $('ovReason').value.trim();
    if (!a || !b || a === b) { showError('conflictReport', new Error('اختر مادتين مختلفتين للتعديل اليدوي.')); return; }
    state.manualOverrides.push({ course_a: a, course_b: b, action: act, reason: reason });
    $('ovReason').value = '';
    renderOverridesList();
  };

  function renderTitaniumList() {
    if (!state.titaniumLinks.length) {
      $('titaniumList').innerHTML = '<span class="muted">' + tr('لا توجد مجموعات نفس يوم مضافة.', 'No same-day groups added.') + '</span>';
      return;
    }
    $('titaniumList').innerHTML = state.titaniumLinks.map(function (grp, idx) {
      return '<span class="holiday-chip">مجموعة #' + (idx + 1) + ': ' + escapeHtml(grp.join(' + ')) + ' <button type="button" data-rm-tit="' + idx + '">×</button></span>';
    }).join('');
    document.querySelectorAll('[data-rm-tit]').forEach(function (b) {
      b.onclick = function () {
        state.titaniumLinks.splice(Number(b.getAttribute('data-rm-tit')), 1);
        renderTitaniumList();
      };
    });
  }

  $('addTitaniumBtn').onclick = function () {
    var selected = Array.prototype.slice.call(document.querySelectorAll('.tit-chk:checked')).map(function (x) { return x.value; });
    if (selected.length < 2) { showError('conflictReport', new Error('اختر مادتين على الأقل لإنشاء مجموعة نفس يوم.')); return; }
    state.titaniumLinks.push(selected);
    document.querySelectorAll('.tit-chk:checked').forEach(function (x) { x.checked = false; });
    renderTitaniumList();
  };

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
      if (!state.registrations) throw new Error('استورد بيانات الطلاب أولًا.');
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
      renderConflictReport(state.conflicts);
      var n = writtenCourses().length;
      $('conflictReport').insertAdjacentHTML('afterbegin', '<div class="metric-grid"><div class="metric">كل المواد<b>' + d.courses.length + '</b></div><div class="metric">مواد الامتحان التحريري<b>' + n + '</b></div><div class="metric">تعارضات التسجيلات<b>' + (d.registration_conflicts || []).length + '</b></div><div class="metric">التعارضات الفعّالة<b>' + state.conflicts.length + '</b></div></div><div class="info-note"><b>معنى أزواج التعارض:</b> كل زوج مادتين يُحسب مرة واحدة. التعديلات اليدوية محفوظة بشكل منفصل عن تعارضات التسجيلات الأصلية.</div>');
      $('importResult').innerHTML = '<p class="success">تم حفظ إعدادات المواد وإعادة حساب التعارضات.</p>';
    } catch (e) { showError('conflictReport', e); }
  }

  function renderConflictReport(conflicts) {
    if (!conflicts || !conflicts.length) {
      $('conflictReport').innerHTML = '<p class="success">' + tr('لا توجد تعارضات بين المواد التي تتطلب امتحانًا تحريريًا.', 'No conflicts among written-exam courses.') + '</p>';
      return;
    }
    var courses = writtenCourses();
    var h = '<div class="course-filter"><label>' + tr('اختر مادة لعرض تعارضاتها', 'Filter conflicts by course') + '<select id="conflictCourseFilter"><option value="">' + tr('كل المواد', 'All Courses') + '</option>' + courses.map(function (c) { return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>'; }).join('') + '</select></label><span class="muted">كل مادة تظهر مرة كعنوان، وتحتها قائمة المواد المتعارضة معها.</span></div><div id="conflictGroups">';
    courses.forEach(function (c) {
      var rel = conflicts.filter(function (x) { return x.course_a === c || x.course_b === c; }).map(function (x) {
        return { name: x.course_a === c ? x.course_b : x.course_a, count: x.shared_students || 0 };
      }).sort(function (a, b) { return b.count - a.count; });
      if (!rel.length) return;
      h += '<details class="conflict-course" data-conflict-course="' + escapeHtml(c) + '" open><summary>' + escapeHtml(c) + '<span class="summary-count">' + rel.length + ' مواد متعارضة</span></summary><table><tr><th>' + tr('المادة المتعارضة معها', 'Conflicting Course') + '</th><th>' + tr('الطلاب المشتركون', 'Shared Students') + '</th></tr>' + rel.map(function (x) { return '<tr><td>' + escapeHtml(x.name) + '</td><td>' + x.count + '</td></tr>'; }).join('') + '</table></details>';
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
      };
    });
  }
  $('addHoliday').onclick = function () {
    var d = $('holidayDate').value;
    if (!d) { showError('calendarResult', new Error('اختر تاريخ الإجازة أولًا.')); return; }
    var countsStudy = $('holidayCountsStudy').checked;
    state.holidays = state.holidays.filter(function (h) { return h.date !== d; });
    state.holidays.push({ date: d, countsAsStudy: countsStudy });
    state.holidays.sort(function (a, b) { return a.date.localeCompare(b.date); });
    $('holidayDate').value = '';
    renderHolidayList();
    $('calendarResult').innerHTML = '';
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

    var html = '<div class="cal-legend">' +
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
          if (nonStudyHolSet.has(iso)) { cls = 'hol-nostudy'; title = iso + ' (إجازة لا تُحسب للمذاكرة)'; }
          else if (studyHolSet.has(iso)) { cls = 'hol-study'; title = iso + ' (إجازة تُحسب مذاكرة)'; }
          else if (blockedSet.has(pyWeekday(dtObj.getDay()))) { cls = 'weekly'; title = iso + ' (إجازة أسبوعية)'; }
          else if (eligibleSet.has(iso)) { cls = 'exam'; title = iso + ' (يوم امتحان متاح)'; }
        }
        html += '<div class="cal-cell ' + cls + '" title="' + title + '">' + day + '</div>';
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
        if (!payload.end_date) throw new Error('يجب تحديد تاريخ النهاية في وضع الفترة الثابتة');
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
    } catch (e) { showError('calendarResult', e); }
  };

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
  function openStudentModal(studentCase, fullSchedule) {
    $('studentModalTitle').textContent = tr('الجدول البصري للطالب: ', 'Visual Timetable for Student: ') + studentCase.student + ' (' + studentCase.exam_count + ' ' + tr('امتحانات', 'exams') + ' · ' + studentCase.consecutive_exam_pairs + ' ' + tr('تتالي', 'consec.') + ')';
    var exams = studentCase.exams || [];
    var myCoursesMap = {};
    exams.forEach(function (ex) { myCoursesMap[ex.course] = ex; });

    // 1. Chronological student courses table
    var examRows = exams.map(function (ex) {
      var gapTxt = ex.gap_before === null ? tr('أول امتحان', 'First Exam') : (ex.gap_before === 0 ? tr('0 يوم (متتالي ⚠️)', '0 days (Consec. ⚠️)') : (ex.gap_before === 1 ? tr('يوم واحد', '1 day') : ex.gap_before + ' ' + tr('أيام', 'days')));
      var shortWarn = ex.gap_before !== null && ex.gap_before < ex.target_days;
      return '<tr><td><b>' + escapeHtml(arDayName(ex.date)) + '</b> <span class="day-sub">' + escapeHtml(ex.date) + '</span></td><td>' + escapeHtml(ex.course) + '</td><td>' + escapeHtml(diffLabel(ex.difficulty) || ex.difficulty) + '</td><td><span class="badge ' + (shortWarn ? 'badge-red' : 'badge-green') + '">' + gapTxt + '</span></td><td>' + ex.target_days + ' ' + tr('يوم', 'd') + '</td></tr>';
    }).join('');

    var html = '<h4>' + tr('مواد الطالب مرتبة بالتاريخ ووقت المذاكرة قبل كل مادة', 'Student Courses by Date & Study Gaps') + '</h4>' +
      '<table><tr><th>' + tr('اليوم والتاريخ', 'Day & Date') + '</th><th>' + tr('المادة', 'Course') + '</th><th>' + tr('الصعوبة', 'Difficulty') + '</th><th>' + tr('أيام المذاكرة قبلها', 'Study Days Before') + '</th><th>' + tr('المستهدف', 'Target') + '</th></tr>' + examRows + '</table>';

    // 2. Full schedule visual grid highlighting this student's courses
    if (fullSchedule) {
      var byDate = {};
      Object.keys(fullSchedule).forEach(function (c) {
        var d = fullSchedule[c];
        if (!byDate[d]) byDate[d] = [];
        byDate[d].push(c);
      });
      var sortedDates = Object.keys(byDate).sort();
      html += '<h4 style="margin-top:20px;">' + tr('الجدول الكامل للامتحانات (مواد هذا الطالب مميزة بالأخضر أو الأحمر عند الضغط)', 'Full Exam Schedule (student courses highlighted in green, or red when pressured)') + '</h4>' +
        '<div class="vis-days-grid">' +
        sortedDates.map(function (d) {
          var cs = byDate[d].slice().sort();
          var hasMine = cs.some(function (c) { return !!myCoursesMap[c]; });
          var hasWarn = cs.some(function (c) {
            var ex = myCoursesMap[c];
            return ex && ex.gap_before !== null && (ex.gap_before === 0 || ex.gap_before < ex.target_days);
          });
          var cardCls = hasWarn ? 'vis-day-card pressured-day' : (hasMine ? 'vis-day-card has-student' : 'vis-day-card');
          var pills = cs.map(function (c) {
            var ex = myCoursesMap[c];
            if (!ex) return '<span class="vis-pill">' + escapeHtml(c) + '</span>';
            var warn = ex.gap_before !== null && (ex.gap_before === 0 || ex.gap_before < ex.target_days);
            var gLabel = ex.gap_before === null ? 'أول' : (ex.gap_before + 'ي');
            return '<span class="vis-pill ' + (warn ? 'mine-warn' : 'mine') + '">' + escapeHtml(c) + ' (' + gLabel + ')</span>';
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
    return '<tr>' +
      '<td><b>' + escapeHtml(c.student) + '</b></td>' +
      '<td><button type="button" data-open-student="' + origIdx + '">' + tr('عرض الجدول', 'View') + '</button></td>' +
      '<td>' + c.exam_count + '</td>' +
      '<td><span class="badge ' + badgeCls + '">' + consecText + '</span></td>' +
      '<td><span class="badge ' + pairBadgeCls + '">' + pairs + ' ' + tr('تتالي', 'pairs') + '</span></td>' +
      '<td>' + gapsHtml + '</td>' +
      '<td>' + sfHtml + '</td>' +
    '</tr>';
  }

  function renderWorstStudentsHtml(cases, searchId) {
    if (!cases || !cases.length) return '<p class="muted">لا توجد بيانات طلاب لعرضها.</p>';
    return '<div class="flex-between" style="margin:8px 0;">' +
      '<input type="text" id="' + searchId + '" class="student-search" style="margin:0;" placeholder="' + tr('ابحث بكود أي طالب من الـ ' + cases.length + ' طالب...', 'Search any student ID (' + cases.length + ' total)...') + '">' +
      '<span id="' + searchId + '_info" class="muted">عرض أعلى ' + Math.min(20, cases.length) + ' طالبًا ضغطًا من إجمالي ' + cases.length + ' طالب (اكتب الكود للبحث في الكل)</span>' +
      '</div>' +
      '<div class="preview-wrap"><table>' +
      '<thead><tr><th>' + tr('كود الطالب', 'Student ID') + '</th><th>' + tr('الجدول', 'Timetable') + '</th><th>' + tr('الامتحانات', 'Exams') + '</th><th>' + tr('أقصى سلسلة', 'Max Streak') + '</th><th>' + tr('عدد التتاليات', 'Consec. Pairs') + '</th><th>' + tr('فواصل المذاكرة', 'Study Gaps') + '</th><th>' + tr('نقص الاستعداد', 'Prep Shortfalls') + '</th></tr></thead>' +
      '<tbody id="' + searchId + '_tbody"></tbody></table></div>';
  }

  function bindStudentTableInteractions(searchId, containerEl, allCases, fullSchedule) {
    var inp = $(searchId);
    var tbody = $(searchId + '_tbody');
    var info = $(searchId + '_info');
    if (!tbody || !allCases) return;

    function renderRows(query) {
      var q = (query || '').trim();
      var matched = [];
      for (var i = 0; i < allCases.length; i++) {
        if (!q || String(allCases[i].student).indexOf(q) >= 0) {
          matched.push({ item: allCases[i], idx: i });
        }
      }
      var shown = q ? matched.slice(0, 50) : matched.slice(0, 20);
      if (!shown.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="muted" style="text-align:center;">لم يتم العثور على طالب بهذا الكود.</td></tr>';
      } else {
        tbody.innerHTML = shown.map(function (m) { return buildStudentRowHtml(m.item, m.idx); }).join('');
      }
      if (info) {
        info.textContent = q
          ? (tr('نتائج البحث: ', 'Search results: ') + matched.length + ' ' + tr('طالب', 'students') + (matched.length > 50 ? tr(' (عرض أول 50)', ' (top 50)') : ''))
          : (tr('عرض أعلى ' + shown.length + ' طالبًا ضغطًا من إجمالي ' + allCases.length + ' طالب (اكتب الكود للبحث في الكل)', 'Showing top ' + shown.length + ' pressured of ' + allCases.length + ' students (type ID to search all)'));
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
      inp.oninput = function () { renderRows(inp.value); };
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

  // Visual Side-by-Side Comparison of 2 Schedules
  function renderVisualScheduleComparison() {
    var wrap = $('visualCompareWrap');
    var items = state.comparedSchedules;
    if (items.length < 2) { wrap.innerHTML = ''; return; }
    var opts = items.map(function (it, i) { return '<option value="' + i + '">' + escapeHtml(it.label) + '</option>'; }).join('');
    wrap.innerHTML = '<div class="vis-cmp-box"><h3>' + tr('مقارنة بصرية بين جدولين (يوم بيوم)', 'Visual Day-by-Day Comparison') + '</h3>' +
      '<div class="grid"><label>' + tr('الجدول الأول', 'First Schedule') + '<select id="cmpSelA">' + opts + '</select></label>' +
      '<label>' + tr('الجدول الثاني', 'Second Schedule') + '<select id="cmpSelB">' + opts + '</select></label></div>' +
      '<div id="visCmpBody"></div></div>';
    $('cmpSelA').value = '0';
    $('cmpSelB').value = String(items.length - 1);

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
  }

  function renderMetricCards(metrics) {
    return '<div class="metric-grid">' + metrics.map(function (m) {
      var tipAttr = m[2] ? (' data-tip="' + escapeHtml(m[2]) + '"') : '';
      var qIcon = m[2] ? ('<button type="button" class="metric-q"' + tipAttr + ' aria-label="' + escapeHtml(m[2]) + '" onclick="this.classList.toggle(\'tip-open\')">؟</button>') : '';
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

    // Build editable schedule table: scheduled dates + unscheduled written courses row
    var byD = buildByDateMap(item.schedule || {});
    var sortedDates = Object.keys(byD).sort();
    var cCounts = data.course_student_counts || {};
    var schedRowsHtml = sortedDates.map(function (d) {
      var pills = (byD[d] || []).map(function (c) {
        return '<span class="course-pill" draggable="true" data-cmp-drag="' + escapeHtml(c) + '" title="' + tr('اسحب المادة لنقلها ليوم آخر', 'Drag to move to another day') + '">' + escapeHtml(c) + ' <span class="course-cnt-subtle">(' + (cCounts[c] || 0) + ')</span></span>';
      }).join('');
      return '<tr class="drop-row" data-cmp-drop="' + escapeHtml(d) + '"><td><b>' + escapeHtml(arDayName(d)) + '</b> <span class="day-sub">' + escapeHtml(d) + '</span></td><td>' + pills + '</td></tr>';
    }).join('');

    if (missingCoursesArr.length) {
      var unschedPills = missingCoursesArr.map(function (c) {
        return '<span class="course-pill conflict-pill" draggable="true" data-cmp-drag="' + escapeHtml(c) + '" title="' + tr('اسحب المادة لإسقاطها في أي يوم بالجدول', 'Drag onto any date row') + '">' + escapeHtml(c) + ' <span class="course-cnt-subtle">(' + tr('بدون تاريخ', 'No date') + ')</span></span>';
      }).join('');
      schedRowsHtml += '<tr><td><span class="badge badge-red">' + tr('مواد بدون تاريخ مكتمل', 'Incomplete / Missing Date') + '</span></td><td>' + unschedPills + '</td></tr>';
    }

    // Course selector for editing: all written exam courses (scheduled & missing)
    var allWritten = writtenCourses();
    var editableCourses = allWritten.length ? allWritten : Object.keys(item.schedule || {}).sort();
    var courseOptsHtml = editableCourses.map(function (c) {
      var curD = (item.schedule && item.schedule[c]) ? item.schedule[c] : tr('بدون تاريخ', 'No date');
      return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + ' (' + escapeHtml(curD) + ')</option>';
    }).join('');

    var defaultDateVal = (item.schedule && editableCourses[0] && item.schedule[editableCourses[0]])
      ? item.schedule[editableCourses[0]]
      : ($('start') && $('start').value ? $('start').value : '2026-12-26');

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
        '<button type="button" id="cmpUndoBtn" ' + (histLen ? '' : 'disabled') + '>' + tr('↩️ تراجع', '↩️ Undo') + ' (' + histLen + ')</button>' +
        '<button type="button" id="cmpRedoBtn" ' + (item._redo.length ? '' : 'disabled') + '>' + tr('↪️ إعادة', '↪️ Redo') + ' (' + item._redo.length + ')</button>' +
        '<button type="button" id="cmpResetBtn" ' + ((histLen || item._redo.length) ? '' : 'disabled') + '>' + tr('🔄 استعادة الأصل', '🔄 Reset') + '</button>' +
        '<button type="button" id="cmpExportXlsx" style="background:#147c66;color:#fff;">' + tr('📊 تصدير Excel', '📊 Export Excel') + '</button>' +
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
              return '⚠️ ' + issues.join(' · ');
            })()) +
      '</p>' +
      '<p>' + tr('الفترة: ', 'Date Range: ') + escapeHtml((data.start_date || '—') + ' → ' + (data.end_date || '—')) + ' · ' + tr('مواد غير تحريرية مستبعدة: ', 'Non-written courses excluded: ') + data.non_exam_course_count + (data.unknown_scheduled_courses && data.unknown_scheduled_courses.length ? ' · ' + tr('مواد غير معروفة في التسجيلات: ', 'Unknown courses: ') + escapeHtml(data.unknown_scheduled_courses.join('، ')) : '') + '</p>' +
      '<div class="manual-edit-box"><h4 style="margin:0 0 8px;">' + tr('✏️ تعديل تواريخ مواد هذا الجدول (إضافة / تغيير / حذف تاريخ مادة)', '✏️ Edit Course Dates in This Schedule (set, change, or clear date)') + '</h4>' +
      '<div class="grid" style="margin:8px 0;">' +
        '<label>' + tr('اختر المادة', 'Select Course') + '<select id="cmpEditCourse">' + courseOptsHtml + '</select></label>' +
        '<label>' + tr('التاريخ الجديد', 'New Date') + '<input id="cmpEditDate" type="date" value="' + escapeHtml(defaultDateVal) + '"></label>' +
      '</div>' +
      '<div class="btn-row">' +
        '<button type="button" id="cmpApplyDateBtn" style="background:#0284c7;color:#fff;">' + tr('حفظ التاريخ وإعادة التقييم', 'Save Date & Re-evaluate') + '</button>' +
        '<button type="button" id="cmpClearDateBtn" style="background:#fdecec;color:#b42318;">' + tr('إزالة تاريخ المادة', 'Clear Course Date') + '</button>' +
      '</div>' +
      '<hr style="border:0;border-top:1px solid #cbd5e1;margin:12px 0;">' +
      '<h4 style="margin:0 0 8px;">' + tr('📆 نقل يوم كامل أو تبديل يومين كاملين', '📆 Move Full Day or Swap Two Full Days') + '</h4>' +
      '<div class="grid" style="margin:8px 0;">' +
        '<label>' + tr('اليوم الأول (المصدر)', 'Day A (Source)') + '<select id="cmpDayA">' + sortedDates.map(function (d) { return '<option value="' + escapeHtml(d) + '">' + escapeHtml(arDayName(d) + ' · ' + d + ' (' + (byD[d] ? byD[d].length : 0) + ')') + '</option>'; }).join('') + '</select></label>' +
        '<label>' + tr('اليوم الثاني (الهدف)', 'Day B (Target)') + '<input id="cmpDayB" type="date" value="' + escapeHtml(sortedDates[1] || sortedDates[0] || defaultDateVal) + '"></label>' +
      '</div>' +
      '<div class="btn-row">' +
        '<button type="button" id="cmpSwapDaysBtn" style="background:#0f766e;color:#fff;">' + tr('⇄ تبديل اليومين بالكامل', '⇄ Swap Both Days') + '</button>' +
        '<button type="button" id="cmpMoveDayBtn" style="background:#0369a1;color:#fff;">' + tr('➡ نقل جميع مواد اليوم الأول إلى الثاني', '➡ Move All Day A Courses to Day B') + '</button>' +
      '</div>' +
      '<div id="cmpEditMsg" class="muted" style="margin-top:8px;"></div></div>' +
      '<h3>' + tr('مواعيد الجدول الحالية', 'Current Schedule Dates') + '</h3>' +
      '<table><tr><th>' + tr('اليوم والتاريخ', 'Day & Date') + '</th><th>' + tr('المواد', 'Courses') + '</th></tr>' + schedRowsHtml + '</table>' +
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
        if (item.schedule && item.schedule[c]) $('cmpEditDate').value = item.schedule[c];
      };
    }

    function commitComparedSchedule(nextSched) {
      try {
        item._history.push({ schedule: Object.assign({}, item.schedule || {}), data: item.data });
        item._redo = [];
        item.schedule = nextSched;
        readTargetsFromUI();
        item.data = window.Core.evaluateSchedule(
          item.schedule, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), getEvalOptions()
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
        nextSched[c] = dVal;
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
        var nextSched = Object.assign({}, item.schedule || {});
        var changed = false;
        Object.keys(nextSched).forEach(function (c) {
          if (nextSched[c] === dA) { nextSched[c] = dB; changed = true; }
          else if (nextSched[c] === dB) { nextSched[c] = dA; changed = true; }
        });
        if (changed) commitComparedSchedule(nextSched);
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
        var nextSched = Object.assign({}, item.schedule || {});
        var changed = false;
        Object.keys(nextSched).forEach(function (c) {
          if (nextSched[c] === dA) { nextSched[c] = dB; changed = true; }
        });
        if (changed) commitComparedSchedule(nextSched);
      };
    }

    // Bind Drag & Drop inside Compare/Evaluate schedule table
    var cmpDraggedCourse = null;
    $('report').querySelectorAll('[data-cmp-drag]').forEach(function (pill) {
      pill.ondragstart = function (e) {
        cmpDraggedCourse = pill.getAttribute('data-cmp-drag');
        pill.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', cmpDraggedCourse);
        }
      };
      pill.ondragend = function () {
        pill.classList.remove('dragging');
        $('report').querySelectorAll('.drop-over').forEach(function (r) { r.classList.remove('drop-over'); });
      };
    });
    $('report').querySelectorAll('[data-cmp-drop]').forEach(function (row) {
      row.ondragover = function (e) {
        e.preventDefault();
        row.classList.add('drop-over');
      };
      row.ondragleave = function () {
        row.classList.remove('drop-over');
      };
      row.ondrop = function (e) {
        e.preventDefault();
        row.classList.remove('drop-over');
        var cName = cmpDraggedCourse || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
        var targetDate = row.getAttribute('data-cmp-drop');
        if (cName && targetDate && (!item.schedule || item.schedule[cName] !== targetDate)) {
          var nextSched = Object.assign({}, item.schedule || {});
          nextSched[cName] = targetDate;
          commitComparedSchedule(nextSched);
        }
      };
    });

    if ($('cmpExportXlsx')) {
      $('cmpExportXlsx').onclick = function () {
        exportScheduleXlsx(item.schedule || {}, item.label, data.course_student_counts || {}, true);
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
      if (!state.registrations) throw new Error('استورد بيانات الطلاب أولًا من تبويب بيانات الطلاب والمواد.');
      var file = $('scheduleFile').files[0];
      if (!file) throw new Error('اختر ملف الجدول أولًا.');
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

  // Schedule Generation & Interactive Drag-and-Drop Editor
  function buildByDateMap(scheduleObj) {
    var byD = {};
    Object.keys(scheduleObj).forEach(function (c) {
      var d = scheduleObj[c];
      (byD[d] = byD[d] || []).push(c);
    });
    Object.keys(byD).forEach(function (d) { byD[d].sort(); });
    return byD;
  }

  function renderGeneratedSolutions() {
    var res = state.generatedResult;
    if (!res) return;
    var badge = '<span class="status-badge status-' + escapeHtml(res.status) + '">' + tr('حالة المحرك: ', 'Engine Status: ') + escapeHtml(res.status) + '</span>';
    if (!res.solutions || !res.solutions.length) {
      $('generateResult').innerHTML = badge + '<p class="danger">' + escapeHtml(res.message || 'لم يتم إيجاد حل.') + '</p>';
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
      ? ' <span class="badge badge-blue adv-only">فجوة الإثبات: ' + sol.optimality_gap_pct + '% (الضرر: ' + sol.objective_value + ' / الحد النظري: ' + sol.best_bound + ')</span>'
      : '';

    var warnHtml = '';
    if (res.warm_start_warnings && res.warm_start_warnings.length) {
      warnHtml = '<div class="notice" style="margin:10px 0;"><b>⚠️ ملاحظة حول الجدول المبدئي:</b><br>' +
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

    // Combine eligible dates from solver + any dates currently in schedule
    var allEligibleSet = {};
    (res.eligible_dates || []).forEach(function (d) { allEligibleSet[d] = true; });
    Object.keys(sol.by_date || {}).forEach(function (d) { allEligibleSet[d] = true; });
    var sortedEligibleDates = Object.keys(allEligibleSet).sort();

    var showCounts = !!(state.showCourseCounts || getMaxStudentsPerDay());
    var cCounts = ev.course_student_counts || {};
    var dailyLoads = ev.daily_student_loads || {};
    var rowsHtml = sortedEligibleDates.map(function (d) {
      var dayCourses = sol.by_date[d] || [];
      var load = dailyLoads[d] || { total_students: 0, exceeds_capacity: false };
      var coursesHtml = dayCourses.length
        ? dayCourses.map(function (c) {
            var cnt = cCounts[c] !== undefined ? cCounts[c] : 0;
            var cntSpan = showCounts ? ' <span class="course-cnt-subtle">(' + cnt + ')</span>' : '';
            var cls = 'course-pill' + (conflictSet[c] ? ' conflict-pill' : '');
            return '<span class="' + cls + '" draggable="true" data-drag-course="' + escapeHtml(c) + '" title="اسحب المادة لنقلها ليوم آخر">' + escapeHtml(c) + cntSpan + '</span>';
          }).join('')
        : '<span class="muted">يوم متاح فارغ — اسحب مادة هنا</span>';
      var totTd = '';
      if (showCounts) {
        var totBadge = dayCourses.length
          ? '<span class="badge ' + (load.exceeds_capacity ? 'badge-red' : 'badge-green') + '">' + load.total_students + ' طالب' + (load.exceeds_capacity ? ' ⚠️' : '') + '</span>'
          : '<span class="muted">0</span>';
        totTd = '<td>' + totBadge + '</td>';
      }
      return '<tr class="drop-row" data-drop-date="' + escapeHtml(d) + '"><td>' + escapeHtml(arDayName(d)) + '</td><td><b>' + escapeHtml(d) + '</b></td><td>' + coursesHtml + '</td>' + totTd + '</tr>';
    }).join('');

    var histLen = sol._history ? sol._history.length : 0;
    var redoLen = sol._redo ? sol._redo.length : 0;
    var toolbarHtml =
      '<div class="edit-toolbar">' +
        '<div class="btn-row">' +
          '<button type="button" id="undoEditBtn" ' + (histLen ? '' : 'disabled') + '>' + tr('↩️ تراجع', '↩️ Undo') + ' (' + histLen + ')</button>' +
          '<button type="button" id="redoEditBtn" ' + (redoLen ? '' : 'disabled') + '>' + tr('↪️ إعادة', '↪️ Redo') + ' (' + redoLen + ')</button>' +
          '<button type="button" id="resetEditBtn" ' + ((histLen || redoLen) ? '' : 'disabled') + '>' + tr('🔄 استعادة الجدول الأصلي', '🔄 Reset to Original') + '</button>' +
        '</div>' +
        '<label class="inline-check"><input type="checkbox" id="toggleCourseCounts" ' + (showCounts ? 'checked' : '') + '> ' + tr('إظهار أعداد الطلاب', 'Show Student Counts') + '</label>' +
        '<span class="muted">' + tr('💡 يمكنك سحب أي مادة بالماوس وإفلاتها في أي يوم آخر متاح في الجدول.', '💡 Drag and drop any course onto another eligible day.') + '</span>' +
      '</div>';

    var dateOptionsHtml = sortedEligibleDates.map(function (d) {
      return '<option value="' + escapeHtml(d) + '">' + escapeHtml(arDayName(d) + ' · ' + d) + '</option>';
    }).join('');
    var sortedCourseNames = Object.keys(sol.schedule).sort();

    var metaPills = '<div class="meta-pills">' + badge +
      (res.span_status ? ' <span class="badge badge-blue">' + tr('الفترة: ', 'Span: ') + escapeHtml(res.span_status) + '</span>' : '') +
      (res.termination_reason ? ' <span class="badge badge-amber">' + tr('سبب التوقف: ', 'Stop: ') + escapeHtml(res.termination_reason) + '</span>' : '') +
      (sol.seed_used !== undefined ? ' <span class="badge badge-blue">Seed: ' + escapeHtml(sol.seed_used) + '</span>' : '') +
      '</div>';
    $('generateResult').innerHTML = metaPills + gapBadge + '<p>' + escapeHtml(res.message) + '</p>' + warnHtml + conflictAlertHtml + tabs +
      renderMetricCards(metrics) + renderMetricsGuideHtml() +
      '<h3>' + tr('الجدول المقترح (البديل #', 'Proposed Schedule (Option #') + sol.solution_index + ')</h3>' +
      toolbarHtml +
      '<table><tr><th>' + tr('اليوم', 'Day') + '</th><th>' + tr('التاريخ', 'Date') + '</th><th>' + tr('المواد المجدولة بالتوازي', 'Scheduled Courses') + '</th>' + (showCounts ? '<th>' + tr('إجمالي الطلاب', 'Total Students') + '</th>' : '') + '</tr>' + rowsHtml + '</table>' +
      '<div class="manual-edit-box"><h4 style="margin:0 0 8px;">' + tr('✏️ نقل مادة ليوم آخر متاح (يمنع أيام الإجازات تلقائيًا)', '✏️ Move Course to Another Eligible Day (holidays blocked automatically)') + '</h4>' +
      '<div class="grid" style="margin:8px 0;">' +
        '<label>' + tr('اختر المادة', 'Select Course') + '<select id="manualEditCourse">' + sortedCourseNames.map(function (c) { return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + ' (' + sol.schedule[c] + ')</option>'; }).join('') + '</select></label>' +
        '<label>' + tr('اختر اليوم الجديد (الأيام المتاحة فقط)', 'Select New Day (eligible only)') + '<select id="manualEditDate">' + dateOptionsHtml + '</select></label>' +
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
      if ($('manualEditMsg')) $('manualEditMsg').textContent = 'جاري إعادة التقييم...';
      try {
        var prevSnapshot = Object.assign({}, sol.schedule);
        var updated = Object.assign({}, sol.schedule);
        updated[courseName] = newDate;
        var newEv = window.Core.evaluateSchedule(
          updated, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), getEvalOptions()
        );
        sol._history.push({ schedule: prevSnapshot, evaluation: sol.evaluation });
        sol._redo = [];
        sol.schedule = updated;
        sol.by_date = buildByDateMap(updated);
        sol.evaluation = newEv;
        renderGeneratedSolutions();
      } catch (err) {
        if ($('manualEditMsg')) $('manualEditMsg').textContent = 'خطأ: ' + (err.message || err);
      }
    }

    // Bind Drag & Drop
    var draggedCourse = null;
    $('generateResult').querySelectorAll('[data-drag-course]').forEach(function (pill) {
      pill.ondragstart = function (e) {
        draggedCourse = pill.getAttribute('data-drag-course');
        pill.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', draggedCourse);
        }
      };
      pill.ondragend = function () {
        pill.classList.remove('dragging');
        $('generateResult').querySelectorAll('.drop-over').forEach(function (r) { r.classList.remove('drop-over'); });
      };
    });
    $('generateResult').querySelectorAll('[data-drop-date]').forEach(function (row) {
      row.ondragover = function (e) {
        e.preventDefault();
        row.classList.add('drop-over');
      };
      row.ondragleave = function () {
        row.classList.remove('drop-over');
      };
      row.ondrop = function (e) {
        e.preventDefault();
        row.classList.remove('drop-over');
        var cName = draggedCourse || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
        var targetDate = row.getAttribute('data-drop-date');
        if (cName && targetDate) moveCourseToDate(cName, targetDate);
      };
    });

    if ($('toggleCourseCounts')) {
      $('toggleCourseCounts').onchange = function () {
        state.showCourseCounts = $('toggleCourseCounts').checked;
        renderGeneratedSolutions();
      };
    }
    function commitGenSchedule(updated) {
      try {
        var prevSnapshot = Object.assign({}, sol.schedule);
        var newEv = window.Core.evaluateSchedule(
          updated, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), getEvalOptions()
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
        var updated = Object.assign({}, sol.schedule);
        var changed = false;
        Object.keys(updated).forEach(function (c) {
          if (updated[c] === dA) { updated[c] = dB; changed = true; }
          else if (updated[c] === dB) { updated[c] = dA; changed = true; }
        });
        if (changed) commitGenSchedule(updated);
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
        var updated = Object.assign({}, sol.schedule);
        var changed = false;
        Object.keys(updated).forEach(function (c) {
          if (updated[c] === dA) { updated[c] = dB; changed = true; }
        });
        if (changed) commitGenSchedule(updated);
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
        setWarmStart(sol.schedule, 'البديل #' + sol.solution_index + ' (ضرر: ' + currentObj + ')');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    }

    $('sendToCompareBtn').onclick = function () {
      state.comparedSchedules.push({
        label: 'جدول المحرك (البديل #' + sol.solution_index + ')',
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
        exportScheduleXlsx(sol.schedule, 'جدول الامتحانات المقترح — البديل #' + sol.solution_index, ev.course_student_counts || {}, showCounts);
      };
    }
    if ($('printGenBtn')) {
      $('printGenBtn').onclick = function () {
        printPrettySchedule(sol.by_date, ev, 'جدول الامتحانات المقترح — البديل #' + sol.solution_index, showCounts);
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
    var phaseTxt = phaseMap[progress.phase] || 'جاري البحث...';
    var objTxt = progress.live_objective !== null && progress.live_objective !== undefined ? progress.live_objective : '—';
    var boundTxt = progress.live_best_bound !== null && progress.live_best_bound !== undefined ? progress.live_best_bound : '—';
    var sinceLast = progress.seconds_since_last_improvement !== undefined ? progress.seconds_since_last_improvement : 0;
    var pctImp = progress.total_improvement_pct !== undefined ? progress.total_improvement_pct : 0;
    var lastDelta = progress.last_delta !== null && progress.last_delta !== undefined ? ('-' + progress.last_delta) : '—';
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
        '<span>' + tr('الوقت المنقضي', 'Elapsed') + ': <b>' + (progress.elapsed_seconds || 0) + tr(' ث', 's') + '</b></span>' +
        '<span>' + tr('منذ آخر تحسّن', 'Since Last Imp.') + ': <b>' + sinceLast + tr(' ث', 's') + '</b></span>' +
        '<span>' + tr('التحسينات', 'Improvements') + ': <b>' + (progress.improvements_count || 0) + '</b></span>' +
        '<span>' + tr('نسبة التحسّن الكلية', 'Total Improvement') + ': <b>' + pctImp + '%</b></span>' +
        '<span>' + tr('أفضل نقاط ضرر', 'Best Penalty') + ': <b>' + objTxt + '</b></span>' +
        (progress.live_quality_index !== null && progress.live_quality_index !== undefined ? '<span>' + tr('مؤشر الجودة العام', 'Global Quality') + ': <b>' + progress.live_quality_index + '%</b></span>' : '') +
        (progress.live_penalty_per_student !== null && progress.live_penalty_per_student !== undefined ? '<span>' + tr('متوسط الضرر/طالب', 'Penalty/Student') + ': <b>' + progress.live_penalty_per_student + '</b></span>' : '') +
        '<span>' + tr('محاولات مفحوصة', 'Moves Tested') + ': <b>' + ((progress.moves_evaluated || 0).toLocaleString()) + '</b></span>' +
      '</div>' +
      '<div class="conv-banner conv-' + escapeHtml(conv) + '">' + escapeHtml(convMsg) + '</div>' +
      '<div class="live-dhikr">✨ اغتنم وقت الانتظار: <b>' + escapeHtml(getLiveDhikr(progress.elapsed_seconds || 0)) + '</b></div>';
  }

  function clearPoll() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  $('stopGenerate').onclick = function () {
    $('stopGenerate').disabled = true;
    $('stopGenerate').textContent = tr('جاري الإيقاف واستلام أفضل حل...', 'Stopping & delivering best schedule...');
    window.SolverClient.stopScheduleSearch();
  };

  $('runGenerate').onclick = function () {
    try {
      if (!state.registrations) throw new Error(tr('استورد بيانات الطلاب أولًا من تبويب بيانات الطلاب والمواد.', 'Please import student registrations first.'));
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
        time_limit_seconds: unlimited ? null : (Number($('timeLimit').value) || 60),
        max_solutions: Number($('maxSolutions').value) || 1,
        consecutive_3_mode: $('consec3Mode').value,
        fairness_multi_consec: $('fairnessMulti').checked,
        extra_span_days: Number($('extraSpanDays').value) || 0,
        auto_stop_plateau_seconds: ($('autoStopPlateau') && $('autoStopPlateau').checked) ? Math.max(5, Number($('plateauSeconds') ? $('plateauSeconds').value : 35) || 35) : 0,
        max_students_per_day: getMaxStudentsPerDay(),
        initial_schedule: state.warmStartSchedule || null,
        seed: ($('solverSeed') && $('solverSeed').value.trim()) ? Number($('solverSeed').value) : null,
        parallel_workers: ($('parallelWorkers') && $('parallelWorkers').value.trim()) ? Number($('parallelWorkers').value) : 2
      };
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
    state.warmStartLabel = label || 'جدول مبدئي';
    var count = scheduleObj ? Object.keys(scheduleObj).length : 0;
    if ($('warmStartBadge')) {
      $('warmStartBadge').textContent = '✓ جاهز للتحسين فوق: ' + state.warmStartLabel + ' (' + count + ' مادة)';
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
    var cCounts = (ev && ev.course_student_counts) ? ev.course_student_counts : {};
    var rows = Object.keys(byDateObj).sort().map(function (d) {
      var tot = 0;
      var cs = byDateObj[d].map(function (c) {
        var cnt = cCounts[c] || 0;
        tot += cnt;
        return showC ? (escapeHtml(c) + ' (' + cnt + ')') : escapeHtml(c);
      }).join(' ، ');
      return '<tr><td style="text-align:center;font-weight:bold;">' + escapeHtml(arDayName(d)) + '</td><td style="text-align:center;font-weight:bold;">' + escapeHtml(d) + '</td><td>' + cs + '</td>' + (showC ? '<td style="text-align:center;font-weight:bold;">' + tot + '</td>' : '') + '</tr>';
    }).join('');
    var win = window.open('', '_blank');
    if (!win) { alert('يرجى السماح بالنوافذ المنبثقة لطباعة الجدول.'); return; }
    win.document.write(
      '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + escapeHtml(title) + '</title>' +
      '<style>body{font-family:Tahoma,Arial,sans-serif;padding:24px;color:#111827}h1{text-align:center;margin:0 0 6px;color:#12263f}p.sub{text-align:center;color:#475569;margin:0 0 18px;font-size:13px}' +
      'table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #cbd5e1;padding:9px 10px;font-size:13px}th{background:#12263f;color:#fff}tr:nth-child(even){background:#f8fafc}' +
      '.foot{margin-top:20px;text-align:center;font-size:11px;color:#64748b}@media print{body{padding:0}}</style></head><body>' +
      '<h1>' + escapeHtml(title) + '</h1>' +
      '<p class="sub">أيام الامتحانات: ' + ev.scheduled_days + ' · التعارضات: ' + ev.conflict_pair_count + ' · 3+ متتالي: ' + ev.students_with_3plus_consecutive_days + ' · طلاب متتالي: ' + ev.consecutive_student_count + ' · متوسط المذاكرة: ' + (ev.average_full_study_days_between_exams !== null ? ev.average_full_study_days_between_exams.toFixed(2) : '—') + ' يوم</p>' +
      '<table><thead><tr><th>اليوم</th><th>التاريخ</th><th>المواد المجدولة بالتوازي</th>' + (showC ? '<th>إجمالي الطلاب</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="foot">تم الإنشاء بواسطة المُجدول (Smart Scheduler) — إعداد وتطوير: م. عبدالهادي إبراهيم محروس</div>' +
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
        setWarmStart(lastAutosaveData.schedule, 'الحفظ التلقائي (ضرر: ' + lastAutosaveData.objective_value + ')');
      }
    };
  }
  if ($('exportAutosaveXlsxBtn')) {
    $('exportAutosaveXlsxBtn').onclick = function () {
      if (lastAutosaveData && lastAutosaveData.schedule) {
        exportScheduleXlsx(lastAutosaveData.schedule, 'آخر جدول محفوظ تلقائيًا (ضرر: ' + lastAutosaveData.objective_value + ')');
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
    btn_rebuild_conf: 'Rebuild Conflicts & Validate Rules',
    eval_h2: 'Evaluate & Compare Schedules',
    eval_p: 'Upload one or more CSV schedules, or send generated alternatives here to compare them numerically and visually day-by-day.',
    lbl_sched_name: 'Schedule Label',
    hint_sched_name: 'Display name used in the comparison table.',
    lbl_sched_csv: 'Schedule File (Excel / CSV)',
    hint_sched_csv: 'CSV with course and date (YYYY-MM-DD) columns.',
    btn_run_eval: 'Evaluate & Add to Comparison',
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
    lbl_max_sol: 'Number of Alternative Schedules (1 to 5)',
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
    hint_seed: 'Leave blank for a fresh random seed, or enter an integer to reproduce the exact search.',
    lbl_workers: 'Parallel Workers (1 to 4)',
    hint_workers: 'Controls concurrency when generating 2–5 alternative schedules.',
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
    lbl_auto_stop: 'Auto-Stop on Plateau if no improvement for',
    lbl_plateau_sec: 'seconds',
    lbl_clique: 'Enable Exact Theoretical Bound (optional — slower search)',
    hint_clique: 'Raises mathematical lower bound on small schedules, but slows down improvement on large schedules. Recommended OFF.',
    btn_run_gen: '▶ Start Schedule Search',
    btn_stop_gen: '⏹ Stop & Deliver Best Schedule'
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
    document.title = currentLang === 'en' ? 'Smart Scheduler · 2.2.4' : 'المُجدول | Smart Scheduler · 2.2.4';
    if ($('langToggleBtn')) $('langToggleBtn').textContent = currentLang === 'en' ? '🌐 عربي' : '🌐 EN';
    if ($('hdrSubtitle')) $('hdrSubtitle').textContent = currentLang === 'en' ? 'Smart University Exam Timetabling & Evaluation Platform' : 'منصة ذكية لتحليل وتقييم وإنشاء جداول الامتحانات الجامعية';
    if ($('hdrCredit')) $('hdrCredit').textContent = currentLang === 'en' ? 'Developed by: Eng. Abdelhady Ibrahim Mahrous' : 'إعداد وتطوير: م. عبدالهادي إبراهيم محروس';
    if ($('footerCredit')) $('footerCredit').innerHTML = currentLang === 'en' ? 'Developed by: <b>Eng. Abdelhady Ibrahim Mahrous</b> · Smart Scheduler (v2.2.4)' : 'إعداد وتطوير: <b>م. عبدالهادي إبراهيم محروس</b> · المُجدول (الإصدار 2.2.4)';
    if ($('startTutorialBtn')) $('startTutorialBtn').textContent = currentLang === 'en' ? '❓ Tutorial' : '❓ دليل الاستخدام';
    if ($('status')) $('status').textContent = tr('يعمل في المتصفح · 2.2.4', 'Browser Engine · 2.2.4');
    if ($('scheduleLabel')) $('scheduleLabel').placeholder = tr('مثال: الجدول المقترح أ', 'e.g., Proposed Schedule A');
    if ($('ovReason')) $('ovReason').placeholder = tr('اختياري — مثال: طلب رئيس القسم', 'Optional — e.g., Department request');
    if ($('maxStudentsPerDay')) $('maxStudentsPerDay').placeholder = tr('بدون حد — مثال: 220', 'No limit — e.g., 220');
    if ($('closeStudentModal')) $('closeStudentModal').textContent = tr('إغلاق ×', 'Close ×');
    if ($('clearWarmStartBtn')) $('clearWarmStartBtn').textContent = tr('× إلغاء', '× Clear');
    applyUiMode(isAdvancedMode);
    applyTheme(document.body.classList.contains('dark'));
    syncDhikrUI();
    renderHolidayList();
    if (state.courses && state.courses.length) renderCourses();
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

})();
